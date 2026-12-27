import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { finishScan, focusSeen, openDb, passFocus, reviewGroups, reviewList, reviewQuestions, setVerdict, siteScore, startScan, storePage, upsertSite, withdrawFocus } from "../src/index.ts";

// One pass for every element seen to change clearly when it got keyboard
// focus, and one for each group built the same way (design §5.10).
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const link = (n: number, cls = "row") => `<a href="/${n}" class="${cls}" x-on:click="n > 1">Item ${n}</a>`;
type Item = { at: string; html?: string; seen?: "none" | "faint" | "clear"; hidden?: boolean; check?: string; label?: string };

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scan = (items: Item[]) => {
    const id = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    storePage(db, site, id, {
      url: "https://one.test/", status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [],
      score: { criteria: [{ criterion: "2.4.7", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 },
      findings: items.map((i) => ({ check: i.check ?? "focus-visible", outcome: "needsReview", fingerprint: `fp-${i.at}`, nodePath: i.at, snippet: i.html ?? link(1), label: i.label ?? "needs-review", criteria: ["2.4.7"], scored: true, kind: null, rules: [], foundBy: ["alfa"] })),
      focus: items.filter((i) => i.seen).map((i) => ({ nodePath: i.at, seen: i.seen, pixels: 9, strong: 9, hidden: i.hidden ?? false, cursor: false, width: 10, height: 10 })),
    } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, id, "completed");
  };
  const verdicts = () => Object.fromEntries(reviewList(db, site, { verdict: "all" }).rows.map((r) => [r.nodePath, r.verdict]));
  return { db, site, scan, verdicts };
}
const li = (n: number) => `/html[1]/ul[1]/li[${n}]/a[1]`;

describe("what was seen to change clearly", () => {
  it("is passed in one step, and nothing else is", () => {
    const { db, site, scan, verdicts } = rig();
    scan([{ at: "a", seen: "clear" }, { at: "b", seen: "clear" }, { at: "own", seen: "clear" }, { at: "faint", seen: "faint" }, { at: "none", seen: "none" }, { at: "covered", seen: "clear", hidden: true }, { at: "no-picture" }, { at: "failed", seen: "clear", label: "low-trust-review" }, { at: "other", check: "label-in-name" }]);
    setVerdict(db, reviewList(db, site).rows.find((r) => r.nodePath === "own")!.id, "fail", "bo@example.org");
    expect(focusSeen(db, site)).toMatchObject({ waiting: { elements: 2, items: 2 }, passed: { items: 0 }, left: { faint: { items: 1 }, none: { items: 1 }, covered: { items: 1 }, unseen: { items: 1 } } });
    expect(passFocus(db, site, "ada@example.org")).toBe(2);
    expect(verdicts()).toEqual({ a: "pass", b: "pass", own: "fail", faint: "unreviewed", none: "unreviewed", covered: "unreviewed", "no-picture": "unreviewed", failed: "unreviewed", other: "unreviewed" });
    expect(reviewList(db, site, { verdict: "pass" }).rows[0]).toMatchObject({ reviewer: "ada@example.org", basis: "focus", reviewedAt: expect.any(String) });
    expect(withdrawFocus(db, site)).toBe(2);
    expect(verdicts()).toMatchObject({ a: "unreviewed", b: "unreviewed", own: "fail" });
  });
  it("finishes the check; a later scan that sees less asks again, and one that took no picture of the same element does not", () => {
    const { db, site, scan, verdicts } = rig();
    scan([{ at: "a", seen: "clear" }, { at: "b", seen: "clear" }, { at: "c", seen: "clear" }, { at: "d", seen: "clear" }, { at: "e", seen: "clear" }]);
    passFocus(db, site, "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ score: 100, held: null });
    scan([{ at: "a" }, { at: "b", html: link(1, "changed") }, { at: "c", seen: "faint" }, { at: "d", seen: "clear", label: "low-trust-review" }, { at: "e", seen: "clear", html: link(1, "changed") }]);
    expect(verdicts()).toEqual({ a: "pass", b: "unreviewed", c: "unreviewed", d: "unreviewed", e: "pass" });
  });
});

describe("elements built the same way", () => {
  const items: Item[] = [
    { at: li(1), html: link(1), seen: "clear" }, { at: li(2), html: link(2) }, { at: li(3), html: link(3) },
    { at: li(4), html: link(4, "other") }, // another class
    { at: "/html[1]/footer[1]/a[1]", html: link(5) }, // another place
    { at: li(6), html: link(6), seen: "faint" },
  ];
  it("are one group: the same tag, class and kind of place, with what was seen of the others", () => {
    const { db, site, scan } = rig();
    scan(items);
    const { groups } = focusSeen(db, site);
    expect(groups.map((g) => [g.elements, g.items, g.pages, g.alike])).toEqual([[2, 2, 1, { clear: 1, less: 1 }], [1, 1, 1, { clear: 0, less: 0 }], [1, 1, 1, { clear: 0, less: 0 }]]);
    expect(groups[0]).toMatchObject({ html: link(2), example: { url: "https://one.test/" }, seenId: expect.any(Number) });
    expect(reviewGroups(db, site, { alike: groups[0]!.key }).rows.map((r) => r.nodePath)).toEqual([li(2), li(3)]);
    expect(reviewGroups(db, site, { alike: "nothing" }).total).toBe(0);
  });
  it("are passed together, only as many as the person was shown, and never what was seen to change less", () => {
    const { db, site, scan, verdicts } = rig();
    scan(items);
    const { key, shown } = focusSeen(db, site).groups[0]!;
    expect(() => passFocus(db, site, "ada@example.org", { key, shown: "another" })).toThrow(/changed/);
    expect(() => passFocus(db, site, "ada@example.org", { key: "nothing" })).toThrow(/changed/);
    expect(passFocus(db, site, "ada@example.org", { key, shown })).toBe(2);
    expect(verdicts()).toMatchObject({ [li(1)]: "unreviewed", [li(2)]: "pass", [li(3)]: "pass", [li(4)]: "unreviewed", [li(6)]: "unreviewed" });
    expect(reviewList(db, site, { verdict: "pass" }).rows[0]).toMatchObject({ basis: "alike", reviewer: "ada@example.org" });
    scan(items.map((i) => (i.at === li(2) ? { ...i, seen: "none" as const } : i)));
    // One built the same way changed less than any the person was told of: the group is asked about again (eighth audit).
    expect(verdicts()).toMatchObject({ [li(2)]: "unreviewed", [li(3)]: "unreviewed" });
  });
});

describe("what waits, by question", () => {
  it("counts the elements, items and pages of each, the largest first, and narrows the list to one", () => {
    const { db, site, scan } = rig();
    scan([{ at: "a" }, { at: "b" }, { at: "c", check: "label-in-name" }]);
    expect(reviewQuestions(db, site)).toEqual([{ check: "focus-visible", title: expect.any(String), criteria: ["2.4.7"], elements: 2, items: 2, pages: 1 }, { check: "label-in-name", title: expect.any(String), criteria: ["2.4.7"], elements: 1, items: 1, pages: 1 }]);
    expect(reviewList(db, site, { check: "label-in-name" }).rows.map((r) => r.nodePath)).toEqual(["c"]);
  });
});
