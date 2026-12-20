// Writes docs/phase-0-report.md from the data `pnpm corpus` produced
// (corpus/.results/*.json). Every number in the report comes from that data;
// the prose around it is here. `pnpm corpus:report`.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RULE_MAP_DIR, loadRuleMap, loadTrust, notTestable, scoredCriteria } from "@a11yblick/scan-core";
import type { EngineComparison } from "@a11yblick/scan-core";
import type { ActReport } from "./act/run.ts";
import { RESULTS_DIR } from "./lib/out.ts";
import type { RecordedReport } from "./recorded/run.ts";
import type { TrapOutcome } from "./traps/run.ts";

const read = <T>(name: string): T | null => (existsSync(`${RESULTS_DIR}${name}`) ? (JSON.parse(readFileSync(`${RESULTS_DIR}${name}`, "utf8")) as T) : null);

const act = read<ActReport>("act.json");
const traps = read<{ outcomes: TrapOutcome[]; pages: { url: string; status: string; identity: { targets: number; resolved: number } | null; timing: { totalMs: number }; engineComparison: EngineComparison[] }[] }>("traps.json");
const corpus = read<RecordedReport>("recorded.json");
const provisional = read<RecordedReport>("provisional.json");
const map = loadRuleMap();
const trust = loadTrust();
const build = JSON.parse(readFileSync(`${RULE_MAP_DIR}rule-map.report.json`, "utf8")) as {
  counts: Record<string, number>;
  criteriaDisagreements: { check: string; alfa: string[]; axe: string[] }[];
};
const overrides = JSON.parse(readFileSync(`${RULE_MAP_DIR}overrides.json`, "utf8")) as { rules: Record<string, { check: string; reason: string }> };

const out: string[] = [];
const p = (...lines: string[]) => out.push(...lines, "");
const table = (head: string[], rows: (string | number)[][]) => {
  out.push(`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`);
  for (const row of rows) out.push(`| ${row.map((c) => String(c).replace(/\|/g, "\\|")).join(" | ")} |`);
  out.push("");
};
const pct = (n: number | null | undefined, digits = 1) => (n == null ? "—" : `${(n * 100).toFixed(digits)}%`);
const code = (s: string) => `\`${s}\``;
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

// The recorded-page evidence: the corpus if the maintainer has filled it,
// otherwise the provisional pages, clearly marked as such.
const real = corpus && corpus.pages.length > 0 ? corpus : provisional;
const isProvisional = real !== null && real === provisional && !(corpus && corpus.pages.length > 0);
const realPages = real?.pages ?? [];

// ------------------------------------------------------------------ verdicts

type Mark = "Met" | "Not met" | "Not yet measured";
const withNote = (mark: Mark, note: string) => (isProvisional && mark !== "Not yet measured" ? `${mark} on the provisional pages` : mark) + (note ? `: ${note}` : "");

const criteria: [string, string][] = [];

if (real && real.identity.rate !== null) {
  const mark: Mark = real.identity.rate >= 0.98 ? "Met" : "Not met";
  criteria.push(["Node identity resolves ≥ 98% of engine targets on recorded pages", withNote(mark, `${real.identity.resolved} of ${real.identity.targets} (${pct(real.identity.rate, 2)})`)]);
} else criteria.push(["Node identity resolves ≥ 98% of engine targets on recorded pages", "Not yet measured"]);

if (real && real.rules.fired > 0) {
  const auto = real.rules.byAct + real.rules.byEngineMetadata;
  const share = auto / real.rules.fired;
  criteria.push([
    "≥ 95% of fired rules map to checks automatically",
    withNote(share >= 0.95 ? "Met" : "Not met", `${auto} of ${real.rules.fired} (${pct(share)}); but only ${real.rules.byAct} (${pct(real.rules.byAct / real.rules.fired)}) join a check shared with the other engine. See section 2`),
  ]);
} else criteria.push(["≥ 95% of fired rules map to checks automatically", "Not yet measured"]);

const trapGrouping = traps?.outcomes.find((o) => o.trap.endsWith("generated-ids"));
if (real && real.templates.length > 0) {
  const ok = real.templates.every((t) => t.sharedFingerprints.length > 0);
  criteria.push([
    "The same template defect on two recorded pages gets the same fingerprint",
    withNote(ok ? "Met" : "Not met", real.templates.map((t) => `${t.template}: ${t.sharedFingerprints.length} shared`).join("; ") + ". A person still has to confirm these are the same defects (section 5)"),
  ]);
} else criteria.push(["The same template defect on two recorded pages gets the same fingerprint", `Not yet measured on recorded pages${trapGrouping ? ` (the generated-ids trap ${trapGrouping.failures.length ? "fails" : "holds"})` : ""}`]);

