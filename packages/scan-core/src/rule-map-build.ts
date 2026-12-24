import type { EngineRuleMeta } from "./engines/engine.ts";
import { ruleKey } from "./engines/engine.ts";
import type { CheckInfo, CriterionInfo, RuleInfo, RuleMap } from "./rule-map.ts";
import type { EngineId } from "./types.ts";

/** rule-map/checks.json: the canonical checks, named and reviewed by hand. */
export interface ChecksFile {
  version: string;
  checks: { id: string; title: string; act: string[]; editorial?: "always" | "in-main" }[];
  /** a11yblick's own checks (own.ts), each with its written reason */
  own?: { id: string; title: string; criteria: string[]; editorial?: "always" | "in-main"; why: string }[];
}

/** rule-map/overrides.json: mappings metadata cannot give. Each has a reason. */
export interface OverridesFile {
  rules: Record<string, { check: string; reason: string }>;
  checks: Record<string, { criteria: string[]; reason: string }>;
}

/** rule-map/act-implementations.json: ACT rule -> engine rules, where the
 *  engine's package does not carry ACT ids itself (Alfa). */
export interface ActImplementationsFile {
  source: string;
  rules: Record<string, { name: string; alfa: string[] }>;
}

export interface BuildInput {
  engines: Record<EngineId, { version: string; rules: EngineRuleMeta[] }>;
  criteria: CriterionInfo[];
  checks: ChecksFile;
  overrides: OverridesFile;
  act: ActImplementationsFile;
}

export interface BuildReport {
  /** ACT ids engines implement that no named check lists: auto-named */
  autoNamedChecks: string[];
  /** rules whose ACT ids fall in more than one check */
  conflicts: { rule: string; checks: string[] }[];
  /** checks where the two engines declare different criteria */
  criteriaDisagreements: { check: string; alfa: string[]; axe: string[] }[];
  counts: Record<"act" | "override" | "engine-metadata", number>;
}

function sortCriteria(list: Iterable<string>): string[] {
  const key = (id: string) => id.split(".").map((n) => n.padStart(3, "0")).join(".");
  return [...new Set(list)].sort((a, b) => key(a).localeCompare(key(b)));
}

/**
 * Derive engine rule -> check -> criteria from engine metadata.
 *
 *  1. An override, if one exists (with its written reason).
 *  2. Otherwise the check that lists one of the rule's ACT rule ids. ACT ids
 *     are the only link between the two engines that neither of us invented.
 *  3. Otherwise a check of the rule's own, named after it, carrying only the
 *     criteria the engine declares. It is never paired with the other engine.
 *
 * Nothing is guessed: a rule that is not in the resulting map is unmapped.
 */
export function buildRuleMap(input: BuildInput): { map: RuleMap; report: BuildReport } {
  const report: BuildReport = {
    autoNamedChecks: [],
    conflicts: [],
    criteriaDisagreements: [],
    counts: { act: 0, override: 0, "engine-metadata": 0 },
  };

  const checks: Record<string, CheckInfo> = {};
  const actToCheck = new Map<string, string>();
  for (const check of input.checks.checks) {
    checks[check.id] = {
      title: check.title,
      act: [...check.act].sort(),
      criteria: [],
      editorial: check.editorial ?? null,
      rules: [],
    };
    for (const id of check.act) actToCheck.set(id, check.id);
  }

  // ACT ids per rule: axe declares its own; Alfa's come from the W3C table.
  const alfaAct = new Map<string, string[]>();
  for (const [actId, entry] of Object.entries(input.act.rules)) {
    for (const ruleId of entry.alfa) {
      alfaAct.set(ruleId, [...(alfaAct.get(ruleId) ?? []), actId]);
    }
  }

  const rules: Record<string, RuleInfo> = {};
  const all: EngineRuleMeta[] = [...input.engines.alfa.rules, ...input.engines.axe.rules];
  all.sort((a, b) => ruleKey(a.engine, a.ruleId).localeCompare(ruleKey(b.engine, b.ruleId)));

  for (const rule of all) {
    const key = ruleKey(rule.engine, rule.ruleId);
    const act = [...new Set(rule.engine === "alfa" ? (alfaAct.get(rule.ruleId) ?? []) : rule.act)].sort();
    const criteria = sortCriteria(rule.criteria);
    const override = input.overrides.rules[key];

    let check: string;
    let mappedBy: RuleInfo["mappedBy"];
    if (override) {
      check = override.check;
      mappedBy = "override";
      checks[check] ??= { title: check, act: [], criteria: [], editorial: null, rules: [] };
    } else if (act.length > 0) {
      const candidates = [...new Set(act.map((id) => actToCheck.get(id)).filter((c): c is string => !!c))].sort();
      if (candidates.length === 0) {
        // An ACT rule nobody has named yet: name it after the ACT id, loudly.
        check = `act-${act[0]}`;
        checks[check] = {
          title: input.act.rules[act[0]!]?.name ?? check,
          act: [...act],
          criteria: [],
          editorial: null,
          rules: [],
        };
        for (const id of act) actToCheck.set(id, check);
        report.autoNamedChecks.push(check);
      } else {
        check = candidates[0]!;
        if (candidates.length > 1) report.conflicts.push({ rule: key, checks: candidates });
      }
      mappedBy = "act";
    } else {
      check = `${rule.engine}-${rule.ruleId}`;
      checks[check] = { title: rule.title, act: [], criteria: [], editorial: null, rules: [] };
      mappedBy = "engine-metadata";
    }

    report.counts[mappedBy]++;
    rules[key] = { check, mappedBy, criteria, act };
    checks[check]!.rules.push(key);
  }

  for (const [id, check] of Object.entries(checks)) {
    const override = input.overrides.checks[id];
    const perEngine: Record<EngineId, Set<string>> = { alfa: new Set(), axe: new Set() };
    for (const key of check.rules) {
      const engine = key.slice(0, key.indexOf(":")) as EngineId;
      for (const c of rules[key]!.criteria) perEngine[engine].add(c);
    }
    check.criteria = override ? sortCriteria(override.criteria) : sortCriteria([...perEngine.alfa, ...perEngine.axe]);
    check.rules.sort();
    const hasBoth = check.rules.some((r) => r.startsWith("alfa:")) && check.rules.some((r) => r.startsWith("axe:"));
    const alfa = sortCriteria(perEngine.alfa);
    const axe = sortCriteria(perEngine.axe);
    if (hasBoth && alfa.join() !== axe.join()) report.criteriaDisagreements.push({ check: id, alfa, axe });
  }

  // Checks that ended up with no engine rule are dropped: nothing can report them.
  const used: Record<string, CheckInfo> = {};
  for (const id of Object.keys(checks).sort()) {
    if (checks[id]!.rules.length > 0) used[id] = checks[id]!;
  }

  // a11yblick's own checks (own.ts) have no engine rule: they come from checks.json as written.
  for (const own of input.checks.own ?? []) {
    if (used[own.id]) throw new Error(`checks.json own: "${own.id}" is already an engine check`);
    used[own.id] = { title: own.title, act: [], criteria: sortCriteria(own.criteria), editorial: own.editorial ?? null, rules: [] };
  }

  const map: RuleMap = {
    version: input.checks.version,
    engines: { alfa: input.engines.alfa.version, axe: input.engines.axe.version },
    actSource: input.act.source,
    criteria: input.criteria,
    excluded: ["4.1.1"],
    checks: used,
    rules,
  };
  return { map, report };
}
