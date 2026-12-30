import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { COVERAGE_FILE, coverage } from "../../../scripts/coverage-sync.ts";
import config from "../../../a11yblick.config.ts";

it("the notice about review by a person counts the requirements the rule map covers", () => {
  const written = JSON.parse(readFileSync(COVERAGE_FILE, "utf8"));
  expect(written, "run: node scripts/coverage-sync.ts").toEqual(coverage());
  expect(written.tested + written.untested.length).toBe(written.criteria);
});

it("the notice says a person is still needed, and every outside figure has its source", () => {
  const { human } = config.instance.what;
  expect(human.heading).toMatch(/person/);
  expect(human.text).toMatch(/including a score of 100/);
  expect(human.reader.text).toMatch(/NVDA or JAWS/);
  expect(human.reader.voicecap).toMatch(/a person must still listen/);
  expect(human.sources.length).toBeGreaterThanOrEqual(3);
  for (const s of human.sources) expect(s.url).toMatch(/^https:\/\//);
});

// Not on the Sites screen, by the owner's decision (December 29, 2026): each site's own screens have it, and the foot of every screen says the same in a sentence.
it("stands on every page of the app that shows a site's or a page's score, but for the list of sites", () => {
  const pages = ["summary/index", "summary/[site]", "trust", "proof", "technical", "sites/[id]/index", "sites/[id]/record", "sites/[id]/report", "pages/[id]"];
  for (const page of pages) expect(readFileSync(new URL(`../../../apps/web/app/pages/${page}.vue`, import.meta.url), "utf8"), page).toContain("<HumanReview");
  expect(readFileSync(new URL("../../../apps/web/app/components/CheckResult.vue", import.meta.url), "utf8")).toContain("<HumanReview");
  expect(readFileSync(new URL("../../../apps/web/app/layouts/default.vue", import.meta.url), "utf8")).toContain("a person still has to check what a machine cannot");
});
