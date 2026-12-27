import { FORMULA_VERSION, loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { cancelScan, criteriaTable, engineDetail, finishScan, focusSeen, ledgerEntries, measuredEnough, openDb, passFocus, passMeasured, passSymbols, pointsGained, publicSummary, recordFormula, reviewList, scoreHistory, setVerdict, siteOverview, siteScore, startScan, storePage, upsertSite, verifyLedger, versionsChanged } from "../src/index.ts";

// The eighth audit: figures that disagreed with each other, steps that were
// not marked, and passes given to what the person had not been shown.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: FORMULA_VERSION };
const URL_ = "https://one.test/";
type Outcome = "passed" | "failed" | "ask" | "passed+ask";
type Seen = { at: string; seen?: "none" | "faint" | "clear"; html?: string };
interface Page { url?: string; crit?: Record<string, Outcome>; focus?: Seen[]; unread?: boolean }

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: URL_ }).id;
  const start = (formula = FORMULA_VERSION) => startScan(db, site, { type: "full", trigger: "user", versions: { ...VERSIONS, formula } as never, pagesFound: 1, state: "scanning" });
  const store = (id: number, { url = URL_, crit = { "2.4.7": "passed" }, focus = [], unread }: Page) => {
    const rows = Object.entries(crit).map(([criterion, o]) => ({ criterion, outcome: o === "failed" ? "failed" : o === "ask" ? "needsReview" : "passed", passed: o.startsWith("passed") ? 1 : 0 }));
    const finding = (check: string, criterion: string, at: string, outcome: string, html = `<a class="row">${at}</a>`) => ({ check, criteria: [criterion], scored: true, kind: null, rules: [], foundBy: ["axe"], fingerprint: `${check}${at}`, nodePath: at, snippet: html, outcome, label: outcome === "failed" ? "axe-only" : "needs-review" });
    storePage(db, site, id, {
      url, status: unread ? "failed" : "scanned", statusReason: unread ? "no answer" : null, httpStatus: unread ? null : 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [],
      findings: unread ? [] : [...Object.entries(crit).filter(([, o]) => o !== "passed").map(([c, o]) => finding(`check-${c}`, c, "/p[1]", o === "failed" ? "failed" : "needsReview")), ...focus.map((f) => finding("focus-visible", "2.4.7", f.at, "needsReview", f.html))],
      focus: focus.filter((f) => f.seen).map((f) => ({ nodePath: f.at, seen: f.seen, pixels: 9, strong: 9, hidden: false, cursor: false, width: 10, height: 10 })),
      score: unread ? null : { criteria: rows, passed: 1, failed: 0, needsReview: 0, notApplicable: 0 },
    } as never, { map: loadRuleMap(), versionsChanged: false });
  };
  const scan = (pages: Page | Page[], formula?: string) => {
    const id = start(formula);
    for (const page of [pages].flat()) store(id, page);
    finishScan(db, id, "completed");
    return id;
  };
  /** The history as a version with formula 5 left it: what waits was left out. */
  const asFormula5 = () => {
    for (const h of db.prepare("select id, passed, failed, needs_review as n from score_history").all() as { id: number; passed: number; failed: number; n: number }[]) {
      const score = Math.round((h.passed / (h.passed + h.failed)) * 1000) / 10;
      db.prepare("update score_history set score = ?, formula_version = '5' where id = ?").run(score >= 100 && h.failed + h.n > 0 ? 99.9 : score, h.id);
    }
    db.prepare("update scans set formula_version = '5'").run();
  };
  const publicly = () => publicSummary(db, { enabled: true, owner: "", contactName: "", contactEmail: "", allSites: false, siteIds: [site], proofPages: [] } as never).sites[0]!;
  return { db, site, start, store, scan, asFormula5, publicly };
}
const WAITS = { "1.1.1": "passed", "1.4.3": "passed+ask", "2.4.4": "passed+ask", "2.4.7": "passed", "4.1.2": "failed" } as const;
const SETTLED = { ...WAITS, "1.4.3": "passed", "2.4.4": "passed" } as const;

