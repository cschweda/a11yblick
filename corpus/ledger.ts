// The score ledger (design §15.2). Exact results for every corpus page, the
// engines' outcomes on the W3C ACT test cases, and the rule-trust table are
// pinned in corpus/ledger/ledger.json. Any difference fails until it is
// re-blessed with a written reason, which is appended to corpus/ledger/log.md.
// Scores never change silently.
//
//   node corpus/ledger.ts                       compare the last corpus run with the ledger
//   node corpus/ledger.ts --bless --reason "…"  accept the last run as the new truth
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RULE_MAP_DIR, loadRuleMap } from "@a11yblick/scan-core";
import type { Finding, PageScore, TrustTable } from "@a11yblick/scan-core";
import type { ActReport } from "./act/run.ts";
import { RESULTS_DIR } from "./lib/out.ts";
import type { RecordedReport } from "./recorded/run.ts";

const LEDGER = fileURLToPath(new URL("./ledger/ledger.json", import.meta.url));
const LOG = fileURLToPath(new URL("./ledger/log.md", import.meta.url));

export interface LedgerPage {
  status: string;
  /** the Automated WCAG 2.1 AA score, or null where there is none */
  score: number | null;
  /** criterion -> outcome, for every criterion something applied to */
  criteria: Record<string, string>;
  /** failing findings grouped as issues: "check fingerprint ×count scored|unscored" */
  issues: string[];
  needsReview: number;
}

export interface Ledger {
  versions: { ruleMap: string; alfa: string; axe: string; actSource: string };
  act: {
    notRun: string[];
    /** per engine rule and ACT rule: verdict counts and every recorded mismatch */
    rules: Record<string, { verdicts: Record<string, number>; falsePositives: string[]; missed: string[] }>;
  };
  trust: TrustTable["rules"];
  traps: Record<string, LedgerPage>;
  recorded: Record<string, LedgerPage>;
}

function read<T>(name: string): T | null {
  const file = `${RESULTS_DIR}${name}`;
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : null;
}

