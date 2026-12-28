import { FORMULA_VERSION, loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { criteriaTable, finishScan, openDb, reviewGroups, reviewList, setVerdict, siteScore, startScan, storePage, upsertSite } from "../src/index.ts";

// An element wider than a narrow window is a question for a person (design §5.17).
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: FORMULA_VERSION } as never;
const wide = (cut: boolean) => ({ check: "too-wide", criteria: ["1.4.10"], scored: true, kind: null, rules: [], foundBy: [], fingerprint: "wide", nodePath: "/table[1]", snippet: "<table>", outcome: "needsReview", label: "own-review", evidence: cut ? "cut" : "scroll" });

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scan = (pages: Record<string, { right: number; cut: boolean } | null>) => {
    const id = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    for (const [path, is] of Object.entries(pages))
      storePage(db, site, id, { url: `https://one.test${path}`, status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], imageText: { asked: [], unread: 0 }, tooWide: { asked: is ? [{ nodePath: "/table[1]", ...is }] : [] }, findings: is ? [wide(is.cut)] : [], score: { criteria: [{ criterion: "1.3.1", outcome: "passed" }, { criterion: "1.4.10", outcome: is ? "needsReview" : "notApplicable", passed: 0 }], passed: 1, failed: 0, needsReview: is ? 1 : 0, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, id, "completed");
  };
  const reflow = () => criteriaTable(db, site).find((c) => c.id === "1.4.10")!;
  return { db, site, scan, reflow };
}

describe("an element too wide for a narrow window", () => {
  it("waits for a person, says how far it reaches, and is in no figure once it is passed", () => {
    const { db, site, scan, reflow } = rig();
    expect(reflow()).toMatchObject({ status: "not testable automatically", automated: false });
    scan({ "/": { right: 622, cut: false } });
    expect(siteScore(db, site)).toMatchObject({ score: 50, passed: 1, failed: 0, waiting: 1 });
    expect(reflow()).toMatchObject({ status: "needs review", automated: false, pagesWaiting: 1, pagesPassing: 0 });
    const [item] = reviewList(db, site).rows;
    expect(item).toMatchObject({ check: "too-wide", tooWide: { right: 622, cut: false }, title: "Wider than a narrow window (320 pixels)" });
    expect(item!.help.fix).toContain("400%");
    setVerdict(db, item!.id, "pass", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ score: 100, passed: 1, waiting: 0 });
    expect(reflow()).toMatchObject({ status: "settled by a person", pagesPassing: 0 });
    // A table grows and shrinks with what is in it: it is the same table.
    scan({ "/": { right: 640, cut: false } });
    expect(siteScore(db, site).score).toBe(100);
    scan({ "/": null });
    expect(reflow()).toMatchObject({ status: "not testable automatically" });
  });

  it("is asked about again when the part past the edge can no longer be reached", () => {
    const { db, site, scan } = rig();
    scan({ "/": { right: 622, cut: false } });
    setVerdict(db, reviewList(db, site).rows[0]!.id, "pass", "ada@example.org");
    scan({ "/": { right: 622, cut: true } });
    expect(reviewList(db, site).rows).toMatchObject([{ verdict: "unreviewed", tooWide: { cut: true }, reopened: { by: "ada@example.org" } }]);
  });

  it("is judged once for the pages where it reaches as far", () => {
    const { db, site, scan } = rig();
    scan({ "/": { right: 622, cut: false }, "/b": { right: 622, cut: false }, "/c": { right: 500, cut: false } });
    expect(reviewGroups(db, site).total).toBe(2);
    const first = reviewList(db, site).rows.find((r) => new URL(r.url).pathname === "/")!;
    expect(setVerdict(db, first.id, "pass", "ada@example.org", null, { everywhere: true }).items).toBe(2);
  });
});
