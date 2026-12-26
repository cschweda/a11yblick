// `pnpm gates`: the accuracy gates of design §15.2, all but the production
// sentinels. This is what CI runs. Each gate is reported by name; any one
// failing fails the run.
//
//   node corpus/gates.ts            everything
//   node corpus/gates.ts --reuse-act  skip the three-minute ACT run and use the
//                                     results of the last one (local use only)
//   node corpus/gates.ts --part act   only that part, for a CI machine (corpus/parts.ts)
//   node corpus/gates.ts --decide     run nothing: decide from what the parts left
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkLegalBasis } from "./legal-basis.ts";
import { check as checkLedger } from "./ledger.ts";
import { RESULTS_DIR } from "./lib/out.ts";
import { PARTS, outcomeOf, partOf, record } from "./parts.ts";
import type { Step } from "./parts.ts";
import { writeProof } from "./proof.ts";
import type { RecordedReport } from "./recorded/run.ts";

const here = (file: string) => fileURLToPath(new URL(file, import.meta.url));
const root = here("../");
const reuseAct = process.argv.includes("--reuse-act");

const part = partOf(process.argv);
const deciding = process.argv.includes("--decide");
if (part && (deciding || reuseAct)) throw new Error("--part goes with neither --decide nor --reuse-act.");

function run(step: Step, name: string, command: string, args: string[]): boolean {
  if (deciding) {
    const outcome = outcomeOf(RESULTS_DIR, step);
    console.log(`${outcome.padEnd(11)}  ${name}`);
    return outcome === "passed";
  }
  console.log(`\n== ${name}`);
  const result = spawnSync(command, args, { stdio: "inherit", cwd: root });
  record(RESULTS_DIR, step, result.status === 0);
  return result.status === 0;
}
const read = <T>(name: string): T | null => (existsSync(`${RESULTS_DIR}${name}`) ? (JSON.parse(readFileSync(`${RESULTS_DIR}${name}`, "utf8")) as T) : null);

type State = "pass" | "FAIL" | "not active";
const gates: { gate: string; state: State; detail: string }[] = [];
const gate = (name: string, state: State, detail: string) => gates.push({ gate: name, state, detail });

// 1. Unit tests, which include the scripted lifecycle and grouping sequences.
const vitestReport = `${RESULTS_DIR}vitest.json`;
const tests = () => run("tests", "Tests", "pnpm", ["exec", "vitest", "run", "--reporter=default", "--reporter=json", `--outputFile.json=${vitestReport}`]);
const act = () => run("act", "W3C ACT test cases", process.execPath, [here("./act/run.ts")]);
const traps = () => run("traps", "Trap pages", process.execPath, [here("./traps/run.ts")]);
const recordedRun = () => run("recorded", "Recorded pages", process.execPath, [here("./recorded/run.ts")]);
const selfScan = () => run("self-scan", "Self-scan", process.execPath, [here("./self-scan.ts")]);
const publicSite = () => run("site", "a11yblick.com", process.execPath, [here("./site-scan.ts")]);

// One part on its own: run its steps and stop. Whether the gates pass is decided where all the results are.
if (part) {
  const steps: Record<Step, () => boolean> = { tests, act, traps, recorded: recordedRun, "self-scan": selfScan, site: publicSite };
  const ok = PARTS[part]!.map((step) => steps[step]());
  process.exit(ok.every(Boolean) ? 0 : 1);
}

const testsOk = tests();
const vitest = read<{ numTotalTests: number; numFailedTests: number; testResults: { name: string; status: string; assertionResults: { status: string; fullName: string }[] }[] }>("vitest.json");
const fileOf = (part: string) => vitest?.testResults.find((f) => f.name.includes(part));

// 2. The corpora.
const actOk = reuseAct && existsSync(`${RESULTS_DIR}act.json`) ? true : act();
const trapsOk = traps();
const recordedOk = recordedRun();

// 3. What they produced, against what is pinned.
console.log("\n== Ledger");
const ledger = checkLedger();
for (const m of ledger.missing) console.log(`missing: ${m}`);
for (const d of ledger.differences.slice(0, 40)) console.log(`  ${d}`);
if (ledger.differences.length > 40) console.log(`  …and ${ledger.differences.length - 40} more`);
const legal = checkLegalBasis();
for (const problem of legal.problems) console.log(`  ${problem}`);

const recorded = read<RecordedReport>("recorded.json");
const recordedPages = recorded?.pages ?? [];
const trapOutcomes = (read<{ outcomes: { trap: string; failures: string[] }[] }>("traps.json")?.outcomes ?? []).map((o) => ({ id: o.trap, ok: o.failures.length === 0 }));
const trapCount = trapOutcomes.length;
const trapsHeld = trapOutcomes.filter((o) => o.ok).length;
const grouping = trapOutcomes.filter((o) => /generated-ids|different-defects|merge-two/.test(o.id));
const lifecycle = fileOf("packages/cli/test/lifecycle.test.ts");
const groupingTest = lifecycle?.assertionResults.find((a) => a.fullName.includes("one issue with four occurrences"));

