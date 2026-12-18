import { openDb, siteScore } from "@a11yblick/db";
import type { Db } from "@a11yblick/db";
import { dummyModule } from "@a11yblick/module-api";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { scanSite } from "../src/scan-site.ts";
import { testSite } from "./site.ts";
import type { TestSite } from "./site.ts";

let site: TestSite;
let browser: Browser;

beforeAll(async () => {
  site = await testSite({ "/": { templateDefect: true }, "/about": { unlabeledField: true } });
  browser = await chromium.launch();
}, 60_000);
afterAll(async () => {
  await browser.close();
  await site.close();
});
afterEach(() => {
  delete process.env.A11YBLICK_DUMMY_MODULE;
});

/** Everything the score is made of, for comparing two databases. */
function scored(db: Db) {
  return {
    score: siteScore(db, 1),
    pairs: db.prepare("select p.url, r.pairs, r.passed, r.failed, r.needs_review from page_results r join pages p on p.id = r.page_id order by p.url").all().map((r) => ({ ...(r as object), url: new URL((r as { url: string }).url).pathname })),
    issues: db.prepare("select fingerprint, check_id, criteria, state from issues order by fingerprint").all(),
    occurrences: db.prepare("select node_path, state from occurrences order by issue_id, node_path").all(),
  };
}

async function run(modules: boolean): Promise<{ db: Db; result: Awaited<ReturnType<typeof scanSite>> }> {
  const db = openDb(":memory:");
  const result = await scanSite(db, browser, { baseUrl: site.origin + "/", sitemap: site.url("/sitemap.xml"), allowPrivateHosts: true, ...(modules ? { modules: [dummyModule] } : {}) });
  return { db, result };
}

describe("modules", { timeout: 120_000 }, () => {
  it("the dummy module runs and writes findings; the score is identical with it on or off", async () => {
    const off = await run(false);
    const on = await run(true);
    expect(scored(on.db)).toEqual(scored(off.db));
    expect(on.db.prepare("select module_id, status, count(*) as n from module_runs group by 1, 2").all()).toEqual([{ module_id: "dummy", status: "ok", n: 2 }]);
    expect((on.db.prepare("select count(*) as n from module_findings").get() as { n: number }).n).toBe(4);
    expect((off.db.prepare("select count(*) as n from module_runs").get() as { n: number }).n).toBe(0);
    expect(on.result.moduleProblems).toEqual([]);
  });

  it("when the module throws, the scan still completes with the same score", async () => {
    const off = await run(false);
    process.env.A11YBLICK_DUMMY_MODULE = "throw";
    const on = await run(true);
    expect(on.result.pages).toBe(2);
    expect((on.db.prepare("select state from scans").get() as { state: string }).state).toBe("completed");
    expect(scored(on.db)).toEqual(scored(off.db));
    expect(on.db.prepare("select status, error from module_runs").all()).toEqual([
      { status: "error", error: "the dummy module was told to throw" },
      { status: "error", error: "the dummy module was told to throw" },
    ]);
    expect(on.result.moduleProblems).toHaveLength(2);
  });
});
