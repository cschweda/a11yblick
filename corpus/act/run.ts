// W3C ACT test-case runner (design §15). Runs both engines on every ACT test
// case, compares each engine rule with the expected outcome, and writes the
// rule-trust table (rule-map/trust.json). `pnpm corpus:act`.
//
// The ground truth here is external: the ACT Rules Community Group wrote the
// test cases and their expected outcomes, not this project.
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { CROSS_CHECK_VERSION, RULE_MAP_DIR, crossOutcome, crossRules, loadRuleMap, scanPages } from "@a11yblick/scan-core";
import type { EngineId, Outcome, PageResult, TrustTable } from "@a11yblick/scan-core";
import { writeResult } from "../lib/out.ts";
import { serve } from "../lib/server.ts";
import { SOURCE, fetchActCases } from "./fetch.ts";

interface TestCase {
  ruleId: string;
  ruleName: string;
  expected: "passed" | "failed" | "inapplicable";
  testcaseId: string;
  testcaseTitle: string;
  relativePath: string;
  url: string;
  approved: boolean;
}

type Verdict =
  | "correct" // agrees with the expected outcome
  | "cantTell" // the engine could not decide: not wrong, not counted as right
  | "missed" // expected failed, engine did not fail
  | "false-positive-passed" // expected passed, engine failed
  | "false-positive-inapplicable"; // expected inapplicable, engine failed

export interface RuleReport {
  rule: string;
  engine: EngineId;
  actRule: string;
  actName: string;
  approved: boolean;
  cases: number;
  verdicts: Record<Verdict, number>;
  falsePositives: { testcase: string; title: string; expected: string }[];
  missed: { testcase: string; title: string }[];
}

export interface ActReport {
  source: string;
  engines: Record<EngineId, string>;
  cases: { total: number; run: number; notRun: { testcase: string; actRule: string; status: string; reason: string | null }[] };
  rules: RuleReport[];
  /** per engine, per ACT rule: all of the engine's rules for it taken together */
  combined: { engine: EngineId; actRule: string; actName: string; approved: boolean; rules: string[]; cases: number; verdicts: Record<Verdict, number> }[];
  /** the third engine, which never scores (design §5.14), judged in the same way: one line per rule and ACT rule */
  cross: { version: string; notRun: number; rules: { rule: string; actRule: string; approved: boolean; cases: number; verdicts: Record<Verdict, number> }[] };
  /** ACT rules neither engine has a rule for */
  notImplemented: Record<EngineId, { actRule: string; actName: string; approved: boolean }[]>;
  durationMs: number;
}

const WORST: Record<Outcome, number> = { failed: 3, cantTell: 2, passed: 1, inapplicable: 0 };

/** One rule's outcome on a whole page: its worst result. */
function pageOutcome(page: PageResult, engine: EngineId, ruleIds: string[]): Outcome {
  let worst: Outcome = "inapplicable";
  for (const result of page.results) {
    if (result.engine !== engine || !ruleIds.includes(result.ruleId)) continue;
    if (WORST[result.outcome] > WORST[worst]) worst = result.outcome;
  }
  return worst;
}

function judge(expected: TestCase["expected"], actual: Outcome): Verdict {
  if (actual === "cantTell") return "cantTell";
  if (expected === "failed") return actual === "failed" ? "correct" : "missed";
  if (actual !== "failed") return "correct"; // passed and inapplicable both mean "no failure"
  return expected === "passed" ? "false-positive-passed" : "false-positive-inapplicable";
}

const emptyVerdicts = (): Record<Verdict, number> => ({ correct: 0, cantTell: 0, missed: 0, "false-positive-passed": 0, "false-positive-inapplicable": 0 });

