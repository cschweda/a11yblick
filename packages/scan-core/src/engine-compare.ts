import { scoredCriteria } from "./rule-map.ts";
import type { RuleMap } from "./rule-map.ts";
import type { CriterionOutcome, EngineId, Finding, NormalizedResult, Outcome } from "./types.ts";

// Alfa's results and axe-core's results, side by side, per criterion: where
// they are the same, and where they differ, what the difference is and what
// could be done about it. Outcomes and counts only. There is no per-engine
// score, and there never will be (AGENTS.md rule 6): the score is computed
// once, from the reconciled findings.

/** What one engine, on its own, says about one criterion on one page. */
export interface EngineView {
  /** `noRule`: the engine has no rule for this criterion at all */
  outcome: "failed" | "cantTell" | "passed" | "notApplicable" | "noRule";
  /** elements, counted once per check */
  failed: number;
  cantTell: number;
  passed: number;
}

export type DifferenceKind =
  | "no-counterpart"
  | "out-of-scope-for-other"
  | "other-passed"
  | "other-unsure"
  | "unsure"
  | "low-trust"
  | "criteria-differ"
  /** neither engine failed it: a11yblick's own check did */
  | "own-check"
  /** an engine failed it, and the W3C's own rule passes it (exceptions.ts) */
  | "w3c-exception"
  | "coverage";

export interface Difference {
  kind: DifferenceKind;
  check: string | null;
  /** how many elements */
  count: number;
  rules: string[];
  explanation: string;
  suggestion: string;
}

export interface EngineComparison {
  criterion: string;
  title: string;
  alfa: EngineView;
  axe: EngineView;
  /** the outcome that is scored, after reconciliation */
  reconciled: CriterionOutcome;
  identical: boolean;
  differences: Difference[];
}

const NAME: Record<EngineId, string> = { alfa: "Alfa", axe: "axe-core" };
const other = (engine: EngineId): EngineId => (engine === "alfa" ? "axe" : "alfa");
const WEIGHT: Record<Outcome, number> = { failed: 3, cantTell: 2, passed: 1, inapplicable: 0 };

function view(engine: EngineId, criterion: string, results: NormalizedResult[], map: RuleMap): EngineView {
  // One element counts once per check, at its worst outcome.
  const worst = new Map<string, Outcome>();
  for (const r of results) {
    if (r.engine !== engine || r.outcome === "inapplicable" || !r.criteria.includes(criterion)) continue;
    const key = `${r.check}\u0000${r.nodePath ?? `?${worst.size}`}`;
    const seen = worst.get(key);
    if (!seen || WEIGHT[r.outcome] > WEIGHT[seen]) worst.set(key, r.outcome);
  }
  const out: EngineView = { outcome: "notApplicable", failed: 0, cantTell: 0, passed: 0 };
  for (const outcome of worst.values()) {
    if (outcome === "failed") out.failed++;
    else if (outcome === "cantTell") out.cantTell++;
    else out.passed++;
  }
  if (out.failed) out.outcome = "failed";
  else if (out.cantTell) out.outcome = "cantTell";
  else if (out.passed) out.outcome = "passed";
  else {
    const hasRule = Object.entries(map.rules).some(([key, info]) => key.startsWith(`${engine}:`) && info.criteria.includes(criterion));
    out.outcome = hasRule ? "notApplicable" : "noRule";
  }
  return out;
}

function rulesOf(finding: Finding, engine: EngineId, outcome?: Outcome): string[] {
  return finding.rules.filter((r) => r.engine === engine && (!outcome || r.outcome === outcome)).map((r) => r.ruleId);
}

function checkRules(map: RuleMap, check: string, engine: EngineId): string[] {
  return (map.checks[check]?.rules ?? []).filter((r) => r.startsWith(`${engine}:`)).map((r) => r.slice(engine.length + 1));
}

/** For a result no verdict is known of yet; where verdicts are kept, they are told in its place. */
const TO_A_PERSON = "It goes to Needs review, for a person to judge, and is not counted as a failure.";

/** Why a failure only an unproven rule reports is not in the score. What became of it is told beside this, from the verdicts. */
export const lowTrustWhy = (engine: string): string =>
  `Only ${engine} reports a failure on these elements. The rule behind it has reported failures on W3C test pages whose published answer is “passed”, so its report alone is not counted as a failure. It is put to a person to decide.`;

interface Classified {
  kind: DifferenceKind;
  rules: string[];
  explanation: string;
  suggestion: string;
}

