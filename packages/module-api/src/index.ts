import config from "../../../a11yblick.config.ts";
import type { PageResult } from "@a11yblick/scan-core";

// The module contract (design §3: in v1, the contract and its harness only).
//
// A module looks at a page that the core scan has already finished and
// reports findings of its own: best practices, links, readability. Three
// things are guaranteed by the host, not asked of the module:
//
//   1. A module cannot change the score. It is handed a frozen copy of the
//      page result, after scoring, and what it returns is stored in tables
//      the score never reads.
//   2. A module cannot break a scan. If it throws, hangs or returns something
//      malformed, that is recorded against the module and the scan goes on.
//   3. A module gets no secrets and no browser.

export const MODULE_API_VERSION = 1;

export interface ModuleFinding {
  /** the module's own code for this kind of finding, e.g. "link.broken" */
  code: string;
  message: string;
  /** canonical path of the element, if the finding is about one */
  nodePath?: string | null;
  data?: Record<string, unknown>;
}

export interface ModuleContext {
  site: { id: number; name: string; baseUrl: string };
  /** the finished, scored page result; deeply frozen */
  page: Readonly<PageResult>;
  /** aborted when the module runs out of time */
  signal: AbortSignal;
}

export interface Module {
  id: string;
  version: string;
  /** the contract version the module was written for */
  api: number;
  run(context: ModuleContext): Promise<ModuleFinding[]> | ModuleFinding[];
}

export interface ModuleRun {
  moduleId: string;
  moduleVersion: string;
  status: "ok" | "error" | "timeout" | "invalid";
  error: string | null;
  durationMs: number;
  findings: ModuleFinding[];
}

export const MODULE_TIMEOUT_MS: number = config.modules.timeoutMs;
const MAX_FINDINGS: number = config.modules.maxFindings;
const ID = /^[a-z][a-z0-9-]{1,40}$/;

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/** Why `value` is not a list of findings, or null when it is one. */
export function invalidFindings(value: unknown): string | null {
  if (!Array.isArray(value)) return "run() must return an array of findings";
  if (value.length > MAX_FINDINGS) return `more than ${MAX_FINDINGS} findings for one page`;
  for (const [i, finding] of value.entries()) {
    if (!finding || typeof finding !== "object") return `finding ${i} is not an object`;
    const f = finding as Record<string, unknown>;
    if (typeof f.code !== "string" || f.code === "") return `finding ${i} has no code`;
    if (typeof f.message !== "string") return `finding ${i} has no message`;
    if (f.nodePath !== undefined && f.nodePath !== null && typeof f.nodePath !== "string") return `finding ${i}: nodePath must be a string`;
    if (f.data !== undefined && (typeof f.data !== "object" || f.data === null || Array.isArray(f.data))) return `finding ${i}: data must be an object`;
    for (const key of Object.keys(f)) {
      // A module has nothing to say about scoring, so it cannot try.
      if (/score|criteri|wcag|outcome/i.test(key)) return `finding ${i}: "${key}" is not part of a module finding`;
    }
  }
  return null;
}

/** Why `module` does not meet the contract, or null when it does. */
export function invalidModule(module: unknown): string | null {
  if (!module || typeof module !== "object") return "a module is an object";
  const m = module as Record<string, unknown>;
  if (typeof m.id !== "string" || !ID.test(m.id)) return "id must be lowercase letters, digits and hyphens";
  if (typeof m.version !== "string" || m.version === "") return "version is required";
  if (m.api !== MODULE_API_VERSION) return `api must be ${MODULE_API_VERSION}`;
  if (typeof m.run !== "function") return "run must be a function";
  return null;
}

/**
 * Run each module on one finished page. Never throws: whatever a module does,
 * the caller gets one ModuleRun per module and carries on.
 */
export async function runModules(modules: Module[], context: Omit<ModuleContext, "signal" | "page"> & { page: PageResult }, options: { timeoutMs?: number } = {}): Promise<ModuleRun[]> {
  const timeoutMs = options.timeoutMs ?? MODULE_TIMEOUT_MS;
  // A private, frozen copy: the module cannot reach the result that is stored.
  const page = deepFreeze(structuredClone(context.page));
  const runs: ModuleRun[] = [];
  for (const module of modules) {
    const started = performance.now();
    const base = { moduleId: String((module as Module | undefined)?.id ?? "unknown"), moduleVersion: String((module as Module | undefined)?.version ?? "") };
    const done = (status: ModuleRun["status"], error: string | null, findings: ModuleFinding[] = []) =>
      runs.push({ ...base, status, error, durationMs: Math.round(performance.now() - started), findings });
    const problem = invalidModule(module);
    if (problem) {
      done("invalid", problem);
      continue;
    }
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    try {
      const result = await Promise.race([
        (async () => module.run({ site: context.site, page, signal: controller.signal }))(),
        new Promise<"timeout">((resolve) => {
          timer = setTimeout(() => resolve("timeout"), timeoutMs);
        }),
      ]);
      if (result === "timeout") {
        controller.abort();
        done("timeout", `no answer within ${timeoutMs} ms`);
        continue;
      }
      const invalid = invalidFindings(result);
      if (invalid) done("invalid", invalid);
      else done("ok", null, (result as ModuleFinding[]).map((f) => ({ code: f.code, message: f.message, nodePath: f.nodePath ?? null, data: f.data ?? {} })));
    } catch (error) {
      done("error", error instanceof Error ? error.message : String(error));
    } finally {
      clearTimeout(timer);
    }
  }
  return runs;
}

export { dummyModule } from "./dummy.ts";
