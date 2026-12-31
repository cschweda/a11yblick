import { stored, storedCounts, storedTexts } from "./stored.ts";
import config from "../../../a11yblick.config.ts";
import type { Db } from "./open.ts";
import { ACTIVE_STATES, queuedRequest, queuedRescan } from "./queue.ts";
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
  /** while the scan prepares: what it is doing (reading robots.txt, a sitemap, setting duplicates aside) */
  step: string | null;
  /** pages this scan tried and could not read, as they happen: how many, and the newest of them */
  notRead: { total: number; latest: { pageId: number; url: string; status: string; reason: string | null; httpStatus: number | null; at: string }[] };
  /** from this scan once it has a rate; otherwise from the last full scan */
  pagesPerHour: number | null;
  rateFrom: "this-scan" | "last-full-scan" | null;
  estimatedFinish: string | null;
  secondsLeft: number | null;
  pauseReason: string | null;
  lastProgressAt: string | null;
}

const NOT_READ = "a.scan_id = ? and a.status in ('failed', 'blocked', 'unstable')";
function notReadSoFar(db: Db, scanId: number): ScanProgress["notRead"] {
  const total = (db.prepare(`select count(*) as n from page_attempts a where ${NOT_READ}`).get(scanId) as { n: number }).n;
  if (total === 0) return { total, latest: [] };
  const latest = db
    .prepare(`select a.page_id, p.url, a.status, a.reason, a.http_status, a.created_at from page_attempts a join pages p on p.id = a.page_id where ${NOT_READ} order by a.id desc limit ?`)
    .all(scanId, config.crawl.notReadShownLive) as { page_id: number; url: string; status: string; reason: string | null; http_status: number | null; created_at: string }[];
  return { total, latest: latest.map((r) => ({ pageId: r.page_id, url: r.url, status: r.status, reason: r.reason, httpStatus: r.http_status, at: r.created_at })) };
}

export interface SiteStatus {
  siteId: number;
  /** the last scan that completed */
  lastScan: { scanId: number; type: string; finishedAt: string; pages: number; byStatus: Record<string, number>; /** addresses the site’s robots.txt kept this scan out of */ robotsOut: number } | null;
  /** the last scan of every page that completed, when the last scan was another kind */
  lastFull: SiteStatus["lastScan"];
  /** the last scan that ended any other way, if it is more recent */
  lastProblem: { scanId: number; state: string; finishedAt: string | null } | null;
  nextScheduled: NextScheduled | null;
  current: ScanProgress | null;
  /** the scan of chosen pages that is under way as well, beside `current` */
  beside: Pick<ScanProgress, "scanId" | "type" | "state" | "startedAt" | "pagesFound" | "pagesDone" | "secondsLeft"> | null;
  /** what is next in line */
  queued: { requestId: number; type: string; trigger: string; requestedBy: string[]; merged: number; since: string } | null;
  /** the list of pages that waits as well, when a scan of the site waits before it */
  queuedPages: { requestId: number; requestedBy: string[]; pages: number } | null;
  /** a rebuild under way before its scan (design §17.3); added by the web app, which alone keeps it */
  rebuild?: { waiting: boolean; askedAt: string; startedAt: string; seen: boolean; scan: "full" | "incremental" } | null;
}

interface ScanStatusRow {
  robots_out: number;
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
  step: string | null;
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

const ended = (scan: ScanStatusRow | undefined): SiteStatus["lastScan"] =>
  scan?.finished_at ? { scanId: scan.id, type: scan.type, finishedAt: scan.finished_at, pages: scan.pages_done, byStatus: storedCounts(scan.status_counts), robotsOut: scan.robots_out } : null;

export function siteStatus(db: Db, siteId: number, at: Date = new Date()): SiteStatus {
  const active = ACTIVE_STATES.map((s) => `'${s}'`).join(", ");
  const last = db.prepare("select * from scans where site_id = ? and state = 'completed' order by finished_at desc, id desc limit 1").get(siteId) as ScanStatusRow | undefined;
  const full = db.prepare("select * from scans where site_id = ? and state = 'completed' and type = 'full' and pages_done > 0 order by finished_at desc, id desc limit 1").get(siteId) as ScanStatusRow | undefined;
  const problem = db.prepare("select * from scans where site_id = ? and state in ('failed', 'cancelled') order by finished_at desc, id desc limit 1").get(siteId) as ScanStatusRow | undefined;
  const running = db.prepare(`select * from scans where site_id = ? and state in (${active}) order by type = 'urls', id desc limit 1`).get(siteId) as ScanStatusRow | undefined;
  const pages = running && running.type !== "urls" ? (db.prepare(`select * from scans where site_id = ? and type = 'urls' and state in (${active}) order by id desc limit 1`).get(siteId) as ScanStatusRow | undefined) : undefined;
  const waiting = queuedRequest(db, siteId);
  const lists = waiting && waiting.type !== "urls" ? queuedRescan(db, siteId) : null;

  let current: ScanProgress | null = null;
  if (running) {
    let pagesPerHour = running.state === "scanning" || running.state === "stalled" || running.state === "paused" ? rate(running, new Date(running.state === "scanning" ? at : (running.last_progress_at ?? at))) : null;
    let rateFrom: ScanProgress["rateFrom"] = pagesPerHour === null ? null : "this-scan";
    if (pagesPerHour === null) {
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
      byStatus: storedCounts(running.status_counts),
      currentUrl: running.current_url,
      step: running.step,
      notRead: notReadSoFar(db, running.id),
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
    lastScan: ended(last),
    lastFull: full?.id === last?.id ? null : ended(full),
    lastProblem: problem && (!last || (problem.finished_at ?? "") > (last.finished_at ?? "")) ? { scanId: problem.id, state: problem.state, finishedAt: problem.finished_at } : null,
    nextScheduled: nextScheduled(db, siteId),
    current,
    beside: pages ? { scanId: pages.id, type: pages.type, state: pages.state, startedAt: pages.started_at, pagesFound: pages.pages_found, pagesDone: pages.pages_done, secondsLeft: null } : null,
    queued: waiting ? { requestId: waiting.id, type: waiting.type, trigger: waiting.trigger, requestedBy: storedTexts(stored(waiting.requested_by)), merged: waiting.merged, since: waiting.created_at } : null,
    queuedPages: lists ? { requestId: lists.id, requestedBy: storedTexts(stored(lists.requested_by)), pages: storedTexts(stored(lists.urls)).length } : null,
  };
}
