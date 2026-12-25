import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { answerQuestion, createSite, finishScan, issueDetail, issueList, loadMigrations, migrate, openDb, siteOverview, startScan, storePage } from "../src/index.ts";
import type { Db } from "../src/index.ts";

// A failure that is gone the first time its page is read after the tests
// changed may be gone because of that change. It is not called fixed (§8.3).

const versions = (exceptions: string) => ({ scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: `1 / exceptions ${exceptions}`, formula: "1" }) as never;

function rig(db: Db = openDb(":memory:")) {
  const site = createSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scan = (tests: string, found: Record<string, string[]>) => {
    const scanId = startScan(db, site, { type: "full", trigger: "user", versions: versions(tests), pagesFound: 1, state: "scanning" });
    const total = { fixed: 0, notReported: 0, regressed: 0, opened: 0 };
    for (const [path, at] of Object.entries(found)) {
      const stored = storePage(db, site, scanId, {
        url: `https://one.test/${path}`, status: "scanned", statusReason: null, httpStatus: 200, title: "Page", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [],
        score: { criteria: [{ criterion: "2.5.3", outcome: at.length ? "failed" : "passed" }], passed: at.length ? 0 : 1, failed: at.length ? 1 : 0, needsReview: 0, notApplicable: 0 },
        findings: at.map((nodePath) => ({ check: "label-in-name", outcome: "failed", label: "alfa-only", nodePath, criteria: ["2.5.3"], scored: true, kind: null, rules: [], foundBy: ["alfa"], snippet: "<button>", fingerprint: "button" })),
      } as never, { map: loadRuleMap(), versionsChanged: false });
      for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += stored[key];
    }
    finishScan(db, scanId, "completed");
    return total;
  };
  const issue = () => issueList(db, site, { state: "all" }).all[0]!;
  return { db, site, scan, issue };
}

describe("a failure that is gone after the tests changed", () => {
  it("is no longer reported, not fixed", () => {
    const { db, site, scan, issue } = rig();
    scan("1", { a: ["/b[1]"], b: ["/b[1]"] });
    expect(scan("2", { a: [], b: [] })).toMatchObject({ fixed: 0, notReported: 2 });
    expect(issue()).toMatchObject({ state: "not-reported", fixedOccurrences: 0, fixedPages: 0 });
    const site1 = siteOverview(db, site);
    expect(site1.failing.fixed).toEqual({ pages: 0, elements: 0, groups: 0, notReported: 2 });
    expect(site1.recentlyFixed).toEqual([]);
    expect(issueList(db, site, { state: "fixed" }).total).toBe(0);
    expect(issueList(db, site, { state: "not-reported" }).total).toBe(1);
    expect(issueDetail(db, issue().id)!.occurrenceRows.map((o) => o.state)).toEqual(["not-reported", "not-reported"]);
    const answer = answerQuestion(db, site, "fixed")!;
    expect(answer.rows).toEqual([]);
    expect(answer.answer).toContain("1 more issue is no longer reported");
  });

  it("is fixed when the tests are the same as when it was last seen", () => {
    const { db, site, scan, issue } = rig();
    scan("1", { a: ["/b[1]"] });
    expect(scan("1", { a: [] })).toMatchObject({ fixed: 1, notReported: 0 });
    expect(issue().state).toBe("fixed");
    expect(siteOverview(db, site).failing.fixed).toEqual({ pages: 1, elements: 1, groups: 1, notReported: 0 });
  });

  it("is judged page by page: one that was seen with the new tests, and then went, is fixed", () => {
    const { scan, issue } = rig();
    scan("1", { a: ["/b[1]"], b: ["/b[1]"] });
    scan("2", { a: ["/b[1]"] }); // b is not read by this scan
    expect(scan("2", { a: [], b: [] })).toMatchObject({ fixed: 1, notReported: 1 });
    // With one of them in doubt, the issue as a whole is not called fixed.
    expect(issue()).toMatchObject({ state: "not-reported", fixedOccurrences: 1 });
  });

  it("has not come back after a fix when it is found again", () => {
    const { scan, issue } = rig();
    scan("1", { a: ["/b[1]"] });
    scan("2", { a: [] });
    expect(scan("2", { a: ["/b[1]"] })).toMatchObject({ regressed: 0, opened: 0 });
    expect(issue()).toMatchObject({ state: "open", label: "new" });
    expect(scan("2", { a: [] })).toMatchObject({ fixed: 1, notReported: 0 });
    expect(issue().state).toBe("fixed");
    scan("2", { a: ["/b[1]"] });
    expect(issue()).toMatchObject({ state: "open", label: "regressed" });
  });

  it("is put right in what earlier versions recorded", () => {
    const db = openDb(":memory:", { migrate: false });
    const own = loadMigrations().findIndex((m) => m.name.includes("not_reported"));
    migrate(db, loadMigrations().slice(0, own));
    db.exec(`insert into sites (id, name, base_url, created_at) values (1, 'One', 'https://one.test/', 'x');
      insert into pages (id, site_id, url, first_seen, last_seen) values (1, 1, 'https://one.test/', 'x', 'x');`);
    const cols = "site_id, type, trigger, state, started_at, versions, engine_versions, rule_map_version, formula_version";
    for (const [id, rules] of [[1, "1"], [2, "1"], [3, "2"]] as const) db.prepare(`insert into scans (id, ${cols}) values (?, 1, 'full', 'user', 'completed', 'x', '{}', 'e', ?, 'f')`).run(id, rules);
    for (const [id, fixedIn] of [[1, 2], [2, 3]] as const) {
      db.prepare("insert into issues (id, site_id, fingerprint, check_id, criteria, scored, state, first_seen_scan, last_seen_scan) values (?, 1, ?, 'x', '[]', 1, 'fixed', 1, 1)").run(id, `f${id}`);
      db.prepare("insert into occurrences (issue_id, page_id, found_by, agreement, criteria, state, first_seen_scan, last_seen_scan, fixed_scan) values (?, 1, '[]', 'x', '[]', 'fixed', 1, 1, ?)").run(id, fixedIn);
    }
    migrate(db);
    expect(db.prepare("select id, by_update from issues order by id").all().map((r) => ({ ...r }))).toEqual([{ id: 1, by_update: 0 }, { id: 2, by_update: 1 }]);
    expect(db.prepare("select issue_id, by_update from occurrences order by id").all().map((r) => ({ ...r }))).toEqual([{ issue_id: 1, by_update: 0 }, { issue_id: 2, by_update: 1 }]);
  });
});
