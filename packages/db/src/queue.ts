import config from "../../../a11yblick.config.ts";
import type { Db } from "./open.ts";
import { transaction } from "./open.ts";
import { finishScan, leftNothing, startScan } from "./store.ts";
import { frontierReleaseAll } from "./frontier.ts";
import type { StartScan } from "./store.ts";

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
//   7. At most `crawl.scansAtOnce` scans run at once, of every kind together,
//      and any number wait. A request leaves the queue in two ways only: it
//      becomes a scan, or somebody cancels it (deleting its site does). It is
//      a row in the database, so a restart, a crash or an update loses none.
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
  /** it follows a rebuild, which was counted against its asker's limit when it was asked for */
  counted?: boolean;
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
  /** false when it added nothing: the same person had asked for the same already */
  news: boolean;
  /** the scan this request waits for, if any */
  waitingFor: number | null;
}

/** How many of the scans that wait this person has asked for, over all sites. */
export const scansWaitingFor = (db: Db, by: string): number => (db.prepare("select count(*) as n from scan_requests r where r.state = 'queued' and r.trigger = 'user' and exists (select 1 from json_each(r.requested_by) p where p.value = ?)").get(by) as { n: number }).n;

/** Scans that wait for a place, over all sites: requests, and scans resumed after a pause. */
export const scansWaiting = (db: Db): number => (db.prepare("select (select count(*) from scan_requests where state = 'queued') + (select count(*) from scans where state = 'queued') as n").get() as { n: number }).n;

/**
 * Sites with a scan that runs, is paused or waits: `sites`, or every site when
 * null. A file over all sites is not given out while there is one, as it would
 * mix results from before a scan with results from after it.
 */
export function sitesBetweenScans(db: Db, sites: readonly number[] | null): number {
  const rows = db.prepare(`select site_id as id from scans where state in (${ACTIVE}) union select site_id from scan_requests where state = 'queued'`).all() as { id: number }[];
  return rows.filter((r) => sites === null || sites.includes(r.id)).length;
}

/** Ask for a scan. Never drops one that waits. Throws when the person has as many waiting as one may have. */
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
      return { request: db.prepare("select * from scan_requests where id = ?").get(waiting.id) as unknown as RequestRow, merged: true, news: type !== waiting.type || merged.length > before.length || by.length > (JSON.parse(waiting.requested_by) as string[]).length, waitingFor: running?.id ?? null };
    }
    if (input.trigger === "user" && !input.counted) {
      const own = scansWaitingFor(db, input.by);
      if (own >= config.crawl.waitingPerPerson) throw new Error(`You already have ${own} scans waiting, which is the most one person may have. Come back when some of them have run, or cancel one.`);
    }
    const result = db
      .prepare("insert into scan_requests (site_id, type, urls, trigger, requested_by, state, created_at, updated_at) values (?, ?, ?, ?, ?, 'queued', ?, ?)")
      .run(siteId, input.type, JSON.stringify(urls), input.trigger, JSON.stringify([input.by]), at, at);
    return { request: db.prepare("select * from scan_requests where id = ?").get(Number(result.lastInsertRowid)) as unknown as RequestRow, merged: false, news: true, waitingFor: running?.id ?? null };
  });
}

/** Cancel a waiting request. False when it was no longer waiting. */
export function cancelRequest(db: Db, requestId: number): boolean {
  return db.prepare("update scan_requests set state = 'cancelled', updated_at = ? where id = ? and state = 'queued'").run(now(), requestId).changes > 0;
}

/**
 * Ask a running scan to stop. The worker stops at the next page; a scan no
 * worker holds (paused, or resumed and waiting for a place) is closed here. False when it had ended.
 */
export function cancelScan(db: Db, scanId: number): boolean {
  return transaction(db, () => {
    const scan = db.prepare("select state from scans where id = ?").get(scanId) as { state: string } | undefined;
    if (!scan || !(ACTIVE_STATES as readonly string[]).includes(scan.state)) return false;
    if (scan.state === "paused" || scan.state === "queued") db.prepare("update scans set state = 'cancelled', cancel_requested = 1, finished_at = ?, current_url = null where id = ?").run(now(), scanId), leftNothing(db, scanId);
    else db.prepare("update scans set cancel_requested = 1 where id = ?").run(scanId);
    return true;
  });
}

