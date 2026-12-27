import { loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it } from "vitest";
import { finishScan, isSymbolOnly, openDb, passSymbols, reviewList, setVerdict, siteScore, startScan, storePage, symbolsOnly, upsertSite, withdrawSymbols } from "../src/index.ts";

// One pass for every link or button that shows a symbol and no words (design §5.9).
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const back = (n: number, shows = "↩") => `<a href="#ref-${n}" aria-label="Back to reference ${n}">${shows}</a>`;

function rig() {
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scan = (items: { at: string; html: string; check?: string; label?: string }[]) => {
    const id = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 1, state: "scanning" });
    storePage(db, site, id, {
      url: "https://one.test/", status: "scanned", statusReason: null, httpStatus: 200, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [],
      score: { criteria: [{ criterion: "2.5.3", outcome: "passed" }], passed: 1, failed: 0, needsReview: 0, notApplicable: 0 },
      findings: items.map((i) => ({ check: i.check ?? "label-in-name", outcome: "needsReview", fingerprint: `fp-${i.at}`, nodePath: i.at, snippet: i.html, label: i.label ?? "needs-review", criteria: ["2.5.3"], scored: true, kind: null, rules: [], foundBy: ["axe"] })),
    } as never, { map: loadRuleMap(), versionsChanged: false });
    finishScan(db, id, "completed");
  };
  const verdicts = () => Object.fromEntries(reviewList(db, site, { verdict: "all" }).rows.map((r) => [r.nodePath, r.verdict]));
  return { db, site, scan, verdicts };
}

describe("what shows only a symbol", () => {
  it("is a symbol and nothing else, with a spoken name in words", () => {
    for (const html of [back(1), back(2, "↩︎"), back(3, "<span class=\"i\">×</span>"), "<button aria-label=\"Next page\" disabled> › </button>", "<button aria-label=\"More\">&gt;</button>"]) expect(isSymbolOnly(html), html).toBe(true);
  });
  it("is not words, letters or numbers, a picture, something cut short, or something without a name of its own", () => {
    for (const html of [back(1, "Back ↩"), back(1, "x"), back(1, "2"), back(1, "返"), back(1, ""), back(1, "…"), back(1, "&amp;nbsp"), back(1, "↩<img src=\"a.png\">"), back(1, "<svg></svg>↩"), "<a href=\"#a\">↩</a>", "<a aria-label=\"↩\">↩</a>", "<a aria-label=\"\">↩</a>", "<a aria-labelledby=\"t\" aria-label=\"Back\">↩</a>", "<a data-aria-label=\"Back\">↩</a>", "<a aria-label=\"Back\">↩", "", null]) expect(isSymbolOnly(html), String(html)).toBe(false);
  });
});

describe("passing them all", () => {
  it("covers those not judged and nothing else, says who and when, and can be taken back", () => {
    const { db, site, scan, verdicts } = rig();
    scan([{ at: "a", html: back(1) }, { at: "b", html: back(2) }, { at: "own", html: back(3) }, { at: "words", html: back(4, "Return") }, { at: "failed", html: back(5), label: "low-trust-review" }, { at: "other", html: back(6), check: "focus-visible" }]);
    setVerdict(db, reviewList(db, site).rows.find((r) => r.nodePath === "own")!.id, "fail", "bo@example.org");
    expect(symbolsOnly(db, site)).toEqual({ waiting: { elements: 2, items: 2, shown: expect.any(String) }, passed: { elements: 0, items: 0 }, shows: [{ symbol: "↩", elements: 2, name: "Back to reference 1" }] });
    expect(passSymbols(db, site, "ada@example.org")).toBe(2);
    expect(verdicts()).toEqual({ a: "pass", b: "pass", own: "fail", words: "unreviewed", failed: "unreviewed", other: "unreviewed" });
    expect(reviewList(db, site, { verdict: "pass" }).rows[0]).toMatchObject({ reviewer: "ada@example.org", basis: "symbol", reviewedAt: expect.any(String) });
    expect(symbolsOnly(db, site)).toMatchObject({ waiting: { items: 0 }, passed: { elements: 2, items: 2 }, shows: [] });
    expect(withdrawSymbols(db, site)).toBe(2);
    expect(verdicts()).toMatchObject({ a: "unreviewed", b: "unreviewed", own: "fail" });
  });
  it("finishes the check, and is asked again when the element shows words or an engine reports a failure", () => {
    const { db, site, scan, verdicts } = rig();
    scan([{ at: "a", html: back(1) }, { at: "b", html: back(2) }, { at: "c", html: back(3) }]);
    expect(siteScore(db, site)).toMatchObject({ score: null, needsReview: 1 }); // the only check has a question open
    passSymbols(db, site, "ada@example.org");
    expect(siteScore(db, site)).toMatchObject({ score: 100, held: null });
    scan([{ at: "a", html: back(1) }, { at: "b", html: back(2, "Return") }, { at: "c", html: back(3), label: "low-trust-review" }]);
    expect(verdicts()).toEqual({ a: "pass", b: "unreviewed", c: "unreviewed" });
  });
});