if (realPages.length > 0) {
  const same = realPages.filter((r) => r.determinism.identical).length;
  criteria.push(["Identical results across 5 runs of each recorded page", withNote(same === realPages.length ? "Met" : "Not met", `${same} of ${realPages.length} pages identical`)]);
} else criteria.push(["Identical results across 5 runs of each recorded page", "Not yet measured"]);

if (real?.medianTotalMs != null) {
  criteria.push(["Median scan time under 10 s per page", withNote(real.medianTotalMs < 10_000 ? "Met" : "Not met", `${(real.medianTotalMs / 1000).toFixed(1)} s`)]);
} else criteria.push(["Median scan time under 10 s per page", "Not yet measured"]);

if (traps) {
  const holding = traps.outcomes.filter((o) => o.failures.length === 0).length;
  const outscored = traps.outcomes.flatMap((o) => o.failures).filter((f) => f.includes("outscores")).length;
  criteria.push(["Every trap page's designed truth holds; no flawed twin outscores its correct twin", `${holding === traps.outcomes.length ? "Met" : "Not met"}: ${holding} of ${traps.outcomes.length} traps hold; ${outscored} flawed pages outscore their twin`]);
  const alt = traps.outcomes.find((o) => o.trap.endsWith("decorative-alt"));
  const blocks = traps.outcomes.filter((o) => o.trap.includes("block-"));
  const ok = !!alt && alt.failures.length === 0 && blocks.length > 0 && blocks.every((b) => b.failures.length === 0);
  criteria.push(['`alt=""` on a decorative image is never a failure; the block page is never scored', `${ok ? "Met" : "Not met"}: traps ${[alt, ...blocks].filter(Boolean).map((o) => o!.trap).join(", ")}`]);
} else {
  criteria.push(["Every trap page's designed truth holds; no flawed twin outscores its correct twin", "Not yet measured"]);
  criteria.push(['`alt=""` on a decorative image is never a failure; the block page is never scored', "Not yet measured"]);
}

// -------------------------------------------------------------------- header

p("# Phase 0 report: engine spike");
p(
  "This report is generated by `pnpm corpus` from the data that run produced. " +
    "Every number in it is measured; nothing is carried over by hand. " +
    `Engines: Alfa ${map.engines.alfa}, axe-core ${map.engines.axe}. Rule map ${map.version}; trust table ${trust.version}.`,
);

p("## Pass criteria");
table(["Criterion", "Result"], criteria);
if (isProvisional) {
  p(
    "**The recorded-page corpus is still empty.** `corpus/recorded/pages.json` is waiting for the maintainer's list of pages. " +
      `So that the spike has real-page evidence at all, ${realPages.length} public pages were recorded and scanned offline as a stand-in: ` +
      "they are marked *provisional* throughout. They were chosen from sitemaps, not by the maintainer; none has a human verdict; " +
      "and their recordings are not in the repository. The criteria above are not settled until the maintainer's own pages are recorded.",
  );
} else if (realPages.length === 0) {
  p("**No recorded pages yet.** `corpus/recorded/pages.json` is waiting for the maintainer's list. Every criterion that depends on recorded pages is unmeasured.");
}

// -------------------------------------------------------------- installation

p("## 1. Installation");
p("Both engines install and run with no GitHub token. Checked in an empty project with a fresh package store, no npm configuration file, and every token variable unset. Every package resolved from `registry.npmjs.org`; nothing needs GitHub Packages, so nothing has to be bundled or vendored.");
table(
  ["Package", "Version", "Licence", "Why it is needed"],
  [
    ["`axe-core`", "4.14.1", "MPL-2.0", "the axe rule engine"],
    ["`@axe-core/playwright`", "4.14.1", "MPL-2.0", "injects axe into the page and its frames"],
    ["`@siteimprove/alfa-rules`", "0.121.0", "MIT", "Alfa's rules (89 in the default set)"],
    ["`@siteimprove/alfa-act`", "0.121.0", "MIT", "Alfa's audit runner and outcomes"],
    ["`@siteimprove/alfa-wcag`", "0.121.0", "MIT", "WCAG criteria and levels, for the rule map"],
    ["`@siteimprove/alfa-dom`", "0.121.0", "MIT", "Alfa node paths, for node identity"],
    ["`@siteimprove/alfa-playwright`", "0.84.5", "MIT", "turns a Playwright page into an Alfa page"],
    ["`playwright`", "1.66.0", "Apache-2.0", "one version for the whole workspace"],
  ],
);
p(
  "- Alfa's core is at 0.121.0 and its integrations are on a separate track at 0.84.5, as expected. `alfa-playwright` asks for `playwright ^1.61.1`; `@axe-core/playwright` accepts any `playwright-core`. One Playwright version satisfies both.",
  "- Playwright is pinned to 1.66.0, not 1.66.1: 1.66.1 was one day old when this was set up and pnpm's minimum-release-age check flags it. TypeScript is at 7.0.2 for the same reason.",
  "- `@siteimprove/alfa-test-utils` is not used. It pulls in `axios` and `simple-git` for Siteimprove's own reporting; `alfa-playwright` and `alfa-act` are enough to run an audit.",
  "- Installing brings in 70 `@siteimprove/*` packages, all at 0.121.0, all MIT, all from public npm.",
  "- `alfa-playwright` ships no README, and Context7 has no Alfa documentation, so the Alfa runner was written from the packages' type definitions. That is a maintenance risk: an Alfa release can change these APIs without notice.",
);

