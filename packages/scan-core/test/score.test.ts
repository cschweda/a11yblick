import { describe, expect, it } from "vitest";
import { merge } from "../src/merge.ts";
import { ratio, scorePage, scoreSet } from "../src/score.ts";
import type { NormalizedResult, PageResult, PageStatus } from "../src/types.ts";
import { map, noTrust, result } from "./helpers.ts";

const score = (results: NormalizedResult[]) => scorePage(merge(results, map, noTrust).findings, map);

function page(results: NormalizedResult[], status: PageStatus = "scanned"): PageResult {
  return { url: "https://example.test/", status, statusReason: null, score: status === "scanned" ? score(results) : null } as PageResult;
}

describe("scorePage", () => {
  it("an empty page has no score: never 0, never 100", () => {
    const s = score([]);
    expect(s.score).toBeNull();
    expect(s).toMatchObject({ passed: 0, failed: 0, needsReview: 0 });
  });

  it("a page where everything is inapplicable has no score", () => {
    expect(score([result("axe", "image-alt", "inapplicable", null, { hasTarget: false })]).score).toBeNull();
  });

  it("a one-criterion page scores 100 or 0 from that criterion alone", () => {
    expect(score([result("axe", "image-alt", "passed")]).score).toBe(100);
    expect(score([result("axe", "image-alt", "failed")]).score).toBe(0);
  });

  it("a page with only can't-tell results has no score, and lists them for review", () => {
    const s = score([result("axe", "color-contrast", "cantTell"), result("alfa", "sia-r2", "cantTell")]);
    expect(s.score).toBeNull();
    expect(s.needsReview).toBe(2);
    expect(s.criteria.find((c) => c.criterion === "1.4.3")?.outcome).toBe("needsReview");
  });

  it("a criterion fails if any finding under it fails, whatever else passes", () => {
    const s = score([
      result("axe", "image-alt", "passed", "/html[1]/body[1]/img[1]"),
      result("axe", "image-alt", "passed", "/html[1]/body[1]/img[2]"),
      result("axe", "image-alt", "failed", "/html[1]/body[1]/img[3]"),
    ]);
    expect(s.criteria.find((c) => c.criterion === "1.1.1")).toMatchObject({ outcome: "failed", failed: 1, passed: 2 });
    expect(s.score).toBe(0);
  });

  it("is the criteria passed, as a share of those passed, failed and waiting, one decimal", () => {
    const s = score([
      result("axe", "image-alt", "passed"),
      result("axe", "color-contrast", "passed", "/html[1]/body[1]/p[1]"),
      result("axe", "aria-roles", "failed", "/html[1]/body[1]/span[1]"),
    ]);
    expect([s.passed, s.failed]).toEqual([2, 1]);
    expect(s.score).toBe(66.7);
  });

  it("a criterion with a question open is not passed, whatever else passes under it (formula 5)", () => {
    const s = score([result("axe", "image-alt", "passed"), result("axe", "color-contrast", "passed", "/html[1]/body[1]/p[1]"), result("axe", "color-contrast", "cantTell", "/html[1]/body[1]/p[2]")]);
    expect(s.criteria.find((c) => c.criterion === "1.4.3")).toMatchObject({ outcome: "needsReview", passed: 1, needsReview: 1 });
    expect(s).toMatchObject({ score: 50, passed: 1, failed: 0, needsReview: 1 });
    // A failure is a failure, question or not.
    const failed = score([result("axe", "color-contrast", "failed", "/html[1]/body[1]/p[1]"), result("axe", "color-contrast", "cantTell", "/html[1]/body[1]/p[2]")]);
    expect(failed).toMatchObject({ score: 0, failed: 1, needsReview: 0 });
  });

  it("a check that waits for a person is not failed, and counts as not yet passed (formula 6)", () => {
    const base = score([result("axe", "image-alt", "passed")]);
    const more = score([result("axe", "image-alt", "passed"), result("axe", "color-contrast", "cantTell", "/html[1]/body[1]/p[1]")]);
    expect(base.score).toBe(100);
    expect(more).toMatchObject({ score: 50, passed: base.passed, failed: 0, needsReview: 1 });
  });

  it("AAA criteria never move the score", () => {
    const s = score([result("axe", "image-alt", "passed"), result("alfa", "sia-r66", "failed", "/html[1]/body[1]/p[1]")]);
    expect(s.score).toBe(100);
    expect(s.criteria.some((c) => c.criterion === "1.4.6")).toBe(false);
  });

  it("4.1.1 Parsing never moves the score", () => {
    const s = score([result("axe", "image-alt", "passed"), result("axe", "duplicate-id", "failed", "/html[1]/body[1]/div[1]")]);
    expect(s.score).toBe(100);
    expect(s.criteria.some((c) => c.criterion === "4.1.1")).toBe(false);
  });

  it("a best-practice rule with no criterion never moves the score", () => {
    const s = score([result("axe", "image-alt", "passed"), result("axe", "region", "failed", "/html[1]/body[1]/div[1]")]);
    expect(s.score).toBe(100);
  });

  it("lists scored criteria no rule covers as not testable automatically", () => {
    expect(score([]).notTestable).toEqual(["2.4.2"]);
  });
});