/** Scans at work: not one that is paused, nor one that was resumed and waits for a place. */
export const scansRunning = (db: Db): number => (db.prepare("select count(*) as n from scans where state in ('discovering', 'scanning', 'finalizing', 'stalled')").get() as { n: number }).n;

/** The most scans that run at once (rule 7). */
export const SCANS_AT_ONCE: number = config.crawl.scansAtOnce;

/** A site with a scan in progress, and whether that is a list of pages. */
export interface BusySite { siteId: number; pages: boolean }

/**
 * The next request that may start: nothing of its kind is in progress for its
 * site (rules 1 and 2). One that has waited `waitedLongHours` comes first,
 * the oldest of them before the rest. Then lists of pages, as somebody is
 * waiting to see a fix; then by priority (a person before a schedule), by how
 * long the site has gone without a scan starting (so one busy site cannot
 * hold the line), and by age. `busy` names scans the database already calls
 * over, but that still hold their place; `before` leaves out requests made
 * since then.
 */
export function nextRequest(db: Db, busy: BusySite[] = [], at: Date = new Date(), before = "9"): RequestRow | null {
  const first = requestLine(db, busy, at, before).free[0];
  return first ? (db.prepare("select * from scan_requests where id = ?").get(first.id) as unknown as RequestRow) : null;
}

type InLine = Pick<RequestRow, "id" | "site_id" | "type" | "trigger" | "created_at"> & { last_started: string | null; held: number };

/** The requests that wait, in the order of `nextRequest`: those that may start now, and those that must wait for their own site. */
function requestLine(db: Db, busy: BusySite[], at: Date, before: string): { free: InLine[]; kept: InLine[] } {
  // Without the lists of pages: each can be two megabytes, and this is asked every two seconds.
  const all = db
    .prepare("select r.id, r.site_id, r.type, r.trigger, r.created_at, (select max(s.started_at) from scans s where s.site_id = r.site_id) as last_started, (sites.held_until is not null and sites.held_until > ?) as held from scan_requests r join sites on sites.id = r.site_id where r.state = 'queued' and r.created_at < ?")
    .all(at.toISOString(), before) as unknown as InLine[];
  const rows = all.filter((r) => !r.held);
  const active = [...(db.prepare(`select site_id as siteId, type = 'urls' as pages from scans where state in (${ACTIVE})`).all() as { siteId: number; pages: number }[]).map((s) => ({ siteId: s.siteId, pages: s.pages === 1 })), ...busy];
  const long = new Date(at.getTime() - config.crawl.waitedLongHours * 3_600_000).toISOString();
  const waitedLong = (r: { created_at: string }) => r.created_at <= long;
  // A long wait that only the site's own rescans prolong: no further one of them starts before it.
  const heldUp = new Set(rows.filter((r) => r.type !== "urls" && waitedLong(r) && !active.some((s) => s.siteId === r.site_id && !s.pages)).map((r) => r.site_id));
  const free = rows.filter((r) => (r.type === "urls" ? !heldUp.has(r.site_id) && !active.some((s) => s.siteId === r.site_id && s.pages) : !active.some((s) => s.siteId === r.site_id)));
  const kept = all.filter((r) => !free.includes(r));
  const rank = (r: { created_at: string; type: ScanType }) => (waitedLong(r) ? 0 : r.type === "urls" ? 1 : 2);
  const order = (a: InLine, b: InLine) => rank(a) - rank(b) || (rank(a) === 0 ? a.created_at.localeCompare(b.created_at) : PRIORITY[a.trigger] - PRIORITY[b.trigger] || (a.last_started ?? "").localeCompare(b.last_started ?? "")) || a.id - b.id;
  return { free: free.sort(order), kept: kept.sort(order) };
}

/** A scan that waits for a place. */
export interface WaitingScan { siteId: number; type: ScanType }
/**
 * What waits, in the order it would start if nothing else were asked for,
 * for people to read: scans that were resumed, then the requests by the rule
 * of `nextRequest`, with a scan that gave its place up after those who waited
 * at that moment. Last, what cannot start yet, because its own site is being
 * scanned or rebuilt. The worker does not read this.
 */