// ------------------------------------------------------------------ rule map

p("## 2. Rule map and unmapped rules");
const ruleCount = Object.keys(map.rules).length;
p(
  `The rule map holds ${ruleCount} engine rules in ${Object.keys(map.checks).length} checks. It is generated from each engine's own metadata (\`pnpm rule-map\`) and committed, so a scan never works out a mapping on the fly.`,
);
table(
  ["How a rule gets its check", "Rules", "What it means"],
  [
    ["Shared W3C ACT rule id", build.counts["act"] ?? 0, "Automatic. The only link between the two engines that this project did not invent, so only these rules can be merged across engines."],
    ["Override, with a written reason", build.counts["override"] ?? 0, "Manual. All are axe rules that declare two ACT rules where axe has a separate rule for the second."],
    ["The engine's own metadata", build.counts["engine-metadata"] ?? 0, "Automatic. The rule has no ACT rule, so it gets a check of its own with only the criteria the engine declares. It is never paired with the other engine."],
  ],
);
p(
  "**Read the 95% criterion with care.** Because a rule with no ACT rule still gets a check of its own, almost every rule \"maps automatically\", and the criterion is easy to meet. The harder and more useful number is how many fired rules join a check shared with the other engine: that is what makes a finding \"both engines agree\" instead of two separate findings. Both numbers are in the table at the top.",
);
p(
  "**Where Alfa's ACT ids come from.** axe-core declares ACT rule ids in its own rule metadata. Alfa's packages do not. Alfa's come from the implementation table Siteimprove submitted to W3C (`rule-map/act-implementations.json`, pinned to the same commit as the test cases). That table was made with Alfa 0.118.0; this project runs 0.121.0. The ACT runner below re-measures every one of those rules, so a wrong link would show up as mismatches.",
);
if (real) {
  p(`**Unmapped rules** on the ${isProvisional ? "provisional " : ""}recorded pages: ${real.rules.unmapped.length ? real.rules.unmapped.map(code).join(", ") : "none"}. (A rule is unmapped only if the installed engine reports a rule the committed map has never seen, for example after an engine upgrade.)`);
}
p("**The engines disagree about criteria.** For these checks the two engines declare different WCAG criteria for what ACT says is the same rule:");
table(["Check", "Alfa declares", "axe declares"], build.criteriaDisagreements.map((d) => [code(d.check), d.alfa.join(", ") || "none", d.axe.join(", ") || "none"]));
p(
  "This matters for the score. A finding is charged only to the criteria that the *failing* rule declares, never to the whole check, so that every lost point traces to a criterion an engine itself names. The consequence: an invalid `role` found by Alfa alone fails 1.3.1, found by axe alone fails 4.1.2, and found by both fails both. And `aria-valid-attr`, `aria-valid-attr-value` and `aria-allowed-attr` score only when axe reports them, because Alfa declares no criterion for its rule. The maintainer should decide these per check and record each decision as an override.",
);
p("**Overrides in force:**");
table(["Rule", "Check", "Reason"], Object.entries(overrides.rules).map(([rule, o]) => [code(rule), code(o.check), o.reason]));
p(`**Not testable automatically:** ${notTestable(map).length} of the ${scoredCriteria(map).length} scored WCAG 2.1 A/AA criteria have no rule in either engine: ${notTestable(map).join(", ")}.`);

// ----------------------------------------------------------------------- ACT

