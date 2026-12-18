// Builds rule-map/rule-map.json from the installed engines' own metadata.
// Run with `pnpm rule-map`. The output is committed: a scan never derives a
// mapping on the fly, and a diff of this file is a diff of scoring behaviour.
import { readFileSync, writeFileSync } from "node:fs";
import { alfaEngine, axeEngine } from "../packages/scan-core/src/engines/index.ts";
import { buildRuleMap } from "../packages/scan-core/src/rule-map-build.ts";
import type { ActImplementationsFile, ChecksFile, OverridesFile } from "../packages/scan-core/src/rule-map-build.ts";
import { RULE_MAP_DIR } from "../packages/scan-core/src/rule-map.ts";
import { wcag21Criteria } from "../packages/scan-core/src/wcag.ts";

const read = <T>(name: string): T => JSON.parse(readFileSync(`${RULE_MAP_DIR}${name}`, "utf8")) as T;

const checksFile = read<ChecksFile & { editorial?: Record<string, string> }>("checks.json");
const { map, report } = buildRuleMap({
  engines: {
    alfa: { version: alfaEngine.version, rules: alfaEngine.rules() },
    axe: { version: axeEngine.version, rules: axeEngine.rules() },
  },
  criteria: await wcag21Criteria(),
  checks: checksFile,
  overrides: read<OverridesFile>("overrides.json"),
  act: read<ActImplementationsFile>("act-implementations.json"),
});

for (const [check, value] of Object.entries(checksFile.editorial ?? {})) {
  if (check === "//") continue;
  const info = map.checks[check];
  if (!info) throw new Error(`checks.json editorial: no such check "${check}"`);
  info.editorial = value as "always" | "in-main";
}

writeFileSync(`${RULE_MAP_DIR}rule-map.json`, JSON.stringify(map, null, 2) + "\n");
writeFileSync(`${RULE_MAP_DIR}rule-map.report.json`, JSON.stringify(report, null, 2) + "\n");

const rules = Object.keys(map.rules).length;
console.log(`rule map ${map.version}: ${rules} engine rules -> ${Object.keys(map.checks).length} checks`);
console.log(`  by ACT rule id:      ${report.counts.act}`);
console.log(`  by override:         ${report.counts.override}`);
console.log(`  by engine metadata:  ${report.counts["engine-metadata"]}`);
console.log(`  auto-named checks:   ${report.autoNamedChecks.join(", ") || "none"}`);
console.log(`  ACT conflicts:       ${report.conflicts.map((c) => `${c.rule} -> ${c.checks.join("|")}`).join("; ") || "none"}`);
console.log(`  criteria disagreements between engines: ${report.criteriaDisagreements.length}`);
