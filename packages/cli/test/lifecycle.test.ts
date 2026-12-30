import { markIssue, openDb, scoreHistory, siteScore } from "@a11yblick/db";
import type { Db } from "@a11yblick/db";
import { loadRuleMap } from "@a11yblick/scan-core";
import type { RuleMap } from "@a11yblick/scan-core";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scanSite } from "../src/scan-site.ts";
import { testSite } from "./site.ts";
import type { TestSite } from "./site.ts";

// The lifecycle gate (design §15.2, §8): scripted scan sequences against a
// site that changes between scans. The steps run in order and share one
// database, as a real site's history does.
//
// The site: four pages from one template whose footer logo has no alt text.

let site: TestSite;
let browser: Browser;
let db: Db;
const map = loadRuleMap();

const scan = (extra: Partial<Parameters<typeof scanSite>[2]> = {}) => scanSite(db, browser, { baseUrl: site.origin + "/", sitemap: site.url("/sitemap.xml"), allowPrivateHosts: true, ...extra });
const count = (sql: string, ...args: (string | number)[]) => (db.prepare(sql).get(...args) as { n: number }).n;
const altIssue = () => db.prepare("select * from issues where check_id = 'image-alt'").get() as { id: number; state: string; label: string | null; criteria: string; fingerprint: string };
const occurrence = (path: string) =>
  db.prepare("select o.* from occurrences o join pages p on p.id = o.page_id join issues i on i.id = o.issue_id where p.url = ? and i.check_id = 'image-alt'").get(site.url(path)) as
    | { id: number; state: string; node_path: string; fixed_scan: number | null; first_seen_scan: number; last_seen_scan: number }
    | undefined;

beforeAll(async () => {
  site = await testSite({ "/": { templateDefect: true }, "/about": { templateDefect: true }, "/contact": { templateDefect: true }, "/news": { templateDefect: true } });
  browser = await chromium.launch();
  db = openDb(":memory:");
}, 60_000);

afterAll(async () => {
  await browser.close();
  await site.close();
  db.close();
});