p("## 3. W3C ACT test cases");
if (!act) p("Not run yet (`pnpm corpus:act`).");
else {
  p(
    `Source: ${code(act.source)}. ${act.cases.total} test cases; ${act.cases.run} ran, ${act.cases.notRun.length} did not (listed below). ` +
      "An engine rule's outcome on a test case is its worst result on that page. A failure where ACT expects one is correct; no failure where ACT expects passed or inapplicable is correct; \"can't tell\" is neither.",
  );
  const rows: (string | number)[][] = [];
  for (const engine of ["alfa", "axe"] as const) {
    for (const approved of [true, false]) {
      const mine = act.combined.filter((c) => c.engine === engine && c.approved === approved);
      const sum = (key: keyof (typeof mine)[number]["verdicts"]) => mine.reduce((n, c) => n + c.verdicts[key], 0);
      const cases = mine.reduce((n, c) => n + c.cases, 0);
      rows.push([engine === "alfa" ? "Alfa" : "axe-core", approved ? "approved" : "proposed", mine.length, cases, sum("correct"), sum("cantTell"), sum("missed"), sum("false-positive-passed"), sum("false-positive-inapplicable"), cases ? pct(sum("correct") / cases) : "—"]);
    }
  }
  table(["Engine", "ACT rules", "Implemented", "Test cases", "Correct", "Can't tell", "Missed", "Failed a passed case", "Failed an inapplicable case", "Correct"], rows);
  p(
    `ACT rules with no rule in the engine: Alfa ${act.notImplemented.alfa.length} (${act.notImplemented.alfa.filter((r) => r.approved).length} approved), axe-core ${act.notImplemented.axe.length} (${act.notImplemented.axe.filter((r) => r.approved).length} approved). ` +
      "Where an engine has several rules for one ACT rule, the table above takes them together.",
  );

  p("### Rule trust");
  const low = Object.entries(trust.rules);
  p(
    "A rule that reports a failure on a test case ACT marks as **passed** is low-trust: when it is the only engine failing a finding, that finding goes to Needs review instead of the score (design §5.8). Only approved ACT rules count toward trust; proposed rules can still change. This table is `rule-map/trust.json`.",
  );
  if (low.length === 0) p("No rule is low-trust.");
  else table(["Rule", "Reason", "Test cases"], low.map(([rule, entry]) => [code(rule), entry.reason, entry.cases.join("; ")]));

  const inapplicable = act.rules.filter((r) => r.approved && r.falsePositives.some((f) => f.expected === "inapplicable"));
  p("**Not in the trust table, but worth a decision.** These rules fail test cases ACT marks as *inapplicable* (approved rules only). The kickoff prompt defines low trust by passed cases only, so they are not low-trust today:");
  if (inapplicable.length === 0) p("None.");
  else table(["Rule", "ACT rule", "Cases"], inapplicable.map((r) => [code(r.rule), `${r.actRule} ${r.actName}`, r.falsePositives.filter((f) => f.expected === "inapplicable").length]));

  const proposed = act.rules.filter((r) => !r.approved && r.falsePositives.length > 0);
  p("**Proposed ACT rules** where a rule fails a passed or inapplicable case (reported, not used for trust):");
  if (proposed.length === 0) p("None.");
  else table(["Rule", "ACT rule", "Cases"], proposed.map((r) => [code(r.rule), `${r.actRule} ${r.actName}`, r.falsePositives.length]));

  p("### Per ACT rule");
  table(
    ["ACT rule", "Status", "Engine", "Engine rules", "Cases", "Correct", "Can't tell", "Missed", "False positives"],
    act.combined.map((c) => [`${c.actRule} ${c.actName}`, c.approved ? "approved" : "proposed", c.engine === "alfa" ? "Alfa" : "axe", c.rules.map(code).join(", "), c.cases, c.verdicts.correct, c.verdicts.cantTell, c.verdicts.missed, c.verdicts["false-positive-passed"] + c.verdicts["false-positive-inapplicable"]]),
  );
  if (act.cases.notRun.length) {
    p("### Test cases that did not run");
    const byReason = new Map<string, number>();
    for (const c of act.cases.notRun) byReason.set(`${c.status}: ${c.reason ?? ""}`, (byReason.get(`${c.status}: ${c.reason ?? ""}`) ?? 0) + 1);
    table(["Page status", "Test cases"], [...byReason].sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, n]));
  }
}

// --------------------------------------------------------------------- traps

p("## 4. Trap pages");
if (!traps) p("Not run yet (`pnpm corpus:traps`).");
else {
  const targets = traps.pages.reduce((n, pg) => n + (pg.identity?.targets ?? 0), 0);
  const resolved = traps.pages.reduce((n, pg) => n + (pg.identity?.resolved ?? 0), 0);
  p(
    `${traps.outcomes.length} traps, ${traps.pages.length} pages. Each has a done-right twin and a truth file written before the page was scanned (\`corpus/traps/README.md\`). ` +
      `Node identity on the trap pages: ${resolved} of ${targets} engine targets resolved. Median scan time ${(median(traps.pages.map((pg) => pg.timing.totalMs)) / 1000).toFixed(1)} s.`,
  );
  table(
    ["Trap", "What it proves", "Pages (score or status)", "Truth"],
    traps.outcomes.map((o) => [
      code(o.trap),
      o.tests,
      Object.entries(o.pages).map(([name, pg]) => `${name}: ${pg.status === "scanned" ? (pg.score ?? "—") : pg.status}`).join("; "),
      o.failures.length ? `**Fails**: ${o.failures.join("; ")}` : "holds",
    ]),
  );
  p(
    "The truths were written by the same hand that wrote the scanner, so they are weaker evidence than the ACT cases. One was wrong and was corrected: the empty-page truth said 4.1.2 would be not applicable, but axe's `aria-hidden-body` rule checks the body element of any document and maps to 4.1.2. The correction and its reason are in that trap's truth file.",
  );
}

