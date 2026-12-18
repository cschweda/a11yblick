import type { Db } from "./open.ts";
import { ACTIVE_STATES, queuedRequest } from "./queue.ts";
import { nextScheduled } from "./schedule.ts";
import type { NextScheduled } from "./schedule.ts";

// What a site's status card shows (design §6.4): when it was last scanned,
// when it will be scanned next, and, while a scan is in progress, how far it
// is and how long it has left. All of it is read from the database, so it
// survives a restart of anything.

export interface ScanProgress {
  scanId: number;
  type: string;
  trigger: string;
  state: string;
  startedAt: string;
  pagesFound: number;
  pagesDone: number;
  /** counts by page status (§5.2) */
  byStatus: Record<string, number>;
  currentUrl: string | null;
  /** from this scan once it has a rate; otherwise from the last full scan */
  pagesPerHour: number | null;
  rateFrom: "this-scan" | "last-full-scan" | null;
  estimatedFinish: string | null;
  secondsLeft: number | null;
  pauseReason: string | null;
  lastProgressAt: string | null;
}

export interface SiteStatus {
  siteId: number;
  /** the last scan that completed */
  lastScan: { scanId: number; type: string; finishedAt: string; pages: number } | null;
  /** the last scan that ended any other way, if it is more recent */
  lastProblem: { scanId: number; state: string; finishedAt: string | null } | null;
  nextScheduled: NextScheduled | null;
  current: ScanProgress | null;
  /** what is next in line */
  queued: { requestId: number; type: string; trigger: string; requestedBy: string[]; merged: number; since: string } | null;
}

interface ScanStatusRow {
  id: number;
  type: string;
  trigger: string;
  state: string;
  started_at: string;
  scanning_started_at: string | null;
  finished_at: string | null;
  pages_found: number;
  pages_done: number;
  status_counts: string;
  current_url: string | null;
  pause_reason: string | null;
  last_progress_at: string | null;
}

/** Pages an hour, measured over scanning time (discovery is not counted). */
function rate(row: ScanStatusRow, until: Date): number | null {
  const from = new Date(row.scanning_started_at ?? row.started_at).getTime();
  const hours = (until.getTime() - from) / 3_600_000;
  // A rate from a handful of pages or a few seconds swings too much to show.
  if (row.pages_done < 3 || hours <= 0.002) return null;
  return row.pages_done / hours;
}

export function siteStatus(db: Db, siteId: number, at: Date = new Date()): SiteStatus {
  const active = ACTIVE_STATES.map((s) => `'${s}'`).join(", ");
  const last = db.prepare("select * from scans where site_id = ? and state = 'completed' order by id desc limit 1").get(siteId) as ScanStatusRow | undefined;
  const problem = db.prepare("select * from scans where site_id = ? and state in ('failed', 'cancelled') order by id desc limit 1").get(siteId) as ScanStatusRow | undefined;
  const running = db.prepare(`select * from scans where site_id = ? and state in (${active}) order by id desc limit 1`).get(siteId) as ScanStatusRow | undefined;
  const waiting = queuedRequest(db, siteId);

  let current: ScanProgress | null = null;
  if (running) {
    let pagesPerHour = running.state === "scanning" || running.state === "stalled" || running.state === "paused" ? rate(running, new Date(running.state === "scanning" ? at : (running.last_progress_at ?? at))) : null;
    let rateFrom: ScanProgress["rateFrom"] = pagesPerHour === null ? null : "this-scan";
    if (pagesPerHour === null) {
      const full = db.prepare("select * from scans where site_id = ? and state = 'completed' and type = 'full' and pages_done > 0 order by id desc limit 1").get(siteId) as ScanStatusRow | undefined;
      if (full?.finished_at) {
        const hours = (new Date(full.finished_at).getTime() - new Date(full.scanning_started_at ?? full.started_at).getTime()) / 3_600_000;
        if (hours > 0) {
          pagesPerHour = full.pages_done / hours;
          rateFrom = "last-full-scan";
        }
      }
    }
    const left = Math.max(0, running.pages_found - running.pages_done);
    // No estimate while the list of pages is still being found, or while the
    // scan is not moving.
    const moving = running.state === "scanning";
    const secondsLeft = moving && pagesPerHour ? Math.round((left / pagesPerHour) * 3600) : null;
    current = {
      scanId: running.id,
      type: running.type,
      trigger: running.trigger,
      state: running.state,
      startedAt: running.started_at,
      pagesFound: running.pages_found,
      pagesDone: running.pages_done,
      byStatus: JSON.parse(running.status_counts) as Record<string, number>,
      currentUrl: running.current_url,
      pagesPerHour: pagesPerHour === null ? null : Math.round(pagesPerHour),
      rateFrom,
      estimatedFinish: secondsLeft === null ? null : new Date(at.getTime() + secondsLeft * 1000).toISOString(),
      secondsLeft,
      pauseReason: running.pause_reason,
      lastProgressAt: running.last_progress_at,
    };
  }

  return {
    siteId,
    lastScan: last?.finished_at ? { scanId: last.id, type: last.type, finishedAt: last.finished_at, pages: last.pages_done } : null,
    lastProblem: problem && (!last || problem.id > last.id) ? { scanId: problem.id, state: problem.state, finishedAt: problem.finished_at } : null,
    nextScheduled: nextScheduled(db, siteId),
    current,
    queued: waiting ? { requestId: waiting.id, type: waiting.type, trigger: waiting.trigger, requestedBy: JSON.parse(waiting.requested_by) as string[], merged: waiting.merged, since: waiting.created_at } : null,
  };
}
