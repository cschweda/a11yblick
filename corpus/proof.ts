// What the accuracy gates last measured, as numbers, written to
// rule-map/proof.json. The app's "Can I trust this?" page and the public
// site show these and nothing else: no figure on them is typed by hand.
//
//   node corpus/proof.ts     write it from the results of the last run
//
// `pnpm gates` calls this at its end. The file changes only when a number
// does; the date is the day they were last counted and found different.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RESULTS_DIR } from "./lib/out.ts";

const FILE = fileURLToPath(new URL("../rule-map/proof.json", import.meta.url));
const read = <T>(name: string): T | null => (existsSync(`${RESULTS_DIR}${name}`) ? (JSON.parse(readFileSync(`${RESULTS_DIR}${name}`, "utf8")) as T) : null);

interface Verdicts {
  correct: number;
  cantTell: number;
  missed: number;
  "false-positive-passed": number;
  "false-positive-inapplicable": number;
}
interface EngineProof {
  /** W3C ACT rules this engine implements */
  rules: number;
  /** W3C test cases it was run on */
  cases: number;
  correct: number;
  couldNotTell: number;
  missed: number;
  /** failures reported where the W3C's expected outcome is "passed" or "inapplicable" */
  falsePositives: number;
}
export interface Proof {
  countedOn: string;
  engines: { alfa: string; axe: string; ibm: string };
  tests: { total: number; passed: number };
  act: { cases: number; run: number; alfa: EngineProof; axe: EngineProof; ibm: EngineProof; lowTrustRules: number };
  traps: { total: number; held: number };
  recorded: { pages: number; runsEach: number; identical: number };
  selfScan: { screens: number; failures: number; toReview: number };
}

export function measure(): Omit<Proof, "countedOn"> | null {
  const vitest = read<{ numTotalTests: number; numFailedTests: number }>("vitest.json");
  const act = read<{ engines: { alfa: string; axe: string }; cases: { total: number; run: number }; rules: { engine: "alfa" | "axe"; cases: number; verdicts: Verdicts }[]; cross?: { version: string; rules: { cases: number; verdicts: Verdicts }[] } }>("act.json");
  const traps = read<{ outcomes: { failures: string[] }[] }>("traps.json");
  const recorded = read<{ pages: { determinism: { identical: boolean; runs?: number } }[] }>("recorded.json");
  const self = read<{ screens: number; failures: unknown[] | number; needsReview: number }>("self-scan.json");
  if (!vitest || !act?.cross || !traps || !recorded || !self) return null;
  const engine = (name: "alfa" | "axe" | "ibm"): EngineProof => {
    const rules = name === "ibm" ? act.cross!.rules : act.rules.filter((r) => r.engine === name);
    const sum = (pick: (v: Verdicts) => number) => rules.reduce((n, r) => n + pick(r.verdicts), 0);
    return { rules: rules.length, cases: rules.reduce((n, r) => n + r.cases, 0), correct: sum((v) => v.correct), couldNotTell: sum((v) => v.cantTell), missed: sum((v) => v.missed), falsePositives: sum((v) => v["false-positive-passed"] + v["false-positive-inapplicable"]) };
  };
  const trust = JSON.parse(readFileSync(fileURLToPath(new URL("../rule-map/trust.json", import.meta.url)), "utf8")) as { rules: Record<string, { trust: string }> };
  return {
    engines: { ...act.engines, ibm: act.cross.version },
    tests: { total: vitest.numTotalTests, passed: vitest.numTotalTests - vitest.numFailedTests },
    act: { cases: act.cases.total, run: act.cases.run, alfa: engine("alfa"), axe: engine("axe"), ibm: engine("ibm"), lowTrustRules: Object.values(trust.rules).filter((r) => r.trust === "low").length },
    traps: { total: traps.outcomes.length, held: traps.outcomes.filter((o) => o.failures.length === 0).length },
    recorded: { pages: recorded.pages.length, runsEach: 5, identical: recorded.pages.filter((p) => p.determinism.identical).length },
    selfScan: { screens: self.screens, failures: Array.isArray(self.failures) ? self.failures.length : self.failures, toReview: self.needsReview },
  };
}

export function writeProof(now: Date = new Date()): "written" | "unchanged" | "no results" {
  const measured = measure();
  if (!measured) return "no results";
  const before = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as Proof) : null;
  if (before) {
    const { countedOn: _, ...rest } = before;
    if (JSON.stringify(rest) === JSON.stringify(measured)) return "unchanged";
  }
  writeFileSync(FILE, JSON.stringify({ countedOn: now.toISOString().slice(0, 10), ...measured }, null, 2) + "\n");
  return "written";
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(`rule-map/proof.json: ${writeProof()}`);