/** Why the two engines differ on one finding, under one criterion. */
function classify(finding: Finding, criterion: string, map: RuleMap): Classified | null {
  const { alfa, axe } = finding.engines;
  if (finding.exception) {
    return {
      kind: "w3c-exception",
      rules: [],
      explanation: `One engine fails these elements, and the W3C's own rule for the same check (${finding.exception}) passes them. They are not in the score as failures.`,
      suggestion: "Nothing to reconcile: the W3C's rule decides. Every such exception is listed, with its reason, on the public technical page.",
    };
  }
  if (finding.outcome === "passed") return null;

  if (finding.label === "low-trust-review" && finding.lowTrust) {
    const engine = alfa === "failed" ? "alfa" : "axe";
    return {
      kind: "low-trust",
      rules: finding.lowTrust.rules,
      explanation: lowTrustWhy(NAME[engine]),
      suggestion: TO_A_PERSON,
    };
  }

  if (alfa === "failed" && axe === "failed") {
    // Same element, same verdict. They can still disagree about what it costs.
    const declares = (engine: EngineId) => finding.rules.some((r) => r.engine === engine && r.outcome === "failed" && (map.rules[`${engine}:${r.ruleId}`]?.criteria ?? []).includes(criterion));
    const a = declares("alfa");
    const x = declares("axe");
    if (a === x) return null;
    const charging = a ? "alfa" : "axe";
    return {
      kind: "criteria-differ",
      rules: [...rulesOf(finding, "alfa", "failed").map((r) => `alfa:${r}`), ...rulesOf(finding, "axe", "failed").map((r) => `axe:${r}`)],
      explanation: `Both engines fail these elements, but only ${NAME[charging]}'s rule names ${criterion}. ${NAME[other(charging)]}'s rule for the same check names different criteria.`,
      suggestion: `Decide once which criteria the check "${finding.check}" belongs to, and record it as a check override in rule-map/overrides.json.`,
    };
  }

  // One engine fails the element, but under other criteria than this one.
  // Under this criterion its failure does not count, and must not be
  // described as if it did.
  const declaresHere = (engine: EngineId, outcome: Outcome) =>
    finding.rules.some((r) => r.engine === engine && r.outcome === outcome && (map.rules[`${engine}:${r.ruleId}`]?.criteria ?? []).includes(criterion));
  for (const engine of ["alfa", "axe"] as const) {
    const quiet = other(engine);
    if (finding.engines[engine] !== "failed" || finding.engines[quiet] === "failed" || declaresHere(engine, "failed")) continue;
    const theirs = declaresHere(quiet, "cantTell") ? "could not decide about them" : declaresHere(quiet, "passed") ? "passed them" : "has nothing on them";
    return {
      kind: "criteria-differ",
      rules: [...rulesOf(finding, engine, "failed").map((r) => `${engine}:${r}`), ...rulesOf(finding, quiet).map((r) => `${quiet}:${r}`)],
      explanation: `${NAME[engine]} fails these elements, but its rule does not name ${criterion}, so the failure is not charged here. Under ${criterion}, ${NAME[quiet]} ${theirs}.`,
      suggestion: `Decide once which criteria the check "${finding.check}" belongs to, and record it as a check override in rule-map/overrides.json. Until then the failure counts only under the criteria ${NAME[engine]}'s rule names, if any.`,
    };
  }

  const failing: EngineId | null = alfa === "failed" ? "alfa" : axe === "failed" ? "axe" : null;
  if (failing) {
    const quiet = other(failing);
    const rules = rulesOf(finding, failing, "failed").map((r) => `${failing}:${r}`);
    const theirs = finding.engines[quiet];
    if (theirs === "passed") {
      return {
        kind: "other-passed",
        rules: [...rules, ...rulesOf(finding, quiet, "passed").map((r) => `${quiet}:${r}`)],
        explanation: `${NAME[failing]} fails these elements. ${NAME[quiet]} checked the same elements under the same check and passed them.`,
        suggestion: `A direct disagreement: a person has to judge it. Until then it counts as a failure, labeled "${NAME[failing]} only". If ${NAME[failing]} is wrong here repeatedly, mark the findings false positive and add a trust override for its rule.`,
      };
    }
    if (theirs === "cantTell") {
      return {
        kind: "other-unsure",
        rules: [...rules, ...rulesOf(finding, quiet, "cantTell").map((r) => `${quiet}:${r}`)],
        explanation: `${NAME[failing]} fails these elements. ${NAME[quiet]} checked them and could not decide.`,
        suggestion: `Counts as a failure. Nothing to do unless ${NAME[failing]}'s result looks wrong on inspection.`,
      };
    }
    const counterpart = checkRules(map, finding.check, quiet);
    if (counterpart.length === 0) {
      return {
        kind: "no-counterpart",
        rules,
        explanation: `Only ${NAME[failing]} has a rule for this check. ${NAME[quiet]} does not test it, so there is nothing to compare.`,
        suggestion: `Nothing to reconcile. The failure counts, labeled "${NAME[failing]} only". Spot-check a few to confirm the rule suits this site.`,
      };
    }
    return {
      kind: "out-of-scope-for-other",
      rules: [...rules, ...counterpart.map((r) => `${quiet}:${r}`)],
      explanation: `${NAME[failing]} fails these elements. ${NAME[quiet]} has a rule for the same check (${counterpart.join(", ")}) but did not treat these elements as in its scope.`,
      suggestion: `Look at one of the elements. If ${NAME[failing]} is right, keep the finding. If it is not, mark it false positive; a pattern of those justifies a trust override for ${rules.join(", ")}.`,
    };
  }

  const unsure: EngineId = alfa === "cantTell" ? "alfa" : "axe";
  if (alfa === "cantTell" && axe === "cantTell") return null; // both unsure: the same answer
  const quiet = other(unsure);
  const theirs = finding.engines[quiet];
  return {
    kind: "unsure",
    rules: rulesOf(finding, unsure, "cantTell").map((r) => `${unsure}:${r}`),
    explanation:
      `${NAME[unsure]} could not decide about these elements; ${NAME[quiet]} ` +
      (theirs === "passed" ? "passed them." : checkRules(map, finding.check, quiet).length ? "did not treat them as in its scope." : "has no rule for this check."),
    suggestion: TO_A_PERSON,
  };
}

