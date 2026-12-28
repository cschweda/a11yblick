import type { Db } from "./open.ts";
import { transaction } from "./open.ts";

// The crawl frontier of a scan (design §6.1): every address the scan knows
// about and what became of it. It lives in the database so that a worker
// that is killed loses only the pages it was on.

export type FrontierSource = "sitemap" | "base" | "link" | "list" | "known";

export interface FrontierRow {
  scan_id: number;
  url: string;
  depth: number | null;
  source: FrontierSource;
  lastmod: string | null;
  state: "pending" | "claimed" | "done" | "skipped";
  reason: string | null;
  /** times the scanner stopped while on it */
  lost: number;
}

/** Add an address. False when the scan already knew it. */
export function frontierAdd(db: Db, scanId: number, url: string, facts: { depth?: number | null; source: FrontierSource; lastmod?: string | null; skip?: string }): boolean {
  const result = db
    .prepare("insert into frontier (scan_id, url, depth, source, lastmod, state, reason) values (?, ?, ?, ?, ?, ?, ?) on conflict(scan_id, url) do nothing")
    .run(scanId, url, facts.depth ?? null, facts.source, facts.lastmod ?? null, facts.skip ? "skipped" : "pending", facts.skip ?? null);
  return result.changes > 0;
}

/**
 * Take the next address to visit, sitemap and list entries first, then by
 * depth.
 *
 * Two scans of one site can run at once: a full or incremental one, and a
 * later one of a few pages (design §6.3). Everything that asks for a page's
 * newest result takes the one of the latest scan, so for every page the
 * later scan must also be the one that read it last:
 *   - a page a later scan has read is left out of this one;
 *   - a page a later scan is about to read is left for now;
 *   - a page an earlier scan is on at this moment is left until it is done.
 * `onHeld` is called when nothing can be taken because of the
 * last two.
 */
export function frontierClaim(db: Db, scanId: number, onHeld?: () => void): FrontierRow | null {
  return transaction(db, () => {
    const others = db
      .prepare("select id, state from scans where site_id = (select site_id from scans where id = ?) and id <> ? and (state in ('discovering', 'scanning', 'finalizing', 'stalled') or (id > ? and state in ('completed', 'paused', 'queued')))")
      .all(scanId, scanId, scanId) as { id: number; state: string }[];
    const held: string[] = [];
    for (const other of others) {
      const over = other.state === "completed" || other.state === "paused" || other.state === "queued"; // not at work: it reads its own pages later, last
      if (over) {
        db.prepare(
          "update frontier set state = 'skipped', reason = ? where scan_id = ? and state = 'pending' and url in (select p.url from page_attempts a join pages p on p.id = a.page_id where a.scan_id = ?)",
        ).run(`read by scan ${other.id} while this one ran`, scanId, other.id);
      } else held.push(`select url from frontier where scan_id = ${other.id} and state ${other.id > scanId ? "<> 'skipped'" : "= 'claimed'"}`);
    }
    const free = held.map((query) => `and url not in (${query})`).join(" ");
    // A page the scanner stopped on is read last, and with nothing beside it in any scan: if it is
    // the one that stops it, it takes no other page down with it (sixth audit).
    const running = "from frontier f join scans s on s.id = f.scan_id and s.state in ('discovering', 'scanning', 'finalizing', 'stalled') where f.state = 'claimed'";
    if (db.prepare(`select 1 ${running} and f.lost > 0 limit 1`).get()) {
      onHeld?.();
      return null;
    }
    const row = db.prepare(`select * from frontier where scan_id = ? and state = 'pending' ${free} order by lost, (depth is not null), depth, url limit 1`).get(scanId) as FrontierRow | undefined;
    if (!row) {
      if (held.length && db.prepare("select 1 from frontier where scan_id = ? and state = 'pending' limit 1").get(scanId)) onHeld?.();
      return null;
    }
    if (row.lost > 0 && db.prepare(`select 1 ${running} limit 1`).get()) {
      onHeld?.();
      return null;
    }
    db.prepare("update frontier set state = 'claimed' where scan_id = ? and url = ?").run(scanId, row.url);
    return row;
  });
}

export function frontierDone(db: Db, scanId: number, url: string): void {
  db.prepare("update frontier set state = 'done' where scan_id = ? and url = ?").run(scanId, url);
}

export function frontierSkip(db: Db, scanId: number, url: string, reason: string): void {
  db.prepare("update frontier set state = 'skipped', reason = ? where scan_id = ? and url = ?").run(reason, scanId, url);
}

/** Give an address back (the scan of it did not finish). */
export function frontierRelease(db: Db, scanId: number, url: string): void {
  db.prepare("update frontier set state = 'pending' where scan_id = ? and url = ? and state = 'claimed'").run(scanId, url);
}