export function waitingInOrder(db: Db, at: Date = new Date()): WaitingScan[] {
  const resting = db.prepare("select site_id as siteId, type, waits_since as since from scans where state = 'queued' order by waits_since, id").all() as unknown as (WaitingScan & { since: string | null })[];
  const { free, kept } = requestLine(db, [], at, "9");
  const line: WaitingScan[] = resting.filter((s) => s.since === null).map(({ siteId, type }) => ({ siteId, type }));
  let left = free;
  for (const { siteId, type, since } of resting) {
    if (since === null) continue;
    line.push(...left.filter((r) => r.created_at < since).map((r) => ({ siteId: r.site_id, type: r.type })), { siteId, type });
    left = left.filter((r) => r.created_at >= since);
  }
  return [...line, ...[...left, ...kept].map((r) => ({ siteId: r.site_id, type: r.type }))];
}

/**
 * Turn the next request into a scan, if there is room. All of it in one
 * transaction, from the count to the mark on the request: a request that is
 * cancelled, widened or given more pages a moment before is taken as it then
 * stands, a crash leaves it either waiting or started and never both, and
 * two callers cannot take the same place.
 */
export function startNext(db: Db, options: { versions: StartScan["versions"]; most?: number; busy?: BusySite[]; at?: Date; before?: string }): { scanId: number; request: RequestRow } | null {
  return transaction(db, () => {
    if (scansRunning(db) >= Math.min(options.most ?? SCANS_AT_ONCE, SCANS_AT_ONCE)) return null;
    const request = nextRequest(db, options.busy, options.at, options.before);
    if (!request) return null;
    const scanId = startScan(db, request.site_id, { type: request.type, trigger: request.trigger, versions: options.versions, pagesFound: 0, state: "discovering", requestId: request.id, requestedBy: JSON.parse(request.requested_by) as string[], ...(request.type === "urls" ? { urls: JSON.parse(request.urls) as string[] } : {}) });
    startRequest(db, request.id, scanId);
    return { scanId, request };
  });
}

/**
 * Hold a site's scans while it is rebuilt, until `until` at the latest. In
 * one transaction with the look whether one is under way, so that a scan and
 * a rebuild never start past each other: false when a scan is, or the site is
 * gone. What waits goes on waiting.
 */
export const holdSite = (db: Db, siteId: number, until: Date): boolean =>
  transaction(db, () => !activeScan(db, siteId) && db.prepare("update sites set held_until = ? where id = ? and deleting_at is null").run(until.toISOString(), siteId).changes > 0);
export const releaseSite = (db: Db, siteId: number): void => void db.prepare("update sites set held_until = null where id = ?").run(siteId);

/** A scan left without a worker, or that waits to go on. */
export interface RestingScan { id: number; siteId: number; type: ScanType; lost: number; waitsSince: string | null; suspect: boolean }
// Only what the scanner has read to the end is progress: not an address it merely listed and left out, which a site can invent without end, nor one it gave up on.
const DEALT = `(select count(*) from frontier f where f.scan_id = scans.id and f.lost < ${Math.floor(config.crawl.lostAtMost)} and (f.state = 'done' or (f.state = 'skipped' and f.reason = 'unchanged since its last scan')))`;

const SUSPECT = `(beside >= ${Math.floor(config.crawl.scanLostBeside)} or (lost >= 2 and ${DEALT} <= lost_at))`;

/** Scans that may go on and that no worker holds; those a crash points to are marked `suspect`. */
export const restingScans = (db: Db, held: number[] = []): RestingScan[] =>
  (db.prepare(`select id, site_id, type, lost, waits_since, ${SUSPECT} as suspect from scans where state in ('queued', 'discovering', 'scanning', 'finalizing', 'stalled') order by id`).all() as { id: number; site_id: number; type: ScanType; lost: number; waits_since: string | null; suspect: number }[])
    .filter((s) => !held.includes(s.id))
    .map((s) => ({ id: s.id, siteId: s.site_id, type: s.type, lost: s.lost, waitsSince: s.waits_since, suspect: s.suspect === 1 }));

