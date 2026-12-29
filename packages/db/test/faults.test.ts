import { describe, expect, it } from "vitest";
import { loadRuleMap, scoredCriteria } from "@a11yblick/scan-core";
import { checkHelp, faultOf } from "../src/index.ts";

// A rule is named for what should be so ("Page has a title"). Over a list of
// failures that reads as if nothing were wrong.
describe("the name of a failure", () => {
  const map = loadRuleMap();
  const aa = new Set(scoredCriteria(map).map((c) => c.id));

  it("says what is wrong, for every check that can count", () => {
    const missing = Object.entries(map.checks).filter(([id, c]) => id !== "image-of-text" && id !== "image-not-read" && id !== "closed-part" && id !== "too-wide" && id !== "link-typeface" && c.criteria.some((x) => aa.has(x)) && faultOf(id, c.title) === checkHelp(id, c.title).title).map(([id]) => id);
    expect(missing).toEqual([]);
    expect(faultOf("page-title", "Page has a title")).toBe("Page has no title");
  });

  it("falls back to the rule's own name for a check nobody has named", () => {
    expect(faultOf("something-new", "Something is so")).toBe("Something is so");
  });
});
