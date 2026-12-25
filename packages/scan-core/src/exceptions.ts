import { readFileSync } from "node:fs";
import { ruleKey } from "./engines/engine.ts";
import { RULE_MAP_DIR } from "./rule-map.ts";
import type { NormalizedResult } from "./types.ts";

// Where an engine is stricter than the W3C's own rule for the same check, the
// W3C's rule decides (rule-map/exceptions.json, design §5.8). The list is
// short, public, and gives its reasons; an entry says exactly when it applies.

export interface W3cException {
  /** the engine's rule, e.g. alfa:sia-r68 */
  rule: string;
  /** `empty`: the element holds nothing at all, and claims nothing with aria-owns */
  when: "empty";
  /** the W3C ACT rule that passes it */
  act: string;
  title: string;
  engineSays: string;
  w3cSays: string;
  example: string;
  link: string;
}

export interface ExceptionList {
  version: string;
  exceptions: W3cException[];
}

export function loadExceptions(dir: string = RULE_MAP_DIR): ExceptionList {
  const { version, exceptions } = JSON.parse(readFileSync(`${dir}/exceptions.json`, "utf8")) as ExceptionList;
  return { version, exceptions };
}

/**
 * The results as they are merged. An engine's own result is not changed: the
 * list given is kept as it is, and what each engine says alone is counted from it.
 */
export function applyExceptions(results: NormalizedResult[], list: ExceptionList = loadExceptions()): NormalizedResult[] {
  const byRule = new Map(list.exceptions.map((e) => [e.rule, e]));
  return results.map((r) => {
    const e = r.outcome === "failed" ? byRule.get(ruleKey(r.engine, r.ruleId)) : undefined;
    if (!e || !r.empty || r.nodePath === null) return r;
    // Another rule's failure of the same element, from either engine, stands, and this one with it.
    if (results.some((o) => o !== r && o.outcome === "failed" && o.check === r.check && o.nodePath === r.nodePath && ruleKey(o.engine, o.ruleId) !== e.rule)) return r;
    return { ...r, outcome: "passed", exception: e.act };
  });
}
