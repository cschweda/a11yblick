import { FORMULA_VERSION, loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { answerQuestion, finishScan, frontierAdd, ledgerEntries, openDb, pageList, publicSummary, recordFormula, reviewList, scoreHistory, setPageAside, setVerdict, siteScore, siteSummaries, startScan, storePage, upsertSite, verifyLedger } from "../src/index.ts";

// 100 means finished (design §7.2, formula 3): no test failed, every page was
// read, and nothing about WCAG 2.1 A or AA waits for a person.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: FORMULA_VERSION } as never;

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  /** each page: the criteria of its undecided results, or "unread" */
  const scan = (pages: Record<string, string[][] | "unread">) => {
    const id = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    for (const [path, undecided] of Object.entries(pages)) {
      const read = undecided !== "unread";
      storePage(db, site, id, {
        url: `https://one.test${path}`, status: read ? "scanned" : "failed", statusReason: read ? null : "no answer", httpStatus: read ? 200 : null, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [],
        findings: read ? undecided.map((criteria, i) => ({ check: `check-${i}`, criteria, scored: criteria.some((c) => c !== "1.4.6"), kind: null, rules: [], foundBy: [], fingerprint: `${path}-${i}`, nodePath: `/p[${i + 1}]`, snippet: "<p>", outcome: "needsReview", label: "needs-review" })) : [],
        score: read ? { criteria: [{ criterion: "1.1.1", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 } : null,
      } as never, { map: loadRuleMap(), versionsChanged: false });
    }
    finishScan(db, id, "completed");
  };
  const page = (path: string) => pageList(db, site).rows.find((r) => r.url === `https://one.test${path}`)!;
  return { db, site, scan, page };
}

describe("100 means finished", () => {
  it("is not given while anything waits for a person, to the page or its site, and is once nothing does", () => {
    const { db, site, scan, page } = rig();
    scan({ "/": [], "/asked": [["1.4.3"], ["2.4.7"]] });
    expect(siteScore(db, site)).toMatchObject({ score: 99.9, passed: 2, failed: 0, held: "review" });
    expect(page("/").pageScore).toBe(100);
    expect(page("/asked").pageScore).toBe(99.9);
    const [one, two] = reviewList(db, site).rows;
    setVerdict(db, one!.id, "pass", "ada@example.org");
    expect(siteScore(db, site).score).toBe(99.9);
    // A person saying it is a failure is work left to do: no test failed, and it is not finished.
    setVerdict(db, two!.id, "fail", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ score: 99.9, failed: 0, held: "review" });
    expect(page("/asked").pageScore).toBe(99.9);
    setVerdict(db, two!.id, "pass", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ score: 100, held: null });
    expect(page("/asked").pageScore).toBe(100);
  });

  it("the change a person's verdict makes is in the history and the ledger, once", () => {
    const { db, site, scan } = rig();
    scan({ "/": [["1.4.3"], ["2.4.7"]] });
    const [one, two] = reviewList(db, site).rows;
    setVerdict(db, one!.id, "pass", "ada@example.org");
    setVerdict(db, two!.id, "pass", "ada@example.org");
    expect(scoreHistory(db, site).map((h) => [h.cause, h.score])).toEqual([["scan", 99.9], ["review", 100]]);
    setVerdict(db, two!.id, "unreviewed", "ada@example.org");
    expect(scoreHistory(db, site).at(-1)).toMatchObject({ cause: "review", score: 99.9 });
    expect(ledgerEntries(db, { siteId: site }).rows.filter((e) => e.kind === "review")).toHaveLength(2);
    expect(verifyLedger(db).ok).toBe(true);
  });

  it("is not held back by what is outside A and AA", () => {
    const { db, site, scan } = rig();
    scan({ "/": [["1.4.6"], []] });
    expect(siteScore(db, site)).toMatchObject({ score: 100, held: null });
  });

  it("is not given while a page was not read, set aside or not", () => {
    const { db, site, scan } = rig();
    scan({ "/": [], "/lost": "unread" });
    expect(siteScore(db, site)).toMatchObject({ score: 99.9, held: "unread", provisional: true });
    setPageAside(db, (db.prepare("select id from pages where url like '%/lost'").get() as { id: number }).id, true, "It never answers.", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ score: 99.9, held: "aside", provisional: false });
  });

  it("the public summary says that something waits, and not how much or what", () => {
    const { db, site, scan } = rig();
    scan({ "/": [["1.4.3"]] });
    const choice = { enabled: true, owner: "", contactName: "", contactEmail: "", allSites: false, siteIds: [site], proofPages: [] } as never;
    expect(publicSummary(db, choice).sites[0]).toMatchObject({ score: 99.9, held: "review" });
  });

  it("a score that changes because the rule did is written down as that, once", () => {
    const { db, site, scan } = rig();
    scan({ "/": [["1.4.3"]] });
    // As a version before this rule left it.
    db.prepare("update score_history set score = 100, formula_version = '2'").run();
    recordFormula(db);
    expect(scoreHistory(db, site).at(-1)).toMatchObject({ cause: "review", score: 99.9 });
    expect((db.prepare("select note, formula_version as v from score_history order by id desc limit 1").get() as { note: string; v: string })).toMatchObject({ v: FORMULA_VERSION, note: expect.stringContaining("no reported question is unresolved") });
    recordFormula(db);
    expect(scoreHistory(db, site)).toHaveLength(2);
  });

  it("no screen that says how a score has moved counts a change of the rule as a change of the site", () => {
    const { db, site, scan } = rig();
    const choice = { enabled: true, owner: "", contactName: "", contactEmail: "", allSites: false, siteIds: [site], proofPages: [] } as never;
    scan({ "/": [["1.4.3"]] });
    scan({ "/": [["1.4.3"]] });
    db.prepare("update score_history set score = 98, formula_version = '5'").run();
    expect(publicSummary(db, choice).sites[0]).toMatchObject({ first: { score: 98 }, trend: [{ score: 98 }, { score: 98 }] });
    recordFormula(db);
    // From here the figures are of one kind: the first is the one the new rule gave.
    expect(publicSummary(db, choice).sites[0]).toMatchObject({ score: 99.9, first: null, change: null, trend: [{ score: 99.9 }], scans: 2 });
    expect(siteSummaries(db, null)[0]!.trend.map((p) => p.score)).toEqual([99.9]);
    scan({ "/": [] });
    expect(publicSummary(db, choice).sites[0]).toMatchObject({ score: 100, first: { score: 99.9 }, change: 0.1, trend: [{ score: 99.9 }, { score: 100 }] });
    expect(siteSummaries(db, null)[0]!.trend.map((p) => p.score)).toEqual([99.9, 100]);
    // The whole history stays, with the step marked for what it is.
    expect(scoreHistory(db, site).map((p) => [p.score, p.versionChange])).toEqual([[98, null], [98, null], [99.9, expect.stringContaining("score formula: 5 →")], [100, null]]);
    expect(scoreHistory(db, site).map((p) => p.byRule)).toEqual([false, false, true, false]);
    const answer = answerQuestion(db, site, "score")!;
    expect(answer.answer).toContain("cannot be compared");
    expect(answer.rows.map((r) => r[5])).toEqual(["a scan", "a change in how the score is worked out", "a scan", "a scan"]);
  });
});

