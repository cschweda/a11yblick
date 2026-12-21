import config from "../../../a11yblick.config.ts";
import type { Db } from "./open.ts";
import { transaction } from "./open.ts";

// Retention (design §9): the page-by-page record of old scans is dropped, so
// the database stops growing once a site has been scanned a few times.
//
// What is never dropped, whatever its age:
//   - each page's newest result and newest attempt from a completed scan:
//     the score is pooled from exactly those, and an incremental scan can
//     leave a page's result untouched for a long time;
//   - issues, occurrences and review items: stored once and updated, they
//     are the site's history and do not grow with the number of scans;
//   - the scans themselves and the score history: one small row each, and
//     the trend is drawn from them;
//   - the scan ledger (ledger.ts): every page result of every scan, in a
//     compact form, for `retention.ledgerYears`. It is the one thing that
//     keeps growing, and it is meant to.

/** Set in a11yblick.config.ts (`retention`). */
export const RETENTION = {
  keepScans: config.retention.keepScans as number,
  spotCheckDays: config.retention.spotCheckDays as number,
  seenAlertDays: config.retention.seenAlertDays as number,
};

export interface Pruned {
  scans: number;
  results: number;
  attempts: number;
  frontier: number;
}

/** Drop the page-by-page record of one site's scans older than its newest `keepScans` finished ones. */
export function pruneSite(db: Db, siteId: number, keepScans: number = RETENTION.keepScans): Pruned {
  const keep = Math.max(1, Math.floor(keepScans));
  return transaction(db, () => {
    const old = (db.prepare("select id from scans where site_id = ? and state in ('completed', 'failed', 'cancelled') order by id desc limit -1 offset ?").all(siteId, keep) as { id: number }[]).map((r) => r.id);
    const pruned: Pruned = { scans: 0, results: 0, attempts: 0, frontier: 0 };
    if (old.length === 0) return pruned;
    const newestOld = old[0]!;
    // Every finished scan up to `newestOld` is old: scans finish in the order they start, one per site at a time.
    const results = db
      .prepare(
        `delete from page_results where scan_id <= ? and scan_id in (select id from scans where site_id = ? and state in ('completed', 'failed', 'cancelled'))
           and id not in (
             select max(r.id) from page_results r join scans s on s.id = r.scan_id
              where s.site_id = ? and s.state = 'completed' group by r.page_id)`,
      )
      .run(newestOld, siteId, siteId);
    const attempts = db
      .prepare(
        `delete from page_attempts where scan_id <= ? and scan_id in (select id from scans where site_id = ? and state in ('completed', 'failed', 'cancelled'))
           and id not in (
             select max(a.id) from page_attempts a join scans s on s.id = a.scan_id
              where s.site_id = ? and s.state = 'completed' group by a.page_id)`,
      )
      .run(newestOld, siteId, siteId);
    // A finished scan's list of addresses is only needed while it can resume.
    const frontier = db.prepare("delete from frontier where scan_id <= ? and scan_id in (select id from scans where site_id = ? and state in ('completed', 'failed', 'cancelled'))").run(newestOld, siteId);
    db.prepare("update scans set pruned_at = coalesce(pruned_at, ?) where site_id = ? and id <= ? and state in ('completed', 'failed', 'cancelled')").run(new Date().toISOString(), siteId, newestOld);
    return { scans: old.length, results: Number(results.changes), attempts: Number(attempts.changes), frontier: Number(frontier.changes) };
  });
}

/** Small things that pile up whatever the sites do: finished spot checks, alerts someone has seen. */
export function pruneInstance(db: Db, now: Date = new Date()): { spotChecks: number; alerts: number } {
  const before = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const spotChecks = db.prepare("delete from spot_checks where state in ('done', 'failed') and finished_at < ?").run(before(RETENTION.spotCheckDays));
  const alerts = db.prepare("delete from alerts where seen_at is not null and seen_at < ?").run(before(RETENTION.seenAlertDays));
  return { spotChecks: Number(spotChecks.changes), alerts: Number(alerts.changes) };
}
