import { describe, expect, it } from "vitest";
import { engineReasons, fmtDate, fmtScore, safeNext, scoreBand, webAddress, whereOf } from "../app/utils/format.ts";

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

describe("a time on screen", () => {
  it("names its zone, summer and winter", () => {
    expect(fmtDate("2026-12-23T09:24:00Z", "America/Chicago")).toMatch(/3:24\sAM CST/);
    expect(fmtDate("2027-07-01T09:24:00Z", "America/Chicago")).toMatch(/4:24\sAM CDT/);
  });
});

describe("why an engine failed something or could not tell", () => {
  const note = (engine: string, rule: string, outcome: string, message = "") => ({ engine, rule, outcome, message });
  it("gives each engine's own reason, as a sentence", () => {
    const [alfa, axe] = engineReasons("axe-failed-alfa-unsure", [note("alfa", "sia-r69", "cantTell", "Could not fully resolve colors"), note("axe", "color-contrast", "failed", "Fix any of the following:\n  Element has insufficient color contrast of 2.1")]);
    expect(alfa).toEqual({ engine: "Alfa", answer: "Could not tell.", why: "Could not fully resolve colors. Rule: SIA-R69." });
    expect(axe).toEqual({ engine: "axe-core", answer: "Failed.", why: "Element has insufficient color contrast of 2.1. Rule: color-contrast." });
  });
  it("says so when no reason was kept, and never makes one up", () => {
    const rows = engineReasons("alfa-failed-axe-unsure", []);
    expect(rows.map((r) => r.answer)).toEqual(["Failed.", "Could not tell."]);
    for (const r of rows) expect(r.why).toMatch(/was not kept/);
  });
  it("tells an engine that said nothing from one that passed it", () => {
    expect(engineReasons("alfa-only", [note("alfa", "sia-r2", "failed", "x")])[1]!.answer).toBe("Did not report it.");
    expect(engineReasons("alfa-only", [note("alfa", "sia-r2", "failed", "x"), note("axe", "image-alt", "passed")])[1]!.answer).toBe("Passed.");
  });
});

describe("where a result is", () => {
  it("names the element, or the frame it is inside, or the page", () => {
    expect(whereOf("/html[1]/body[1]", [{ frame: "x.example" }])).toBe("/html[1]/body[1]");
    expect(whereOf(null, [{}, { frame: "public.tableau.com" }])).toBe("Inside an embedded frame from public.tableau.com");
    expect(whereOf(null)).toBe("The page as a whole");
  });
});

describe("the link to the page itself", () => {
  it("is given for a web address only: addresses come from the scan database", () => {
    expect(webAddress("https://icjia.example.gov/a?b=1#c")).toBe("https://icjia.example.gov/a?b=1#c");
    expect(webAddress("http://localhost:8080/")).toBe("http://localhost:8080/");
    for (const url of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "java\nscript:alert(1)", "data:text/html,x", "file:///etc/passwd", "//example.org/", "/pages/1", "https://user:secret@example.org/", "", null, undefined]) expect(webAddress(url), String(url)).toBeNull();
  });
});