export async function runAct(options: { concurrency?: number; only?: string } = {}): Promise<{ report: ActReport; trust: TrustTable }> {
  const started = performance.now();
  const cache = fetchActCases();
  const map = loadRuleMap();
  const index = JSON.parse(readFileSync(`${cache}/content-assets/wcag-act-rules/testcases.json`, "utf8")) as { testcases: TestCase[] };
  const cases = index.testcases.filter((c) => !options.only || c.ruleId === options.only);

  // ACT rule -> engine rules, from the rule map (which took them from engine metadata).
  const implementers = new Map<string, Record<EngineId, string[]>>();
  for (const [key, info] of Object.entries(map.rules)) {
    const engine = key.slice(0, key.indexOf(":")) as EngineId;
    for (const actId of info.act) {
      const entry = implementers.get(actId) ?? { alfa: [], axe: [] };
      entry[engine].push(key.slice(key.indexOf(":") + 1));
      implementers.set(actId, entry);
    }
  }

  const server = await serve({ mounts: { [SOURCE.servedAt]: `${cache}/content-assets/wcag-act-rules/` } });
  const browser = await chromium.launch();
  let pages: PageResult[];
  try {
    const urls = cases.map((c) => `${server.origin}${SOURCE.servedAt}${c.relativePath}`);
    let done = 0;
    pages = await scanPages(browser, urls, {
      concurrency: options.concurrency ?? 6,
      // Some test cases point at files on the internet (a logo on GitHub, a
      // video player's script). Results must not depend on whether those
      // hosts answer today, so the cases are kept to this machine: W3C's own
      // test assets are answered from the pinned copy, everything else is
      // refused.
      confine: { hosts: [new URL(server.origin).host], rewrite: Object.fromEntries(["https://www.w3.org", "http://www.w3.org", "https://w3.org"].map((origin) => [`${origin}${SOURCE.servedAt}`, `${server.origin}${SOURCE.servedAt}`])) },
      onPage: () => {
        done++;
        if (done % 100 === 0 || done === urls.length) process.stderr.write(`  ${done}/${urls.length} test cases\n`);
      },
    });
  } finally {
    await browser.close();
    await server.close();
  }

  const rules = new Map<string, RuleReport>();
  const combined = new Map<string, ActReport["combined"][number]>();
  const notRun: ActReport["cases"]["notRun"] = [];
  const cross = new Map<string, ActReport["cross"]["rules"][number]>();
  let crossNotRun = 0;
  const actRules = new Map<string, { name: string; approved: boolean }>();

  cases.forEach((testcase, i) => {
    actRules.set(testcase.ruleId, { name: testcase.ruleName, approved: testcase.approved });
    const page = pages[i]!;
    if (page.status !== "scanned" && page.status !== "unstable") {
      notRun.push({ testcase: testcase.testcaseId, actRule: testcase.ruleId, status: page.status, reason: page.statusReason });
      return;
    }
    // A case that needs something from the internet (a web font, a video
    // player's script) is not run: with that refused, the page under test is
    // not the page the case describes, and the outcome would say nothing
    // about the engine.
    if (page.network.refused?.length) {
      const hosts = [...new Set(page.network.refused.map((url) => new URL(url).host))].sort().join(", ");
      notRun.push({ testcase: testcase.testcaseId, actRule: testcase.ruleId, status: "needs-internet", reason: `needs ${hosts}` });
      return;
    }
    if (!page.crossCheck) crossNotRun++;
    else
      for (const rule of crossRules().keys()) {
        const outcome = crossOutcome(rule, testcase.ruleId, page.crossCheck.answers);
        if (outcome === null) continue;
        const key = `${rule}\u0000${testcase.ruleId}`;
        const line = cross.get(key) ?? { rule, actRule: testcase.ruleId, approved: testcase.approved, cases: 0, verdicts: emptyVerdicts() };
        line.cases++;
        line.verdicts[judge(testcase.expected, outcome)]++;
        cross.set(key, line);
      }
    const impl = implementers.get(testcase.ruleId);
    if (!impl) return;
    for (const engine of ["alfa", "axe"] as const) {
      const ids = impl[engine];
      if (ids.length === 0) continue;
      const comboKey = `${engine}\u0000${testcase.ruleId}`;
      const combo = combined.get(comboKey) ?? { engine, actRule: testcase.ruleId, actName: testcase.ruleName, approved: testcase.approved, rules: [...ids].sort(), cases: 0, verdicts: emptyVerdicts() };
      combo.cases++;
      combo.verdicts[judge(testcase.expected, pageOutcome(page, engine, ids))]++;
      combined.set(comboKey, combo);

      for (const ruleId of ids) {
        const key = `${engine}:${ruleId}\u0000${testcase.ruleId}`;
        const report = rules.get(key) ?? { rule: `${engine}:${ruleId}`, engine, actRule: testcase.ruleId, actName: testcase.ruleName, approved: testcase.approved, cases: 0, verdicts: emptyVerdicts(), falsePositives: [], missed: [] };
        const verdict = judge(testcase.expected, pageOutcome(page, engine, [ruleId]));
        report.cases++;
        report.verdicts[verdict]++;
        if (verdict.startsWith("false-positive")) report.falsePositives.push({ testcase: testcase.testcaseId, title: testcase.testcaseTitle, expected: testcase.expected });
        if (verdict === "missed") report.missed.push({ testcase: testcase.testcaseId, title: testcase.testcaseTitle });
        rules.set(key, report);
      }
    }
  });

  const notImplemented: ActReport["notImplemented"] = { alfa: [], axe: [] };
  for (const [actRule, info] of [...actRules].sort((a, b) => a[0].localeCompare(b[0]))) {
    for (const engine of ["alfa", "axe"] as const) {
      if (!implementers.get(actRule)?.[engine].length) notImplemented[engine].push({ actRule, actName: info.name, approved: info.approved });
    }
  }

  const source = `w3c/wcag-act-rules@${SOURCE.commit}`;
  const report: ActReport = {
    source,
    engines: map.engines,
    cases: { total: cases.length, run: cases.length - notRun.length, notRun },
    rules: [...rules.values()].sort((a, b) => a.rule.localeCompare(b.rule) || a.actRule.localeCompare(b.actRule)),
    combined: [...combined.values()].sort((a, b) => a.actRule.localeCompare(b.actRule) || a.engine.localeCompare(b.engine)),
    cross: { version: CROSS_CHECK_VERSION, notRun: crossNotRun, rules: [...cross.values()].sort((a, b) => a.rule.localeCompare(b.rule) || a.actRule.localeCompare(b.actRule)) },
    notImplemented,
    durationMs: Math.round(performance.now() - started),
  };

  // Rule trust (design §5.8): a rule that fails a test case ACT marks as
  // passed is low-trust. Only approved ACT rules count; proposed rules can
  // still change, so their mismatches are reported but do not move findings.
  const trust: TrustTable = { version: "0.1.0", source: `${source}; Alfa ${map.engines.alfa}, axe-core ${map.engines.axe}`, rules: {} };
  for (const rule of report.rules) {
    if (!rule.approved) continue;
    const wrong = rule.falsePositives.filter((f) => f.expected === "passed");
    if (wrong.length === 0) continue;
    const entry = trust.rules[rule.rule] ?? { trust: "low" as const, reason: "", cases: [] };
    for (const f of wrong) entry.cases.push(`${rule.actRule}/${f.testcase} (${f.title})`);
    entry.cases.sort();
    entry.reason = `Reports a failure on ${entry.cases.length} W3C ACT test case${entry.cases.length === 1 ? "" : "s"} whose expected outcome is passed.`;
    trust.rules[rule.rule] = entry;
  }
  trust.rules = Object.fromEntries(Object.entries(trust.rules).sort((a, b) => a[0].localeCompare(b[0])));
  return { report, trust };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const only = process.argv.find((a) => a.startsWith("--rule="))?.slice(7);
  const { report, trust } = await runAct(only ? { only } : {});
  const file = writeResult("act.json", report);
  // The trust table the cases produce is only a proposal here. The committed
  // rule-map/trust.json changes when the ledger is re-blessed with a reason
  // (corpus/ledger.ts), never as a side effect of a run.
  if (!only) writeResult("trust.computed.json", trust);

  for (const engine of ["alfa", "axe"] as const) {
    const mine = report.combined.filter((c) => c.engine === engine);
    const sum = (key: Verdict) => mine.reduce((n, c) => n + c.verdicts[key], 0);
    const cases = mine.reduce((n, c) => n + c.cases, 0);
    console.log(
      `${engine} ${report.engines[engine]}: ${mine.length} ACT rules implemented, ${cases} test cases: ` +
        `${sum("correct")} correct, ${sum("cantTell")} can't tell, ${sum("missed")} missed, ` +
        `${sum("false-positive-passed") + sum("false-positive-inapplicable")} false positives`,
    );
  }
  console.log(`not run: ${report.cases.notRun.length} of ${report.cases.total} test cases`);
  console.log(`low-trust rules: ${Object.keys(trust.rules).join(", ") || "none"}`);
  console.log(`data: ${file}`);
}
