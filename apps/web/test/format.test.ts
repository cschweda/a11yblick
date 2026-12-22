import { describe, expect, it } from "vitest";
import { fmtScore, safeNext, scoreBand } from "../app/utils/format.ts";

// Where sign-in sends someone afterwards (security audit of December 20, 2026, finding 2).
describe("after signing in", () => {
  const origin = "https://app.example.org";

  it("goes to a page of this app", () => {
    expect(safeNext("/sites/3/issues?state=all#top", origin)).toBe("/sites/3/issues?state=all#top");
    expect(safeNext("/", origin)).toBe("/");
  });

  it.each(["/.//evil.example", "/x/..//evil.example", "/%2e//evil.example", "/./\\evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "https://evil.example/", "javascript:alert(1)", "evil.example", "", null, undefined, ["/a"], 7])("never to another site: %j", (next) => {
    const to = safeNext(next, origin);
    expect(new URL(to, origin).origin).toBe(origin);
    expect(to.startsWith("/")).toBe(true);
    expect(to.startsWith("//")).toBe(false);
    // And it is still this site when followed as written, as the browser will.
    expect(new URL(to, `${origin}/login`).origin).toBe(origin);
  });
});

describe("the colour of a score", () => {
  it.each([[100, "good"], [90, "good"], [89.9, "caution"], [77.9, "caution"], [70, "caution"], [69.9, "bad"], [69, "bad"], [0, "bad"], [null, undefined]] as const)("%s is %s", (score, band) => {
    expect(scoreBand(score)).toBe(band);
  });

  it("goes by the figure on screen, so the two never disagree", () => {
    expect([fmtScore(89.96), scoreBand(89.96)]).toEqual(["90.0", "good"]);
    expect([fmtScore(69.94), scoreBand(69.94)]).toEqual(["69.9", "bad"]);
  });
});
