import { statfsSync, statSync } from "node:fs";
import { dirname } from "node:path";
import config from "../../../../a11yblick.config.ts";
import { core } from "../utils/core";
import { sessionOf } from "../utils/http";

// The full status, for anyone signed in: the queue and the last day's scans,
// counted over the sites that account may see and no others, and, for an
// admin only, what each part of the server last reported (memory, versions,
// the disk, the ledger). No site is named.
export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const admin = session.user.role === "admin" || session.user.role === "superadmin";
  const at = new Date();
  const since = new Date(at.getTime() - 24 * 3600 * 1000).toISOString();
  const web = { state: "working" as const, startedAt: new Date(at.getTime() - process.uptime() * 1000).toISOString(), node: process.version, memoryMb: Math.round(process.memoryUsage().rss / 1048576) };
  const database: { state: "working" | "down"; scanDataBytes: number | null; diskFreeBytes: number | null; diskTotalBytes: number | null } = { state: "down", scanDataBytes: null, diskFreeBytes: null, diskTotalBytes: null };
  const worker: { state: "working" | "down"; heartbeatAt: string | null; startedAt: string | null; silentAfterSeconds: number } = { state: "down", heartbeatAt: null, startedAt: null, silentAfterSeconds: config.instance.workerSilentSeconds };
  let queue = { running: 0, queued: 0, paused: 0, stalled: 0 };
  let day = { completed: 0, failed: 0, cancelled: 0, pages: 0 };
  let last: { finishedAt: string | null; state: string } | null = null;
  let ledger: { entries: number; newestAt: string | null; checkpointAt: string | null; checkpointsBehind: number } = { entries: 0, newestAt: null, checkpointAt: null, checkpointsBehind: 0 };
  let sites = 0;
  try {
    const { db, lib, accounts, auth } = await core();
    // The sites this account may see: every live one for an admin.
    const may = auth.visibleSites(accounts, session.user);
    const ids = lib.liveSiteIds(db).filter((id: number) => may === null || may.includes(id));
    const mine = ids.length ? `site_id in (${ids.map(() => "?").join(", ")})` : "0";
    const n = (sql: string, ...args: (string | number)[]) => (db.prepare(sql).get(...args) as { n: number }).n;
    sites = ids.length;
    database.state = "working";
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
    queue = {
      running: n(`select count(*) as n from scans where ${mine} and state in ('discovering', 'scanning', 'finalizing')`, ...ids),
      queued: n(`select count(*) as n from scans where ${mine} and state = 'queued'`, ...ids),
      paused: n(`select count(*) as n from scans where ${mine} and state = 'paused'`, ...ids),
      stalled: n(`select count(*) as n from scans where ${mine} and state = 'stalled'`, ...ids),
    };
    day = {
      completed: n(`select count(*) as n from scans where ${mine} and state = 'completed' and finished_at >= ?`, ...ids, since),
      failed: n(`select count(*) as n from scans where ${mine} and state = 'failed' and finished_at >= ?`, ...ids, since),
      cancelled: n(`select count(*) as n from scans where ${mine} and state = 'cancelled' and finished_at >= ?`, ...ids, since),
      pages: n(`select coalesce(sum(pages_done), 0) as n from scans where ${mine} and finished_at >= ?`, ...ids, since),
    };
    const ended = db.prepare(`select finished_at, state from scans where ${mine} and finished_at is not null order by finished_at desc limit 1`).get(...ids) as { finished_at: string; state: string } | undefined;
    last = ended ? { finishedAt: ended.finished_at, state: ended.state } : null;
    const head = lib.ledgerHead(db);
    const marks = auth.ledgerCheckpoints(accounts);
    const mark = marks.at(-1);
    ledger = { entries: head?.seq ?? 0, newestAt: head?.at ?? null, checkpointAt: mark?.at ?? null, checkpointsBehind: head && mark ? Math.max(0, head.seq - mark.seq) : (head?.seq ?? 0) };
  } catch {
    database.state = "down";
  }
  const level = database.state !== "working" ? "down" : worker.state !== "working" || queue.stalled > 0 ? "degraded" : "ok";
  const shared = { level, at: at.toISOString(), admin, sites, queue, day, last };
  if (!admin) return shared;
  return { ...shared, version: process.env.A11YBLICK_VERSION ?? "development", web, database, worker, ledger };
});