function issues(findings: Pick<Finding, "check" | "fingerprint" | "scored">[]): string[] {
  const groups = new Map<string, number>();
  for (const f of findings) {
    const key = `${f.check} ${(f.fingerprint ?? "none").slice(0, 16)} ${f.scored ? "scored" : "unscored"}`;
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  return [...groups].map(([key, n]) => key.replace(/ (scored|unscored)$/, ` ×${n} $1`)).sort();
}

/** What the last corpus run produced, in the ledger's shape. */
export function current(): { ledger: Ledger; missing: string[] } {
  const map = loadRuleMap();
  const missing: string[] = [];
  const act = read<ActReport>("act.json");
  const trust = read<TrustTable>("trust.computed.json");
  const traps = read<{ pages: { url: string; status: string; score: number | null; scoreDetail: PageScore | null; findings: Finding[] }[] }>("traps.json");
  const recorded = read<RecordedReport>("recorded.json");
  if (!act || !trust) missing.push("the ACT run (node corpus/act/run.ts)");
  if (!traps) missing.push("the trap run (node corpus/traps/run.ts)");
  if (!recorded) missing.push("the recorded-page run (node corpus/recorded/run.ts)");

  const ledger: Ledger = {
    versions: { ruleMap: map.version, alfa: map.engines.alfa, axe: map.engines.axe, actSource: map.actSource },
    act: { notRun: [], rules: {} },
    trust: trust?.rules ?? {},
    traps: {},
    recorded: {},
  };
  if (act) {
    ledger.act.notRun = act.cases.notRun.map((c) => `${c.testcase} ${c.status}`).sort();
    for (const rule of [...act.rules].sort((a, b) => `${a.rule} ${a.actRule}`.localeCompare(`${b.rule} ${b.actRule}`))) {
      ledger.act.rules[`${rule.rule} ${rule.actRule}`] = {
        verdicts: rule.verdicts,
        falsePositives: rule.falsePositives.map((f) => `${f.testcase} expected ${f.expected}`).sort(),
        missed: rule.missed.map((m) => m.testcase).sort(),
      };
    }
  }
  for (const page of traps?.pages ?? []) {
    const name = page.url.replace(/^\//, "").replace(/\.html$/, "");
    ledger.traps[name] = {
      status: page.status,
      score: page.status === "scanned" ? page.score : null,
      criteria: page.status === "scanned" ? Object.fromEntries((page.scoreDetail?.criteria ?? []).filter((c) => c.outcome !== "notApplicable").map((c) => [c.criterion, c.outcome])) : {},
      issues: page.status === "scanned" ? issues(page.findings.filter((f) => f.outcome === "failed")) : [],
      needsReview: page.status === "scanned" ? page.findings.filter((f) => f.outcome === "needsReview").length : 0,
    };
  }
  for (const page of recorded?.pages ?? []) {
    ledger.recorded[page.id] = {
      status: page.status,
      score: page.score,
      criteria: Object.fromEntries(page.criteria.filter((c) => c.outcome !== "notApplicable").map((c) => [c.criterion, c.outcome])),
      issues: issues(page.failures),
      needsReview: page.review.length,
    };
  }
  return { ledger, missing };
}

/** Every place two values differ, as "path: was → now". */
function diff(was: unknown, now: unknown, path: string, out: string[]): void {
  if (JSON.stringify(was) === JSON.stringify(now)) return;
  const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  if (isObject(was) && isObject(now)) {
    for (const key of [...new Set([...Object.keys(was), ...Object.keys(now)])].sort()) diff(was[key], now[key], path ? `${path} › ${key}` : key, out);
    return;
  }
  if (Array.isArray(was) && Array.isArray(now)) {
    const a = new Set(was.map((v) => JSON.stringify(v)));
    const b = new Set(now.map((v) => JSON.stringify(v)));
    for (const v of a) if (!b.has(v)) out.push(`${path}: no longer ${v}`);
    for (const v of b) if (!a.has(v)) out.push(`${path}: now ${v}`);
    return;
  }
  out.push(`${path}: ${was === undefined ? "(absent)" : JSON.stringify(was)} → ${now === undefined ? "(absent)" : JSON.stringify(now)}`);
}

export function check(): { ok: boolean; differences: string[]; missing: string[]; byPart: Record<"act" | "trust" | "traps" | "recorded" | "versions", number> } {
  const { ledger, missing } = current();
  const pinned = existsSync(LEDGER) ? (JSON.parse(readFileSync(LEDGER, "utf8")) as Ledger) : null;
  const byPart = { act: 0, trust: 0, traps: 0, recorded: 0, versions: 0 };
  if (!pinned) return { ok: false, differences: ["there is no ledger yet: bless one with --bless --reason"], missing, byPart };
  const differences: string[] = [];
  for (const part of ["versions", "act", "trust", "traps", "recorded"] as const) {
    const before = differences.length;
    diff(pinned[part], ledger[part], part, differences);
    byPart[part] = differences.length - before;
  }
  // The committed trust table is the one scans use; it must be the pinned one.
  const committed = (JSON.parse(readFileSync(`${RULE_MAP_DIR}trust.json`, "utf8")) as TrustTable).rules;
  const before = differences.length;
  diff(pinned.trust, committed, "rule-map/trust.json", differences);
  byPart.trust += differences.length - before;
  return { ok: differences.length === 0 && missing.length === 0, differences, missing, byPart };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  if (args.includes("--bless")) {
    const at = args.indexOf("--reason");
    const reason = at >= 0 ? (args[at + 1] ?? "").trim() : "";
    if (reason.length < 10) {
      console.error('A re-bless needs a written reason: --bless --reason "why the results changed"');
      process.exit(2);
    }
    const { ledger, missing } = current();
    if (missing.length) {
      console.error(`Cannot bless: missing ${missing.join("; ")}. Run pnpm corpus first.`);
      process.exit(2);
    }
    const before = existsSync(LEDGER) ? check().differences : ["first ledger"];
    writeFileSync(LEDGER, JSON.stringify(ledger, null, 2) + "\n");
    const computed = read<TrustTable>("trust.computed.json")!;
    writeFileSync(`${RULE_MAP_DIR}trust.json`, JSON.stringify(computed, null, 2) + "\n");
    const entry = [`## ${new Date().toISOString().slice(0, 10)}`, "", `**Reason:** ${reason}`, "", `Engines: Alfa ${ledger.versions.alfa}, axe-core ${ledger.versions.axe}. Rule map ${ledger.versions.ruleMap}.`, "", ...(before.length > 40 ? [...before.slice(0, 40), `…and ${before.length - 40} more`] : before).map((d) => `- ${d}`), "", ""].join("\n");
    if (!existsSync(LOG)) writeFileSync(LOG, "# Ledger log\n\nEvery change to the pinned results, newest last, with the reason it was accepted. Append only.\n\n");
    appendFileSync(LOG, entry);
    console.log(`blessed: ${Object.keys(ledger.traps).length} trap pages, ${Object.keys(ledger.recorded).length} recorded pages, ${Object.keys(ledger.act.rules).length} engine rules on ACT cases, ${Object.keys(ledger.trust).length} low-trust rules`);
    console.log(`${before.length} change${before.length === 1 ? "" : "s"} logged in ${LOG}`);
    process.exit(0);
  }
  const result = check();
  for (const m of result.missing) console.log(`missing: ${m}`);
  for (const d of result.differences.slice(0, 60)) console.log(`  ${d}`);
  if (result.differences.length > 60) console.log(`  …and ${result.differences.length - 60} more`);
  console.log(result.ok ? "ledger: every pinned result holds" : `ledger: ${result.differences.length} difference${result.differences.length === 1 ? "" : "s"}. If they are intended, re-bless with a reason: node corpus/ledger.ts --bless --reason "…"`);
  process.exit(result.ok ? 0 : 1);
}