describe("a change of the rule is never shown as a change of the site", () => {
  it("when a scan is under way as the new version starts", () => {
    const { db, site, start, store, scan, asFormula5, publicly } = rig();
    scan({ crit: WAITS });
    asFormula5();
    const running = start();
    recordFormula(db);
    store(running, { crit: WAITS });
    finishScan(db, running, "completed");
    expect(scoreHistory(db, site).map((p) => [p.score, p.byRule])).toEqual([[66.7, false], [40, true], [40, false]]);
    expect(publicly()).toMatchObject({ score: 40, first: { score: 40 }, change: 0 });
  });
  it("when a scan ends, or a person judges something, before the step was written", () => {
    for (const act of ["scan", "verdict"]) {
      const { db, site, scan, asFormula5 } = rig();
      scan({ crit: WAITS });
      asFormula5();
      if (act === "scan") scan({ crit: WAITS });
      else setVerdict(db, reviewList(db, site).rows[0]!.id, "pass", "ada@example.org");
      expect(scoreHistory(db, site).map((p) => [p.score, p.byRule]), act).toEqual([[66.7, false], [40, true], [act === "scan" ? 40 : 60, false]]);
      expect(verifyLedger(db).ok).toBe(true);
    }
  });
  it("when the newest figure is the same under both rules, and the ones before it are not", () => {
    const { db, site, scan, asFormula5, publicly } = rig();
    scan({ crit: WAITS });
    scan({ crit: SETTLED });
    asFormula5();
    recordFormula(db);
    recordFormula(db);
    expect(scoreHistory(db, site).map((p) => [p.score, p.byRule])).toEqual([[66.7, false], [80, false], [80, true]]);
    expect(publicly()).toMatchObject({ first: null, change: null });
  });
  it("and a new failure after it is not put down to an engine update", () => {
    const { db, site, scan } = rig();
    scan({ crit: SETTLED }, "5");
    expect(versionsChanged(db, scan({ crit: SETTLED }))).toBe(false);
  });
});

