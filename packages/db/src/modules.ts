import { transaction } from "./open.ts";
import type { Db } from "./open.ts";

// What modules report (design §3: contract and harness only in v1). These
// tables are never read by anything that computes a score.

export interface ModuleRunInput {
  moduleId: string;
  moduleVersion: string;
  status: "ok" | "error" | "timeout" | "invalid";
  error: string | null;
  durationMs: number;
  findings: { code: string; message: string; nodePath?: string | null; data?: Record<string, unknown> }[];
}

/** Store one module's run on one page of a scan, replacing an earlier run. */
export function storeModuleRun(db: Db, scanId: number, pageId: number, run: ModuleRunInput): number {
  return transaction(db, () => {
    db.prepare("delete from module_runs where scan_id = ? and page_id = ? and module_id = ?").run(scanId, pageId, run.moduleId);
    const result = db
      .prepare("insert into module_runs (scan_id, page_id, module_id, module_version, status, error, duration_ms) values (?, ?, ?, ?, ?, ?, ?)")
      .run(scanId, pageId, run.moduleId, run.moduleVersion, run.status, run.error, Math.round(run.durationMs));
    const runId = Number(result.lastInsertRowid);
    const insert = db.prepare("insert into module_findings (run_id, code, message, node_path, data) values (?, ?, ?, ?, ?)");
    for (const finding of run.findings) insert.run(runId, finding.code, finding.message, finding.nodePath ?? null, JSON.stringify(finding.data ?? {}));
    return runId;
  });
}
