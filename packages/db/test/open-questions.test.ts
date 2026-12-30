import { FORMULA_VERSION, loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { criteriaTable, engineDetail, finishScan, issueList, markIssue, openDb, pageDetail, pageList, pointsGained, publicSummary, reviewList, setVerdict, siteOverview, siteScore, startScan, storePage, upsertSite } from "../src/index.ts";

// Formula 6 (design §7.1, §7.2): a check with a question no person has judged a
// pass is not failed and not passed yet: it lowers the score until it is
// answered, on every screen alike.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: FORMULA_VERSION } as never;
const URL_ = "https://one.test/";
type Asked = { criterion: string; by?: "ibm" };

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: URL_ }).id;
  const start = () => startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
  /** 1.1.1, 1.4.3 and 2.4.7 each passed on some element; `asked` are open questions; `failed` fails */
  const store = (id: number, asked: Asked[], failed: string[] = [], noPass = false) => {
    const q = (a: Asked, i: number) => ({ message: "Said", check: a.by ? "ibm-x" : `check-${a.criterion}`, title: "A check", criteria: [a.criterion], scored: true, kind: null, rules: [], foundBy: [], fingerprint: `q-${a.by ?? ""}-${a.criterion}-${i}`, nodePath: `/p[${i + 1}]`, snippet: "<p>", outcome: "needsReview", label: a.by ? "ibm-only" : "needs-review" });
    const mine = asked.filter((a) => !a.by);
    const criteria = ["1.1.1", "1.4.3", "2.4.7"].map((criterion) => {
      const open = mine.filter((a) => a.criterion === criterion).length;
      return { criterion, outcome: failed.includes(criterion) ? "failed" : open ? "needsReview" : "passed", passed: noPass && failed.includes(criterion) ? 0 : 1, failed: failed.includes(criterion) ? 1 : 0, needsReview: open };
    });
    // Only the third engine tested this one: the scan's score has it, the comparison of the two engines does not.
    for (const a of asked) if (!criteria.some((c) => c.criterion === a.criterion)) criteria.push({ criterion: a.criterion, outcome: "needsReview", passed: 0, failed: 0, needsReview: 1 });
    const n = (outcome: string) => criteria.filter((c) => c.outcome === outcome).length;
    storePage(db, site, id, {
      url: URL_, status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], unmappedRules: [],
      engineComparison: criteria.filter((c) => c.passed + c.failed > 0).map((c) => ({ criterion: c.criterion, title: "", alfa: { outcome: "passed", failed: 0, cantTell: 0, passed: 1 }, axe: { outcome: "passed", failed: 0, cantTell: 0, passed: 1 }, reconciled: c.outcome, identical: true, differences: [] })),
      findings: [...mine.map(q), ...failed.map((c) => ({ check: `check-${c}`, criteria: [c], scored: true, kind: null, rules: [], foundBy: ["axe"], fingerprint: `f-${c}`, nodePath: "/b[1]", snippet: "<b>", outcome: "failed", label: "axe-only" }))],
      crossCheck: { version: "4", criteria: {}, failures: 0, unplaced: 0, alone: asked.filter((a) => a.by).map(q) },
      score: { criteria, passed: n("passed"), failed: n("failed"), needsReview: n("needsReview"), notApplicable: 0 },
    } as never, { map: loadRuleMap(), versionsChanged: false });
  };
  const scan = (asked: Asked[], failed: string[] = [], noPass = false) => {
    const id = start();
    store(id, asked, failed, noPass);
    finishScan(db, id, "completed");
  };
  return { db, site, start, store, scan, items: () => reviewList(db, site, { verdict: "all" }).rows };
}

