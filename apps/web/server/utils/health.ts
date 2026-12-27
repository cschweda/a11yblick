import { statfsSync } from "node:fs";
import { dirname } from "node:path";
import config from "../../../../a11yblick.config.ts";
import { backupReport, copiesReport } from "./backups.ts";
import { core } from "./core.ts";
import { start } from "./start.ts";
import { judge } from "./verdict.ts";
import type { Level, Parts } from "./verdict.ts";

// How the instance is, worked out in one place: /health (for an uptime
// monitor), the public status and the header's dot all say what this says,
// so that no two of them can disagree. States only: never a size, a path, an
// error's words or anything about a site.

export interface Health { level: Level; degraded: string[]; at: string; version: string; parts: Parts; scanning: boolean }

function disk(): Parts["disk"] {
  const file = process.env.A11YBLICK_DB;
  if (!file) return "unknown";
  try {
    const fs = statfsSync(dirname(file));
    return Number(fs.bavail) / Number(fs.blocks) < config.instance.diskLowPercent / 100 ? "low" : "working";
  } catch {
    return "unknown";
  }
}

/** Asked apart from the databases: backups that cannot be read are no outage, and must not undo an update. */
function standing(ask: () => { state: string; last: unknown; failure: unknown } | null): Parts["backup"] | "off" {
  try {
    const report = ask();
    if (!report) return "off";
    if (report.last) return report.state === "late" ? "late" : "working";
    return report.failure ? "failing" : "none";
  } catch {
    return "unknown";
  }
}

export async function health(): Promise<Health> {
  const at = new Date();
  const parts: Parts = { web: "working", database: "down", worker: "down", backup: "none", offsite: "off", disk: disk() };
  let scanning = false;
  try {
    // Answering is not enough: an app whose start broke off runs without its backups and checkpoints.
    if (!start.done) throw new Error("not started");
    const { db, lib, accounts } = await core();
    const backup = standing(() => backupReport(lib));
    parts.backup = backup === "off" ? "none" : backup;
    parts.offsite = standing(() => copiesReport(lib));
    // A row of what a sign-in, the list of sites and a score read: that the file opens is not enough.
    accounts.prepare("select 1 from sessions limit 1").get();
    for (const table of ["sites", "page_results"]) db.prepare(`select 1 from ${table} limit 1`).get();
    const beat = db.prepare("select heartbeat_at from worker_state where id = 1").get() as { heartbeat_at: string } | undefined;
    if (beat && Math.abs(at.getTime() - new Date(beat.heartbeat_at).getTime()) < config.instance.workerSilentSeconds * 1000) parts.worker = "working";
    scanning = !!db.prepare("select 1 from scans where state in ('discovering', 'scanning', 'finalizing') limit 1").get();
    parts.database = "working";
  } catch {
    parts.database = "down";
  }
  return { ...judge(parts), at: at.toISOString(), version: config.instance.version, parts, scanning };
}