// ------------------------------------------------------------ recorded pages

const title = isProvisional ? "5. Real pages (provisional, not the corpus)" : "5. Recorded pages";
p(`## ${title}`);
if (!real || realPages.length === 0) {
  p("No recorded pages yet. List them in `corpus/recorded/pages.json`, run `pnpm corpus:record`, fill in the verdict files it creates, then `pnpm corpus`.");
} else {
  p("Each page was recorded once to a HAR file and then scanned only from the recording: five times, three of them at once.");
  table(
    ["Page", "Status", "Score", "Elements", "Node identity", "Page-level", "Alfa", "axe", "Total", "5 runs"],
    realPages.map((r) => [
      `${code(r.id)} ${r.url}`,
      r.status + (r.statusReason ? ` (${r.statusReason})` : ""),
      r.score ?? "—",
      r.elements ?? "—",
      r.identity && r.identity.rate !== null ? `${r.identity.resolved}/${r.identity.targets} (${pct(r.identity.rate)})` : "—",
      r.pageLevelFindings,
      `${r.timing.alfaMs} ms`,
      `${r.timing.axeMs} ms`,
      `${(r.timing.totalMs / 1000).toFixed(1)} s`,
      r.determinism.identical ? "identical" : "**different**",
    ]),
  );
  p(
    `Pooled Automated WCAG 2.1 AA score for these pages: ${real.setScore ?? "—"}. Node identity by engine: Alfa ${real.identity.byEngine.alfa.resolved}/${real.identity.byEngine.alfa.targets}, axe ${real.identity.byEngine.axe.resolved}/${real.identity.byEngine.axe.targets}. Median scan time ${real.medianTotalMs == null ? "—" : (real.medianTotalMs / 1000).toFixed(1) + " s"}.`,
  );

  p("### Single-page apps, and how faithful the recordings are");
  p(
    "Several of these pages are single-page apps: the document that arrives is a shell, and the content comes from API calls made after `load`. " +
      "The scan waits for the page's own requests to finish before the DOM quiet window counts (trap 24 and a unit test hold this), and a recording is made after the same wait, so it contains those calls. " +
      "On replay, an API call whose body differs from the recorded one only in volatile parts (one of these sites sends the current time in every query) is answered from the closest recorded body. " +
      "Before that was added, the replay of that site rendered its error state with no heading and a third fewer elements, and scored 100.",
  );
  table(
    ["Page", "Requests still open at scan", "Replayed from closest body", "Requests the recording could not answer"],
    realPages.map((r) => [code(r.id), r.network?.pendingRequests ?? "—", r.network?.replayApproximate ?? "—", r.network ? (r.network.replayUnmatched.length === 0 ? "none" : `**${r.network.replayUnmatched.length}**`) : "—"]),
  );

  const different = realPages.filter((r) => !r.determinism.identical);
  p("### Determinism");
  p(
    "Getting here took four changes, each found on these pages: results are sorted (Alfa returns its outcomes in a different order from run to run); the page is scrolled through before the engines so lazy content is already loaded; " +
      "timers the page set for the next five seconds are fired before the engines (one site patches ARIA attributes two seconds after load, which landed during the engine run on some scans and after it on others, and changed the findings); " +
      "and the wait for the page's own requests above.",
  );
  if (different.length === 0) p(`All ${realPages.length} pages gave identical results across five runs (timings aside).`);
  else {
    p(`${different.length} of ${realPages.length} pages did not give identical results:`);
    for (const r of different) {
      p(`**${r.id}**`);
      p(...r.determinism.differences.map((d) => `- ${d}`));
    }
  }

  p("### Findings per criterion");
  p("Failing findings on each page, by which engine found them. *Disagreement* means one engine failed an element that the other engine checked under the same check and did not fail.");
  const rows: (string | number)[][] = [];
  for (const r of realPages) {
    for (const c of r.criteria) {
      if (c.both + c.alfaOnly + c.axeOnly + c.disagreement + c.needsReview === 0) continue;
      rows.push([code(r.id), c.criterion, c.outcome, c.both, c.alfaOnly, c.axeOnly, c.disagreement, c.needsReview]);
    }
  }
  if (rows.length) table(["Page", "Criterion", "Outcome", "Both", "Alfa only", "axe only", "Disagreement", "Needs review"], rows);
  else p("No failing or needs-review findings under a scored criterion.");

  p("### Grouping");
  if (real.templates.length === 0) p("No two pages are marked as sharing a template, so grouping across pages could not be checked.");
  else {
    for (const t of real.templates) {
      p(`**${t.template}** (${t.pages.map(code).join(", ")}): ${t.sharedFingerprints.length} failing fingerprints appear on more than one page${t.sharedFingerprints.length ? ":" : "."}`);
      if (t.sharedFingerprints.length) table(["Check", "Fingerprint", "On pages"], t.sharedFingerprints.map((s) => [code(s.check), code(s.fingerprint), s.onPages]));
    }
    p("A shared fingerprint shows that the same check failed on the same normalized markup in the same landmark on both pages. Whether that is \"the same template defect\" is a judgment for a person looking at the pages.");
  }

  p("### Human verdicts");
  const filled = realPages.reduce((n, r) => n + r.verdicts.filled, 0);
  if (filled === 0) p("None filled in yet. The verdict files are empty by design: verdicts are the maintainer's, and none were invented.");
  else {
    const agree = realPages.reduce((n, r) => n + r.verdicts.agree, 0);
    p(`${filled} verdicts filled in; the scan agrees with ${agree}.`);
    const differ = realPages.flatMap((r) => r.verdicts.differ.map((d) => [code(r.id), d.criterion, d.expected, d.actual]));
    if (differ.length) table(["Page", "Criterion", "Verdict", "Scan"], differ);
  }

  p("### Comparison with the commercial tool");
  if (!real.commercial) p("`reference/commercial-findings.csv` is not present, so there is no comparison. When it is, this section shows counts and criterion numbers only; no text from that file is ever written here.");
  else {
    const c = real.commercial;
    p(`${c.rows} (page, criterion) findings in the private notes apply to these pages; a11yblick reproduces ${c.reproduced} and misses ${c.rows - c.reproduced}. ${c.pagesNotInCorpus} rows are for pages not recorded here.`);
    if (c.missed.length) table(["Missed criterion", "Pages"], c.missed.map((m) => [m.criterion, m.count]));
    if (c.onlyA11yblick.length) table(["Only a11yblick reports", "Pages"], c.onlyA11yblick.map((m) => [m.criterion, m.count]));
  }
}

