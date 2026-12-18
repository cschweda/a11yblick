import type { RuleMap, TrustTable } from "../src/rule-map.ts";
import type { EngineId, NormalizedResult, Outcome, SnippetNode } from "../src/types.ts";

/** A small rule map with the shapes the real one has. */
export const map: RuleMap = {
  version: "test",
  engines: { alfa: "test", axe: "test" },
  actSource: "test",
  criteria: [
    { id: "1.1.1", title: "Non-text Content", level: "A" },
    { id: "1.3.1", title: "Info and Relationships", level: "A" },
    { id: "1.4.3", title: "Contrast (Minimum)", level: "AA" },
    { id: "1.4.6", title: "Contrast (Enhanced)", level: "AAA" },
    { id: "2.4.2", title: "Page Titled", level: "A" },
    { id: "4.1.1", title: "Parsing", level: "A" },
    { id: "4.1.2", title: "Name, Role, Value", level: "A" },
  ],
  excluded: ["4.1.1"],
  checks: {
    "image-alt": { title: "Image alt", act: ["23a2a8"], criteria: ["1.1.1"], editorial: "always", rules: ["alfa:sia-r2", "axe:image-alt"] },
    "color-contrast": { title: "Contrast", act: ["afw4f7"], criteria: ["1.4.3", "1.4.6"], editorial: null, rules: ["alfa:sia-r69", "axe:color-contrast"] },
    "color-contrast-enhanced": { title: "Contrast AAA", act: ["09o5cg"], criteria: ["1.4.6"], editorial: null, rules: ["alfa:sia-r66"] },
    "role-valid": { title: "Role", act: ["674b10"], criteria: ["1.3.1", "4.1.2"], editorial: null, rules: ["alfa:sia-r110", "axe:aria-roles"] },
    "empty-heading": { title: "Heading", act: ["ffd0e9"], criteria: ["1.3.1"], editorial: "in-main", rules: ["alfa:sia-r64", "axe:empty-heading"] },
    "duplicate-id": { title: "Duplicate id", act: [], criteria: ["4.1.1"], editorial: null, rules: ["axe:duplicate-id"] },
    "axe-region": { title: "Region", act: [], criteria: [], editorial: null, rules: ["axe:region"] },
  },
  rules: {
    "alfa:sia-r2": { check: "image-alt", mappedBy: "act", criteria: ["1.1.1"], act: ["23a2a8"] },
    "axe:image-alt": { check: "image-alt", mappedBy: "act", criteria: ["1.1.1"], act: ["23a2a8"] },
    "alfa:sia-r69": { check: "color-contrast", mappedBy: "act", criteria: ["1.4.3", "1.4.6"], act: ["afw4f7"] },
    "axe:color-contrast": { check: "color-contrast", mappedBy: "override", criteria: ["1.4.3"], act: ["afw4f7", "09o5cg"] },
    "alfa:sia-r66": { check: "color-contrast-enhanced", mappedBy: "act", criteria: ["1.4.6"], act: ["09o5cg"] },
    "alfa:sia-r110": { check: "role-valid", mappedBy: "act", criteria: ["1.3.1"], act: ["674b10"] },
    "axe:aria-roles": { check: "role-valid", mappedBy: "act", criteria: ["4.1.2"], act: ["674b10"] },
    "alfa:sia-r64": { check: "empty-heading", mappedBy: "act", criteria: ["1.3.1"], act: ["ffd0e9"] },
    "axe:empty-heading": { check: "empty-heading", mappedBy: "act", criteria: [], act: ["ffd0e9"] },
    "axe:duplicate-id": { check: "duplicate-id", mappedBy: "act", criteria: ["4.1.1"], act: [] },
    "axe:region": { check: "axe-region", mappedBy: "engine-metadata", criteria: [], act: [] },
  },
};

export const noTrust: TrustTable = { version: "test", source: "test", rules: {} };

export function tree(t: string, a: [string, string][] = [], c: (SnippetNode | string)[] = []): SnippetNode {
  return { t, a, c };
}

/** One normalized engine result, with the rule map applied. */
export function result(
  engine: EngineId,
  ruleId: string,
  outcome: Outcome,
  nodePath: string | null = "/html[1]/body[1]/img[1]",
  extra: Partial<NormalizedResult> = {},
): NormalizedResult {
  const info = map.rules[`${engine}:${ruleId}`];
  return {
    engine,
    ruleId,
    check: info ? info.check : null,
    outcome,
    criteria: info ? info.criteria : [],
    level: null,
    nodePath,
    hasTarget: true,
    snippet: null,
    snippetTree: outcome === "passed" ? null : tree("img", [["src", "a.png"]]),
    landmark: outcome === "passed" ? null : "main",
    inContent: null,
    message: "",
    ...extra,
  };
}