describe("a check with an open question", () => {
  it("lets an editor judge, change and take back their own verdict, and nobody else's", () => {
    const { db, scan, items } = rig();
    scan([{ criterion: "1.4.3" }, { criterion: "2.4.7" }]);
    const own = { ownOnly: true };
    const [mine, theirs] = items().map((i) => i.id) as [number, number];
    setVerdict(db, mine, "fail", "ed@example.org", null, own);
    setVerdict(db, mine, "pass", "ed@example.org", null, own);
    setVerdict(db, theirs, "fail", "ada@example.org");
    for (const verdict of ["pass", "fail", "unreviewed"] as const) for (const everywhere of [false, true]) expect(() => setVerdict(db, theirs, verdict, "ed@example.org", null, { ...own, everywhere })).toThrow();
    expect(items().find((i) => i.id === theirs)).toMatchObject({ verdict: "fail", reviewer: "ada@example.org" });
    setVerdict(db, mine, "unreviewed", "ed@example.org", null, own);
    // An admin may change anybody's.
    setVerdict(db, theirs, "pass", "ed@example.org");
    expect(items().map((i) => i.verdict).sort()).toEqual(["pass", "unreviewed"]);
  });
  it("counts as not yet passed, and not as failed, until a person judges every question a pass", () => {
    const { db, site, scan, items } = rig();
    scan([{ criterion: "1.4.3" }, { criterion: "1.4.3" }]);
    expect(siteScore(db, site)).toMatchObject({ passed: 2, failed: 0, needsReview: 1, waiting: 1, score: 66.7, held: "review" });
    setVerdict(db, items()[0]!.id, "pass", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ passed: 2, needsReview: 1 });
    setVerdict(db, items()[1]!.id, "pass", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ passed: 3, failed: 0, needsReview: 0, waiting: 0, score: 100 });
    // Judged a failure: not passed. The automated score counts no failure a test did not find.
    setVerdict(db, items()[1]!.id, "fail", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ passed: 2, failed: 0, needsReview: 1, waiting: 1, score: 66.7 });
  });

  it("is counted the same on every screen", () => {
    const { db, site, scan } = rig();
    scan([{ criterion: "1.4.3" }], ["1.1.1"]);
    const score = siteScore(db, site);
    expect(score).toMatchObject({ passed: 1, failed: 1, needsReview: 1, waiting: 1, score: 33.3 });
    const { levels } = siteOverview(db, site);
    expect([levels.A.passed + levels.AA.passed, levels.A.failed + levels.AA.failed, levels.A.waiting + levels.AA.waiting]).toEqual([1, 1, 1]);
    expect(criteriaTable(db, site).find((c) => c.id === "1.4.3")).toMatchObject({ status: "needs review", pagesPassing: 0, pagesWaiting: 1 });
    const row = pageList(db, site).rows[0]!;
    expect(row).toMatchObject({ passedCriteria: 1, failedCriteria: 1, pageScore: 33.3 });
    expect(pageDetail(db, row.id)!.criteria.map((c) => c.outcome)).toEqual(["failed", "needsReview", "passed"]);
    for (const [outcome, n] of [["passed", 1], ["failed", 1], ["cantTell", 1]] as const) expect(engineDetail(db, site, { engine: "score", outcome }).total).toBe(n);
    const choice = { enabled: true, owner: "", contactName: "", contactEmail: "", allSites: false, siteIds: [site], proofPages: [] } as never;
    expect(publicSummary(db, choice).sites[0]).toMatchObject({ score: 33.3 });
  });

  it("is so when only the third engine asked", () => {
    const { db, site, scan, items } = rig();
    scan([{ criterion: "1.1.1", by: "ibm" }]);
    expect(siteScore(db, site)).toMatchObject({ passed: 2, needsReview: 1, score: 66.7 });
    setVerdict(db, items()[0]!.id, "pass", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ passed: 3, needsReview: 0, score: 100 });
  });

  it("is on the list behind its number when neither engine tested for it", () => {
    const { db, site, scan, items } = rig();
    scan([{ criterion: "2.4.2", by: "ibm" }]);
    expect(siteScore(db, site)).toMatchObject({ passed: 3, needsReview: 1, waiting: 1, score: 75 });
    const list = engineDetail(db, site, { engine: "score", outcome: "cantTell" });
    expect(list).toMatchObject({ total: 1, countedAs: { needsReview: 1 }, standing: { waiting: 1 } });
    expect(list.rows[0]).toMatchObject({ criterion: "2.4.2", title: "Page Titled", reconciled: "needsReview", alfa: { outcome: "notApplicable" }, axe: { outcome: "notApplicable" }, questions: { waiting: 1 } });
    const page = pageDetail(db, list.rows[0]!.pageId)!;
    expect((page.comparison as { criterion: string; questions: { waiting: number } }[]).find((c) => c.criterion === "2.4.2")?.questions.waiting).toBe(1);
    // Neither engine's own list gains a check it did not make.
    for (const engine of ["alfa", "axe"] as const) expect(engineDetail(db, site, { engine, outcome: "passed" }).total).toBe(3);
    // A pass from a person settles the question: nothing waits. No engine passed the check, so it is not counted as passed either.
    setVerdict(db, items()[0]!.id, "pass", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ passed: 3, needsReview: 1, waiting: 0, score: 100 });
    expect(pageList(db, site).rows[0]!.pageScore).toBe(100);
  });

  it("does not become passed because its failure was marked a false positive", () => {
    const { db, site, scan } = rig();
    scan([{ criterion: "1.4.3" }], ["1.4.3"]);
    markIssue(db, issueList(db, site).rows[0]!.id, "false-positive", "It is decoration.", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ passed: 2, failed: 0, needsReview: 1, score: 66.7 });
  });

  it("is in no figure once its failure was marked a false positive, when no engine passed it: a mark gives no pass", () => {
    const { db, site, scan } = rig();
    scan([], ["1.4.3"], true);
    expect(siteScore(db, site)).toMatchObject({ passed: 2, failed: 1, waiting: 0, score: 66.7 });
    markIssue(db, issueList(db, site).rows[0]!.id, "false-positive", "It is decoration.", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ passed: 2, failed: 0, waiting: 0, needsReview: 1, falsePositives: 1, score: 100 });
    expect(criteriaTable(db, site).find((c) => c.id === "1.4.3")).toMatchObject({ status: "settled by a person" });
    expect(engineDetail(db, site, { engine: "score", outcome: "settled" })).toMatchObject({ total: 1, standing: { falsePositive: 1, judgedPass: 0 } });
    expect(engineDetail(db, site, { engine: "score", outcome: "passed" }).total).toBe(2);
    // With a question open about it as well, it waits.
    const other = rig();
    other.scan([{ criterion: "1.4.3" }], ["1.4.3"], true);
    markIssue(other.db, issueList(other.db, other.site).rows[0]!.id, "false-positive", "It is decoration.", "ada@example.org");
    expect(siteScore(other.db, other.site)).toMatchObject({ passed: 2, failed: 0, waiting: 1, score: 66.7 });
  });
  it("counts as passed after that mark where an engine passed it elsewhere on the page", () => {
    const { db, site, scan } = rig();
    scan([], ["1.4.3"]);
    markIssue(db, issueList(db, site).rows[0]!.id, "false-positive", "It is decoration.", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ passed: 3, failed: 0, waiting: 0, needsReview: 0, score: 100 });
  });
  it("is not promised as a pass by what fixing its failure gains", () => {
    const { db, site, scan } = rig();
    scan([{ criterion: "1.4.3" }], ["1.4.3", "1.1.1"]);
    // 1 passed, 2 failed: 33.3. The failure of 1.4.3 gone, a question still stands there: still 1 of 3.
    const issue = issueList(db, site).rows.find((i) => i.check === "check-1.4.3")!;
    expect(pointsGained(db, site).byIssue.get(issue.id)!.alone).toBe(0);
    expect(pointsGained(db, site).score).toBe(siteScore(db, site).score);
  });

  it("is counted the same in a result stored before the questions were kept with it", () => {
    const { db, site, scan, items } = rig();
    scan([{ criterion: "1.4.3" }], ["1.1.1"]);
    const now = siteScore(db, site);
    const old = JSON.parse((db.prepare("select pairs from page_results").get() as { pairs: string }).pairs) as Record<string, { asks?: number[] }>;
    for (const pair of Object.values(old)) delete pair.asks;
    db.prepare("update page_results set pairs = ?").run(JSON.stringify(old));
    expect(siteScore(db, site)).toEqual(now);
    expect(engineDetail(db, site, { engine: "score", outcome: "cantTell" })).toMatchObject({ total: 1, standing: { waiting: 1 }, rows: [{ questions: { waiting: 1 } }] });
    setVerdict(db, items()[0]!.id, "pass", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ passed: 2, failed: 1, needsReview: 0 });
  });

  it("moves no score while a scan runs", () => {
    const { db, site, scan, start, store } = rig();
    scan([{ criterion: "1.4.3" }]);
    const before = siteScore(db, site);
    // The running scan finds nothing to ask: the item is gone from the list, and the settled result stands.
    store(start(), []);
    expect(reviewList(db, site).total).toBe(0);
    expect(siteScore(db, site)).toEqual(before);
    // What is said beside the number is about the same settled result.
    const list = engineDetail(db, site, { engine: "score", outcome: "cantTell" });
    expect(list).toMatchObject({ total: 1, standing: { waiting: 1 } });
    expect(list.rows[0]!.questions.waiting).toBe(1);
  });

  it("a site where every check waits says so, and has no score", () => {
    const { db, site, scan } = rig();
    scan([{ criterion: "1.4.3" }, { criterion: "1.1.1" }, { criterion: "2.4.7" }]);
    expect(siteScore(db, site)).toMatchObject({ score: null, passed: 0, needsReview: 3, why: expect.stringContaining("a question") });
  });
});
