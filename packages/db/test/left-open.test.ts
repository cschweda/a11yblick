import { FORMULA_VERSION, loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { cancelScan, finishScan, frontierAdd, frontierClaim, frontierDone, frontierReleaseAll, issueList, openDb, pageList, recordFormula, reviewList, scoreHistory, setVerdict, siteScore, startScan, storePage, upsertSite } from "../src/index.ts";

// The sixth audit: ways a page or a site came to show 100 with work left.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: FORMULA_VERSION } as never;
const URL_ = "https://one.test/";
const flyer = { check: "image-of-text", criteria: ["1.4.5"], scored: true, kind: null, rules: [], foundBy: [], fingerprint: "flyer", nodePath: "/img[1]", snippet: "<img>", outcome: "needsReview", label: "needs-review" };

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: URL_ }).id;
  const start = () => startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
  const store = (scan: number, findings: unknown[], more: Record<string, unknown> = {}) => {
    const failed = findings.some((f) => (f as { outcome: string }).outcome === "failed") ? 1 : 0;
    storePage(db, site, scan, { url: URL_, status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], imageText: { asked: [], unread: 0 }, findings, score: { criteria: [{ criterion: "1.3.1", outcome: failed ? "failed" : "passed" }], passed: 1 - failed, failed, needsReview: 0, notApplicable: 0 }, ...more } as never, { map: loadRuleMap(), versionsChanged: false });
  };
  const scan = (findings: unknown[], more = {}) => {
    const id = start();
    store(id, findings, more);
    finishScan(db, id, "completed");
  };
  const page = () => pageList(db, site).rows[0]!.pageScore;
  return { db, site, start, store, scan, page };
}

describe("no 100 while a check did not finish", () => {
  it("an image nobody read, or a third engine that gave no answer, holds the page and its site", () => {
    const { db, site, scan, page } = rig();
    scan([]);
    expect([siteScore(db, site).score, page()]).toEqual([100, 100]);
    scan([], { imageText: { asked: [], unread: 1 } });
    expect(siteScore(db, site)).toMatchObject({ score: 99.9, held: "tests" });
    expect(page()).toBe(99.9);
    scan([], { crossCheck: null });
    expect(siteScore(db, site)).toMatchObject({ score: 99.9, held: "tests" });
    scan([]);
    expect(siteScore(db, site)).toMatchObject({ score: 100, held: null });
  });

  it("an image that could not be read is named and put to a person, whose answer finishes it", () => {
    const { db, site, scan, page } = rig();
    const unread = { ...flyer, check: "image-not-read", label: "own-review", fingerprint: "cover" };
    const missed = { imageText: { asked: [], unread: 0, missed: ["/img[1]"] } };
    scan([unread], missed);
    expect(siteScore(db, site)).toMatchObject({ score: 99.9, held: "review" });
    const [item] = reviewList(db, site).rows;
    expect(item).toMatchObject({ check: "image-not-read", nodePath: "/img[1]", verdict: "unreviewed" });
    setVerdict(db, item!.id, "pass", "ada@example.org", "The page has the same words.");
    expect(siteScore(db, site)).toMatchObject({ score: 100, held: null });
    expect(page()).toBe(100);
    scan([unread], missed); // not read again: it is the same image, and the answer stands
    expect(siteScore(db, site)).toMatchObject({ score: 100, held: null });
    scan([]); // read this time, and nothing to ask
    expect(reviewList(db, site, { verdict: "all" }).total).toBe(0);
  });

  it("an image already asked about is not asked about twice when it cannot be read", () => {
    const { db, site, scan } = rig();
    const text = { ...flyer, check: "image-of-text", label: "own-review" };
    const again = { ...flyer, check: "image-not-read", label: "own-review", fingerprint: "cover" };
    scan([text]);
    setVerdict(db, reviewList(db, site).rows[0]!.id, "fail", "ada@example.org", "The date is missing.");
    scan([again], { imageText: { asked: [], unread: 0, missed: ["/img[1]"] } });
    expect(reviewList(db, site, { verdict: "all" }).rows).toMatchObject([{ check: "image-of-text", verdict: "fail" }]);
    // Another image could not be read: this one was, and has nothing more to ask.
    scan([{ ...again, nodePath: "/img[2]" }], { imageText: { asked: [], unread: 0, missed: ["/img[2]"] } });
    expect(reviewList(db, site, { verdict: "all" }).rows).toMatchObject([{ check: "image-not-read", nodePath: "/img[2]" }]);
  });

  it("an image a person called a failure is not gone because the images were not read", () => {
    const { db, site, scan } = rig();
    scan([flyer]);
    setVerdict(db, reviewList(db, site).rows[0]!.id, "fail", "ada@example.org");
    scan([], { imageText: { asked: [], unread: 1 } });
    expect(reviewList(db, site, { verdict: "all" }).rows).toHaveLength(1);
    // The question stands from the scan before, so its check waits, though this scan has no answer about it.
    expect(siteScore(db, site)).toMatchObject({ score: 50, waiting: 1, held: "review" });
  });
});