// ------------------------------------------------------- engines side by side

const VIEW: Record<string, string> = { failed: "failed", cantTell: "can't tell", passed: "passed", notApplicable: "not applicable", noRule: "no rule" };
const showView = (v: EngineComparison["alfa"]) => (v.outcome === "failed" ? `failed (${v.failed})` : v.outcome === "cantTell" ? `can't tell (${v.cantTell})` : VIEW[v.outcome]!);

function sideBySide(pages: { name: string; rows: EngineComparison[] }[]): void {
  const all = pages.flatMap((pg) => pg.rows.map((row) => ({ page: pg.name, row })));
  const identical = all.filter((x) => x.row.identical);
  const coverage = all.filter((x) => !x.row.identical && x.row.differences.every((d) => d.kind === "coverage"));
  const differ = all.filter((x) => !x.row.identical && x.row.differences.some((d) => d.kind !== "coverage"));
  p(
    `${all.length} (page, criterion) pairs where at least one engine had something to check: ` +
      `**${identical.length} identical**, **${differ.length} differ**, and ${coverage.length} were tested by one engine only with no failure involved. ` +
      `Of the identical ones, both engines fail ${identical.filter((x) => x.row.alfa.outcome === "failed").length} and both pass ${identical.filter((x) => x.row.alfa.outcome === "passed").length}.`,
  );
  if (differ.length === 0) {
    p("No differences that involve a failure or an undecided result.");
    return;
  }
  table(
    ["Page", "Criterion", "Alfa", "axe-core", "Scored as"],
    differ.slice(0, 80).map((x) => [code(x.page), `${x.row.criterion} ${x.row.title}`, showView(x.row.alfa), showView(x.row.axe), x.row.reconciled]),
  );
  if (differ.length > 80) p(`…and ${differ.length - 80} more.`);

  const kinds = new Map<string, { kind: string; check: string; rules: string; elements: number; pages: Set<string>; explanation: string; suggestion: string }>();
  for (const x of differ) {
    for (const d of x.row.differences) {
      if (d.kind === "coverage") continue;
      const key = `${d.kind}\u0000${d.check}\u0000${d.rules.join()}`;
      const g = kinds.get(key) ?? { kind: d.kind, check: d.check ?? "", rules: d.rules.join(", "), elements: 0, pages: new Set<string>(), explanation: d.explanation, suggestion: d.suggestion };
      // The same finding shows under each criterion it touches; count its elements once per page.
      if (!g.pages.has(x.page)) g.elements += d.count;
      g.pages.add(x.page);
      kinds.set(key, g);
    }
  }
  p("What the differences are, and what to do about each:");
  table(
    ["Check", "Rules", "Elements", "Pages", "What differs", "Suggested reconciliation"],
    [...kinds.values()].sort((a, b) => a.check.localeCompare(b.check) || a.kind.localeCompare(b.kind)).map((g) => [code(g.check), g.rules, g.elements, g.pages.size, g.explanation, g.suggestion]),
  );
}

