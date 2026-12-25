// Trap pages (design §15.1): hand-built pages for a11yblick's own logic, each
// with a done-right twin and a designed truth file. This runner scans every
// page from a local server and checks the truths. `pnpm corpus:traps`.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { labelSet, loadRuleMap, scanPages, scoreSet } from "@a11yblick/scan-core";
import type { CriterionOutcome, Finding, PageResult, PageStatus, ReconciledOutcome } from "@a11yblick/scan-core";
import { writeResult } from "../lib/out.ts";
import { serve } from "../lib/server.ts";
import { outOfStep, shown, takePictures, writeShown } from "./shown.ts";
import type { Shown } from "./shown.ts";

interface FindingTruth {
  check: string;
  outcome: ReconciledOutcome;
  /** exactly this many matching findings */
  count?: number;
  /** at least this many */
  min?: number;
  label?: Finding["label"];
  nodePath?: string;
  kind?: Finding["kind"];
  scored?: boolean;
}

interface PageTruth {
  status: PageStatus;
  /** the exact set of failed WCAG 2.1 A/AA criteria */
  failedCriteria?: string[];
  criteria?: Record<string, CriterionOutcome>;
  score?: number;
  /** false: the page must have no score at all */
  scored?: boolean;
  findings?: FindingTruth[];
  /** no finding may match any of these */
  none?: { check: string; outcome: ReconciledOutcome }[];
  noFindings?: boolean;
  unresolvedTargets?: number;
  /** strings that must not appear anywhere in the stored result */
  neverStored?: string[];
}

interface Truth {
  id: string;
  tests: string;
  contentSelector?: string;
  /** per file in the trap's folder ("flawed" means flawed.html): a status to answer with, or a delay */
  serve?: Record<string, { status?: number; delayMs?: number }>;
  pages: Record<string, PageTruth>;
  sameFingerprint?: { check: string; pages: string[] }[];
  differentFingerprint?: { check: string; page: string }[];
  pooled?: string[];
}

export interface TrapOutcome {
  trap: string;
  tests: string;
  pages: Record<string, { status: PageStatus; score: number | null; totalMs: number; stable: boolean }>;
  failures: string[];
}

const PAGES_DIR = fileURLToPath(new URL("./pages/", import.meta.url));

function matches(finding: Finding, truth: FindingTruth): boolean {
  return (
    finding.check === truth.check &&
    finding.outcome === truth.outcome &&
    (truth.label === undefined || finding.label === truth.label) &&
    (truth.nodePath === undefined || finding.nodePath === truth.nodePath) &&
    (truth.kind === undefined || finding.kind === truth.kind) &&
    (truth.scored === undefined || finding.scored === truth.scored)
  );
}

function describe(truth: FindingTruth): string {
  const extra = [truth.label, truth.nodePath, truth.kind, truth.scored === undefined ? undefined : `scored=${truth.scored}`].filter(Boolean);
  return `${truth.check} ${truth.outcome}${extra.length ? ` [${extra.join(", ")}]` : ""}`;
}

