import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { crossFigures, finishScan, openDb, reviewList, setVerdict, siteOverview, siteScore, startScan, storePage, upsertSite } from "../src/index.ts";

// The third engine beside the score (design §5.14): counted by itself, asked
// about in Needs review, and in no test's result.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
type Said = { criteria: Record<string, string>; alone?: string[] } | null | undefined;

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scan = (pages: Record<string, Said>) => {
    const scanId = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    for (const [path, said] of Object.entries(pages))
      storePage(db, site, scanId, {
        url: `https://one.test${path}`, status: "scanned", statusReason: null, httpStatus: 200, title: "Page", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], findings: [],
        score: { criteria: [{ criterion: "1.1.1", outcome: "passed" }, { criterion: "2.4.2", outcome: "passed" }], passed: 2, failed: 0, needsReview: 0, notApplicable: 0 },
        ...(said === undefined ? {} : { crossCheck: said && { version: "4.0.36", answers: [], criteria: said.criteria, failures: said.alone?.length ?? 0, unplaced: 0, alone: (said.alone ?? []).map((at) => ({ check: "ibm-img_alt_valid", title: "Images require alternative text", message: "The image has no alternative", nodePath: at, outcome: "needsReview", label: "ibm-only", foundBy: [], engines: { alfa: "none", axe: "none" }, rules: [], criteria: ["1.1.1"], level: "A", scored: true, snippet: "<img>", landmark: null, inContent: null, fingerprint: `x-${at}`, kind: null })) } }),
      } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, scanId, "completed");
  };
  return { db, site, scan };
}

describe("the third engine's figures", () => {
  it("are its own, and say how often it agrees with the score", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { criteria: { "1.1.1": "failed", "2.4.2": "passed", "1.4.3": "unsure" }, alone: ["/img[1]", "/img[2]"] }, "/b": { criteria: { "1.1.1": "passed", "2.4.2": "passed" } } });
    expect(crossFigures(db, site)).toMatchObject({ version: "4.0.36", score: 75, passed: 3, failed: 1, checks: 4, couldNotTell: 1, pages: 2, of: 2, notRun: 0, same: 3, onlyIt: 1, onlyScore: 0, toReview: 2, reviewPages: 1 });
    expect(siteScore(db, site)).toMatchObject({ score: 99.9, passed: 3, failed: 0, needsReview: 1, held: "review" });
    expect(siteOverview(db, site).failing.elements).toBe(0);
  });

  it("say what became of the checks it settled and the score did not", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { criteria: { "1.1.1": "passed", "1.3.1": "failed", "4.1.2": "passed", "2.4.4": "passed" } } });
    expect(crossFigures(db, site)).toMatchObject({ checks: 4, same: 1, onlyIt: 0, onlyScore: 0, unshared: { passed: 2, failed: 1 } });
  });

  it("are null until a scan has run it, and count the pages where it could not run", () => {
    const { db, site, scan } = rig();
    scan({ "/a": undefined });
    expect(crossFigures(db, site)).toBeNull();
    scan({ "/a": { criteria: { "1.1.1": "passed" } }, "/b": null });
    expect(crossFigures(db, site)).toMatchObject({ pages: 1, of: 2, notRun: 1 });
  });

  it("puts what only it reports before a person, with what it said, whatever they decide", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { criteria: { "1.1.1": "failed" }, alone: ["/img[1]"] } });
    const [item] = reviewList(db, site).rows;
    expect(item).toMatchObject({ agreement: "ibm-only", title: "Images require alternative text", notes: [{ engine: "ibm", rule: "img_alt_valid", outcome: "failed", message: "The image has no alternative" }] });
    setVerdict(db, item!.id, "fail", "ada@example.org");
    // Neither passed nor failed by it, and not finished until a person says there is nothing in it.
    expect(siteScore(db, site)).toMatchObject({ score: 99.9, passed: 1, failed: 0, needsReview: 1 });
    setVerdict(db, item!.id, "pass", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ score: 100, passed: 2, failed: 0 });
  });

  it("does not drop a question because the engine could not be run this time", () => {
    const { db, site, scan } = rig();
    scan({ "/a": { criteria: { "1.1.1": "failed" }, alone: ["/img[1]"] } });
    scan({ "/a": null });
    expect(reviewList(db, site).total).toBe(1);
    scan({ "/a": { criteria: { "1.1.1": "passed" } } });
    expect(reviewList(db, site).total).toBe(0);
  });
});
