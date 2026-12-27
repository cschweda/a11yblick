import { DatabaseSync } from "node:sqlite";
import { loadRuleMap } from "@a11yblick/scan-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSite, criteriaTable, finishScan, foreignSchema, issueList, loadMigrations, markIssue, migrate, openDb, pageDetail, pageList, purgeDeletedSites, deleteSite, reviewList, scanList, setVerdict, siteOverview, siteRecord, siteScore, siteStatus, siteSummaries, startScan, storePage } from "../src/index.ts";
import type { Db } from "../src/index.ts";

const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "5" } as never;
const own = loadMigrations().findIndex((m) => m.name.endsWith("latest_result"));

/** A site of three pages scanned three times, with verdicts, a false positive, and a scan under way. */
function fill(db: Db): number {
  const site = createSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const start = () => startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 3, state: "scanning" });
  const store = (scan: number, page: number, status = "scanned") => {
    const finding = (check: string, criterion: string, outcome: string) => ({ check, criteria: [criterion], outcome, label: outcome === "failed" ? "both-agree" : "needs-review", nodePath: `/${check}[1]`, scored: true, kind: null, rules: [], foundBy: ["axe"], snippet: "<i>", fingerprint: `${check}|${page}` });
    const failing = (scan + page) % 2 === 0;
    const criteria = [{ criterion: "1.1.1", title: "", outcome: failing ? "failed" : "passed", passed: 1 }, { criterion: "1.4.3", title: "", outcome: "needsReview", passed: 1 }, { criterion: "2.4.2", title: "", outcome: "passed", passed: 1 }];
    storePage(db, site, scan, {
      url: `https://one.test/${page || ""}`, status, statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], unmappedRules: [],
      engineComparison: criteria.map((c) => ({ criterion: c.criterion, title: "", alfa: { outcome: "passed", failed: 0, cantTell: 0, passed: 1 }, axe: { outcome: "passed", failed: 0, cantTell: 0, passed: 1 }, reconciled: c.outcome, identical: true, differences: [] })),
      findings: [...(failing ? [finding("image-alt", "1.1.1", "failed")] : []), finding("color-contrast", "1.4.3", "needsReview")],
      score: { criteria, passed: 2, failed: 1, needsReview: 1, notApplicable: 0 },
    } as never, { map: loadRuleMap(), versionsChanged: false });
  };
  for (let n = 0; n < 3; n++) {
    const scan = start();
    for (let page = 0; page < 3; page++) store(scan, page, n === 2 && page === 2 ? "failed" : "scanned");
    finishScan(db, scan, "completed");
  }
  const [first, second] = reviewList(db, site, { verdict: "all" }).rows;
  setVerdict(db, first!.id, "pass", "ada@example.org");
  setVerdict(db, second!.id, "fail", "ada@example.org");
  markIssue(db, issueList(db, site, { state: "all" }).rows[0]!.id, "false-positive", "It is decoration.");
  store(start(), 0);
  return site;
}

/** What the screens show. */
function screens(db: Db, site: number) {
  const now = new Date("2026-12-26T12:00:00Z");
  const pages = pageList(db, site);
  return JSON.stringify([siteScore(db, site), siteOverview(db, site, now), criteriaTable(db, site), siteRecord(db, site, now), issueList(db, site, { state: "all" }), reviewList(db, site, { verdict: "all" }), pages, pages.rows.map((p) => pageDetail(db, p.id)), scanList(db, site), siteStatus(db, site, now), siteSummaries(db, null)]);
}

describe("the indexes for the newest result, what was judged a pass, and a site's scans", () => {
  afterEach(() => vi.restoreAllMocks());

  it("change nothing a screen shows, in a database that already had scans", () => {
    // Every migration but this one, whose own words run afterwards.
    const db = openDb(":memory:", { migrations: loadMigrations().map((m, i) => (i === own ? { ...m, sql: "select 1" } : m)) });
    const site = fill(db);
    const before = screens(db, site);
    db.exec(loadMigrations()[own]!.sql);
    expect(screens(db, site)).toBe(before);
    expect(foreignSchema(db)).toEqual([]);
    expect(db.prepare("pragma integrity_check").get()).toEqual({ integrity_check: "ok" });
    // The same objects as in a new database, word for word.
    const made = (from: Db) => from.prepare("select type, name, tbl_name, sql from sqlite_master order by name").all();
    expect(made(db)).toEqual(made(openDb(":memory:")));
  });

  it("are used: no screen sorts a page's results, nor reads every question to find the passes", () => {
    const db = openDb(":memory:");
    const site = fill(db);
    const asked = new Set<string>();
    const prepare = DatabaseSync.prototype.prepare;
    vi.spyOn(DatabaseSync.prototype, "prepare").mockImplementation(function (this: DatabaseSync, sql: string) {
      asked.add(sql);
      return prepare.call(this, sql);
    });
    screens(db, site);
    vi.restoreAllMocks();
    const plan = (sql: string) => (db.prepare(`explain query plan ${sql}`).all() as { detail: string }[]).map((r) => r.detail);
    // One page's results, newest first, inside a longer question or alone.
    const newest = [...asked].filter((sql) => /order by r2?\.scan_id desc limit 1/.test(sql));
    expect(newest.length).toBeGreaterThan(3);
    for (const sql of newest) {
      expect(plan(sql).some((step) => step.includes("page_results_latest (page_id=?)")), sql).toBe(true);
      expect(plan(sql).filter((step) => step.includes("TEMP B-TREE FOR ORDER BY")), sql).toEqual([]);
    }
    const passes = [...asked].filter((sql) => /^select id from review_items .*verdict = 'pass'$/.test(sql));
    expect(passes).toHaveLength(1);
    expect(plan(passes[0]!).join()).toContain("COVERING INDEX review_items_passed (site_id=?)");
    // The score each scan settled, and the last completed scan.
    const scores = [...asked].filter((sql) => /from score_history h where h\.scan_id = s\.id order by/.test(sql));
    expect(scores.length).toBeGreaterThan(0);
    for (const sql of scores) expect(plan(sql).join(), sql).toContain("score_history_scan (scan_id=?)");
    const last = [...asked].filter((sql) => /state = 'completed' order by finished_at desc, id desc limit 1$/.test(sql));
    expect(last).toHaveLength(1);
    expect(plan(last[0]!)).toEqual(["SEARCH scans USING INDEX scans_completed (site_id=?)"]);
  });

  it("follow a verdict that is given, changed and taken back, and a site that is deleted", () => {
    const db = openDb(":memory:");
    const site = fill(db);
    const passes = () => (db.prepare("select count(*) as n from review_items indexed by review_items_passed where site_id = ? and verdict = 'pass'").get(site) as { n: number }).n;
    const { id } = reviewList(db, site, { verdict: "pass" }).rows[0]!;
    expect(passes()).toBe(1);
    setVerdict(db, id, "fail", "ada@example.org");
    expect(passes()).toBe(0);
    setVerdict(db, id, "pass", "ada@example.org");
    setVerdict(db, id, "unreviewed", "ada@example.org");
    expect(passes()).toBe(0);
    deleteSite(db, site);
    purgeDeletedSites(db);
    expect(db.prepare("pragma integrity_check").get()).toEqual({ integrity_check: "ok" });
    expect(db.prepare("pragma foreign_key_check").all()).toEqual([]);
  });
});
