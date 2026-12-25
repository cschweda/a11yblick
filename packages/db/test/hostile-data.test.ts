import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { claimSpotCheck, getSpotCheck, requestPageCheck, frontierAdd, frontierClaim, frontierReleaseAll, answerQuestion, crossFigures, createSite, exportReadings, finishScan, foreignSchema, imagePages, imageRows, issueList, keepReading, loadMigrations, openDb, pageDetail, pageKey, parseReading, proofPages, publicSummary, reviewList, siteOverview, siteReadings, siteSummaries, startScan, storePage } from "../src/index.ts";
import type { Db } from "../src/index.ts";

// The scan database can hold what a hostile page, or a scanner that was taken
// over, put there. The web app is one process: what holds it holds everyone
// (the fifth audit, December 24, 2026).

const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const ms = (work: () => unknown) => {
  const at = performance.now();
  work();
  return performance.now() - at;
};

function site(db: Db, name = "One", base = "https://one.test/") {
  const id = createSite(db, { name, baseUrl: base }).id;
  const scan = (findings: { check: string; outcome: string; at: string; fp?: string }[]) => {
    const scanId = startScan(db, id, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    storePage(db, id, scanId, {
      url: base, status: "scanned", statusReason: null, httpStatus: 200, title: "Page", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [],
      score: { criteria: [{ criterion: "1.1.1", outcome: findings.length ? "failed" : "passed" }, { criterion: "2.4.2", outcome: "passed" }], passed: 1, failed: 1, needsReview: 0, notApplicable: 0 },
      findings: findings.map((f) => ({ check: f.check, outcome: f.outcome, label: f.outcome === "failed" ? "both-agree" : "needs-review", nodePath: f.at, criteria: ["1.1.1"], scored: true, kind: null, rules: [], foundBy: [], snippet: "<img>", fingerprint: f.fp ?? f.at })),
      crossCheck: { version: "4", criteria: { "1.1.1": "passed" }, answers: [], failures: 0, unplaced: 0, alone: [] },
    } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, scanId, "completed");
  };
  return { id, base, scan };
}

describe("a site whose page swaps thousands of failures for others", () => {
  it("is counted in no more time than it takes to read them once", () => {
    const db = openDb(":memory:");
    const { id, scan } = site(db);
    const many = (from: string) => Array.from({ length: 6_000 }, (_, i) => ({ check: "image-alt", outcome: "failed", at: `/${from}[${i}]`, fp: `${from}${i % 3}` }));
    scan(many("a"));
    scan(many("b"));
    let failing: unknown;
    expect(ms(() => (failing = siteOverview(db, id).failing))).toBeLessThan(700);
    // Every one of them is still a failure of the same check, on the same page: nothing was fixed.
    expect(failing).toMatchObject({ elements: 6_000, fixed: { pages: 0, elements: 0, groups: 0 } });
    expect(ms(() => issueList(db, id, { state: "all" }))).toBeLessThan(700);
  }, 60_000);
});

describe("an address made of slashes", () => {
  it("is read in no time, and a report's is refused past the length of an address", () => {
    const long = `https://one.test/${"/".repeat(200_000)}x`;
    expect(ms(() => pageKey(long))).toBeLessThan(100);
    expect(pageKey("https://one.test/a///")).toBe("one.test/a");
    const reading = parseReading({ schemaVersion: 1, kind: "voicecap-report", siteAddress: "https://one.test/", pages: [{ path: "/a" }, { path: `/${"/".repeat(3_000)}x` }] });
    expect(reading?.pages.map((p) => p.key)).toEqual(["one.test/a"]);
  });
});

describe("a scan database changed by something else", () => {
  it("is known by any table or index that is not as our migrations make it", () => {
    for (const change of [
      "alter table worker_state add column slow text generated always as (hex(zeroblob(10))) virtual",
      "create index slow on pages (length(hex(zeroblob(10)) || url))",
      "create table another (a text check (length(a) > 0))",
    ]) {
      const db = openDb(":memory:");
      expect(foreignSchema(db)).toEqual([]);
      db.exec(change);
      expect(foreignSchema(db), change).toHaveLength(1);
    }
  });

  it("is ours at every version there has been, as an old backup is", () => {
    const migrations = loadMigrations();
    for (let n = 1; n <= migrations.length; n++) expect(foreignSchema(openDb(":memory:", { migrations: migrations.slice(0, n) })), `version ${n}`).toEqual([]);
  });
});

describe("a value in the scan database that is not what it should be", () => {
  const choice = (id: number) => ({ enabled: true, owner: "", contactName: "", contactEmail: "", allSites: false, siteIds: [id], proofPages: [] }) as never;
  const COLUMNS = ["page_results.pairs", "page_results.cross_check", "page_results.comparison", "sites.scope", "review_items.criteria", "review_items.measured", "review_items.image_text", "review_items.focus", "review_items.place", "issues.criteria", "voicecap_pages.lines", "voicecap_pages.first_lines", "engine_notes.body", "scans.versions"];
  it.each(COLUMNS)("%s spoils no screen", (column) => {
    const db = openDb(":memory:");
    const one = site(db);
    const two = site(db, "Two", "https://two.test/");
    for (const s of [one, two]) s.scan([{ check: "image-alt", outcome: "failed", at: "/img[1]" }, { check: "image-of-text", outcome: "needsReview", at: "/img[2]" }]);
    db.exec(`insert into engine_notes (body) values ('[]'); update review_items set note_id = (select max(id) from engine_notes), image_text = '{"words":9,"missing":9,"pdf":false}'`);
    keepReading(db, parseReading({ schemaVersion: 1, kind: "voicecap-report", siteAddress: one.base, screenReader: "NVDA", generated: { at: "2026-11-11" }, pages: [{ path: "/", status: "transcribed", captured: { read: 3 }, firstLines: ["link"] }] })!, { url: "https://v.test/r.html", shared: "one" });
    const [table, name] = column.split(".") as [string, string];
    const pageId = (db.prepare("select id from pages where site_id = ?").get(one.id) as { id: number }).id;
    for (const bad of ["{", "[]", "{}", "5", "null", '"text"', "[null]", '[{"a":1}]', '{"1.1.1":null}', '{"1.1.1":5}', '{"1.1.1":{"outcome":"failed"}}', '{"criteria":5,"version":{}}', '{"criteria":{"1.1.1":"__proto__"}}', '{"exclude":5}']) {
      try {
        db.prepare(`update ${table} set ${name} = ?`).run(bad);
      } catch {
        continue; // refused by the database itself
      }
      const all = () => {
        siteSummaries(db, null);
        siteOverview(db, one.id);
        issueList(db, one.id);
        // The page's screen reads each of these by its criterion.
        for (const row of pageDetail(db, pageId)!.comparison as { criterion: unknown }[]) expect(typeof row.criterion).toBe("string");
        reviewList(db, one.id, { verdict: "all" });
        crossFigures(db, one.id);
        imagePages(db, one.id);
        imageRows(db, one.id);
        siteReadings(db, one.id);
        [...exportReadings(db, one.id).lines];
        publicSummary(db, choice(two.id));
        proofPages(db, [{ siteId: one.id, url: one.base }]);
        answerQuestion(db, one.id, "failures");
        for (const row of reviewList(db, one.id, { verdict: "all" }).rows) {
          if (row.measured) expect([typeof row.measured.ratio, typeof row.measured.required, typeof row.measured.text]).toEqual(["number", "number", "string"]);
          if (row.imageText) expect(typeof row.imageText.words).toBe("number");
          expect(row.criteria.every((c) => typeof c === "string")).toBe(true);
        }
      };
      expect(all, `${column} = ${bad}`).not.toThrow();
    }
  });
});

describe("the CSV of what a screen reader said", () => {
  it("links only to the addresses its caller allows", () => {
    const db = openDb(":memory:");
    const one = site(db);
    one.scan([]);
    keepReading(db, parseReading({ schemaVersion: 1, kind: "voicecap-report", siteAddress: one.base, pages: [{ path: "/", status: "transcribed" }] })!, { url: "https://elsewhere.example/r.html", shared: "one" });
    expect([...exportReadings(db, one.id, new Date(), () => null).lines].join("")).not.toContain("elsewhere");
  });
});

describe("a page the scanner goes down on", () => {
  it("is counted each time, and a pause is not", () => {
    const db = openDb(":memory:");
    const { id } = site(db);
    const scanId = startScan(db, id, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    frontierAdd(db, scanId, "https://one.test/", { source: "base" });
    expect(frontierClaim(db, scanId)?.lost).toBe(0);
    frontierReleaseAll(db, scanId);
    expect(frontierClaim(db, scanId)?.lost).toBe(0);
    frontierReleaseAll(db, scanId, true);
    expect(frontierClaim(db, scanId)?.lost).toBe(1);
  });

  it("gives up the check of one page as well, and says why", () => {
    const db = openDb(":memory:");
    const { id } = requestPageCheck(db, { url: "https://one.test/", by: "ada@example.org" });
    let taken = 0;
    for (let i = 1; i < 10; i++) if (claimSpotCheck(db, new Date(Date.now() + i * 10 * 60_000))) taken++;
    expect(taken).toBe(3);
    expect(getSpotCheck(db, id)).toMatchObject({ state: "failed", error: expect.stringContaining("stopped") });
  });
});
