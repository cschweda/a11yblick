import config from "../../../a11yblick.config.ts";
import type { Db } from "./open.ts";
import { transaction } from "./open.ts";

// The scan queue (design §6.3). The web app and the CLI ask for scans here;
// the worker takes them from here. The rules:
//
//   1. One full or incremental scan per site at a time, and one list of
//      pages (a rescan). A rescan runs beside the site's other scan: whoever
//      fixed a page is not kept waiting for hours (decided 2026-12-22).
//   2. A requested scan starts when nothing of its kind is running for the
//      site and the instance has room. A full or incremental scan does not
//      start while a rescan runs: it waits for it to end.
//   3. Otherwise the request waits, and starts by itself.
//   4. At most one request of each kind waits per site; new ones merge into
//      it. A full scan absorbs an incremental one; URL lists combine, up to
//      a size (`crawl.rescanList`) past which more pages are refused.
//      Everyone who asked is kept, to be told.
//   5. Scheduled scans follow the same rules, and are never dropped.
//   6. A waiting request can be cancelled; so can a running scan. A cancelled
//      scan's results stay viewable and never reach the score.
//
// What keeps two scans of one site from disagreeing about a page is in
// frontier.ts: a page is never read by a scan after a later scan has read it.

export type ScanType = "full" | "incremental" | "urls";
export type Trigger = "schedule" | "user" | "hook" | "ci";

export interface RequestInput {
  type: ScanType;
  urls?: string[];
  trigger: Trigger;
  /** who asked: a user's email or id, or "schedule" */
  by: string;
}

export interface RequestRow {
  id: number;
  site_id: number;
  type: ScanType;
  urls: string;
  trigger: Trigger;
  requested_by: string;
  state: "queued" | "started" | "cancelled";
  merged: number;
  scan_id: number | null;
  created_at: string;
  updated_at: string;
}

/** States in which a scan is not over. */
export const ACTIVE_STATES = ["queued", "discovering", "scanning", "paused", "finalizing", "stalled"] as const;
const ACTIVE = ACTIVE_STATES.map((s) => `'${s}'`).join(", ");

const RANK: Record<ScanType, number> = { urls: 0, incremental: 1, full: 2 };
// A person waiting comes before a schedule.
const PRIORITY: Record<Trigger, number> = { user: 0, hook: 1, ci: 1, schedule: 2 };

const now = () => new Date().toISOString();
const unique = (values: string[]) => [...new Set(values)];

export interface Requested {
  request: RequestRow;
  /** true when this was folded into a request already waiting */
  merged: boolean;
  /** the scan this request waits for, if any */
  waitingFor: number | null;
}