/** After a restart, or a pause: whatever was being visited is visited again. `lost`: the scanner stopped without a word, and one of these pages may be why. */
export function frontierReleaseAll(db: Db, scanId: number, lost = false): number {
  return Number(db.prepare(`update frontier set state = 'pending'${lost ? ", lost = lost + 1" : ""} where scan_id = ? and state = 'claimed'`).run(scanId).changes);
}

export interface FrontierCounts {
  pending: number;
  claimed: number;
  done: number;
  skipped: number;
  /** addresses to visit in all: everything not skipped */
  toVisit: number;
  bySource: Record<string, number>;
  skippedBy: Record<string, number>;
}

export function frontierCounts(db: Db, scanId: number): FrontierCounts {
  const out: FrontierCounts = { pending: 0, claimed: 0, done: 0, skipped: 0, toVisit: 0, bySource: {}, skippedBy: {} };
  for (const row of db.prepare("select state, source, reason, count(*) as n from frontier where scan_id = ? group by state, source, reason").all(scanId) as { state: FrontierRow["state"]; source: string; reason: string | null; n: number }[]) {
    out[row.state] += row.n;
    if (row.state === "skipped") out.skippedBy[row.reason ?? "skipped"] = (out.skippedBy[row.reason ?? "skipped"] ?? 0) + row.n;
    else {
      out.toVisit += row.n;
      out.bySource[row.source] = (out.bySource[row.source] ?? 0) + row.n;
    }
  }
  return out;
}

/** Keep the scan's "pages found" in step with its frontier. */
export function syncPagesFound(db: Db, scanId: number): number {
  const found = (db.prepare("select count(*) as n from frontier where scan_id = ? and state != 'skipped'").get(scanId) as { n: number }).n;
  // Skipped addresses (out of scope, disallowed, unchanged since the last
  // scan) are not pages this scan will visit, so they are not counted.
  db.prepare("update scans set pages_found = ? where id = ?").run(found, scanId);
  return found;
}

/**
 * Continue a paused scan (§5.2: paused because the site was blocking the
 * scanner). The blocked pages are tried again; nothing else is repeated.
 */
export function resumeScan(db: Db, scanId: number): boolean {
  return transaction(db, () => {
    const scan = db.prepare("select state, status_counts from scans where id = ?").get(scanId) as { state: string; status_counts: string } | undefined;
    if (!scan || scan.state !== "paused") return false;
    const blocked = db.prepare("select a.page_id, p.url from page_attempts a join pages p on p.id = a.page_id where a.scan_id = ? and a.status = 'blocked'").all(scanId) as { page_id: number; url: string }[];
    const counts = JSON.parse(scan.status_counts) as Record<string, number>;
    for (const row of blocked) {
      db.prepare("delete from page_attempts where scan_id = ? and page_id = ?").run(scanId, row.page_id);
      db.prepare("update frontier set state = 'pending' where scan_id = ? and url = ?").run(scanId, row.url);
    }
    delete counts.blocked;
    const at = new Date().toISOString();
    db.prepare("update scans set state = 'queued', pause_reason = null, waits_since = null, status_counts = ?, pages_done = pages_done - ?, last_progress_at = ? where id = ?").run(JSON.stringify(counts), blocked.length, at, scanId);
    return true;
  });
}

export function heartbeat(db: Db, info: Record<string, unknown> = {}): void {
  const at = new Date().toISOString();
  db.prepare("insert into worker_state (id, heartbeat_at, started_at, info) values (1, ?, ?, ?) on conflict(id) do update set heartbeat_at = excluded.heartbeat_at, info = case when excluded.info = '{}' then info else excluded.info end").run(at, at, JSON.stringify(info));
}

/** The worker is stopping, in good order: until one starts again, nothing is writing scans. */
export function workerStopped(db: Db): void {
  db.prepare("update worker_state set info = json_set(info, '$.stoppedAt', ?) where id = 1").run(new Date().toISOString());
}

/** Is a worker at work on this database? One that stopped in good order is not, however lately it was heard from. */
export function workerRunning(db: Db, withinSeconds: number, now: Date = new Date()): boolean {
  const row = db.prepare("select heartbeat_at, json_extract(case when json_valid(info) then info end, '$.stoppedAt') as stopped_at from worker_state where id = 1").get() as { heartbeat_at: string; stopped_at: string | null } | undefined;
  if (!row) return false;
  if (row.stopped_at && row.stopped_at >= row.heartbeat_at) return false;
  return now.getTime() - new Date(row.heartbeat_at).getTime() < withinSeconds * 1000;
}

export function workerStarted(db: Db, info: Record<string, unknown>): void {
  const at = new Date().toISOString();
  db.prepare("insert into worker_state (id, heartbeat_at, started_at, info) values (1, ?, ?, ?) on conflict(id) do update set heartbeat_at = excluded.heartbeat_at, started_at = excluded.started_at, info = excluded.info").run(at, at, JSON.stringify(info));
}
