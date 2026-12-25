// How much of WCAG 2.1 A and AA the scored automated tests address, written
// from the rule map to rule-map/coverage.json. The app and a11yblick.com read
// it for the notice that automated testing is only part of a review, so the
// numbers in that notice are never typed.
//
//   node scripts/coverage-sync.ts    write it (packages/cli/test/coverage.test.ts fails when it is out of step)
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadRuleMap, notTestable, scoredCriteria } from "@a11yblick/scan-core";

export function coverage() {
  const map = loadRuleMap();
  const none = new Set(notTestable(map));
  const all = scoredCriteria(map);
  const untested = all.filter((c) => none.has(c.id)).map(({ id, title, level }) => ({ id, title, level }));
  return { criteria: all.length, tested: all.length - untested.length, untested };
}

export const COVERAGE_FILE = fileURLToPath(new URL("../rule-map/coverage.json", import.meta.url));

if (import.meta.url === `file://${process.argv[1]}`) {
  writeFileSync(COVERAGE_FILE, `${JSON.stringify(coverage(), null, 2)}\n`);
  console.log("rule-map/coverage.json: written");
}
