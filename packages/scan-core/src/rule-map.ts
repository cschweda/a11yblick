import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { EngineId, MappedBy, WcagLevel } from "./types.ts";

// The rule map (design §5.5) is a generated, committed file: rule-map/rule-map.json.
// It is built from each engine's own metadata by `pnpm rule-map`, so a scan
// never derives a mapping on the fly, and a rule the map has not seen is
// "unmapped": kept, reported, and never scored.

export interface CriterionInfo {
  id: string;
  title: string;
  level: WcagLevel;
}

export interface CheckInfo {
  title: string;
  /** ACT rule ids this check stands for; empty for an engine-specific check */
  act: string[];
  /** union of the criteria its engine rules declare */
  criteria: string[];
  /** which fixes are usually editorial (design §5.7) */
  editorial: "always" | "in-main" | null;
  rules: string[];
}

export interface RuleInfo {
  check: string;
  mappedBy: MappedBy;
  criteria: string[];
  act: string[];
}

export interface RuleMap {
  version: string;
  engines: Record<EngineId, string>;
  actSource: string;
  /** every WCAG 2.1 success criterion, with its 2.1 level */
  criteria: CriterionInfo[];
  /** criteria that never score even though they are A/AA (4.1.1) */
  excluded: string[];
  checks: Record<string, CheckInfo>;
  rules: Record<string, RuleInfo>;
}

export interface TrustEntry {
  trust: "low";
  reason: string;
  /** ACT test cases expected to pass on which the rule reported a failure */
  cases: string[];
}

export interface TrustTable {
  version: string;
  source: string;
  rules: Record<string, TrustEntry>;
}

export const RULE_MAP_DIR = fileURLToPath(new URL("../../../rule-map/", import.meta.url));

export function loadRuleMap(dir: string = RULE_MAP_DIR): RuleMap {
  return JSON.parse(readFileSync(`${dir}/rule-map.json`, "utf8")) as RuleMap;
}

export function loadTrust(dir: string = RULE_MAP_DIR): TrustTable {
  return JSON.parse(readFileSync(`${dir}/trust.json`, "utf8")) as TrustTable;
}

/** What the accuracy gates last measured (written by corpus/proof.ts); null in a checkout where they have never run. */
export function loadProof(dir: string = RULE_MAP_DIR): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(`${dir}/proof.json`, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** What the last run of the trap pages gave (written by corpus/traps/run.ts --write). */
export function loadTraps(dir: string = RULE_MAP_DIR): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(`${dir}/traps.json`, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** The last score verification (design §15.6): written by corpus/verification, and by hand where a person or a model looked. */
export function loadVerification(dir: string = RULE_MAP_DIR): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(`${dir}/verification.json`, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** WCAG 2.1 Level A and AA criteria that can move the score. */
export function scoredCriteria(map: RuleMap): CriterionInfo[] {
  const excluded = new Set(map.excluded);
  return map.criteria.filter((c) => (c.level === "A" || c.level === "AA") && !excluded.has(c.id));
}

/** Scored criteria no rule in the map covers: "not testable automatically". A check with no rule only asks a person, or looks again at what a rule passed: it covers nothing by itself. */
export function notTestable(map: RuleMap): string[] {
  const covered = new Set<string>();
  for (const check of Object.values(map.checks)) if (check.rules.length > 0) for (const c of check.criteria) covered.add(c);
  return scoredCriteria(map)
    .filter((c) => !covered.has(c.id))
    .map((c) => c.id);
}

const LEVEL_ORDER: Record<WcagLevel, number> = { A: 0, AA: 1, AAA: 2 };

/** The strictest-to-meet level among the criteria: A before AA before AAA. */
export function levelOf(map: RuleMap, criteria: string[]): WcagLevel | null {
  let best: WcagLevel | null = null;
  for (const id of criteria) {
    const info = map.criteria.find((c) => c.id === id);
    if (info && (best === null || LEVEL_ORDER[info.level] < LEVEL_ORDER[best])) best = info.level;
  }
  return best;
}
