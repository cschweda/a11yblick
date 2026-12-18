import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import type { Browser } from "playwright";
import { labelSet } from "./content-code.ts";
import { engines, ruleKey } from "./engines/index.ts";
import { merge } from "./merge.ts";
import { normalize } from "./normalize.ts";
import type { Resolution } from "./normalize.ts";
import { QUIET_MS, SCAN_CORE_VERSION, STABILIZE_CAP_MS, agent, installAgent, render } from "./render.ts";
import { loadRuleMap, loadTrust } from "./rule-map.ts";
import type { RuleMap, TrustTable } from "./rule-map.ts";
import { FORMULA_VERSION, scorePage } from "./score.ts";
import { LIMITS, detectStatus, loadBlockMarkers } from "./status.ts";
import type { BlockMarkers, Limits } from "./status.ts";
import type {
  EngineId,
  EngineResult,
  EngineRun,
  IdentityStats,
  NormalizedResult,
  PageResult,
  RuleFired,
  Timing,
  Versions,
} from "./types.ts";

const require = createRequire(import.meta.url);
const PLAYWRIGHT_VERSION = (
  JSON.parse(readFileSync(require.resolve("playwright/package.json"), "utf8")) as { version: string }
).version;

export interface ScanOptions {
  /** replay a recorded page instead of the network */
  har?: string;
  /** record the page load while scanning it */
  recordHar?: string;
  /** CSS selector of the editorial content area (design §5.7) */
  contentSelector?: string;
  /** hosts a redirect may land on; default: the requested host */
  scopeHosts?: string[];
  limits?: Limits;
  ruleMap?: RuleMap;
  trust?: TrustTable;
  markers?: BlockMarkers;
}

interface PageInfo {
  title: string;
  elements: number;
  frames: string[];
  matched: string[];
  textLength: number;
  html: string;
  contentType: string;
}

interface Stabilized {
  stable: boolean;
  waitedMs: number;
  mutations: number;
}

interface Pass {
  runs: EngineRun[];
  mutated: number;
  resolutions: (Resolution | null)[];
  flat: EngineResult[];
  resolveMs: number;
}

/** First URL in a HAR: the page that was recorded. */
export function harPage(har: string): { url: string; startedAt: Date | null } {
  const log = (JSON.parse(readFileSync(har, "utf8")) as { log: { entries: { request: { url: string }; startedDateTime?: string }[] } }).log;
  const first = log.entries[0];
  if (!first) throw new Error(`${har}: the HAR has no entries`);
  const started = first.startedDateTime ? new Date(first.startedDateTime) : null;
  return { url: first.request.url, startedAt: started && !Number.isNaN(started.getTime()) ? started : null };
}

function emptyResult(url: string, versions: Versions): PageResult {
  return {
    url,
    finalUrl: null,
    status: "failed",
    statusReason: null,
    httpStatus: null,
    title: null,
    versions,
    timing: { loadMs: 0, stabilizeMs: 0, axeMs: 0, alfaMs: 0, resolveMs: 0, totalMs: 0 },
    attempts: 0,
    stable: false,
    elements: null,
    identity: null,
    rulesFired: [],
    unmappedRules: [],
    results: [],
    findings: [],
    pageLevelFindings: 0,
    score: null,
  };
}

function identityStats(flat: EngineResult[], resolutions: (Resolution | null)[]): IdentityStats {
  const byEngine: IdentityStats["byEngine"] = { alfa: { targets: 0, resolved: 0 }, axe: { targets: 0, resolved: 0 } };
  flat.forEach((result, i) => {
    if (!result.target) return;
    byEngine[result.engine].targets++;
    if (resolutions[i]?.path) byEngine[result.engine].resolved++;
  });
  const targets = byEngine.alfa.targets + byEngine.axe.targets;
  const resolved = byEngine.alfa.resolved + byEngine.axe.resolved;
  return { targets, resolved, rate: targets === 0 ? null : resolved / targets, byEngine };
}