/** Ask for a scan. Never drops one. */
export function requestScan(db: Db, siteId: number, input: RequestInput): Requested {
  return transaction(db, () => {
    const at = now();
    const site = db.prepare("select deleting_at from sites where id = ?").get(siteId) as { deleting_at: string | null } | undefined;
    if (!site || site.deleting_at) throw new Error("no such site");
    const urls = input.type === "urls" ? unique(input.urls ?? []) : [];
    if (input.type === "urls" && urls.length === 0) throw new Error("a URL-list scan needs at least one address");
    const pages = input.type === "urls";
    const running = pages ? activeRescan(db, siteId) : activeScan(db, siteId);
    const waiting = pages ? queuedRescan(db, siteId) : queuedSiteScan(db, siteId);
    if (waiting) {
      // Rule 4: the wider scan wins; lists of pages combine.
      const type = RANK[input.type] > RANK[waiting.type] ? input.type : waiting.type;
      const before = type === "urls" ? (JSON.parse(waiting.urls) as string[]) : [];
      const merged = type === "urls" ? unique([...before, ...urls]) : [];
      // Every request reads and writes the whole list: without an end to it,
      // one account could keep the web app busy with nothing else.
      const { pages: most, kilobytes } = config.crawl.rescanList;
      if (merged.length > before.length && (merged.length > most || JSON.stringify(merged).length > kilobytes * 1024))
        throw new Error("The list of pages waiting to be scanned again is as long as it may be. Wait for that scan to start, or ask for a full scan.");
      const by = unique([...(JSON.parse(waiting.requested_by) as string[]), input.by]);
      // The most urgent trigger among those merged decides its place in line.
      const trigger = PRIORITY[input.trigger] < PRIORITY[waiting.trigger] ? input.trigger : waiting.trigger;
      db.prepare("update scan_requests set type = ?, urls = ?, requested_by = ?, trigger = ?, merged = merged + 1, updated_at = ? where id = ?").run(type, JSON.stringify(merged), JSON.stringify(by), trigger, at, waiting.id);
      return { request: db.prepare("select * from scan_requests where id = ?").get(waiting.id) as unknown as RequestRow, merged: true, waitingFor: running?.id ?? null };
    }
    const result = db
      .prepare("insert into scan_requests (site_id, type, urls, trigger, requested_by, state, created_at, updated_at) values (?, ?, ?, ?, ?, 'queued', ?, ?)")
      .run(siteId, input.type, JSON.stringify(urls), input.trigger, JSON.stringify([input.by]), at, at);
    return { request: db.prepare("select * from scan_requests where id = ?").get(Number(result.lastInsertRowid)) as unknown as RequestRow, merged: false, waitingFor: running?.id ?? null };
  });
}

/** Cancel a waiting request. False when it was no longer waiting. */
export function cancelRequest(db: Db, requestId: number): boolean {
  return db.prepare("update scan_requests set state = 'cancelled', updated_at = ? where id = ? and state = 'queued'").run(now(), requestId).changes > 0;
}

/**
 * Ask a running scan to stop. The worker stops at the next page; a scan no
 * worker holds (paused, stalled) is closed here. False when it had ended.
 */
export function cancelScan(db: Db, scanId: number): boolean {
  return transaction(db, () => {
    const scan = db.prepare("select state from scans where id = ?").get(scanId) as { state: string } | undefined;
    if (!scan || !(ACTIVE_STATES as readonly string[]).includes(scan.state)) return false;
    if (scan.state === "paused") db.prepare("update scans set state = 'cancelled', cancel_requested = 1, finished_at = ?, current_url = null where id = ?").run(now(), scanId);
    else db.prepare("update scans set cancel_requested = 1 where id = ?").run(scanId);
    return true;
  });
}

/**
 * The next request that may start: nothing of its kind is in progress for its
 * site (rules 1 and 2), and it is first by priority (a person before a
 * schedule), then by how long its site has gone without a scan starting (so
 * one busy site cannot hold the line), then by age. `busy` names sites to
 * pass over; `kind` asks for rescans alone, or for the others alone.
 */
export function nextRequest(db: Db, busy: number[] = [], kind?: "site" | "pages"): RequestRow | null {
  const rows = db
    .prepare(
      `select r.*, (select max(s.started_at) from scans s where s.site_id = r.site_id) as last_started
       from scan_requests r
       where r.state = 'queued' and not exists (select 1 from scans s where s.site_id = r.site_id and s.state in (${ACTIVE}) and (r.type <> 'urls' or s.type = 'urls'))`,
    )
    .all() as unknown as (RequestRow & { last_started: string | null })[];
  const free = rows.filter((r) => !busy.includes(r.site_id) && (kind === undefined || (r.type === "urls") === (kind === "pages")));
  free.sort((a, b) => PRIORITY[a.trigger] - PRIORITY[b.trigger] || (a.last_started ?? "").localeCompare(b.last_started ?? "") || a.id - b.id);
  return free[0] ?? null;
}

/** Record that a request became a scan. */
export function startRequest(db: Db, requestId: number, scanId: number): void {
  db.prepare("update scan_requests set state = 'started', scan_id = ?, updated_at = ? where id = ?").run(scanId, now(), requestId);
}