/**
 * Per scored criterion, each engine's own result and how they compare. Rows
 * where neither engine has anything applicable are left out.
 */
export function compareEngines(results: NormalizedResult[], findings: Finding[], criteria: { criterion: string; outcome: CriterionOutcome }[], map: RuleMap): EngineComparison[] {
  const titles = new Map(scoredCriteria(map).map((c) => [c.id, c.title]));
  const rows: EngineComparison[] = [];
  for (const { criterion, outcome } of criteria) {
    const alfa = view("alfa", criterion, results, map);
    const axe = view("axe", criterion, results, map);
    const applies = (v: EngineView) => v.outcome !== "notApplicable" && v.outcome !== "noRule";
    if (!applies(alfa) && !applies(axe)) continue;

    const groups = new Map<string, Difference>();
    for (const finding of findings) {
      if (finding.label === "own-check") {
        if (!finding.criteria.includes(criterion)) continue;
        const group = groups.get(finding.check);
        if (group) group.count++;
        else
          groups.set(finding.check, {
            kind: "own-check",
            check: finding.check,
            count: 1,
            rules: [],
            explanation: finding.check === "colour-pair" ? "Neither engine tests for this: a11yblick's own check does. The page sets one of text color and background color and not the other, a failure the W3C documents (technique F24)." : "Neither engine failed these: a11yblick's own check did. The image's description is a file name, a failure the W3C documents (technique F30). The engines ask only whether there is a description.",
            suggestion: "Nothing to reconcile: it is one failure in the score, and is charged to neither engine.",
          });
        continue;
      }
      const touches = finding.rules.some((r) => (map.rules[`${r.engine}:${r.ruleId}`]?.criteria ?? []).includes(criterion));
      if (!touches) continue;
      const why = classify(finding, criterion, map);
      if (!why) continue;
      const key = `${why.kind}\u0000${finding.check}\u0000${why.rules.join()}`;
      const group = groups.get(key);
      if (group) group.count++;
      else groups.set(key, { kind: why.kind, check: finding.check, count: 1, rules: why.rules, explanation: why.explanation, suggestion: why.suggestion });
    }
    const differences = [...groups.values()].sort((a, b) => a.kind.localeCompare(b.kind) || (a.check ?? "").localeCompare(b.check ?? ""));

    // Same answer from both, and nothing underneath that differs.
    const identical = alfa.outcome === axe.outcome && differences.length === 0;
    if (!identical && differences.length === 0) {
      const only: EngineId = applies(alfa) && !applies(axe) ? "alfa" : !applies(alfa) && applies(axe) ? "axe" : alfa.passed >= axe.passed ? "alfa" : "axe";
      const quiet = other(only);
      const quietView = quiet === "alfa" ? alfa : axe;
      differences.push({
        kind: "coverage",
        check: null,
        count: 0,
        rules: [],
        explanation:
          quietView.outcome === "noRule"
            ? `Only ${NAME[only]} has rules for ${criterion}. ${NAME[quiet]} has none.`
            : `Only ${NAME[only]} found something to check for ${criterion} on this page; ${NAME[quiet]}'s rules did not apply, or the two engines' passing results are on different elements.`,
        suggestion: "Nothing to reconcile: no failure is involved.",
      });
    }
    rows.push({ criterion, title: titles.get(criterion) ?? "", alfa, axe, reconciled: outcome, identical, differences });
  }
  return rows;
}
