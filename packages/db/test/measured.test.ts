import { describe, expect, it } from "vitest";
import { finishScan, measuredEnough, openDb, passCounts, passMeasured, reviewList, setVerdict, siteOverview, siteScore, startScan, storePage, upsertSite, withdrawMeasured } from "../src/index.ts";
import type { ContrastMeasure } from "@a11yblick/scan-core";

// One pass for every contrast item that measured well enough (design §5.9).
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;

interface Item { at: string; label?: string; check?: string; measure?: Partial<ContrastMeasure> | null }

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const other = upsertSite(db, { name: "Two", baseUrl: "https://two.test/" }).id;
  /** One completed scan that found these items on one page. */
  const scan = (siteId: number, items: Item[]) => {
    const scanId = startScan(db, siteId, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    const measure = (item: Item): ContrastMeasure => ({ nodePath: item.at, text: "#000000", background: "#ffffff", ratio: 21, required: 4.5, large: false, meets: true, uniform: true, suggestion: null, pixels: 900, ...item.measure });
    storePage(db, siteId, scanId, {
      url: siteId === site ? "https://one.test/" : "https://two.test/", status: "scanned", statusReason: null, httpStatus: 200, title: "Home", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [],
      score: { criteria: [{ criterion: "1.4.3", outcome: "needsReview" }, { criterion: "1.1.1", outcome: "passed" }], passed: 1, failed: 0, needsReview: 1, notApplicable: 0 },
      findings: items.map((item) => ({ check: item.check ?? "color-contrast", outcome: "needsReview", fingerprint: `fp-${item.at}`, nodePath: item.at, snippet: "<p>…</p>", label: item.label ?? "needs-review", criteria: ["1.4.3"], scored: false, kind: null, rules: [] })),
      contrast: items.filter((item) => item.measure !== null).map(measure),
    } as never, { map: { checks: {} } as never, versionsChanged: false });
    finishScan(db, scanId, "completed");
  };
  const verdicts = () => Object.fromEntries(reviewList(db, site, { verdict: "all" }).rows.map((row) => [row.nodePath, row.verdict]));
  return { db, site, other, scan, verdicts };
}

const FIRST: Item[] = [
  { at: "enough" },
  { at: "enough-too", measure: { ratio: 4.5 } },
  { at: "short", measure: { ratio: 4.49, meets: false } },
  { at: "picture", measure: { uniform: false } },
  { at: "called-a-failure", label: "low-trust-review" },
  { at: "not-measured", measure: null },
  { at: "another-check", check: "focus-visible" },
  { at: "judged" },
];

