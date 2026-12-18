// Records the pages in corpus/recorded/pages.json to HAR files, once, and
// creates an empty verdict file for each. `pnpm corpus:record`.
//
// A page that already has a recording is left alone (`--force` re-records).
// Verdict files are never overwritten: they hold the maintainer's judgments.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { loadRuleMap, recordPage, scoredCriteria } from "@a11yblick/scan-core";
import { recordedSet } from "./lib.ts";
import type { VerdictFile } from "./lib.ts";

const set = recordedSet();
const force = process.argv.includes("--force");
if (set.pages.length === 0) {
  console.log(`No pages listed in ${set.dir}/pages.json. Add them and run this again.`);
  process.exit(0);
}
mkdirSync(`${set.dir}/hars`, { recursive: true });
mkdirSync(`${set.dir}/verdicts`, { recursive: true });

const criteria = scoredCriteria(loadRuleMap());
const browser = await chromium.launch();
let failed = 0;
try {
  for (const page of set.pages) {
    const har = set.har(page.id);
    if (existsSync(har) && !force) {
      console.log(`kept      ${page.id}`);
    } else {
      try {
        const recorded = await recordPage(browser, page.url, har);
        console.log(`recorded  ${page.id}  HTTP ${recorded.httpStatus}  ${page.url}`);
      } catch (error) {
        failed++;
        console.error(`FAILED    ${page.id}  ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const verdict = set.verdict(page.id);
    if (!existsSync(verdict)) {
      // Empty on purpose: a person fills these in. Nothing here is a guess.
      const file: VerdictFile = {
        id: page.id,
        url: page.url,
        criteria: Object.fromEntries(criteria.map((c) => [c.id, { expected: null, notes: "" }])),
      };
      writeFileSync(verdict, JSON.stringify(file, null, 2) + "\n");
    }
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