describe("a scan that has not finished moves no score", () => {
  it("neither while it runs nor when it is cancelled", () => {
    const { db, site, scan, start, store, page } = rig();
    scan([flyer]);
    const running = start();
    store(running, []);
    expect([siteScore(db, site).score, page()]).toEqual([99.9, 99.9]);
    cancelScan(db, running);
    finishScan(db, running, "cancelled");
    expect([siteScore(db, site).score, page()]).toEqual([99.9, 99.9]);
    expect(scoreHistory(db, site).map((p) => p.score)).toEqual([99.9]);
  });

  it("and what it found is not written down as a change of the rule", () => {
    const { db, site, scan, start, store } = rig();
    scan([]);
    db.prepare("update score_history set formula_version = '2'").run();
    store(start(), [flyer]);
    recordFormula(db);
    // The change of the rule is written down with the figure of the last completed scan, not with what this one found.
    expect(scoreHistory(db, site).map((p) => [p.score, p.byRule])).toEqual([[100, false], [100, true]]);
  });
});

describe("a broken list that was emptied", () => {
  it("is fixed: the W3C's exception takes back only a failure of the same HTML", () => {
    const { db, site, scan } = rig();
    const list = (snippet: string, more: Record<string, unknown>) => ({ check: "list", criteria: ["1.3.1"], scored: true, kind: null, rules: [], foundBy: ["axe"], fingerprint: "list", nodePath: "/ul[1]", snippet, label: "axe-only", ...more });
    scan([list("<ul><div>x</div></ul>", { outcome: "failed" })]);
    scan([list("<ul></ul>", { outcome: "passed", exception: "empty-list" })]);
    expect(issueList(db, site, { state: "fixed" } as never).rows).toHaveLength(1);
  });
});

describe("a page the scanner stopped on", () => {
  it("is read last, with nothing beside it", () => {
    const { db, start } = rig();
    const scan = start();
    frontierAdd(db, scan, `${URL_}bad`, { source: "sitemap" });
    expect(frontierClaim(db, scan)!.url).toBe(`${URL_}bad`);
    frontierReleaseAll(db, scan, true);
    frontierAdd(db, scan, `${URL_}good`, { source: "sitemap" });
    expect(frontierClaim(db, scan)!.url).toBe(`${URL_}good`);
    let held = false;
    expect(frontierClaim(db, scan, () => (held = true))).toBeNull();
    expect(held).toBe(true);
    frontierDone(db, scan, `${URL_}good`);
    expect(frontierClaim(db, scan)!.url).toBe(`${URL_}bad`);
    frontierAdd(db, scan, `${URL_}late`, { source: "sitemap" });
    expect(frontierClaim(db, scan)).toBeNull();
  });
});