const queuedSiteScan = (db: Db, siteId: number) => (db.prepare("select * from scan_requests where site_id = ? and state = 'queued' and type <> 'urls'").get(siteId) as RequestRow | undefined) ?? null;

/** The list of pages waiting to be scanned again, if any. */
export const queuedRescan = (db: Db, siteId: number): RequestRow | null => (db.prepare("select * from scan_requests where site_id = ? and state = 'queued' and type = 'urls'").get(siteId) as RequestRow | undefined) ?? null;

/** What waits for this site: the full or incremental scan if there is one, else the rescan. */
export function queuedRequest(db: Db, siteId: number): RequestRow | null {
  return queuedSiteScan(db, siteId) ?? queuedRescan(db, siteId);
}

/** The site's scan in progress, if any: the full or incremental one before a rescan beside it. */
export function activeScan(db: Db, siteId: number): { id: number; state: string } | null {
  return (db.prepare(`select id, state from scans where site_id = ? and state in (${ACTIVE}) order by type = 'urls', id desc limit 1`).get(siteId) as { id: number; state: string } | undefined) ?? null;
}

/** The rescan in progress, if any. */
export function activeRescan(db: Db, siteId: number): { id: number; state: string; urls: string } | null {
  return (db.prepare(`select id, state, coalesce(urls, '[]') as urls from scans where site_id = ? and type = 'urls' and state in (${ACTIVE}) order by id desc limit 1`).get(siteId) as { id: number; state: string; urls: string } | undefined) ?? null;
}

export interface AlertRow {
  id: number;
  site_id: number | null;
  scan_id: number | null;
  kind: string;
  message: string;
  created_at: string;
  seen_at: string | null;
}

export function alert(db: Db, input: { siteId?: number | null; scanId?: number | null; kind: string; message: string }): void {
  db.prepare("insert into alerts (site_id, scan_id, kind, message, created_at) values (?, ?, ?, ?, ?)").run(input.siteId ?? null, input.scanId ?? null, input.kind, input.message, now());
}

/** Alerts newer than the one numbered `id`, oldest first: that they are there, and their kind. The worker writes this table and the web app reads it: a kind that is not a short word comes back empty, measured in bytes. */
export function alertsAfter(db: Db, id: number): { id: number; kind: string }[] {
  return db.prepare("select id, case when octet_length(kind) <= 40 then kind else '' end as kind from alerts where id > ? and id <= 9007199254740991 order by id limit 1000").all(id) as { id: number; kind: string }[];
}

export function newestAlert(db: Db): number {
  // SQLite numbers rows from 1 up. One past what JavaScript can hold was put there on purpose.
  const row = db.prepare("select coalesce(max(id), 0) > 9007199254740991 as beyond, min(coalesce(max(id), 0), 9007199254740991) as id from alerts").get() as { beyond: number; id: number };
  if (row.beyond) throw new Error("the list of alerts has a number out of range");
  return row.id;
}

export function alerts(db: Db, options: { unseenOnly?: boolean } = {}): AlertRow[] {
  return db.prepare(`select * from alerts ${options.unseenOnly ? "where seen_at is null" : ""} order by id desc limit 200`).all() as unknown as AlertRow[];
}

/** Scans with no finished page for `minutes` become `stalled`, once, with an alert (§6.4). */
export function markStalled(db: Db, minutes = 15, at: Date = new Date()): number[] {
  const cutoff = new Date(at.getTime() - minutes * 60_000).toISOString();
  const rows = db.prepare("select id, site_id, last_progress_at from scans where state in ('scanning', 'discovering', 'finalizing') and coalesce(last_progress_at, started_at) < ?").all(cutoff) as { id: number; site_id: number; last_progress_at: string | null }[];
  for (const row of rows) {
    db.prepare("update scans set state = 'stalled' where id = ?").run(row.id);
    alert(db, { siteId: row.site_id, scanId: row.id, kind: "stalled", message: `No page has finished for ${minutes} minutes.` });
  }
  return rows.map((r) => r.id);
}