/** Has the scanner gone down with this scan at work twice and nothing been read since, or several times beside another? Then it goes on alone. */
export const isSuspect = (db: Db, scanId: number): boolean => (db.prepare(`select ${SUSPECT} as suspect from scans where id = ?`).get(scanId) as { suspect: number } | undefined)?.suspect === 1;

/**
 * A worker starts, and is the only one: no scan is at work. What one was on
 * is given back, so that no scan waits for a page nobody is reading, and each
 * waits for a place. One that a crash left is counted, and ended when that
 * has happened too often in a row with nothing done in between: it would
 * bring the scanner down for ever, and every other scan with it.
 */
export function takeUpScans(db: Db): { id: number; pages: number; ended: string | null }[] {
  return transaction(db, () => {
    const alone = (db.prepare("select count(*) as n from scans where at_work = 1").get() as { n: number }).n === 1;
    const taken = (db.prepare(`select id, site_id, at_work, lost, crashes, beside, lost_at, request_id, pages_found, ${DEALT} as dealt, exists (select 1 from frontier f where f.scan_id = scans.id) as listed from scans where state in ('discovering', 'scanning', 'finalizing', 'stalled') order by id`).all() as { id: number; site_id: number; at_work: number; lost: number; crashes: number; beside: number; lost_at: number; request_id: number | null; pages_found: number; dealt: number; listed: number }[]).map((scan) => {
      const pages = frontierReleaseAll(db, scan.id, true);
      const crashes = scan.crashes + (alone ? scan.at_work : 0);
      const beside = scan.beside + (alone ? 0 : scan.at_work);
      const lost = !scan.at_work ? scan.lost : scan.dealt > scan.lost_at ? 1 : scan.lost + 1;
      db.prepare("update scans set state = 'queued', at_work = 0, lost = ?, crashes = ?, beside = ?, lost_at = ? where id = ?").run(lost, crashes, beside, scan.at_work ? scan.dealt : scan.lost_at, scan.id);
      const ended =
        crashes >= config.crawl.scanLostInAll && lost < config.crawl.scanLostAtMost
          ? `The scanner went down ${crashes} times while it was on this scan and no other. The scan was ended so that others can go on.`
          : lost >= config.crawl.scanLostAtMost
          ? `The scanner went down ${lost} times in a row while it was on this scan, and nothing was read in between. The scan was ended so that others can go on.`
          : scan.request_id === null && scan.pages_found > 0 && !scan.listed
            ? "The scan was run from the command line and was cut off. Which pages were left is not known, so it cannot go on."
            : null;
      if (ended) {
        finishScan(db, scan.id, "failed");
        alert(db, { siteId: scan.site_id, scanId: scan.id, kind: "scan-failed", message: ended });
      }
      return { id: scan.id, pages, ended };
    });
    // One that was over, or paused, when the scanner went down is not looked at above, and must not count as at work for good.
    db.exec("update scans set at_work = 0 where at_work <> 0");
    return taken;
  });
}

/** A worker has taken this scan, or let go of it in good order. */
export const holdScan = (db: Db, scanId: number, atWork: boolean): void => void db.prepare("update scans set at_work = ?, waits_since = case when ? then null else waits_since end where id = ?").run(Number(atWork), Number(atWork), scanId);
/** Does a scanner still hold a scan of this site? One that was just cancelled is held until its last page is let go. */
export const scannerAtWork = (db: Db, siteId: number): boolean => db.prepare("select 1 from scans where site_id = ? and at_work = 1 limit 1").get(siteId) !== undefined;
/** It has had its turn: it goes on after those who wait now. */
export const yieldScan = (db: Db, scanId: number, at: Date = new Date()): void => void db.prepare("update scans set state = 'queued', waits_since = ?, current_url = null where id = ? and state in ('discovering', 'scanning', 'stalled')").run(at.toISOString(), scanId);

/** Scans someone has cancelled and no worker holds are over: they need no place for that. */
export function endCancelled(db: Db, held: number[] = []): number[] {
  const ids = (db.prepare("select id from scans where state in ('queued', 'discovering', 'scanning', 'finalizing', 'stalled') and cancel_requested = 1").all() as { id: number }[]).map((s) => s.id).filter((id) => !held.includes(id));
  for (const id of ids) finishScan(db, id, "cancelled");
  return ids;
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
