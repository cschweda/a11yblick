import { describe, expect, it } from "vitest";
import { openDb, scoresAt, upsertSite } from "../src/index.ts";

// Each site's score as it stood at a moment, from its history (beside each security audit).
describe("the scores at a moment", () => {
  const db = openDb(":memory:");
  const one = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const two = upsertSite(db, { name: "Two", baseUrl: "https://two.test/" }).id;
  const put = (site: number, at: string, score: number | null, formula: string, waiting: number | null = null) =>
    db.prepare("insert into score_history (site_id, cause, at, score, passed, failed, needs_review, pages_included, pages_excluded, false_positives, formula_version, waiting) values (?, 'review', ?, ?, 90, 3, 7, 5, 0, 0, ?, ?)").run(site, at, score, formula, waiting);
  put(one, "2026-12-20T10:00:00.000Z", 100, "2");
  put(one, "2026-12-27T10:00:00.000Z", 96.5, "6", 4);
  put(two, "2026-12-22T10:00:00.000Z", null, "2");

  it("are the last ones settled by then, with the rule they were made by", () => {
    expect(scoresAt(db, [one, two], "2026-12-25T00:00:00Z")).toEqual([
      { id: one, name: "One", at: "2026-12-20T10:00:00.000Z", score: 100, failed: 3, waiting: null, review: 7, pages: 5, formula: "2" },
      { id: two, name: "Two", at: "2026-12-22T10:00:00.000Z", score: null, failed: 3, waiting: null, review: 7, pages: 5, formula: "2" },
    ]);
    expect(scoresAt(db, [one], "2026-12-28T00:00:00Z")).toMatchObject([{ score: 96.5, waiting: 4, formula: "6" }]);
  });
  it("leave out a site with no score yet, and one the person may not see", () => {
    expect(scoresAt(db, [one, two], "2026-12-21T00:00:00Z").map((s) => s.name)).toEqual(["One"]);
    expect(scoresAt(db, [two], "2026-12-25T00:00:00Z").map((s) => s.name)).toEqual(["Two"]);
    expect(scoresAt(db, [one, two], "2026-12-19T00:00:00Z")).toEqual([]);
    expect(scoresAt(db, [], "2026-12-28T00:00:00Z")).toEqual([]);
  });
  it("count a score given in the very second", () => {
    expect(scoresAt(db, [one], "2026-12-20T10:00:00Z")).toHaveLength(1);
  });
});