describe("what waits is counted the same everywhere", () => {
  it("a check a person settled is in no list of what waits, and has one of its own", () => {
    const { db, site, scan } = rig();
    scan({ crit: { "1.1.1": "passed", "1.4.3": "ask", "2.4.4": "passed+ask" } });
    const list = (outcome: "cantTell" | "settled") => engineDetail(db, site, { engine: "score", outcome }).rows.map((r) => r.criterion);
    expect([siteScore(db, site).waiting, list("cantTell"), list("settled")]).toEqual([2, ["1.4.3", "2.4.4"], []]);
    for (const r of reviewList(db, site).rows) setVerdict(db, r.id, "pass", "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ score: 100, waiting: 0 });
    expect([list("cantTell"), list("settled")]).toEqual([[], ["1.4.3"]]);
    expect(siteOverview(db, site).levels.AA).toEqual({ passed: 0, failed: 0, waiting: 0 });
    expect(criteriaTable(db, site).find((c) => c.id === "1.4.3")).toMatchObject({ status: "settled by a person", pagesWaiting: 0, pagesSettled: 1 });
  });
  it("and each new ledger entry holds all its score is worked out from", () => {
    const { db, site, scan } = rig();
    const crit = { "1.1.1": "passed", "2.4.4": "failed", "1.4.3": "ask", "2.4.7": "passed+ask" } as const;
    scan({ crit });
    setVerdict(db, reviewList(db, site).rows.find((r) => r.criteria.includes("1.4.3"))!.id, "pass", "ada@example.org");
    scan({ crit });
    for (const kind of ["scan", "review"] as const) expect((JSON.parse(ledgerEntries(db, { kind }).rows[0]!.entry) as { score: object }).score).toMatchObject({ score: 33.3, passed: 1, failed: 1, waiting: 1, formula: FORMULA_VERSION });
    expect(scoreHistory(db, site).at(-1)).toMatchObject({ score: 33.3, waiting: 1 });
  });
  it("and the points promised for a repair are the points it brings while a page is unread", () => {
    const { db, site, scan } = rig();
    const lost = { url: `${URL_}lost`, unread: true };
    scan([{ crit: { "1.1.1": "passed", "1.4.3": "failed" } }, lost]);
    const [gain] = pointsGained(db, site).byIssue.values();
    const before = siteScore(db, site).score!;
    scan([{ crit: { "1.1.1": "passed", "1.4.3": "passed" } }, lost]);
    expect(Math.round((before + gain!.alone) * 10) / 10).toBe(siteScore(db, site).score);
  });
});

describe("a pass for many", () => {
  it("covers what the person was shown, and is refused when that has changed", () => {
    const { db, site, scan } = rig();
    scan({ focus: [{ at: "a", seen: "clear" }] });
    const shown = focusSeen(db, site).waiting.shown;
    const enough = measuredEnough(db, site).waiting.shown;
    scan({ focus: [{ at: "a", seen: "clear" }, { at: "b", seen: "clear" }] });
    expect(() => passFocus(db, site, "ada@example.org", { shown })).toThrow(/changed/);
    expect(passFocus(db, site, "ada@example.org", { shown: focusSeen(db, site).waiting.shown })).toBe(2);
    expect(() => passMeasured(db, site, "ada@example.org", { shown: `${enough}x` })).toThrow(/changed/);
    expect(() => passSymbols(db, site, "ada@example.org", "other")).toThrow(/changed/);
  });
  it("is refused for a group with as many items as before, but others", () => {
    const { db, site, scan } = rig();
    scan({ focus: [{ at: "/li[1]" }, { at: "/li[2]" }] });
    const { key, shown } = focusSeen(db, site).groups[0]!;
    scan({ focus: [{ at: "/li[7]" }, { at: "/li[8]" }] });
    expect(focusSeen(db, site).groups[0]).toMatchObject({ key, items: 2 });
    expect(() => passFocus(db, site, "ada@example.org", { key, shown })).toThrow(/changed/);
  });
  it("of a group falls when a later scan sees one built the same way change less, and says who had passed it", () => {
    const { db, site, scan } = rig();
    const three = [{ at: "/li[1]", seen: "clear" as const }, { at: "/li[2]" }, { at: "/li[3]" }];
    scan({ focus: three });
    const { key, shown } = focusSeen(db, site).groups[0]!;
    passFocus(db, site, "ada@example.org", { shown: focusSeen(db, site).waiting.shown });
    passFocus(db, site, "ada@example.org", { key, shown });
    scan({ focus: three }); // nothing new: it stands
    expect(siteScore(db, site).score).toBe(100);
    const against = scan({ focus: [{ at: "/li[1]", seen: "none" }, three[1]!, three[2]!] });
    expect(reviewList(db, site).rows.map((r) => [r.nodePath, r.reopened])).toEqual(["/li[1]", "/li[2]", "/li[3]"].map((at) => [at, { by: "ada@example.org", at: expect.any(String), scan: against, on: expect.any(String) }]));
    expect(siteScore(db, site).waiting).toBe(1);
  });
  it("is refused when what was seen of the others, or an element itself, is no longer what the person was shown", () => {
    const { db, site, scan } = rig();
    const page = (first: "clear" | "none", html?: string) => ({ focus: [{ at: "/li[1]", seen: first }, { at: "/li[2]", ...(html ? { html } : {}) }] });
    scan(page("clear"));
    const { key, shown } = focusSeen(db, site).groups[0]!;
    scan(page("none")); // the same item waits, and another built like it shows nothing now
    expect(() => passFocus(db, site, "ada@example.org", { key, shown })).toThrow(/changed/);
    scan(page("clear", '<a class="row">Delete everything</a>'));
    expect(() => passFocus(db, site, "ada@example.org", { key, shown })).toThrow(/changed/);
  });
  it("is compared with the element as it was passed, also after a cancelled scan had seen it built differently", () => {
    const { db, site, scan, start, store } = rig();
    scan({ focus: [{ at: "a", seen: "clear" }] });
    passFocus(db, site, "ada@example.org", { shown: focusSeen(db, site).waiting.shown });
    const other = { focus: [{ at: "a", html: '<a class="plain">a</a>' }] };
    const cancelled = start();
    store(cancelled, other);
    finishScan(db, cancelled, "cancelled");
    scan(other);
    expect(reviewList(db, site).rows.map((r) => r.reopened?.by)).toEqual(["ada@example.org"]);
  });
  it("moves no score while the scan that speaks against it is running, nor when that is cancelled", () => {
    const { db, site, scan, start, store } = rig();
    scan({ focus: [{ at: "a", seen: "clear" }] });
    passFocus(db, site, "ada@example.org", { shown: focusSeen(db, site).waiting.shown });
    const running = start();
    store(running, { focus: [{ at: "a", seen: "none" }] });
    expect(siteScore(db, site).score).toBe(100);
    cancelScan(db, running);
    finishScan(db, running, "cancelled");
    expect(siteScore(db, site).score).toBe(100);
    scan({ focus: [{ at: "a", seen: "none" }] });
    expect(siteScore(db, site).waiting).toBe(1);
    expect(scoreHistory(db, site).at(-1)!.score).toBe(siteScore(db, site).score);
  });
});