describe("a site that was not read whole", () => {
  it("does not reach 100 while only chosen pages were scanned, or addresses lie past the limits of a scan", () => {
    const db = openDb(":memory:");
    const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
    const scan = (type: "full" | "urls", state: "completed" | "cancelled", skipped: [string, string][] = []) => {
      const id = startScan(db, site, { type, trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
      storePage(db, site, id, { url: "https://one.test/", status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [], score: { criteria: [{ criterion: "1.1.1", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
      for (const [path, skip] of skipped) frontierAdd(db, id, `https://one.test${path}`, { source: "sitemap", skip });
      finishScan(db, id, state);
    };
    scan("full", "cancelled");
    scan("urls", "completed");
    expect(siteScore(db, site)).toMatchObject({ score: 99.9, held: "part", wholeSite: false });
    scan("full", "completed", [["/a", "beyond the page cap"], ["/b", "beyond the depth cap"], ["/c", "crawl budget: too many variants of one address"], ["/d", "disallowed by robots.txt"], ["/e", "outside the site"]]);
    expect(siteScore(db, site)).toMatchObject({ score: 99.9, held: "limits", wholeSite: true, pagesBeyond: 3, robotsLeftOut: 1 });
    // A check of chosen pages afterwards says nothing new about the rest.
    scan("urls", "completed");
    expect(siteScore(db, site)).toMatchObject({ held: "limits", pagesBeyond: 3 });
    // What the settings and robots.txt leave out is somebody's decision: it is said, and nothing waits for it.
    scan("full", "completed", [["/d", "disallowed by robots.txt"]]);
    expect(siteScore(db, site)).toMatchObject({ score: 100, held: null, pagesBeyond: 0, robotsLeftOut: 1 });
  });
});
