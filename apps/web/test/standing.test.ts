import { describe, expect, it } from "vitest";
import { everyPageRead, leftOut, noScoreWords, notWhole, whyBelowBoth } from "../app/utils/standing.ts";

// Every sentence of the public summary that depends on the data, held to it.
const whole = { pagesIncluded: 5, pagesNotRead: 0, pagesSetAside: 0, wholeSite: true, pagesBeyond: 0, robotsLeftOut: 0, partsLeftOut: 0, onlyParts: 0 };

describe("“Every web page in scope was read”", () => {
  it("is said only when a whole scan ended and left nothing it found", () => {
    expect(everyPageRead(whole)).toBe(true);
    for (const less of [{ pagesNotRead: 1 }, { pagesSetAside: 1 }, { wholeSite: false }, { pagesBeyond: 1 }]) expect(everyPageRead({ ...whole, ...less }), JSON.stringify(less)).toBe(false);
  });
  it("gives way to what the score covers", () => {
    expect(notWhole(whole)).toBeNull();
    expect(notWhole({ ...whole, wholeSite: false, pagesIncluded: 1 }, "web page")).toBe("This score covers 1 web page. No scan of the whole site has come to its end yet, so the site may have other web pages, and nothing is assumed about them.");
    expect(notWhole({ ...whole, pagesBeyond: 3 }, "web page")).toBe("This score covers 5 web pages. The last scan of the whole site left out at least 3 addresses or lists of addresses, which were past the limits set on a scan or did not open. Nothing is assumed about the web pages there.");
    expect(notWhole({ ...whole, pagesBeyond: 1 })).toContain("at least 1 address or list of addresses, which was past the limits");
  });
});

describe("what is left out", () => {
  it("is said for settings that limit as for settings that exclude, and for robots.txt", () => {
    expect(leftOut(whole)).toEqual([]);
    expect(leftOut({ ...whole, onlyParts: 1, partsLeftOut: 2, robotsLeftOut: 1 }).map((l) => l.lead)).toEqual(["Limited to 1 part of this address.", "Left out: 2 parts of this address.", "Not read: 1 address that the site’s robots.txt asks automated visitors to leave alone."]);
  });
});

describe("why there is no score", () => {
  const say = (why: Parameters<typeof noScoreWords>[0], pagesIncluded: number, pagesNotRead: number) => noScoreWords(why, { pagesIncluded, pagesNotRead }, "web page", "test");
  it("is never “not read” for a site that was", () => {
    expect(say("unread", 0, 2)).toBe("Not scored: 2 of 2 web pages could not be read on the last check.");
    expect(say("no-page", 0, 0)).toMatch(/found no web page of this site to test/);
    expect(say("waiting", 1, 0)).toBe("No score yet: every test has a question that no person has judged a pass.");
    expect(say("nothing", 1, 0)).toMatch(/no requirement that the engines test applies/);
    expect(say("not-scanned", 0, 0)).toBe("No score yet: no check of this site has come to its end.");
  });
});

describe("why a score is below both engines’ own", () => {
  const engine = (passed: number, failed: number) => ({ passed, failed, score: Math.round((passed / (passed + failed)) * 1000) / 10 });
  it("is not said when it is not", () => {
    expect(whyBelowBoth({ score: 80, passed: 8, failed: 2, waiting: 0 }, [engine(9, 1), engine(7, 3)])).toBeNull();
    expect(whyBelowBoth({ score: null, passed: 0, failed: 0, waiting: 0 }, [engine(9, 1), engine(9, 1)])).toBeNull();
  });
  it("is the tests that wait, where they alone make it so", () => {
    const say = whyBelowBoth({ score: 90, passed: 18, failed: 0, waiting: 2 }, [engine(18, 0), engine(10, 0)])!;
    expect(say).toContain("The site’s score counts the 2 tests that wait for a person as not yet passed.");
    expect(say).not.toContain("either engine");
  });
  it("is what the two found together, where that is the reason, with or without tests that wait", () => {
    // The auditor's case: 75.0 and 75.0 alone, 47.6 together, and 50.0 without the test that waits.
    const both = [engine(15, 5), engine(15, 5)];
    const say = whyBelowBoth({ score: 47.6, passed: 10, failed: 10, waiting: 1 }, both)!;
    expect(say).toContain("10 failed tests, which is more than either engine reported alone");
    expect(say).toContain("In addition, the site’s score counts the test that waits");
    expect(say).toContain("Without that test it would be 50.0.");
    expect(whyBelowBoth({ score: 50, passed: 10, failed: 10, waiting: 0 }, both)).toMatch(/more than either engine reported alone\.$/);
  });
  it("claims no more failures than there are", () => {
    expect(whyBelowBoth({ score: 50, passed: 5, failed: 5, waiting: 0 }, [engine(6, 5), engine(9, 5)])).not.toContain("more than either");
  });
});
