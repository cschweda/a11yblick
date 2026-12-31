import { describe, expect, it } from "vitest";
import { inWords, thirdResult, thirdPartyFigure, thirdPartyWords, automated, embeddedWords, moved, workedOut, everyPageRead, leftOut, noScoreWords, notWhole, whyBelowBoth } from "../app/utils/standing.ts";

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

describe("the test of an item of third-party content", () => {
  it("is said in a few words, and nothing is claimed of what was not tested", () => {
    const say = (over: object) => thirdResult({ kind: "Video", testable: true, linkOnly: false, testedAt: "2026-12-30", tried: false, elements: 0, waiting: 0, ...over });
    expect(say({ elements: 3, waiting: 2 })).toBe("Fails the automated test");
    expect(say({})).toBe("No failure found");
    expect(say({ waiting: 1 })).toBe("No failure found, and 1 question only a person can answer");
    expect(say({ testable: false, linkOnly: true, testedAt: null })).toBe("Linked, so not tested");
    expect(say({ testable: false, testedAt: null })).toBe("Not tested: a program cannot judge the video");
    expect(say({ testedAt: null, tried: true })).toBe("Could not be tested");
    expect(say({ testedAt: null })).toBe("Not tested yet");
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

describe("what is only inside embedded content", () => {
  it("is said of the failed and of the waiting, each by its own count", () => {
    expect(embeddedWords({ failed: 0, waiting: 0 }, 4)).toEqual({ fails: "", waits: "" });
    expect(embeddedWords({ failed: 1, waiting: 0 }, 1, "test").fails).toBe("The one failed test failed only inside content embedded from another address, such as a map, a chart or a video.");
    expect(embeddedWords({ failed: 2, waiting: 0 }, 2).fails).toMatch(/^All 2 failed checks failed only inside/);
    expect(embeddedWords({ failed: 2, waiting: 1 }, 5, "test")).toEqual({ fails: expect.stringMatching(/^2 of the 5 failed tests failed only inside/), waits: "1 test waits for a person only because of such content." });
    expect(embeddedWords({ failed: 0, waiting: 3 }, 5).waits).toMatch(/^3 checks wait for a person only because of content embedded from another address/);
  });
});

describe("how the figure is worked out", () => {
  it("gives the counts, and says so when 100.0 is shown as 99.9", () => {
    expect(workedOut({ score: 90, passed: 9, failed: 1, waiting: 0 })).toBe("9 of 10 tests are confirmed as passed, 1 failed, and 0 wait for a person.");
    expect(workedOut({ score: 99.9, passed: 9999, failed: 0, waiting: 1 })).toBe("9,999 of 10,000 tests are confirmed as passed, 0 failed, and 1 waits for a person. That share rounds to 100.0. The score is shown as 99.9, because 100 is shown only when nothing is unresolved.");
    expect(workedOut({ score: 99.9, passed: 999, failed: 1, waiting: 0 })).not.toContain("rounds");
    expect(workedOut({ score: 100, passed: 10, failed: 0, waiting: 0 })).not.toContain("rounds");
  });
  it("says which way it has gone", () => {
    expect([moved(null), moved(1.25)?.word, moved(-0.3)?.word, moved(0)?.word]).toEqual([null, "Up 1.3 points", "Down 0.3 points", "No change"]);
  });
});

describe("third-party content on the public summary", () => {
  const say = (failed: number, items = 0, confirmed = 0, tested = 0, failing = 0) => { const c = { embedded: { failed }, elsewhere: { items, confirmed, tested, failing } }; return [thirdPartyFigure(c), thirdPartyWords(c)]; };
  it("gives the figures of the site's card in the app, and says which are in the score", () => {
    expect(say(0, 8, 0, 1, 1)).toEqual(["8 items", "8 items from third parties, linked or shown. Automated test: 1 fails, 7 not tested."]);
    expect(say(0, 5, 2, 3, 0)).toEqual(["5 items", "5 items from third parties, linked or shown. Passed by a person: 2. Of the others: 3 with no failure found."]);
    expect(say(0, 3, 3)).toEqual(["3 items", "3 items from third parties, linked or shown. Passed by a person: 3."]);
    expect(say(4, 2, 1, 1, 1)).toEqual(["2 items, 4 failed tests", "4 tests fail only in third-party content shown on these pages (in the score). 2 items from third parties, linked or shown. Passed by a person: 1. Of the others: 1 fails."]);
    expect(say(0)).toEqual(["", ""]);
  });
  it("gives results of the automated test that add up to the items that wait", () => {
    expect(say(3, 62, 0, 27, 26)[1]).toContain("Automated test: 26 fail, 35 not tested, 1 with no failure found.");
    expect(automated({ failing: 0, notScanned: 0, noFailure: 0 })).toBe("");
  });
});

describe("a site's own public page, in words", () => {
  const site = { name: "Harbor", score: 90, passed: 9, failed: 1, waiting: 0, pagesIncluded: 2, scans: 3, embedded: { failed: 0, waiting: 0 }, elsewhere: { items: 0, confirmed: 0, tested: 0, failing: 0 }, pagesNotRead: 0, pagesBeyond: 0, first: { score: 80, at: "2026-12-01" }, change: 10, files: { count: 4, complete: true } };
  const say = (over: Partial<Parameters<typeof inWords>[0]> = {}) => Object.fromEntries(inWords({ ...site, ...over }, (at) => at).map((w) => [w.heading, w.text]));
  it("gives each figure in a sentence that stands by itself", () => {
    expect(say()).toEqual({
      "What was tested": "The present score of Harbor covers 2 web pages. The site has been checked 3 times.",
      "What was found": "The automated WCAG 2.1 AA score is 90.0 out of 100. 9 of 10 tests are confirmed as passed, 1 failed, and 0 wait for a person.",
      "What is left": "1 failed test has to be corrected.",
      "How it has changed": "The first score by the present way of scoring was 80.0, on 2026-12-01. The score is now 90.0. That is up 10.0 points.",
      "What the score does not cover": "The web pages of this site link to 4 files, such as PDF and Word documents. Files are not web pages, and are not in the score.",
    });
  });
  it("names everything that is left, also beside a test that failed", () => {
    expect(say({ elsewhere: { items: 5, confirmed: 1, tested: 2, failing: 1 }, pagesNotRead: 1, pagesBeyond: 2 })["What is left"]).toBe("1 failed test has to be corrected. 3 items of third-party content fail the automated test or were not tested, and have to be corrected, or passed by a person. 1 page could not be read. At least 2 addresses or lists of addresses were left out of the last scan of the whole site, because of its limits.");
    expect(say({ elsewhere: { items: 2, confirmed: 1, tested: 1, failing: 0 } })["What is left"]).toBe("1 failed test has to be corrected.");
  });
  it("never says that nothing is left when something is", () => {
    expect(say({ score: 100, failed: 0, passed: 10 })["What is left"]).toBe("No counted test failed, and no reported Level A or AA question is unresolved. What automated tests cannot evaluate remains for a person to review.");
    expect(say({ score: 99.9, failed: 0, passed: 10 })["What is left"]).toMatch(/^No counted test failed, and none waits for a person\. The score is below 100 for the reason given beside it\./);
    expect(say({ score: 90, failed: 0, waiting: 1 })["What is left"]).toBe("No counted test failed. 1 test has a question that a person must judge.");
    expect(say({ failed: 2, passed: 8, embedded: { failed: 2, waiting: 0 } })["What is left"]).toContain("All 2 failed tests failed only inside");
  });
  it("says nothing of a change that is not known, of files that were not counted, or of a site without a score", () => {
    expect(Object.keys(say({ first: null, change: null, files: null }))).toEqual(["What was tested", "What was found", "What is left"]);
    expect(say({ files: { count: 4, complete: false } })["What the score does not cover"]).toContain("link to at least 4 files");
    expect(say({ first: { score: 90, at: "x" }, change: 0 })["How it has changed"]).toContain("The two are the same.");
    expect(inWords({ ...site, score: null }, (at) => at)).toEqual([]);
  });
});