describe("passing every contrast that measured well enough", () => {
  it("covers only what the measurement settles, and never writes over a verdict or touches the score", () => {
    const { db, site, other, scan, verdicts } = rig();
    scan(site, FIRST);
    scan(other, [{ at: "enough" }]);
    const judged = reviewList(db, site).rows.find((row) => row.nodePath === "judged")!;
    setVerdict(db, judged.id, "fail", "bo@example.org");
    const score = siteScore(db, site);
    const confirmed = siteOverview(db, site).confirmedByReview;

    expect(measuredEnough(db, site)).toMatchObject({ waiting: { elements: 2, items: 2 }, passed: { elements: 0, items: 0 } });
    expect(passMeasured(db, site, "ada@example.org")).toBe(2);
    expect(verdicts()).toEqual({ enough: "pass", "enough-too": "pass", short: "unreviewed", picture: "unreviewed", "called-a-failure": "unreviewed", "not-measured": "unreviewed", "another-check": "unreviewed", judged: "fail" });
    expect(reviewList(db, site, { verdict: "pass" }).rows[0]).toMatchObject({ reviewer: "ada@example.org", basis: "measured", reviewedAt: expect.any(String) });
    expect(measuredEnough(db, site)).toMatchObject({ waiting: { elements: 0, items: 0 }, passed: { elements: 2, items: 2 } });
    expect(siteScore(db, site)).toEqual(score);
    expect(siteOverview(db, site).confirmedByReview).toBe(confirmed);
    expect(measuredEnough(db, other).waiting.items).toBe(1); // another site's are its own
    expect(passMeasured(db, site, "ada@example.org")).toBe(0);
  });

  it("holds while the measurement does: worse, over a picture, called a failure or not measured opens it again", () => {
    const { db, site, scan, verdicts } = rig();
    const all = ["same", "worse", "over-a-picture", "failed-now", "unmeasured", "by-hand"];
    scan(site, all.map((at) => ({ at })));
    const byHand = reviewList(db, site).rows.find((row) => row.nodePath === "by-hand")!;
    passMeasured(db, site, "ada@example.org");
    setVerdict(db, byHand.id, "pass", "bo@example.org"); // looked at by a person since: theirs, whatever is measured
    scan(site, [{ at: "same", measure: { ratio: 9 } }, { at: "worse", measure: { ratio: 3, meets: false } }, { at: "over-a-picture", measure: { uniform: false } }, { at: "failed-now", label: "low-trust-review" }, { at: "unmeasured", measure: null }, { at: "by-hand", measure: { ratio: 3, meets: false } }]);
    expect(verdicts()).toEqual({ same: "pass", worse: "unreviewed", "over-a-picture": "unreviewed", "failed-now": "unreviewed", unmeasured: "unreviewed", "by-hand": "pass" });
    expect(reviewList(db, site).rows.every((row) => row.reviewer === null && row.basis === null)).toBe(true);
  });

  it("can be taken back, all at once, without touching verdicts given one at a time", () => {
    const { db, site, scan, verdicts } = rig();
    scan(site, [{ at: "a" }, { at: "b" }, { at: "own" }]);
    setVerdict(db, reviewList(db, site).rows.find((row) => row.nodePath === "own")!.id, "pass", "bo@example.org");
    expect(passMeasured(db, site, "ada@example.org")).toBe(2);
    expect(withdrawMeasured(db, site)).toBe(2);
    expect(verdicts()).toEqual({ a: "unreviewed", b: "unreviewed", own: "pass" });
  });

  it("never covers a measurement made the earlier way, which could take faded text for solid, and says so", () => {
    const { db, site, scan, verdicts } = rig();
    scan(site, [{ at: "earlier", measure: { pixels: undefined } }, { at: "reported-earlier", label: "low-trust-review", measure: { pixels: undefined } }, { at: "now" }]);
    expect(measuredEnough(db, site)).toMatchObject({ waiting: { items: 1 }, reported: { items: 0 }, left: { earlier: { elements: 2, items: 2 }, picture: { items: 0 }, short: { items: 0 }, unmeasured: { items: 0 } } });
    expect(passMeasured(db, site, "ada@example.org")).toBe(1);
    expect(passMeasured(db, site, "ada@example.org", { reported: true, reason: "Looked at." })).toBe(0);
    expect(verdicts()).toEqual({ earlier: "unreviewed", "reported-earlier": "unreviewed", now: "pass" });
    expect(passCounts(db, [site])).toMatchObject({ measured: 1, measuredEarlier: 0 });
  });

  it("opens a pass again when the new measurement finds the text faded", () => {
    const { db, site, scan, verdicts } = rig();
    scan(site, [{ at: "a" }, { at: "b" }]);
    passMeasured(db, site, "ada@example.org");
    db.exec("update review_items set measured = json_remove(measured, '$.pixels')"); // as passed before 1.0.112
    expect(passCounts(db, [site])).toMatchObject({ measured: 2, measuredEarlier: 2 });
    scan(site, [{ at: "a" }, { at: "b", measure: { text: "#989898", written: "#000000", ratio: 2.88, meets: false } }]);
    expect(verdicts()).toEqual({ a: "pass", b: "unreviewed" });
    expect(passCounts(db, [site])).toMatchObject({ measured: 1, measuredEarlier: 0 });
  });

  it("says what is left out, and why, each element in one place", () => {
    const { db, site, scan } = rig();
    scan(site, FIRST);
    expect(measuredEnough(db, site)).toMatchObject({ waiting: { elements: 3 }, reported: { elements: 1, items: 1 }, left: { short: { elements: 1, items: 1 }, picture: { elements: 1, items: 1 }, unmeasured: { elements: 1, items: 1 } } });
  });

  it("covers what an engine called a failure only when asked to, with one written reason kept on each", () => {
    const { db, site, scan, verdicts } = rig();
    const items: Item[] = [{ at: "asked" }, { at: "reported", label: "low-trust-review" }, { at: "reported-too", label: "alfa-failed-axe-unsure" }, { at: "reported-short", label: "low-trust-review", measure: { ratio: 3, meets: false } }, { at: "reported-picture", label: "low-trust-review", measure: { uniform: false } }];
    scan(site, items);
    expect(() => passMeasured(db, site, "ada@example.org", { reported: true, reason: "  " })).toThrow(/reason is required/);
    expect(passMeasured(db, site, "ada@example.org", { reported: true, reason: " The engine misread the background. " })).toBe(2);
    expect(verdicts()).toEqual({ asked: "unreviewed", reported: "pass", "reported-too": "pass", "reported-short": "unreviewed", "reported-picture": "unreviewed" });
    for (const row of reviewList(db, site, { verdict: "pass" }).rows) expect(row).toMatchObject({ note: "The engine misread the background.", basis: "measured", reviewer: "ada@example.org" });

    // It holds while the engine and the measurement say the same, and no longer.
    scan(site, items);
    expect(verdicts()).toMatchObject({ reported: "pass", "reported-too": "pass" });
    scan(site, [{ at: "reported", label: "low-trust-review", measure: { ratio: 4, meets: false } }, { at: "reported-too", label: "alfa-failed-axe-unsure", measure: null }]);
    expect(verdicts()).toMatchObject({ reported: "unreviewed", "reported-too": "unreviewed" });
  });

  it("a contrast that measured too low is passed only one at a time, with a reason", () => {
    const { db, site, scan, verdicts } = rig();
    scan(site, [{ at: "short", measure: { ratio: 4.42, meets: false } }]);
    const id = reviewList(db, site).rows[0]!.id;
    expect(() => setVerdict(db, id, "pass", "ada@example.org")).toThrow(/reason is required.*measured/i);
    expect(verdicts()).toEqual({ short: "unreviewed" });
    setVerdict(db, id, "pass", "ada@example.org", "It is part of a logo.");
    expect(verdicts()).toEqual({ short: "pass" });
    setVerdict(db, id, "unreviewed", "ada@example.org");
    setVerdict(db, id, "fail", "ada@example.org");
    expect(verdicts()).toEqual({ short: "fail" });
  });
});