function checkPage(name: string, page: PageResult, truth: PageTruth): string[] {
  const failures: string[] = [];
  const fail = (message: string) => failures.push(`${name}: ${message}`);

  if (page.status !== truth.status) {
    fail(`status is ${page.status}${page.statusReason ? ` (${page.statusReason})` : ""}, designed ${truth.status}`);
  }
  if (truth.scored === false && page.score !== null) fail(`has a score (${page.score.score}); it must never be scored`);
  if (truth.noFindings && page.findings.length > 0) fail(`has ${page.findings.length} findings; designed none`);
  if (truth.score !== undefined && page.score?.score !== truth.score) fail(`score is ${page.score?.score ?? "—"}, designed ${truth.score}`);

  if (truth.failedCriteria) {
    const failed = (page.score?.criteria ?? []).filter((c) => c.outcome === "failed").map((c) => c.criterion);
    if (failed.join() !== truth.failedCriteria.join()) {
      fail(`failed criteria are [${failed.join(", ")}], designed [${truth.failedCriteria.join(", ")}]`);
    }
  }
  for (const [criterion, outcome] of Object.entries(truth.criteria ?? {})) {
    const actual = page.score?.criteria.find((c) => c.criterion === criterion)?.outcome;
    if (actual !== outcome) fail(`${criterion} is ${actual ?? "absent"}, designed ${outcome}`);
  }
  for (const wanted of truth.findings ?? []) {
    const n = page.findings.filter((f) => matches(f, wanted)).length;
    if (wanted.count !== undefined && n !== wanted.count) fail(`${n} findings match ${describe(wanted)}, designed ${wanted.count}`);
    if (wanted.min !== undefined && n < wanted.min) fail(`${n} findings match ${describe(wanted)}, designed at least ${wanted.min}`);
  }
  for (const banned of truth.none ?? []) {
    const n = page.findings.filter((f) => f.check === banned.check && f.outcome === banned.outcome).length;
    if (n > 0) fail(`${n} findings are ${banned.check} ${banned.outcome}; designed none`);
  }
  if (truth.unresolvedTargets !== undefined && page.identity) {
    const unresolved = page.identity.targets - page.identity.resolved;
    if (unresolved !== truth.unresolvedTargets) fail(`${unresolved} engine targets unresolved, designed ${truth.unresolvedTargets}`);
  }
  if (truth.neverStored) {
    const stored = JSON.stringify(page);
    for (const secret of truth.neverStored) {
      if (stored.includes(secret)) fail(`the stored result contains "${secret}"`);
    }
  }
  return failures;
}

