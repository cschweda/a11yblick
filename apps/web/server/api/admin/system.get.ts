import { readFileSync, statSync } from "node:fs";
import { core, workspace } from "../../utils/core";
import { adminOf } from "../../utils/http";
import { mailConfigured } from "../../utils/mail";

// What an admin needs to see about the instance: the worker, the alerts,
// the rules the map does not know (reported, never scored), the files.
export default defineEventHandler(async (event) => {
  adminOf(event);
  const { db, lib, accounts, auth } = await core();
  const worker = db.prepare("select heartbeat_at, started_at, info from worker_state where id = 1").get() as { heartbeat_at: string; started_at: string; info: string } | undefined;
  const size = (path: string | undefined) => {
    try {
      return path ? statSync(path).size : null;
    } catch {
      return null;
    }
  };
  let report: { autoNamedChecks?: unknown[]; conflicts?: unknown[]; criteriaDisagreements?: unknown[] } = {};
  try {
    const { RULE_MAP_DIR } = await workspace<{ RULE_MAP_DIR: string }>("@a11yblick/scan-core/light");
    report = JSON.parse(readFileSync(`${RULE_MAP_DIR}/rule-map.report.json`, "utf8")) as typeof report;
  } catch {
    report = {};
  }
  return {
    worker: worker ? { heartbeatAt: worker.heartbeat_at, startedAt: worker.started_at, info: lib.storedRecord(worker.info) } : null,
    alerts: lib.alerts(db).slice(0, 30),
    unmapped: lib.alerts(db).filter((a) => a.kind.includes("unmapped")).map((a) => a.message),
    autoNamed: report.autoNamedChecks ?? [],
    conflicts: report.conflicts ?? [],
    criteriaDisagreements: report.criteriaDisagreements ?? [],
    files: { scanData: size(process.env.A11YBLICK_DB), accounts: size(process.env.A11YBLICK_ACCOUNTS_DB) },
    ownFileServers: auth.ownFileServers(accounts),
    archiveServers: auth.archiveServers(accounts),
    timeZone: process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    node: process.version,
    emailed: mailConfigured(),
  };
});