gate(
  "ACT conformance and rule trust",
  actOk && ledger.byPart.act === 0 && ledger.byPart.trust === 0 && ledger.missing.length === 0 ? "pass" : "FAIL",
  actOk ? `${ledger.byPart.act} outcome${ledger.byPart.act === 1 ? "" : "s"} differ from the recorded ones, ${ledger.byPart.trust} trust change${ledger.byPart.trust === 1 ? "" : "s"}${reuseAct ? " (reusing the last ACT run)" : ""}` : "the ACT run failed",
);
gate("Trap truths", trapsOk && trapCount > 0 && trapsHeld === trapCount ? "pass" : "FAIL", `${trapsHeld} of ${trapCount} traps hold`);
if (!recordedOk && recordedPages.length === 0) gate("Recorded-page verdicts", "FAIL", "the recorded pages did not run");
else if (recordedPages.length === 0) gate("Recorded-page verdicts", "not active", "no recorded pages yet: corpus/recorded/pages.json is empty");
else {
  const filled = recordedPages.reduce((n, p) => n + p.verdicts.filled, 0);
  const differ = recordedPages.reduce((n, p) => n + p.verdicts.differ.length, 0);
  gate("Recorded-page verdicts", !recordedOk || differ > 0 ? "FAIL" : filled === 0 ? "not active" : "pass", filled === 0 ? "no verdict has been filled in yet" : `${filled} human verdicts, ${differ} differ`);
}
gate("Score ledger", ledger.byPart.traps === 0 && ledger.byPart.recorded === 0 && ledger.byPart.versions === 0 && ledger.missing.length === 0 ? "pass" : "FAIL", `${ledger.byPart.traps + ledger.byPart.recorded + ledger.byPart.versions} pinned results differ`);
gate("Legal basis", legal.problems.length === 0 && legal.pages > 0 ? "pass" : "FAIL", `${legal.problems.length} problems on ${legal.pages} scored pages`);
gate("Lifecycle", lifecycle?.status === "passed" ? "pass" : "FAIL", lifecycle ? `${lifecycle.assertionResults.filter((a) => a.status === "passed").length} of ${lifecycle.assertionResults.length} scripted steps` : "the lifecycle tests did not run");
gate("Grouping", grouping.length > 0 && grouping.every((o) => o.ok) && groupingTest?.status === "passed" ? "pass" : "FAIL", `${grouping.filter((o) => o.ok).length} of ${grouping.length} grouping traps; one template defect on four pages is ${groupingTest?.status === "passed" ? "one issue" : "NOT one issue"}`);
if (!recordedOk && recordedPages.length === 0) gate("Determinism", "FAIL", "the recorded pages did not run");
else if (recordedPages.length === 0) gate("Determinism", "not active", "no recorded pages yet (trap pages are held to exact results by the ledger)");
else gate("Determinism", recordedPages.every((p) => p.determinism.identical) ? "pass" : "FAIL", `${recordedPages.filter((p) => p.determinism.identical).length} of ${recordedPages.length} pages identical over five runs`);
const selfOk = selfScan();
const self = read<{ screens: number; failures: unknown[]; needsReview: number }>("self-scan.json");
gate("Self-scan", selfOk && self && self.failures.length === 0 && self.screens > 0 ? "pass" : "FAIL", self ? `${self.failures.length} automated A/AA failures on ${self.screens} screens, in both themes; ${self.needsReview} results to review by hand` : "no report");
const siteOk = publicSite();
const site = read<{ pages: number; failures: unknown[] }>("site-scan.json");
gate("Public site", siteOk && site && site.failures.length === 0 && site.pages > 0 ? "pass" : "FAIL", site ? `${site.failures.length} failures on ${site.pages} pages of a11yblick.com, in both themes, at 320 pixels and by keyboard` : "no report");
gate("Tests", testsOk ? "pass" : "FAIL", vitest ? `${vitest.numTotalTests - vitest.numFailedTests} of ${vitest.numTotalTests}` : "no report");

console.log("\n== Gates");
const width = Math.max(...gates.map((g) => g.gate.length));
for (const g of gates) console.log(`${g.state.padEnd(10)}  ${g.gate.padEnd(width)}  ${g.detail}`);
const failed = gates.filter((g) => g.state === "FAIL");
console.log(failed.length === 0 ? `\nAll active gates pass (${gates.filter((g) => g.state === "not active").length} not active yet).` : `\n${failed.length} gate${failed.length === 1 ? "" : "s"} failed: ${failed.map((g) => g.gate).join(", ")}`);
// The numbers the trust page shows are these results, whatever they are.
console.log(`rule-map/proof.json: ${writeProof()}`);
process.exit(failed.length === 0 ? 0 : 1);