describe("issue lifecycle", { timeout: 120_000 }, () => {
  it("a template defect on four pages is one issue with four occurrences", async () => {
    const result = await scan();
    expect(result.byStatus).toEqual({ scanned: 4 });
    // (Each page also has an occurrence of an unscored, best-practice issue.)
    expect(result.opened).toBe(count("select count(*) as n from occurrences"));
    expect(count("select count(*) as n from issues where scored = 1")).toBe(1);
    expect(count("select count(*) as n from issues where scored = 0")).toBeGreaterThan(0);
    expect(altIssue()).toMatchObject({ state: "open", label: "new", criteria: '["1.1.1"]' });
    expect(count("select count(*) as n from occurrences where issue_id = ? and state = 'open'", altIssue().id)).toBe(4);
    expect(result.score.failed).toBe(4); // 1.1.1 fails on each of the four pages
    expect(result.score.score).not.toBeNull();
    expect(result.score.score!).toBeLessThan(100);
  });

  it("scanning again creates no duplicates", async () => {
    const before = { pages: count("select count(*) as n from pages"), issues: count("select count(*) as n from issues"), occurrences: count("select count(*) as n from occurrences"), review: count("select count(*) as n from review_items") };
    const first = siteScore(db, 1);
    const result = await scan();
    expect({ pages: count("select count(*) as n from pages"), issues: count("select count(*) as n from issues"), occurrences: count("select count(*) as n from occurrences"), review: count("select count(*) as n from review_items") }).toEqual(before);
    expect(result).toMatchObject({ opened: 0, stillOpen: before.occurrences, fixed: 0, regressed: 0 });
    expect(count("select count(*) as n from sites")).toBe(1);
    expect(count("select count(*) as n from page_results")).toBe(8); // one per page per scan
    expect(siteScore(db, 1)).toEqual(first);
    expect(occurrence("/about")).toMatchObject({ first_seen_scan: 1, last_seen_scan: 2 });
  });

  it("a fix on a rescanned page is fixed; the issue stays open while others remain", async () => {
    site.pages.set("/about", {});
    const result = await scan();
    expect(result.fixed).toBe(1);
    expect(occurrence("/about")).toMatchObject({ state: "fixed", fixed_scan: result.scanId });
    expect(altIssue().state).toBe("open");
    expect(result.score.failed).toBe(3);
  });

  it("a page that fails, is blocked, or is not visited keeps its occurrence open", async () => {
    // The defect is gone from all three, but nobody saw that happen.
    site.pages.set("/contact", { status: 500 }); // failed
    site.pages.set("/news", { status: 403 }); // blocked
    site.listed = ["/about", "/contact", "/news"]; // the home page is not visited at all
    site.pages.set("/", {});
    const result = await scan();
    expect(result.byStatus).toEqual({ scanned: 1, failed: 1, blocked: 1 });
    expect(result.fixed).toBe(0);
    for (const path of ["/", "/contact", "/news"]) expect(occurrence(path)!.state, path).toBe("open");
    expect(altIssue().state).toBe("open");
    // Their last scanned results still count (§7.3).
    expect(result.score.failed).toBe(3);
    expect(result.score.pagesIncluded).toBe(4);
    site.listed = null;
  });

  it("a page that never settles keeps its occurrence open and is not scored again", async () => {
    site.pages.set("/", { restless: true }); // defect removed, but the page is unstable
    site.pages.set("/contact", { templateDefect: true });
    site.pages.set("/news", { templateDefect: true });
    const result = await scan();
    expect(result.byStatus).toMatchObject({ unstable: 1 });
    expect(occurrence("/")!.state).toBe("open");
    expect(count("select count(*) as n from page_results r join pages p on p.id = r.page_id where p.url = ? and r.scan_id = ?", site.url("/"), result.scanId)).toBe(0);
  });

  it("a page that is gone takes its occurrence to page-gone and leaves the score", async () => {
    site.pages.delete("/news");
    site.listed = ["/", "/about", "/contact", "/news"];
    site.pages.set("/", { templateDefect: true });
    const result = await scan();
    expect(result.byStatus).toMatchObject({ gone: 1 });
    expect(result.pageGone).toBe(count("select count(*) as n from occurrences o join pages p on p.id = o.page_id where p.url = ?", site.url("/news")));
    expect(count("select count(*) as n from occurrences o join pages p on p.id = o.page_id where p.url = ? and o.state != 'page-gone'", site.url("/news"))).toBe(0);
    expect(occurrence("/news")!.state).toBe("page-gone");
    expect(altIssue().state).toBe("open");
    expect(result.score.pagesIncluded).toBe(3);
    expect(result.score.pagesExcluded.map((p) => p.status)).toEqual(["gone"]);
    site.listed = null;
  });

  it("an element that only moved is the same occurrence", async () => {
    const before = occurrence("/contact")!;
    // The same logo, now wrapped in a paragraph: a different path in the
    // page, the same defect.
    site.pages.set("/contact", { secondLogo: true });
    const result = await scan();
    const after = occurrence("/contact")!;
    expect(after.id).toBe(before.id);
    expect(after.node_path).not.toBe(before.node_path);
    expect(after.state).toBe("open");
    expect(count("select count(*) as n from occurrences o join issues i on i.id = o.issue_id join pages p on p.id = o.page_id where i.check_id = 'image-alt' and p.url = ?", site.url("/contact"))).toBe(1);
  });

  it("the issue is fixed only when every occurrence is fixed", async () => {
    site.pages.set("/", {});
    site.pages.set("/contact", {});
    const result = await scan();
    expect(result.fixed).toBeGreaterThanOrEqual(2);
    expect(altIssue().state).toBe("fixed");
    expect(count("select count(*) as n from occurrences where issue_id = ? and state = 'open'", altIssue().id)).toBe(0);
    expect(result.score.failed).toBe(0);
    expect(result.score.score).toBe(100);
  });

  it("a defect that comes back reopens the issue as regressed", async () => {
    const fingerprint = altIssue().fingerprint;
    site.pages.set("/about", { templateDefect: true });
    const result = await scan();
    expect(result.regressed).toBe(1);
    expect(altIssue()).toMatchObject({ state: "open", label: "regressed", fingerprint });
    expect(occurrence("/about")).toMatchObject({ state: "open", fixed_scan: null });
    expect(count("select count(*) as n from issues where check_id = 'image-alt'")).toBe(1);
  });

  it("changing a check's criteria in the rule map changes no fingerprints", async () => {
    const before = db.prepare("select id, fingerprint, state from issues order by id").all();
    const changed = structuredClone(map) as RuleMap;
    changed.checks["image-alt"]!.criteria = ["1.3.1"];
    for (const rule of changed.checks["image-alt"]!.rules) changed.rules[rule]!.criteria = ["1.3.1"];
    const result = await scan({ ruleMap: changed });
    expect(db.prepare("select id, fingerprint, state from issues order by id").all()).toEqual(before);
    expect(result).toMatchObject({ opened: 0, fixed: 0, regressed: 0 });
    expect(altIssue().criteria).toBe('["1.3.1"]');
    await scan(); // back to the real map
    expect(altIssue().criteria).toBe('["1.1.1"]');
  });

  it("an issue that first appears after the rule map changed says so", async () => {
    const newer = structuredClone(map) as RuleMap;
    newer.version = `${map.version}-next`;
    site.pages.set("/about", { templateDefect: true, unlabeledField: true });
    await scan({ ruleMap: newer });
    const label = db.prepare("select label from issues where check_id != 'image-alt' and scored = 1 order by id desc limit 1").get() as { label: string };
    expect(label.label).toBe("engine-update");
    expect(altIssue().label).toBe("regressed"); // an existing issue keeps its own label
    // And the trend marks the point where the tools changed, so a step there is not read as the site changing.
    const siteId = (db.prepare("select id from sites").get() as { id: number }).id;
    const marked = scoreHistory(db, siteId).filter((p) => p.versionChange);
    expect(marked.length).toBeGreaterThan(0);
    expect(marked.at(-1)!.versionChange).toMatch(/rule map/i);
  });

  it("a false positive leaves the score, is counted, and survives a rescan", async () => {
    await scan();
    const before = siteScore(db, 1);
    expect(before.failed).toBeGreaterThan(0);
    const id = altIssue().id;
    expect(() => markIssue(db, id, "false-positive", "")).toThrow();
    markIssue(db, id, "false-positive", "The logo is decorative and hidden from assistive technology by the template.");
    const after = siteScore(db, 1);
    expect(after.falsePositives).toBe(1);
    expect(after.failed).toBe(before.failed - 1);
    // No engine passed the check on that page, so the mark gives no pass: it is in no figure.
    expect(after.passed).toBe(before.passed);
    expect(after.needsReview).toBe(before.needsReview + 1);
    expect(after.waiting).toBe(before.waiting);
    await scan();
    expect(altIssue().state).toBe("false-positive");
    expect(siteScore(db, 1)).toEqual(after);
    markIssue(db, id, "open", "");
    expect(altIssue().state).toBe("open");
    expect(siteScore(db, 1).failed).toBe(before.failed);
  });
});