describe("scoreSet", () => {
  it("pools criterion pairs across pages, so a one-criterion page cannot swing it", () => {
    const big = page([
      result("axe", "image-alt", "passed"),
      result("axe", "color-contrast", "passed", "/html[1]/body[1]/p[1]"),
      result("axe", "aria-roles", "passed", "/html[1]/body[1]/span[1]"),
    ]);
    const small = page([result("axe", "image-alt", "failed")]);
    const set = scoreSet([big, small], map);
    expect([set.passed, set.failed]).toEqual([3, 1]);
    expect(set.score).toBe(75); // not the mean of 100 and 0
  });

  it("counts only scanned pages and says which were left out", () => {
    const set = scoreSet([page([result("axe", "image-alt", "passed")]), page([], "blocked"), page([], "unstable"), page([], "failed")], map);
    expect(set.pagesIncluded).toBe(1);
    expect(set.pagesExcluded.map((p) => p.status)).toEqual(["blocked", "unstable", "failed"]);
    // Pages that were not read are work left to do: never 100 (formula 3).
    expect(set).toMatchObject({ score: 99.9, passed: 1, failed: 0 });
  });

  it("pages with nothing applicable do not count; a set of them has no score", () => {
    expect(scoreSet([page([]), page([])], map).score).toBeNull();
    expect(scoreSet([], map).score).toBeNull();
  });
});

describe("ratio", () => {
  it("counts what waits for a person as not yet passed, so the score shows how much is left (formula 6)", () => {
    expect(ratio(90, 0, 10)).toBe(90);
    expect(ratio(90, 5, 5)).toBe(90);
    // Answering one question with a pass moves it, and answering the last gives the 100.
    expect(ratio(91, 0, 9)).toBe(91);
    expect(ratio(100, 0, 0)).toBe(100);
    // Nothing passed or failed: no score, however much waits.
    expect(ratio(0, 0, 3)).toBeNull();
  });

  it("is 99.9 at most while one check waits, or something else is left, however small the share", () => {
    expect(ratio(999_999, 0, 1)).toBe(99.9);
    expect(ratio(7, 0, 0, true)).toBe(99.9);
    // What is left and is not a check lowers nothing further.
    expect(ratio(2, 1, 0, true)).toBe(ratio(2, 1));
  });

  it("is null with no pairs, and rounds to one decimal", () => {
    expect(ratio(0, 0)).toBeNull();
    expect(ratio(1, 2)).toBe(33.3);
    expect(ratio(7, 0)).toBe(100);
  });

  it("shows 100 only when nothing failed", () => {
    // 1,999 of 2,000 is 99.95, which would round to 100.0 and hide the failure.
    expect(ratio(1999, 1)).toBe(99.9);
    expect(ratio(999_999, 1)).toBe(99.9);
    expect(ratio(1998, 2)).toBe(99.9);
    expect(ratio(2000, 0)).toBe(100);
  });
});