function rulesFired(results: NormalizedResult[], map: RuleMap): RuleFired[] {
  const fired = new Map<string, RuleFired>();
  for (const r of results) {
    const key = ruleKey(r.engine, r.ruleId);
    let entry = fired.get(key);
    if (!entry) {
      const info = map.rules[key];
      entry = { engine: r.engine, ruleId: r.ruleId, check: r.check, mappedBy: info ? info.mappedBy : "unmapped", outcomes: {} };
      fired.set(key, entry);
    }
    entry.outcomes[r.outcome] = (entry.outcomes[r.outcome] ?? 0) + 1;
  }
  return [...fired.values()].sort((a, b) => ruleKey(a.engine, a.ruleId).localeCompare(ruleKey(b.engine, b.ruleId)));
}

/**
 * Scan one page (design §5): render, stabilize, decide the status, run both
 * engines on the same stabilized page, resolve their targets to canonical
 * paths, normalize, merge, reconcile, score.
 */
export async function scanPage(browser: Browser, url: string, options: ScanOptions = {}): Promise<PageResult> {
  const map = options.ruleMap ?? loadRuleMap();
  const trust = options.trust ?? loadTrust();
  const markers = options.markers ?? loadBlockMarkers();
  const limits = options.limits ?? LIMITS;
  const versions: Versions = {
    scanCore: SCAN_CORE_VERSION,
    formula: FORMULA_VERSION,
    ruleMap: map.version,
    trust: trust.version,
    axe: engines.find((e) => e.id === "axe")!.version,
    alfa: engines.find((e) => e.id === "alfa")!.version,
    playwright: PLAYWRIGHT_VERSION,
    chromium: browser.version(),
  };
  const result = emptyResult(url, versions);
  const timing: Timing = result.timing;
  const started = performance.now();

  const fixedTime = options.har ? (harPage(options.har).startedAt ?? undefined) : undefined;
  const rendered = await render(browser, url, {
    ...(options.har ? { har: options.har } : {}),
    ...(options.recordHar ? { recordHar: options.recordHar } : {}),
    ...(fixedTime ? { fixedTime } : {}),
    limits,
  });
  const { context, page, facts } = rendered;
  timing.loadMs = rendered.loadMs;

  try {
    result.httpStatus = facts.httpStatus ?? null;
    result.finalUrl = facts.finalUrl ?? null;
    if (options.scopeHosts) facts.scopeHosts = options.scopeHosts;

    let stabilized: Stabilized = { stable: false, waitedMs: 0, mutations: 0 };
    if (!facts.error) {
      // A non-HTML response (a PDF, an image) has no document to stabilize.
      const early = detectStatus(facts, markers, limits);
      if (early.status === "not-html" || early.status === "gone") {
        result.status = early.status;
        result.statusReason = early.reason;
        return result;
      }
      await installAgent(page);
      stabilized = await agent<Stabilized>(page, "stabilize", QUIET_MS, STABILIZE_CAP_MS);
      timing.stabilizeMs = stabilized.waitedMs;
      const selectors = markers.markers.filter((m) => m.where === "selector").map((m) => m.pattern);
      const info = await agent<PageInfo>(page, "pageInfo", selectors);
      facts.title = info.title;
      facts.html = info.html;
      facts.frames = info.frames;
      facts.matchedSelectors = info.matched;
      facts.textLength = info.textLength;
      facts.elements = info.elements;
      if (!facts.contentType) facts.contentType = info.contentType;
      facts.transferBytes = Math.max(facts.transferBytes ?? 0, 0);
      result.title = info.title;
      result.elements = info.elements;
    }

    const verdict = detectStatus(facts, markers, limits);
    result.status = verdict.status;
    result.statusReason = verdict.reason;
    if (verdict.status !== "scanned") return result;

    // Both engines on the same stabilized page, with mutations counted across
    // both. If the DOM moved, stabilize again and run both once more; if it
    // moves again, the page is unstable (design §5.3).
    let pass: Pass | null = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      result.attempts = attempt;
      if (attempt === 2) {
        stabilized = await agent<Stabilized>(page, "stabilize", QUIET_MS, STABILIZE_CAP_MS);
        timing.stabilizeMs += stabilized.waitedMs;
      }
      await agent<number>(page, "snapshot");
      await agent<void>(page, "startCounting");
      const runs: EngineRun[] = [];
      for (const engine of engines) runs.push(await engine.run(page));
      const mutated = await agent<number>(page, "mutations");

      const flat = runs.flatMap((run) => run.results);
      const resolveStarted = performance.now();
      const requests = flat
        .map((r, index) => ({ r, index }))
        .filter(({ r }) => r.target !== null)
        .map(({ r, index }) => ({ index, ref: r.target, detail: r.outcome !== "passed" }));
      const answers = await agent<Resolution[]>(
        page,
        "resolve",
        requests.map(({ ref, detail }) => ({ ref, detail })),
        options.contentSelector ?? "",
      );
      await agent<void>(page, "stopCounting");
      const resolutions: (Resolution | null)[] = flat.map(() => null);
      requests.forEach(({ index }, i) => (resolutions[index] = answers[i] ?? null));
      pass = { runs, mutated, resolutions, flat, resolveMs: Math.round(performance.now() - resolveStarted) };
      if (mutated === 0) break;
    }
    if (!pass) throw new Error("no engine pass ran");

    result.stable = pass.mutated === 0;
    if (!result.stable) {
      result.status = "unstable";
      result.statusReason = `the DOM changed while the engines ran (${pass.mutated} mutations on the second pass)`;
    }
    timing.resolveMs = pass.resolveMs;
    for (const run of pass.runs) {
      if (run.engine === "axe") timing.axeMs = run.durationMs;
      else timing.alfaMs = run.durationMs;
    }

    result.identity = identityStats(pass.flat, pass.resolutions);
    result.results = pass.flat.map((r, i) => normalize(r, pass!.resolutions[i] ?? null, map));
    result.rulesFired = rulesFired(result.results, map);
    result.unmappedRules = result.rulesFired.filter((r) => r.mappedBy === "unmapped").map((r) => ruleKey(r.engine, r.ruleId));
    const merged = merge(result.results, map, trust);
    result.findings = merged.findings;
    result.pageLevelFindings = merged.pageLevel;
    // An unstable page keeps its results, marked; it is never scored (§5.2).
    result.score = result.status === "scanned" ? scorePage(result.findings, map) : null;
    labelSet([result], map);
    return result;
  } catch (error) {
    result.status = "failed";
    result.statusReason = `scan error: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`;
    result.score = null;
    return result;
  } finally {
    timing.totalMs = Math.round(performance.now() - started);
    await context.close().catch(() => {});
  }
}

export interface ScanManyOptions extends ScanOptions {
  concurrency?: number;
  /** per-URL HAR files, when replaying */
  hars?: Record<string, string>;
  onPage?: (result: PageResult) => void;
}

/** Scan several pages with bounded concurrency. Results keep the input order. */
export async function scanPages(browser: Browser, urls: string[], options: ScanManyOptions = {}): Promise<PageResult[]> {
  const { concurrency = 3, hars, onPage, ...scan } = options;
  const results: PageResult[] = new Array(urls.length);
  let next = 0;
  const worker = async () => {
    while (next < urls.length) {
      const index = next++;
      const url = urls[index]!;
      const har = hars?.[url];
      const result = await scanPage(browser, url, har ? { ...scan, har } : scan);
      results[index] = result;
      onPage?.(result);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, urls.length)) }, worker));
  return results;
}

/** The parts of a result that must be identical run to run (no timings). */
export function stableView(result: PageResult): unknown {
  const { timing: _timing, ...rest } = result;
  return rest;
}

export type { EngineId };
