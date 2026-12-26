import { FORMULA_VERSION, loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { finishScan, issueList, loadMigrations, openDb, pageDetail, publicSummary, siteScore, siteSummaries, startScan, storePage, updateSite, upsertSite } from "../src/index.ts";

// A page that opened with a box in front, the rest switched off (design
// §5.15): it is held below 100, the site says how many such pages it has, and
// what a box covers or uncovers is never called fixed.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: FORMULA_VERSION } as never;
const BOX = { behind: 306, buttons: ["No thanks", "Start"], pressed: null };
const CLOSED = { behind: 0, buttons: [], pressed: "No thanks" };

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scan = (popUp: unknown, failing: boolean, state: "completed" | "cancelled" = "completed") => {
    const id = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    const stored = storePage(db, site, id, {
      url: "https://one.test/", status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [], contentHash: "abc",
      findings: failing ? [{ check: "image-alt", criteria: ["1.1.1"], scored: true, kind: null, rules: [], foundBy: ["alfa"], fingerprint: "f1", nodePath: "/img[1]", snippet: "<img>", outcome: "failed", label: "alfa-only" }] : [],
      score: { criteria: [{ criterion: "1.1.1", outcome: failing ? "failed" : "passed" }], passed: failing ? 0 : 1, failed: failing ? 1 : 0, needsReview: 0, notApplicable: 0 },
      ...(popUp ? { popUp } : {}),
    } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, id, state);
    return stored;
  };
  return { db, site, scan };
}

describe("a page with a box in front", () => {
  it("does not reach 100, and says why and on how many pages", () => {
    const { db, site, scan } = rig();
    scan(BOX, false);
    expect(siteScore(db, site)).toMatchObject({ score: 99.9, failed: 0, held: "covered", pagesCovered: 1 });
    expect(siteSummaries(db, null)[0]).toMatchObject({ pagesCovered: 1 });
    const page = (db.prepare("select id from pages").get() as { id: number }).id;
    expect(pageDetail(db, page)).toMatchObject({ popUp: BOX, row: { pageScore: 99.9 } });
  });

  it("is counted beside a score with failures too", () => {
    const { db, site, scan } = rig();
    scan(BOX, true);
    expect(siteScore(db, site)).toMatchObject({ score: 0, held: null, pagesCovered: 1 });
  });

  it("reaches 100 once the box is closed first", () => {
    const { db, site, scan } = rig();
    scan(BOX, false);
    scan(CLOSED, false);
    expect(siteScore(db, site)).toMatchObject({ score: 100, held: null, pagesCovered: 0 });
  });

  it("is read from completed scans only", () => {
    const { db, site, scan } = rig();
    scan(null, false);
    scan(BOX, false, "cancelled");
    expect(siteScore(db, site)).toMatchObject({ score: 100, held: null, pagesCovered: 0 });
  });

  it.each([["the box is closed", BOX, CLOSED], ["a box has opened", null, BOX], ["a button was pressed first, and the earlier result does not say whether a box was there", null, CLOSED], ["the button is no longer pressed", CLOSED, null]])("a failure that is gone because %s is no longer reported, not fixed", (_why, before, after) => {
    const { db, site, scan } = rig();
    scan(before, true);
    expect(scan(after, false)).toMatchObject({ fixed: 0, notReported: 1 });
    expect(issueList(db, site, { state: "not-reported" }).total).toBe(1);
    expect(issueList(db, site, { state: "fixed" }).total).toBe(0);
  });

  it("one recorded as fixed before that was known is put right by the update, and a real fix is left alone", () => {
    const { db, scan } = rig();
    scan(null, true);
    scan(CLOSED, false);
    const own = loadMigrations().find((m) => m.name.includes("pressed_not_fixed"))!;
    const marks = () => [db.prepare("select by_update as b from occurrences").get(), db.prepare("select by_update as b from issues").get()].map((r) => (r as { b: number }).b);
    db.exec("update occurrences set by_update = 0; update issues set by_update = 0");
    db.exec(own.sql);
    expect(marks()).toEqual([1, 1]);

    const other = rig();
    other.scan(CLOSED, true);
    other.scan(CLOSED, false);
    other.db.exec(own.sql);
    expect((other.db.prepare("select by_update as b from issues").get() as { b: number }).b).toBe(0);
  });

  it("a failure fixed on a page read in full both times is fixed", () => {
    const { scan } = rig();
    scan(CLOSED, true);
    expect(scan(CLOSED, false)).toMatchObject({ fixed: 1, notReported: 0 });
  });

  it("the public summary gives the reason in one word, and no count or button", () => {
    const { db, site, scan } = rig();
    scan(BOX, false);
    const out = publicSummary(db, { enabled: true, owner: "", contactName: "", contactEmail: "", allSites: false, siteIds: [site], proofPages: [] } as never).sites[0]!;
    expect(out.held).toBe("covered");
    expect(JSON.stringify(out)).not.toMatch(/pagesCovered|No thanks|306/);
  });
});

describe("the button to press first", () => {
  it("is saved without its spaces, and taken away when emptied", () => {
    const { db, site } = rig();
    expect(updateSite(db, site, { pressFirst: "  No thanks,  I’ll explore " })).toMatchObject({ site: { press_first: "No thanks, I’ll explore" }, changed: ["press_first"] });
    expect(updateSite(db, site, { pressFirst: " " }).site.press_first).toBeNull();
    expect(() => updateSite(db, site, { pressFirst: "x".repeat(201) })).toThrow(/too long/);
  });

  it("has every page read again at the next scan, also those whose content is the same", () => {
    const { db, site, scan } = rig();
    scan(BOX, false);
    const hash = () => (db.prepare("select content_hash as h from pages").get() as { h: string | null }).h;
    updateSite(db, site, { staleDays: 9 });
    expect(hash()).toBe("abc");
    updateSite(db, site, { pressFirst: "No thanks" });
    expect(hash()).toBeNull();
  });
});
