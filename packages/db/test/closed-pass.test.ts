import { FORMULA_VERSION, loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { cancelScan, finishScan, openDb, reviewList, setVerdict, startScan, storePage, upsertSite } from "../src/index.ts";

// A pass for a part of a page no engine can enter covers what was in it that day (design §5.16).
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: FORMULA_VERSION } as never;
const part = (evidence: string) => ({ check: "closed-part", criteria: ["4.1.2"], scored: true, kind: null, rules: [], foundBy: [], fingerprint: "chat", nodePath: "/x-chat[1]", snippet: "<x-chat>", outcome: "needsReview", label: "own-review", evidence });

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scan = (pages: Record<string, string>, end: "completed" | "cancelled" = "completed") => {
    const id = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    for (const [path, evidence] of Object.entries(pages)) storePage(db, site, id, { url: `https://one.test${path}`, status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], imageText: { asked: [], unread: 0 }, findings: [part(evidence)], score: { criteria: [{ criterion: "1.3.1", outcome: "passed" }], passed: 1, failed: 0, needsReview: 1, notApplicable: 0 } } as never, { map: loadRuleMap(), versionsChanged: false });
    if (end === "completed") finishScan(db, id, "completed");
    else cancelScan(db, id);
  };
  const items = () => reviewList(db, site, { verdict: "all" }).rows.map((r) => [new URL(r.url).pathname, r.verdict]).sort();
  return { db, site, scan, items };
}

describe("a pass for a closed part of a page", () => {
  it("stands while the part is the same, and falls when a completed scan finds something else in it", () => {
    const { db, site, scan, items } = rig();
    scan({ "/": "aa" });
    setVerdict(db, reviewList(db, site).rows[0]!.id, "pass", "ada@example.org");
    scan({ "/": "aa" });
    expect(items()).toEqual([["/", "pass"]]);
    scan({ "/": "bb" }, "cancelled");
    expect(items()).toEqual([["/", "pass"]]);
    scan({ "/": "bb" });
    expect(items()).toEqual([["/", "unreviewed"]]);
  });
  it("given for every page covers only the pages where the same is in it", () => {
    const { db, site, scan, items } = rig();
    scan({ "/": "aa", "/b": "aa", "/c": "cc" });
    const first = reviewList(db, site).rows.find((r) => new URL(r.url).pathname === "/")!;
    expect(setVerdict(db, first.id, "pass", "ada@example.org", null, { everywhere: true }).items).toBe(2);
    expect(items()).toEqual([["/", "pass"], ["/b", "pass"], ["/c", "unreviewed"]]);
  });
  it("is refused when a scan found something else in it after the list was opened", () => {
    const { db, site, scan, items } = rig();
    scan({ "/": "aa" });
    const seen = reviewList(db, site).rows[0]!;
    scan({ "/": "bb" });
    for (const everywhere of [false, true]) expect(() => setVerdict(db, seen.id, "pass", "ada@example.org", null, { everywhere, shown: seen.shown })).toThrow(/has changed/);
    expect(items()).toEqual([["/", "unreviewed"]]);
    setVerdict(db, seen.id, "pass", "ada@example.org", null, { shown: reviewList(db, site).rows[0]!.shown });
    expect(items()).toEqual([["/", "pass"]]);
  });
  it("does not write over what somebody else judged after the list was opened", () => {
    const { db, site, scan, items } = rig();
    scan({ "/": "aa" });
    const seen = reviewList(db, site).rows[0]!;
    setVerdict(db, seen.id, "fail", "bo@example.org");
    expect(() => setVerdict(db, seen.id, "pass", "ada@example.org", null, { shown: seen.shown })).toThrow(/has changed/);
    expect(items()).toEqual([["/", "fail"]]);
  });
  it("called a failure stays one, whatever is in it now", () => {
    const { db, site, scan, items } = rig();
    scan({ "/": "aa" });
    setVerdict(db, reviewList(db, site).rows[0]!.id, "fail", "ada@example.org");
    scan({ "/": "bb" });
    expect(items()).toEqual([["/", "fail"]]);
  });
});
