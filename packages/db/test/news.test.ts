import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { createSite, finishScan, firstEndedAfter, issueList, markIssue, newsBetween, openDb, requestScan, reviewList, scansGoOn, setVerdict, startScan, storePage } from "../src/index.ts";

// What scans found that is new, for the email to the superadmins (design §6.4).
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const LAST = "9999-12-31T00:00:00.000Z";

function rig() {
  const db = openDb(":memory:");
  const site = createSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  let day = 10;
  /** Fails at these places, and asks at those, on each page. Ends at noon of the next day. */
  const scan = (pages: Record<string, { fails?: string[]; asks?: string[]; aaa?: string[]; links?: string[] }>, state: "completed" | "cancelled" | null = "completed") => {
    const id = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    for (const [path, { fails = [], asks = [], aaa = [], links = [] }] of Object.entries(pages))
      storePage(db, site, id, {
        url: `https://one.test/${path}`, status: "scanned", statusReason: null, httpStatus: 200, title: "Page", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], links,
        score: { criteria: [{ criterion: "2.5.3", outcome: fails.length ? "failed" : "passed" }], passed: fails.length ? 0 : 1, failed: fails.length ? 1 : 0, needsReview: 0, notApplicable: 0 },
        findings: [
          ...fails.map((nodePath) => ({ check: "label-in-name", outcome: "failed", label: "alfa-only", nodePath, criteria: ["2.5.3"], scored: true, kind: null, rules: [], foundBy: ["alfa"], snippet: "<button>", fingerprint: "button" })),
          ...aaa.map((nodePath) => ({ check: "target-size-enhanced", outcome: "failed", label: "alfa-only", nodePath, criteria: ["2.5.5"], scored: false, kind: null, rules: [], foundBy: ["alfa"], snippet: "<a>", fingerprint: "a" })),
          ...asks.map((nodePath) => ({ check: "color-contrast", outcome: "needsReview", label: "own-review", nodePath, criteria: ["1.4.3"], scored: true, kind: null, rules: [], foundBy: [], snippet: "<p>", fingerprint: `p${nodePath}` })),
        ],
      } as never, { map: loadRuleMap(), versionsChanged: false });
    if (state) {
      finishScan(db, id, state);
      db.prepare("update scans set finished_at = ? where id = ?").run(`2026-12-${++day}T12:00:00.000Z`, id);
    }
    return id;
  };
  const at = (d: number) => `2026-12-${d}T18:00:00.000Z`;
  return { db, site, scan, at };
}

describe("what scans found that is new", () => {
  it("is every failing element that was not there, counted with its pages, once", () => {
    const { db, site, scan, at } = rig();
    scan({ a: { fails: ["/b[1]"] }, b: {} });
    scan({ a: { fails: ["/b[1]"] }, b: { fails: ["/b[1]", "/b[2]"], asks: ["/p[1]"], aaa: ["/a[1]"] } });
    expect(newsBetween(db, at(11), at(12))).toEqual([{ siteId: site, name: "One", failures: 2, failurePages: 1, questions: 1, content: 0 }]);
    scan({ a: { fails: ["/b[1]"] }, b: { fails: ["/b[1]", "/b[2]"], asks: ["/p[1]"] } });
    expect(newsBetween(db, at(12), at(13))).toEqual([]);
  });

  it("is also one that came back after it was fixed", () => {
    const { db, scan, at } = rig();
    scan({ a: { fails: ["/b[1]"] } });
    scan({ a: {} });
    expect(newsBetween(db, at(11), at(12))).toEqual([]);
    scan({ a: { fails: ["/b[1]"] } });
    expect(newsBetween(db, at(12), at(13))).toMatchObject([{ failures: 1, failurePages: 1 }]);
  });

  it("is not what has gone since, was marked a false positive or was judged a pass", () => {
    const { db, site, scan, at } = rig();
    scan({ a: { fails: ["/b[1]"], asks: ["/p[1]"] } });
    expect(newsBetween(db, at(10), at(11))).toMatchObject([{ failures: 1, questions: 1 }]);
    markIssue(db, issueList(db, site, { state: "all" }).all[0]!.id, "false-positive", "It is right", "ada@example.org");
    setVerdict(db, reviewList(db, site, { verdict: "all" }).rows[0]!.id, "pass", "ada@example.org");
    expect(newsBetween(db, at(10), at(11))).toEqual([]);
  });

  it("is third-party content on its first sight, until a person has passed it", () => {
    const { db, scan } = rig();
    const before = new Date(Date.now() - 1000).toISOString();
    scan({ a: { links: ["https://storymaps.arcgis.com/stories/8607e513363e49f5b02a6e7d8a82432a"] } });
    expect(newsBetween(db, before, LAST)).toMatchObject([{ failures: 0, questions: 0, content: 1 }]);
    expect(newsBetween(db, new Date(Date.now() + 1000).toISOString(), LAST)[0]?.content ?? 0).toBe(0);
    db.exec("update elsewhere set verified_at = '2026-12-31T00:00:00.000Z'");
    expect(newsBetween(db, before, LAST)).toEqual([]);
  });

  it("knows when the first of them ended, and whether more are to come", () => {
    const { db, site, scan, at } = rig();
    expect(firstEndedAfter(db, at(10))).toBeNull();
    scan({ a: {} });
    scan({ a: {} });
    expect(firstEndedAfter(db, at(10))).toBe("2026-12-11T12:00:00.000Z");
    expect(scansGoOn(db)).toBe(false);
    const id = scan({ a: {} }, null);
    expect(scansGoOn(db)).toBe(true);
    db.prepare("update scans set state = 'paused' where id = ?").run(id);
    expect(scansGoOn(db)).toBe(false);
    requestScan(db, site, { type: "incremental", trigger: "user", by: "ada@example.org" });
    expect(scansGoOn(db)).toBe(true);
  });
});
