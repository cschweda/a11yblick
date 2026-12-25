import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { createSite, finishScan, openDb, siteOverview, startScan, storePage } from "../src/index.ts";

// An element an engine fails and the W3C's own rule passes was never a
// failure. When a scan starts to know that, nothing on the site was fixed.

const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const CHECK = "aria-required-children";

function rig() {
  const db = openDb(":memory:");
  const site = createSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scan = (findings: { at: string; outcome: "failed" | "passed"; exception?: string }[]) => {
    const scanId = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    const failed = findings.some((f) => f.outcome === "failed");
    const stored = storePage(db, site, scanId, {
      url: "https://one.test/", status: "scanned", statusReason: null, httpStatus: 200, title: "Page", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [],
      score: { criteria: [{ criterion: "1.3.1", outcome: failed ? "failed" : "passed" }], passed: failed ? 0 : 1, failed: failed ? 1 : 0, needsReview: 0, notApplicable: 0 },
      findings: findings.map((f) => ({ check: CHECK, outcome: f.outcome, exception: f.exception, label: "alfa-only", nodePath: f.at, criteria: ["1.3.1"], scored: true, kind: null, rules: [], foundBy: ["alfa"], snippet: "<ol>", fingerprint: f.outcome === "failed" ? "list" : null })),
    } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, scanId, "completed");
    return stored;
  };
  const rows = (table: string) => (db.prepare(`select state from ${table}`).all() as { state: string }[]).map((r) => r.state);
  return { db, site, scan, rows };
}

describe("a failure the W3C's rule takes back", () => {
  it("is not called fixed, and leaves no issue behind", () => {
    const { db, site, scan, rows } = rig();
    scan([{ at: "/ol[1]", outcome: "failed" }]);
    expect(rows("issues")).toEqual(["open"]);
    const stored = scan([{ at: "/ol[1]", outcome: "passed", exception: "bc4a75" }]);
    expect(stored.fixed).toBe(0);
    expect(rows("issues")).toEqual([]);
    expect(siteOverview(db, site).failing).toMatchObject({ fixed: { pages: 0, elements: 0, groups: 0 } });
  });

  it("does not touch another element of the same issue, or one that was really fixed", () => {
    const { scan, rows } = rig();
    scan([{ at: "/ol[1]", outcome: "failed" }, { at: "/ol[2]", outcome: "failed" }, { at: "/ol[3]", outcome: "failed" }]);
    const stored = scan([{ at: "/ol[1]", outcome: "passed", exception: "bc4a75" }, { at: "/ol[2]", outcome: "failed" }]);
    expect(stored.fixed).toBe(1);
    expect(rows("occurrences").sort()).toEqual(["fixed", "open"]);
    expect(rows("issues")).toEqual(["open"]);
  });

  it("keeps what a person decided about it", () => {
    const { db, scan, rows } = rig();
    scan([{ at: "/ol[1]", outcome: "failed" }]);
    db.prepare("update issues set state = 'false-positive', reason = 'An empty list'").run();
    scan([{ at: "/ol[1]", outcome: "passed", exception: "bc4a75" }]);
    expect(rows("issues")).toEqual(["false-positive"]);
  });
});
