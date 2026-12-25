import { ruleKey } from "./engines/engine.ts";
import { fingerprint } from "./fingerprint.ts";
import { levelOf, scoredCriteria } from "./rule-map.ts";
import type { RuleMap, TrustTable } from "./rule-map.ts";
import type {
  AgreementLabel,
  EngineId,
  EngineView,
  Finding,
  FindingRule,
  NormalizedResult,
  Outcome,
  ReconciledOutcome,
} from "./types.ts";

// Merge and reconcile (design §5.5, §5.8).
//
// Results from both engines for the same element and the same check become
// one finding. The two engines' outcomes are then combined by the §5.8 table.

const SEVERITY: Record<EngineView, number> = { failed: 4, cantTell: 3, passed: 2, inapplicable: 1, none: 0 };

function worst(a: EngineView, b: EngineView): EngineView {
  return SEVERITY[a] >= SEVERITY[b] ? a : b;
}

/**
 * The §5.8 table, row for row. "none" is "didn't check": the engine reported
 * nothing for this element under this check.
 *
 * One case the table does not list: one engine passes and the other did not
 * check or found it not applicable. §7.1 settles it ("at least one check was
 * applicable, and none failed"), so it is a pass, labeled with the one engine.
 */
export function reconcile(alfa: EngineView, axe: EngineView): { outcome: ReconciledOutcome; label: AgreementLabel } | null {
  const quiet = (v: EngineView) => v === "passed" || v === "inapplicable" || v === "none";
  if (alfa === "failed" && axe === "failed") return { outcome: "failed", label: "both-agree" };
  if (alfa === "failed" && quiet(axe)) return { outcome: "failed", label: "alfa-only" };
  if (quiet(alfa) && axe === "failed") return { outcome: "failed", label: "axe-only" };
  if (alfa === "failed" && axe === "cantTell") return { outcome: "failed", label: "alfa-failed-axe-unsure" };
  if (alfa === "cantTell" && axe === "failed") return { outcome: "failed", label: "axe-failed-alfa-unsure" };
  if (alfa === "cantTell" || axe === "cantTell") return { outcome: "needsReview", label: "needs-review" };
  if (alfa === "passed" && axe === "passed") return { outcome: "passed", label: "both-agree" };
  if (alfa === "passed") return { outcome: "passed", label: "alfa-only" };
  if (axe === "passed") return { outcome: "passed", label: "axe-only" };
  return null; // nothing applicable from either engine: not a finding
}

function sortCriteria(list: Iterable<string>): string[] {
  const key = (id: string) => id.split(".").map((n) => n.padStart(3, "0")).join(".");
  return [...new Set(list)].sort((a, b) => key(a).localeCompare(key(b)));
}

interface Group {
  check: string;
  nodePath: string | null;
  results: NormalizedResult[];
}

function build(group: Group, map: RuleMap, trust: TrustTable, scored: Set<string>): Finding | null {
  const engines: Record<EngineId, EngineView> = { alfa: "none", axe: "none" };
  for (const r of group.results) engines[r.engine] = worst(engines[r.engine], r.outcome);

  const verdict = reconcile(engines.alfa, engines.axe);
  if (!verdict) return null;
  let { outcome, label } = verdict;

  // The criteria of a finding come from the rules that produced its outcome,
  // never from the check as a whole: a failure is only ever charged to a
  // criterion the failing engine rule itself declares.
  const deciding: Outcome = outcome === "failed" ? "failed" : outcome === "passed" ? "passed" : "cantTell";
  const decisive = group.results.filter((r) => r.outcome === deciding);

  // Rule trust (§5.8): a failure that only one engine reports, from rules the
  // ACT test cases show to be unreliable, goes to review instead of the score.
  let lowTrust: Finding["lowTrust"];
  if (outcome === "failed" && label !== "both-agree") {
    const failing = decisive.map((r) => ruleKey(r.engine, r.ruleId));
    const low = failing.filter((key) => trust.rules[key]?.trust === "low");
    if (failing.length > 0 && low.length === failing.length) {
      outcome = "needsReview";
      label = "low-trust-review";
      lowTrust = { rules: [...new Set(low)].sort(), reason: trust.rules[low[0]!]!.reason };
    }
  }

  const criteria = sortCriteria(decisive.flatMap((r) => r.criteria));
  const rules: FindingRule[] = group.results
    .map((r) => {
      const rule: FindingRule = { engine: r.engine, ruleId: r.ruleId, outcome: r.outcome, message: r.message };
      if (r.impact) rule.impact = r.impact;
      if (r.frame) rule.frame = r.frame;
      return rule;
    })
    .sort((a, b) => ruleKey(a.engine, a.ruleId).localeCompare(ruleKey(b.engine, b.ruleId)));

  // Detail comes from the result that carries a snippet (non-passing ones do).
  const detailed = group.results.find((r) => r.snippetTree) ?? group.results[0]!;
  const foundBy = (["alfa", "axe"] as const).filter((e) => engines[e] === (lowTrust ? "failed" : deciding));

  const finding: Finding = {
    check: group.check,
    nodePath: group.nodePath,
    outcome,
    label,
    foundBy,
    engines,
    rules,
    criteria,
    level: levelOf(map, criteria),
    scored: criteria.some((c) => scored.has(c)),
    snippet: detailed.snippet,
    landmark: detailed.landmark,
    inContent: detailed.inContent,
    fingerprint: outcome === "passed" ? null : fingerprint(group.check, detailed.snippetTree, detailed.landmark),
    kind: null,
  };
  if (lowTrust) finding.lowTrust = lowTrust;
  const excepted = outcome === "failed" ? undefined : group.results.find((r) => r.exception);
  if (excepted) finding.exception = excepted.exception!;
  return finding;
}

export interface MergeResult {
  findings: Finding[];
  /** findings that could not be tied to an element (design §5.8) */
  pageLevel: number;
}

/**
 * Merge on (nodePath, check). A result whose target could not be resolved to
 * an element is reconciled at (page, check) level: it becomes its own finding,
 * still counted and still labeled, just not paired with the other engine.
 */
export function merge(results: NormalizedResult[], map: RuleMap, trust: TrustTable): MergeResult {
  const scored = new Set(scoredCriteria(map).map((c) => c.id));
  const groups = new Map<string, Group>();
  const loose: Group[] = [];

  for (const r of results) {
    if (r.check === null || r.outcome === "inapplicable") continue;
    if (r.nodePath === null) {
      loose.push({ check: r.check, nodePath: null, results: [r] });
      continue;
    }
    const key = `${r.check}\u0000${r.nodePath}`;
    const group = groups.get(key);
    if (group) group.results.push(r);
    else groups.set(key, { check: r.check, nodePath: r.nodePath, results: [r] });
  }

  const findings: Finding[] = [];
  for (const group of [...groups.values(), ...loose]) {
    const finding = build(group, map, trust, scored);
    if (finding) findings.push(finding);
  }
  findings.sort(
    (a, b) =>
      a.check.localeCompare(b.check) ||
      (a.nodePath ?? "~").localeCompare(b.nodePath ?? "~") ||
      a.rules.map((r) => r.ruleId).join().localeCompare(b.rules.map((r) => r.ruleId).join()),
  );
  return { findings, pageLevel: loose.length };
}