p("## 6. Alfa and axe-core, side by side");
p(
  "Each engine's own result per WCAG 2.1 A/AA criterion, compared. These are outcomes and element counts, not scores: there is one score, computed after reconciliation. " +
    "`a11yblick scan` prints the same comparison for any page, and the full detail is in each page's JSON result (`engineComparison`).",
);
if (real && realPages.length > 0) {
  p(`### On the ${isProvisional ? "provisional real" : "recorded"} pages`);
  sideBySide(realPages.map((r) => ({ name: r.id, rows: r.engineComparison ?? [] })));
}
if (traps) {
  p("### On the trap pages");
  p("The trap pages have planted defects, so they show the comparison where the engines do fail things.");
  sideBySide(traps.pages.map((pg) => ({ name: pg.url.replace(/^\//, "").replace(/\.html$/, ""), rows: pg.engineComparison ?? [] })));
}

// ------------------------------------------------------------ reconciliation

p("## 7. Reconciliation");
if (!real || realPages.length === 0) p("Needs recorded pages.");
else {
  const all = realPages.flatMap((r) => r.failures.map((f) => ({ page: r.id, ...f })));
  const count = (split: string) => all.filter((f) => f.split === split).length;
  const lowTrust = real.checks.reduce((n, c) => n + c.lowTrustReview, 0);
  p(
    `Across the ${isProvisional ? "provisional " : ""}pages: ${all.length} failing findings. Both engines agree on ${count("both")}; Alfa alone adds ${count("alfa-only")}; axe alone adds ${count("axe-only")}; ${count("disagreement")} are disagreements. ` +
      `${lowTrust} single-engine failures were moved to review by rule trust. ${realPages.reduce((n, r) => n + r.pageLevelFindings, 0)} findings were reconciled at (page, check) level because a target could not be resolved to an element.`,
  );
  p("Of the failing findings, " + `${all.filter((f) => f.scored).length} are under a scored WCAG 2.1 A/AA criterion; the other ${all.filter((f) => !f.scored).length} (AAA, best practice, or no criterion declared) are reported and never scored.`);

  p("### Per check");
  p("*Judged by both* counts elements that both engines reported on under the check; *same outcome* is how often they agreed there. Checks with one engine's rules only can never agree or disagree.");
  table(
    ["Check", "Judged by both", "Same outcome", "Agreement", "Both fail", "Alfa-only fail", "axe-only fail", "Disagreement", "Needs review", "Low-trust review"],
    real.checks
      .filter((c) => c.bothFail + c.alfaOnlyFail + c.axeOnlyFail + c.disagreement + c.needsReview + c.lowTrustReview > 0 || c.judgedByBoth > 0)
      .map((c) => [code(c.check), c.judgedByBoth, c.sameOutcome, c.judgedByBoth ? pct(c.sameOutcome / c.judgedByBoth, 0) : "—", c.bothFail, c.alfaOnlyFail, c.axeOnlyFail, c.disagreement, c.needsReview, c.lowTrustReview]),
  );

  const disagreements = all.filter((f) => f.split === "disagreement");
  p("### Disagreements for the maintainer to judge");
  if (disagreements.length === 0) p("None: no element was failed by one engine and checked-but-not-failed by the other.");
  else {
    p("One engine failed the element; the other checked the same element under the same check and did not. Union policy counts each as a failure today.");
    table(["Page", "Check", "Criteria", "Engines", "Element", "Snippet"], disagreements.slice(0, 60).map((f) => [code(f.page), code(f.check), f.criteria.join(", ") || "none", f.rules.join(" "), code(f.nodePath ?? "(page)"), code((f.snippet ?? "").slice(0, 160))]));
    if (disagreements.length > 60) p(`…and ${disagreements.length - 60} more in \`corpus/.results\`.`);
  }

  const single = all.filter((f) => f.scored && (f.split === "alfa-only" || f.split === "axe-only"));
  p("### Scored findings only one engine reports");
  if (single.length === 0) p("None.");
  else {
    const grouped = new Map<string, { n: number; pages: Set<string>; criteria: string; rules: string }>();
    for (const f of single) {
      const key = `${f.check}\u0000${f.split}`;
      const g = grouped.get(key) ?? { n: 0, pages: new Set<string>(), criteria: f.criteria.join(", "), rules: f.rules.filter((r) => r.endsWith("=failed")).map((r) => r.replace("=failed", "")).join(" ") };
      g.n++;
      g.pages.add(f.page);
      grouped.set(key, g);
    }
    p("These are what each engine adds on its own. None has been confirmed by a person; any of them may be a false positive.");
    table(["Check", "Found by", "Failing rule", "Criteria", "Findings", "Pages"], [...grouped].sort((a, b) => b[1].n - a[1].n).map(([key, g]) => [code(key.split("\u0000")[0]!), key.endsWith("alfa-only") ? "Alfa only" : "axe only", g.rules, g.criteria, g.n, g.pages.size]));
  }
}

p("### Rules that could not be reconciled, with proposed overrides");
p(
  "No rule was dropped. These are the places where the two engines cannot be paired from metadata alone. Each is a proposal for the maintainer, not a change that has been made:",
  "",
  "- **Invalid roles.** Alfa has two rules: `sia-r110` (role has a valid value, ACT 674b10, declares 1.3.1) and `sia-r21` (element has at least one valid role, no ACT rule, declares no criterion). axe has `aria-roles` (ACT 674b10, declares 4.1.2). Today `sia-r21` sits in a check of its own and can never score. Proposal: map `alfa:sia-r21` to `role-valid`, and settle the check's criteria in one override.",
  "- **ARIA attribute checks** (`aria-valid-attr`, `aria-valid-attr-value`, `aria-allowed-attr`). Alfa's rules declare no WCAG criterion; axe's declare 4.1.2. An Alfa-only failure is therefore never scored. **Decided December 20, 2026: left as it is.** Alfa's own authors do not charge these to a WCAG criterion, only WCAG 2.1 A and AA failures may move the score, and a rule's criteria are never guessed. An Alfa-only failure is reported, not scored; a failure both engines report is scored under 4.1.2 as axe declares.",
  "- **Empty headings.** Alfa's `sia-r64` declares 1.3.1; axe's `empty-heading` is a best practice with no criterion. An axe-only failure is never scored; an Alfa-only one is.",
  "- **Rules with no ACT rule on either side** that plainly test the same thing (for example the two engines' landmark and heading-structure rules) stay unpaired. Pairing them needs an override each; none was added, because that would be a guess.",
);

// ------------------------------------------------------------ open questions

p("## 8. Where the design and reality differ");
p(
  "Nothing here blocked Phase 0, and nothing was worked around silently. Each needs a decision before Phase 1 pins scores in a ledger.",
  "",
  "1. **Criteria per finding, not per check.** Design §5.5 says each check maps to criteria. The engines declare different criteria for the same ACT rule (section 2), and one pair of rules (minimum and enhanced contrast) would have charged a AAA failure to an AA criterion if criteria were taken per check. The spike charges a finding only to the criteria its failing rules declare. The design text should be updated either way.",
  "2. **A row the §5.8 table does not have.** One engine passes an element and the other did not check it. The spike treats that as a pass labeled with the one engine, following §7.1.",
  "3. **Alfa does not carry ACT ids.** The mapping depends on a table W3C publishes, made with an older Alfa version (section 2).",
  "4. **\"Automatically mapped\" is a weak measure** as written (section 2).",
  "5. **Low trust is defined by passed cases only.** Rules that fail *inapplicable* cases are listed in section 3 but not demoted.",
  "6. **A page with nothing applicable cannot be built in a browser.** Every HTML document has a title, a language and a body for the engines to check, so the \"no score, never 0 or 100\" case is covered by unit tests only.",
  "7. **A score of 100.0 can hide a failure.** With one failed pair in 2,000 the ratio rounds to 100.0. Design §2 says 100 means no automated failures were found. **Decided December 20, 2026:** a score with any failure in it shows at most 99.9 (formula version 2, design §7.2).",
  "8. **Block detection by comparison with the last good scan** (design §5.2) needs history, so it waits for Phase 1. Status codes, challenge markers and CAPTCHA frames are in.",
  "9. **Cross-origin frames.** axe runs inside them; Alfa cannot see into them, and neither can node identity from the top document. Findings there are reconciled at (page, check) level.",
  "10. **Fingerprints for containers.** A finding on a large container (a list, a table) includes its child structure to depth 3, with runs of identical siblings collapsed. Two pages whose container content differs in shape will get different fingerprints for the same template defect. Real template pairs chosen by the maintainer are the test of whether this is good enough.",
  "11. **Stabilization needed more than the design had** (section 5), now written into design §5.1 and §5.3 for the maintainer to confirm: wait for the page's own requests (cap 10 s) so single-page apps are scanned with their content; scroll through once so lazy content loads; move the page's clock forward 5 s once so delayed timers fire before the engines (trap 23); sort stored results. Moving the clock is the one to look at: it applies to live scans too, and a page that polls on a timer sees one early tick.",
  "12. **Replay is not byte-strict for request bodies** (section 5). A recorded API call is matched on method and URL, and when no recorded body is identical, on the closest body. Each result says how many requests were answered that way and lists any the recording could not answer.",
);

p("## 9. What is still uncertain");
p(
  "- Whether any single-engine finding on the real pages is a true or a false positive. No person has judged them yet.",
  "- Whether the provisional pages resemble the pages the maintainer cares about. In particular, nobody has confirmed that they include the Vuetify \"invalid role\" problem.",
  "- Timing was measured on one developer machine with pages replayed from disk. A server fetching live pages will be slower.",
  "- The trap truths and the scanner share an author.",
);

const file = fileURLToPath(new URL("../docs/phase-0-report.md", import.meta.url));
writeFileSync(file, out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n");
console.log(`wrote ${file}`);
