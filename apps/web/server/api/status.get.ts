import { statfsSync, statSync } from "node:fs";
import { dirname } from "node:path";
import config from "../../../../a11yblick.config.ts";
import { backupReport, copiesReport } from "../utils/backups";
import { core } from "../utils/core";
import { health } from "../utils/health";
import { sessionOf } from "../utils/http";
import { memoryReport } from "../utils/memory";

// The full status, for anyone signed in: the queue and the last day's scans,
// counted over the sites that account may see and no others, and, for an
// admin only, what each part of the server last reported (memory, versions,
// the disk, the ledger, the nightly backup), and the scans behind the counts, so that each
// figure opens onto what it counts. Only sites the account may see are named.
export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const admin = session.user.role === "admin" || session.user.role === "superadmin";
  const at = new Date();
  const since = new Date(at.getTime() - 24 * 3600 * 1000).toISOString();
  const web = { state: "working" as const, startedAt: new Date(at.getTime() - process.uptime() * 1000).toISOString(), node: process.version, memoryMb: Math.round(process.memoryUsage().rss / 1048576) };
  const database: { state: "working" | "down"; scanDataBytes: number | null; diskFreeBytes: number | null; diskTotalBytes: number | null } = { state: "down", scanDataBytes: null, diskFreeBytes: null, diskTotalBytes: null };
  const worker: { state: "working" | "down"; heartbeatAt: string | null; startedAt: string | null; silentAfterSeconds: number } = { state: "down", heartbeatAt: null, startedAt: null, silentAfterSeconds: config.instance.workerSilentSeconds };
  let queue = { running: 0, queued: 0, paused: 0, stalled: 0 };
  // Asked for and not started: these have no scan of their own yet.
  let waiting: { siteId: number; site: string; type: string; since: string }[] = [];
  // The scans that ended in the last day, by kind: every kind is listed, with zeros too, and the kinds add up to the totals.
  interface Ended { completed: number; failed: number; cancelled: number; pages: number }
  let day: Ended & { kinds: (Ended & { type: string })[] } = { completed: 0, failed: 0, cancelled: 0, pages: 0, kinds: [] };
  // The sites added and deleted in the last day, from the audit log: an admin's.
  interface SiteChange { name: string; baseUrl: string; at: string; siteId: number | null }
  const siteChanges: { added: SiteChange[]; deleted: SiteChange[] } = { added: [], deleted: [] };
  // How many scans the list below is of: it holds the newest, those not ended first.
  let scansTotal = 0;
  let last: { finishedAt: string | null; state: string } | null = null;
  let ledger: { entries: number; newestAt: string | null; checkpointAt: string | null; checkpointsBehind: number } = { entries: 0, newestAt: null, checkpointAt: null, checkpointsBehind: 0 };
  let backup: ReturnType<typeof backupReport> = null;
  let offsite: ReturnType<typeof copiesReport> = null;
  let sites = 0;
  let scans: { id: number; siteId: number; site: string; state: string; type: string; pagesRead: number; startedAt: string | null; finishedAt: string | null }[] = [];
  try {
    const { db, lib, accounts, auth } = await core();
    // The sites this account may see: every live one for an admin.
    const may = auth.visibleSites(accounts, session.user);
    const ids = lib.liveSiteIds(db).filter((id: number) => may === null || may.includes(id));
    const mine = ids.length ? `site_id in (${ids.map(() => "?").join(", ")})` : "0";
    const n = (sql: string, ...args: (string | number)[]) => (db.prepare(sql).get(...args) as { n: number }).n;
    sites = ids.length;
    database.state = "working";
    try {
      if (admin) [backup, offsite] = [backupReport(lib), copiesReport(lib)];
    } catch {
      backup = offsite = null; // the parts above it say that it cannot be read
    }
    const file = process.env.A11YBLICK_DB;
    if (file) {
      try {
        database.scanDataBytes = statSync(file).size;
        const fs = statfsSync(dirname(file));
        database.diskFreeBytes = Number(fs.bavail) * Number(fs.bsize);
        database.diskTotalBytes = Number(fs.blocks) * Number(fs.bsize);
      } catch {
        // The sizes are a courtesy; the state above is what counts.
      }
    }
    const beat = db.prepare("select heartbeat_at, started_at from worker_state where id = 1").get() as { heartbeat_at: string; started_at: string } | undefined;
    if (beat) {
      worker.heartbeatAt = beat.heartbeat_at;
      worker.startedAt = beat.started_at;
      if (at.getTime() - new Date(beat.heartbeat_at).getTime() < config.instance.workerSilentSeconds * 1000) worker.state = "working";
    }
    waiting = db
      .prepare(`select r.site_id as siteId, s.name as site, r.type, r.created_at as since from scan_requests r join sites s on s.id = r.site_id where ${mine.replace("site_id", "r.site_id")} and r.state = 'queued' order by r.created_at`)
      .all(...ids) as typeof waiting;
    queue = {
      running: n(`select count(*) as n from scans where ${mine} and state in ('discovering', 'scanning', 'finalizing')`, ...ids),
      queued: waiting.length + n(`select count(*) as n from scans where ${mine} and state = 'queued'`, ...ids),
      paused: n(`select count(*) as n from scans where ${mine} and state = 'paused'`, ...ids),
      stalled: n(`select count(*) as n from scans where ${mine} and state = 'stalled'`, ...ids),
    };
    const ended = db
      .prepare(`select type, state, count(*) as scans, coalesce(sum(json_extract(case when json_valid(status_counts) then status_counts end, '$.scanned')), 0) as pages from scans where ${mine} and state in ('completed', 'failed', 'cancelled') and finished_at >= ? group by type, state`)
      .all(...ids, since) as { type: string; state: string; scans: number; pages: number }[];
    const tally = (rows: typeof ended): Ended => {
      const of = (state: string) => rows.filter((r) => r.state === state).reduce((sum, r) => sum + r.scans, 0);
      return { completed: of("completed"), failed: of("failed"), cancelled: of("cancelled"), pages: rows.reduce((sum, r) => sum + r.pages, 0) };
    };
    day = { ...tally(ended), kinds: ["full", "incremental", "urls"].map((type) => ({ type, ...tally(ended.filter((r) => r.type === type)) })) };
    if (admin) {
      const rows = accounts.prepare("select at, action, target, detail from audit_log where action in ('site.added', 'site.deleted') and at >= ? order by id desc").all(since) as { at: string; action: string; target: string | null; detail: string }[];
      for (const row of rows) {
        const detail = lib.storedRecord(row.detail);
        const [name, baseUrl] = [detail?.name, detail?.baseUrl].map((x) => (typeof x === "string" ? x : "not readable in the audit log")) as [string, string];
        const id = Number(row.target?.replace("site:", ""));
        siteChanges[row.action === "site.added" ? "added" : "deleted"].push({ name, baseUrl, at: row.at, siteId: ids.includes(id) ? id : null });
      }
    }
    scans = (
      db
        .prepare(
          `select s.id, s.site_id, t.name, s.state, s.type, coalesce(json_extract(case when json_valid(s.status_counts) then s.status_counts end, '$.scanned'), 0) as pages_read, s.started_at, s.finished_at from scans s join sites t on t.id = s.site_id
           where ${mine.replace("site_id", "s.site_id")} and (s.state in ('queued', 'discovering', 'scanning', 'finalizing', 'paused', 'stalled') or s.finished_at >= ?)
           order by s.finished_at is not null, s.id desc limit ?`,
        )
        .all(...ids, since, config.instance.statusScansListed) as { id: number; site_id: number; name: string; state: string; type: string; pages_read: number; started_at: string | null; finished_at: string | null }[]
    ).map((s) => ({ id: s.id, siteId: s.site_id, site: s.name, state: s.state, type: s.type, pagesRead: s.pages_read, startedAt: s.started_at, finishedAt: s.finished_at }));
    scansTotal = n(`select count(*) as n from scans where ${mine} and (state in ('queued', 'discovering', 'scanning', 'finalizing', 'paused', 'stalled') or finished_at >= ?)`, ...ids, since);
    const newest = db.prepare(`select finished_at, state from scans where ${mine} and finished_at is not null order by finished_at desc limit 1`).get(...ids) as { finished_at: string; state: string } | undefined;
    last = newest ? { finishedAt: newest.finished_at, state: newest.state } : null;
    const head = lib.ledgerHead(db);
    const marks = auth.ledgerCheckpoints(accounts);
    const mark = marks.at(-1);
    ledger = { entries: head?.seq ?? 0, newestAt: head?.at ?? null, checkpointAt: mark?.at ?? null, checkpointsBehind: head && mark ? Math.max(0, head.seq - mark.seq) : (head?.seq ?? 0) };
  } catch {
    database.state = "down";
  }
  // The public verdict, and one thing more: a stalled scan waits for someone who can see it here.
  const whole = (await health()).level;
  const level = database.state !== "working" ? "down" : whole === "ok" && queue.stalled > 0 ? "degraded" : whole;
  const shared = { level, at: at.toISOString(), admin, sites, queue, day, last, waiting, scans, scansTotal };
  if (!admin) return shared;
  return { ...shared, version: config.instance.version, web, database, worker, ledger, memory: memoryReport(), backup, offsite, siteChanges };
});
