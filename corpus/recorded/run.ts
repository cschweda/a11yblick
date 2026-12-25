// Recorded real pages (design §15.1): every page is scanned from its HAR,
// never live, five times (three at once), so the results are repeatable and
// determinism can be checked. `pnpm corpus:recorded`.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { harPage, labelSet, loadRuleMap, scanPage, scoreSet, stableView } from "@a11yblick/scan-core";
import type { EngineId, Finding, PageResult } from "@a11yblick/scan-core";
import { writeResult } from "../lib/out.ts";
import { recordedSet } from "./lib.ts";
import type { RecordedPage, VerdictFile } from "./lib.ts";

const RUNS = 5;
const AT_ONCE = 3;

export type Split = "both" | "alfa-only" | "axe-only" | "disagreement";

/** How the two engines stood on one failing finding. */
export function splitOf(finding: Finding): Split {
  const { alfa, axe } = finding.engines;
  if (alfa === "failed" && axe === "failed") return "both";
  const other = alfa === "failed" ? axe : alfa;
  // The other engine looked at the same element under the same check and did
  // not fail it: that is a disagreement, not just a finding one engine adds.
  if (other === "passed" || other === "cantTell") return "disagreement";
  return alfa === "failed" ? "alfa-only" : "axe-only";
}

export interface RecordedPageReport {
  id: string;
  url: string;
  template: string | null;
  status: PageResult["status"];
  statusReason: string | null;
  score: number | null;
  elements: number | null;
  network: PageResult["network"];
  identity: PageResult["identity"];
  pageLevelFindings: number;
  timing: { alfaMs: number; axeMs: number; crossMs: number; totalMs: number };
  determinism: { identical: boolean; runs: number; differences: string[] };
  criteria: { criterion: string; outcome: string; both: number; alfaOnly: number; axeOnly: number; disagreement: number; needsReview: number }[];
  rulesFired: PageResult["rulesFired"];
  unmappedRules: string[];
  failures: { check: string; nodePath: string | null; criteria: string[]; scored: boolean; split: Split; label: string; rules: string[]; fingerprint: string | null; kind: string | null; snippet: string | null }[];
  review: { check: string; nodePath: string | null; label: string; rules: string[] }[];
  verdicts: { filled: number; agree: number; differ: { criterion: string; expected: string; actual: string }[] };
  engineComparison: PageResult["engineComparison"];
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

function findingKey(f: Finding): string {
  return `${f.check} @ ${f.nodePath ?? "(page)"} = ${f.outcome}/${f.label} [${f.rules.map((r) => `${r.engine}:${r.ruleId}:${r.outcome}`).join(",")}]`;
}

/** What differs between two runs of the same page, in words. */
function differences(a: PageResult, b: PageResult, run: number): string[] {
  const out: string[] = [];
  if (a.status !== b.status) out.push(`run ${run}: status ${b.status} instead of ${a.status}`);
  if ((a.score?.score ?? null) !== (b.score?.score ?? null)) out.push(`run ${run}: score ${b.score?.score ?? "—"} instead of ${a.score?.score ?? "—"}`);
  if (a.attempts !== b.attempts) out.push(`run ${run}: engines ran ${b.attempts} time(s) instead of ${a.attempts}`);
  const first = new Set(a.findings.map(findingKey));
  const other = new Set(b.findings.map(findingKey));
  for (const key of other) if (!first.has(key)) out.push(`run ${run}: extra finding ${key}`);
  for (const key of first) if (!other.has(key)) out.push(`run ${run}: missing finding ${key}`);
  if (out.length === 0) {
    // Which part of the result it is, so that a difference seen once on CI can be traced.
    const [one, two] = [stableView(a), stableView(b)] as Record<string, unknown>[];
    const parts = [...new Set([...Object.keys(one!), ...Object.keys(two!)])].filter((k) => JSON.stringify(one![k]) !== JSON.stringify(two![k]));
    const said = (value: unknown) => (value === null || value === undefined ? " (missing from one)" : "");
    out.push(`run ${run}: differs in detail only: ${parts.map((k) => `${k}${said(one![k]) || said(two![k])}`).join(", ") || "the order of its parts"}`);
  }
  return out.slice(0, 12);
}

async function scanFive(browser: Browser, url: string, har: string): Promise<PageResult[]> {
  // Three at once, then two more, as the determinism gate asks (design §15.2).
  const first = await Promise.all(Array.from({ length: AT_ONCE }, () => scanPage(browser, url, { har })));
  const rest: PageResult[] = [];
  for (let i = AT_ONCE; i < RUNS; i++) rest.push(await scanPage(browser, url, { har }));
  return [...first, ...rest];
}

function report(page: RecordedPage, runs: PageResult[], verdictFile: string): RecordedPageReport {
  const base = runs[0]!;
  const hashes = runs.map((r) => digest(stableView(r)));
  const diffs: string[] = [];
  runs.forEach((run, i) => {
    if (i > 0 && hashes[i] !== hashes[0]) diffs.push(...differences(base, run, i + 1));
  });

  const failing = base.findings.filter((f) => f.outcome === "failed");
  const review = base.findings.filter((f) => f.outcome === "needsReview");
  const criteria = (base.score?.criteria ?? [])
    .filter((c) => c.outcome !== "notApplicable")
    .map((c) => {
      const mine = failing.filter((f) => f.criteria.includes(c.criterion));
      const count = (split: Split) => mine.filter((f) => splitOf(f) === split).length;
      return { criterion: c.criterion, outcome: c.outcome, both: count("both"), alfaOnly: count("alfa-only"), axeOnly: count("axe-only"), disagreement: count("disagreement"), needsReview: c.needsReview };
    });

  const verdicts: RecordedPageReport["verdicts"] = { filled: 0, agree: 0, differ: [] };
  if (existsSync(verdictFile)) {
    const file = JSON.parse(readFileSync(verdictFile, "utf8")) as VerdictFile;
    for (const [criterion, verdict] of Object.entries(file.criteria)) {
      if (verdict.expected === null) continue;
      verdicts.filled++;
      const actual = base.score?.criteria.find((c) => c.criterion === criterion)?.outcome ?? "notApplicable";
      if (actual === verdict.expected) verdicts.agree++;
      else verdicts.differ.push({ criterion, expected: verdict.expected, actual });
    }
  }

  return {
    id: page.id,
    url: page.url,
    template: page.template ?? null,
    status: base.status,
    statusReason: base.statusReason,
    score: base.score?.score ?? null,
    elements: base.elements,
    network: base.network,
    identity: base.identity,
    pageLevelFindings: base.pageLevelFindings,
    timing: { alfaMs: median(runs.map((r) => r.timing.alfaMs)), axeMs: median(runs.map((r) => r.timing.axeMs)), crossMs: Math.max(...runs.map((r) => r.timing.crossMs ?? 0)), totalMs: median(runs.map((r) => r.timing.totalMs)) },
    determinism: { identical: diffs.length === 0, runs: runs.length, differences: diffs },
    criteria,
    rulesFired: base.rulesFired,
    unmappedRules: base.unmappedRules,
    failures: failing.map((f) => ({
      check: f.check,
      nodePath: f.nodePath,
      criteria: f.criteria,
      scored: f.scored,
      split: splitOf(f),
      label: f.label,
      rules: f.rules.map((r) => `${r.engine}:${r.ruleId}=${r.outcome}`),
      fingerprint: f.fingerprint,
      kind: f.kind,
      snippet: f.snippet ? f.snippet.slice(0, 300) : null,
    })),
    review: review.map((f) => ({ check: f.check, nodePath: f.nodePath, label: f.label, rules: f.rules.map((r) => `${r.engine}:${r.ruleId}=${r.outcome}`) })),
    verdicts,
    engineComparison: base.engineComparison,
  };
}

export interface CheckAgreement {
  check: string;
  /** elements both engines judged under this check */
  judgedByBoth: number;
  sameOutcome: number;
  bothFail: number;
  alfaOnlyFail: number;
  axeOnlyFail: number;
  disagreement: number;
  needsReview: number;
  lowTrustReview: number;
}

export interface CommercialComparison {
  rows: number;
  reproduced: number;
  missed: { criterion: string; count: number }[];
  onlyA11yblick: { criterion: string; count: number }[];
  pagesNotInCorpus: number;
}

export interface RecordedReport {
  dir: string;
  pages: RecordedPageReport[];
  missingRecordings: string[];
  setScore: number | null;
  medianTotalMs: number | null;
  identity: { targets: number; resolved: number; rate: number | null; byEngine: Record<EngineId, { targets: number; resolved: number }> };
  rules: { fired: number; byAct: number; byOverride: number; byEngineMetadata: number; unmapped: string[] };
  checks: CheckAgreement[];
  templates: { template: string; pages: string[]; sharedFingerprints: { fingerprint: string; check: string; onPages: number }[]; sharedOnAll: number }[];
  commercial: CommercialComparison | null;
}

function commercial(pages: { page: RecordedPage; result: PageResult }[]): CommercialComparison | null {
  // The maintainer's private notes. Only counts and criterion numbers leave
  // this function; no text from the file is ever written anywhere.
  const file = new URL("../../reference/commercial-findings.csv", import.meta.url);
  if (!existsSync(file)) return null;
  const norm = (url: string) => url.trim().replace(/#.*$/, "").replace(/\/$/, "").toLowerCase();
  const lines = readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim());
  const header = (lines.shift() ?? "").toLowerCase().split(",").map((h) => h.trim());
  const urlAt = header.indexOf("url");
  const criterionAt = header.indexOf("criterion");
  if (urlAt < 0 || criterionAt < 0) return null;
  const byUrl = new Map(pages.map((p) => [norm(p.page.url), p.result]));
  const theirs = new Set<string>();
  let outside = 0;
  for (const line of lines) {
    const cells = line.split(",");
    const url = norm(cells[urlAt] ?? "");
    const criterion = (/\d+\.\d+\.\d+/.exec(cells[criterionAt] ?? "") ?? [""])[0];
    if (!criterion) continue;
    if (!byUrl.has(url)) {
      outside++;
      continue;
    }
    theirs.add(`${url}\u0000${criterion}`);
  }
  const tally = (list: string[]) => {
    const counts = new Map<string, number>();
    for (const c of list) counts.set(c, (counts.get(c) ?? 0) + 1);
    return [...counts].map(([criterion, count]) => ({ criterion, count })).sort((a, b) => a.criterion.localeCompare(b.criterion));
  };
  const failed = (result: PageResult, criterion: string) => result.score?.criteria.find((c) => c.criterion === criterion)?.outcome === "failed";
  let reproduced = 0;
  const missed: string[] = [];
  for (const key of theirs) {
    const [url, criterion] = key.split("\u0000") as [string, string];
    if (failed(byUrl.get(url)!, criterion)) reproduced++;
    else missed.push(criterion);
  }
  const only: string[] = [];
  for (const [url, result] of byUrl) {
    for (const c of result.score?.criteria ?? []) {
      if (c.outcome === "failed" && !theirs.has(`${url}\u0000${c.criterion}`)) only.push(c.criterion);
    }
  }
  return { rows: theirs.size, reproduced, missed: tally(missed), onlyA11yblick: tally(only), pagesNotInCorpus: outside };
}

export async function runRecorded(argv: string[] = process.argv): Promise<RecordedReport> {
  const set = recordedSet(argv);
  const map = loadRuleMap();
  const missing = set.pages.filter((p) => !existsSync(set.har(p.id))).map((p) => p.id);
  const ready = set.pages.filter((p) => existsSync(set.har(p.id)));

  const browser = await chromium.launch();
  const reports: RecordedPageReport[] = [];
  const firsts: { page: RecordedPage; result: PageResult }[] = [];
  try {
    for (const page of ready) {
      const har = set.har(page.id);
      const runs = await scanFive(browser, harPage(har).url, har);
      for (const run of runs) labelSet([run], map);
      firsts.push({ page, result: runs[0]! });
      reports.push(report(page, runs, set.verdict(page.id)));
      process.stderr.write(`  ${page.id}: ${runs[0]!.status}, ${reports.at(-1)!.determinism.identical ? "identical" : "DIFFERENT"} over ${RUNS} runs\n`);
    }
  } finally {
    await browser.close();
  }

  const results = firsts.map((f) => f.result);
  const identity: RecordedReport["identity"] = { targets: 0, resolved: 0, rate: null, byEngine: { alfa: { targets: 0, resolved: 0 }, axe: { targets: 0, resolved: 0 } } };
  for (const r of results) {
    if (!r.identity) continue;
    for (const engine of ["alfa", "axe"] as const) {
      identity.byEngine[engine].targets += r.identity.byEngine[engine].targets;
      identity.byEngine[engine].resolved += r.identity.byEngine[engine].resolved;
    }
  }
  identity.targets = identity.byEngine.alfa.targets + identity.byEngine.axe.targets;
  identity.resolved = identity.byEngine.alfa.resolved + identity.byEngine.axe.resolved;
  identity.rate = identity.targets ? identity.resolved / identity.targets : null;

  // "Fired" means the rule reported something other than inapplicable.
  const fired = new Map<string, string>();
  for (const r of results) {
    for (const rule of r.rulesFired) {
      const applicable = Object.entries(rule.outcomes).some(([outcome, n]) => outcome !== "inapplicable" && (n ?? 0) > 0);
      if (applicable) fired.set(`${rule.engine}:${rule.ruleId}`, rule.mappedBy);
    }
  }
  const by = (how: string) => [...fired.values()].filter((v) => v === how).length;

  const checks = new Map<string, CheckAgreement>();
  for (const r of results) {
    for (const f of r.findings) {
      const row = checks.get(f.check) ?? { check: f.check, judgedByBoth: 0, sameOutcome: 0, bothFail: 0, alfaOnlyFail: 0, axeOnlyFail: 0, disagreement: 0, needsReview: 0, lowTrustReview: 0 };
      const { alfa, axe } = f.engines;
      if (alfa !== "none" && axe !== "none") {
        row.judgedByBoth++;
        if (alfa === axe) row.sameOutcome++;
      }
      if (f.outcome === "failed") {
        const split = splitOf(f);
        if (split === "both") row.bothFail++;
        else if (split === "alfa-only") row.alfaOnlyFail++;
        else if (split === "axe-only") row.axeOnlyFail++;
        else row.disagreement++;
      } else if (f.label === "low-trust-review") row.lowTrustReview++;
      else if (f.outcome === "needsReview") row.needsReview++;
      checks.set(f.check, row);
    }
  }

  const templates: RecordedReport["templates"] = [];
  const groups = new Map<string, { page: RecordedPage; result: PageResult }[]>();
  for (const f of firsts) {
    if (!f.page.template) continue;
    groups.set(f.page.template, [...(groups.get(f.page.template) ?? []), f]);
  }
  for (const [template, members] of groups) {
    if (members.length < 2) continue;
    const seen = new Map<string, { check: string; pages: Set<string> }>();
    for (const { page, result } of members) {
      for (const f of result.findings) {
        if (f.outcome !== "failed" || !f.fingerprint) continue;
        const entry = seen.get(f.fingerprint) ?? { check: f.check, pages: new Set<string>() };
        entry.pages.add(page.id);
        seen.set(f.fingerprint, entry);
      }
    }
    const shared = [...seen].filter(([, v]) => v.pages.size > 1).map(([fingerprint, v]) => ({ fingerprint, check: v.check, onPages: v.pages.size }));
    templates.push({ template, pages: members.map((m) => m.page.id), sharedFingerprints: shared.sort((a, b) => a.check.localeCompare(b.check)), sharedOnAll: shared.filter((s) => s.onPages === members.length).length });
  }

  const scanned = reports.filter((r) => r.status === "scanned" || r.status === "unstable");
  return {
    dir: set.dir,
    pages: reports,
    missingRecordings: missing,
    setScore: scoreSet(results, map).score,
    medianTotalMs: scanned.length ? median(scanned.map((r) => r.timing.totalMs)) : null,
    identity,
    rules: { fired: fired.size, byAct: by("act"), byOverride: by("override"), byEngineMetadata: by("engine-metadata"), unmapped: [...fired].filter(([, v]) => v === "unmapped").map(([k]) => k).sort() },
    checks: [...checks.values()].sort((a, b) => a.check.localeCompare(b.check)),
    templates,
    commercial: commercial(firsts),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const data = await runRecorded();
  const at = process.argv.indexOf("--name");
  const file = writeResult(at >= 0 && process.argv[at + 1] ? process.argv[at + 1]! : "recorded.json", data);
  if (data.pages.length === 0) console.log(`No recorded pages in ${data.dir}. List them in pages.json and run pnpm corpus:record.`);
  for (const page of data.pages) {
    const id = page.identity?.rate == null ? "—" : `${(page.identity.rate * 100).toFixed(1)}%`;
    console.log(`${page.determinism.identical ? "same" : "DIFF"}  ${page.id}  ${page.status}  score ${page.score ?? "—"}  identity ${id}  ${page.timing.totalMs} ms`);
  }
  if (data.missingRecordings.length) console.log(`not recorded yet: ${data.missingRecordings.join(", ")}`);
  console.log(`data: ${file}`);
}