/** `only`: the traps whose names start with one of these, for work on them; the gate runs them all. */
export async function runTraps(pictures = false, only: string[] = []): Promise<{ outcomes: TrapOutcome[]; pages: PageResult[]; proof: Omit<Shown, "countedOn"> }> {
  const map = loadRuleMap();
  const dirs = readdirSync(PAGES_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).filter((name) => !only.length || only.some((o) => name.startsWith(o))).sort();
  const truths = dirs.map((dir) => ({ dir, truth: JSON.parse(readFileSync(`${PAGES_DIR}${dir}/truth.json`, "utf8")) as Truth }));

  const status: Record<string, number> = {};
  const delay: Record<string, number> = {};
  for (const { dir, truth } of truths) {
    for (const [page, how] of Object.entries(truth.serve ?? {})) {
      const path = `/${dir}/${page.includes(".") ? page : `${page}.html`}`;
      if (how.status) status[path] = how.status;
      if (how.delayMs) delay[path] = how.delayMs;
    }
  }
  const server = await serve({ mounts: { "/": PAGES_DIR }, status, delay, placeholderImages: true });
  const browser = await chromium.launch();
  const outcomes: TrapOutcome[] = [];
  const all: PageResult[] = [];
  const named: { trap: string; page: string; result: PageResult }[] = [];
  try {
    for (const { dir, truth } of truths) {
      const names = Object.keys(truth.pages);
      const urls = names.map((name) => `${server.origin}/${dir}/${name}.html`);
      const results = await scanPages(browser, urls, {
        confine: { hosts: [new URL(server.origin).host] }, // trap pages never reach the internet
        concurrency: 3,
        ...(truth.contentSelector ? { contentSelector: truth.contentSelector } : {}),
      });
      for (const page of results) labelSet([page], map);
      const byName = Object.fromEntries(names.map((name, i) => [name, results[i]!]));
      const failures: string[] = [];
      for (const name of names) failures.push(...checkPage(name, byName[name]!, truth.pages[name]!));

      // No flawed page may outscore its done-right twin.
      const twin = byName["twin"];
      if (!twin) failures.push("no twin page");
      for (const name of names) {
        const page = byName[name]!;
        if (name === "twin" || !twin || page.score?.score == null) continue;
        if (twin.score?.score == null) failures.push(`${name} is scored (${page.score.score}) and its twin is not`);
        else if (page.score.score > twin.score.score) failures.push(`${name} (${page.score.score}) outscores its twin (${twin.score.score})`);
      }

      for (const same of truth.sameFingerprint ?? []) {
        const prints = same.pages.map((name) =>
          byName[name]!.findings.filter((f) => f.check === same.check && f.outcome === "failed").map((f) => f.fingerprint).sort().join(),
        );
        if (prints.some((p) => p === "") || new Set(prints).size !== 1) {
          failures.push(`${same.check}: fingerprints differ across ${same.pages.join(", ")} (${prints.join(" | ")})`);
        }
      }
      for (const different of truth.differentFingerprint ?? []) {
        const prints = byName[different.page]!.findings.filter((f) => f.check === different.check && f.outcome === "failed").map((f) => f.fingerprint);
        if (prints.length < 2 || new Set(prints).size !== prints.length) {
          failures.push(`${different.check}: different defects on ${different.page} share a fingerprint (${prints.join(", ")})`);
        }
      }
      if (truth.pooled) {
        const set = scoreSet(truth.pooled.map((name) => byName[name]!), map);
        const scores = truth.pooled.map((name) => byName[name]!.score?.score ?? null);
        const numbers = scores.filter((s): s is number => s !== null);
        const mean = numbers.reduce((a, b) => a + b, 0) / (numbers.length || 1);
        if (set.score === null || numbers.length !== scores.length) failures.push("pooled: a page has no score");
        else if (!(set.score > Math.min(...numbers) && set.score < Math.max(...numbers))) {
          failures.push(`pooled score ${set.score} is not between the page scores ${numbers.join(" and ")}`);
        } else if (set.passed + set.failed !== truth.pooled.reduce((n, name) => n + byName[name]!.score!.passed + byName[name]!.score!.failed, 0)) {
          failures.push("pooled score does not pool every (page, criterion) pair");
        } else if (Math.abs(set.score - mean) < 0.05 && byName[truth.pooled[0]!]!.score!.passed + byName[truth.pooled[0]!]!.score!.failed !== byName[truth.pooled[1]!]!.score!.passed + byName[truth.pooled[1]!]!.score!.failed) {
          failures.push(`pooled score ${set.score} equals the mean of the page scores`);
        }
      }

      outcomes.push({
        trap: dir,
        tests: truth.tests,
        pages: Object.fromEntries(
          names.map((name) => [name, { status: byName[name]!.status, score: byName[name]!.score?.score ?? null, totalMs: byName[name]!.timing.totalMs, stable: byName[name]!.stable }]),
        ),
        failures,
      });
      for (const page of results) all.push(page);
      names.forEach((page, i) => named.push({ trap: dir, page, result: results[i]! }));
    }
    if (pictures) await takePictures(browser, server.origin, named);
  } finally {
    await browser.close();
    await server.close();
  }
  return { outcomes, pages: all, proof: shown(named, { alfa: map.engines.alfa, axe: map.engines.axe }) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const write = process.argv.includes("--write");
  const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  if (write && only.length) throw new Error("--write needs every trap: leave out the names");
  const { outcomes, pages, proof } = await runTraps(write, only);
  let failed = 0;
  for (const outcome of outcomes) {
    const ok = outcome.failures.length === 0;
    if (!ok) failed++;
    const scores = Object.entries(outcome.pages).map(([name, p]) => `${name} ${p.status === "scanned" ? (p.score ?? "—") : p.status}`).join(", ");
    console.log(`${ok ? "ok  " : "FAIL"} ${outcome.trap}  (${scores})`);
    for (const failure of outcome.failures) console.log(`       ${failure}`);
  }
  const file = writeResult("traps.json", { outcomes, pages: pages.map((p) => ({ url: p.url.replace(/^http:\/\/127\.0\.0\.1:\d+/, ""), status: p.status, score: p.score?.score ?? null, scoreDetail: p.score, unfinished: p.crossCheck === null || (p.imageText?.unread ?? 0) > 0 || (p.popUp?.behind ?? 0) > 0, identity: p.identity, timing: p.timing, rulesFired: p.rulesFired, findings: p.findings, engineComparison: p.engineComparison })) });
  console.log(`\n${outcomes.length - failed} of ${outcomes.length} traps hold their designed truth. Data: ${file}`);
  // The Proof page may show only what a run gives: a difference fails the gate.
  if (write && !failed) writeShown(proof);
  const stale = only.length ? null : outOfStep(proof);
  if (stale) console.log(stale);
  process.exit(failed || stale ? 1 : 0);
}
