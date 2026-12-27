import { describe, expect, it, vi } from "vitest";
import { chosenPages, engineReasons, fmtDate, fmtDay, fmtInt, fmtScore, safeNext, scoreBand, webAddress, whereOf, scanKind, scanReach } from "../app/utils/format.ts";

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

describe("what a scan reached, in words", () => {
  it("is the number of pages when every address was a page that could be tested", () => {
    expect(scanReach({ scanned: 14 }, 14)).toBe("14 pages");
    expect(scanReach({ scanned: 1 }, 1)).toBe("1 page");
    expect(scanReach({}, 3)).toBe("3 pages");
  });
  it("says what became of the rest, so that it adds up beside the pages in the score", () => {
    expect(scanReach({ scanned: 14, "not-html": 1 }, 15)).toBe("15 addresses: 14 pages tested, 1 not a web page");
    expect(scanReach({ scanned: 7, unstable: 5 }, 12)).toBe("12 addresses: 7 pages tested, 5 kept changing while being tested");
    expect(scanReach({ scanned: 103, "redirected-out": 1, failed: 2, gone: 0 }, 106)).toBe("106 addresses: 103 pages tested, 1 leading to another site, 2 that could not be opened");
  });
});

describe("the pages typed for the Proof page", () => {
  it("are one to a line, with the site's number in front as people write it", () => {
    const a = "https://one.test/a/";
    for (const typed of [`11:${a}`, `11: ${a}`, `  11 : ${a}  `]) expect(chosenPages(typed), typed).toEqual([`11:${a}`]);
    expect(chosenPages(`11: ${a}\n\n https://two.test/b \r\n7:${a}`)).toEqual([`11:${a}`, "https://two.test/b", `7:${a}`]);
    expect(chosenPages(`${a} https://two.test/b`)).toEqual([a, "https://two.test/b"]);
    expect(chosenPages(" \n")).toEqual([]);
  });
});

// The formatters are kept from one call to the next. What they write has to be
// what a new one would write, whatever was asked for before.
describe("numbers and dates from a kept formatter", () => {
  const styles = {
    date: { day: "numeric", month: "short", year: "numeric" },
    short: { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" },
    full: { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" },
  } as const;
  const anew = (iso: string, timeZone: string | undefined, style: keyof typeof styles) => new Intl.DateTimeFormat("en-US", { ...styles[style], timeZone }).format(new Date(iso));

  it("writes every number as a new one would", () => {
    for (const n of [0, -0, 1, -1, 999, 1000, -1000, 1234567, 1.5, -1234.5678, 0.0004, 0.12345, 1e21, Number.MAX_SAFE_INTEGER, NaN, Infinity, -Infinity]) expect(fmtInt(n)).toBe(new Intl.NumberFormat("en-US").format(n));
    expect([fmtInt(0), fmtInt(-1234567), fmtInt(null), fmtInt(undefined)]).toEqual(["0", "-1,234,567", "—", "—"]);
  });

  it("writes every date as a new one would, with zones and styles in any order", () => {
    // Around both changes of the clock, the turn of the year, a leap day, and before 1970.
    const times = ["2026-03-08T07:59:59Z", "2026-03-08T08:00:00Z", "2026-11-01T06:59:59Z", "2026-11-01T07:00:00Z", "2026-03-29T00:59:59Z", "2026-03-29T01:00:00Z", "2026-12-31T23:59:59.999Z", "2027-01-01T00:00:00Z", "2027-01-01T06:00:00Z", "2028-02-29T12:00:00Z", "1969-12-31T23:59:59Z", "2026-07-01T09:24:00+05:30"];
    const zones = ["America/Chicago", "UTC", "Europe/London", "Asia/Kathmandu", "Australia/Lord_Howe", "america/chicago", "+05:30"];
    for (const iso of times) for (const zone of zones) for (const style of ["full", "date", "short"] as const) expect(fmtDate(iso, zone, style), `${iso} ${zone} ${style}`).toBe(anew(iso, zone, style));
    expect(fmtDate("2027-01-01T05:59:59Z", "America/Chicago", "date")).toBe("Dec 31, 2026");
    expect(fmtDay("2026-11-04")).toBe("Nov 4, 2026");
  });

  it("says a dash for no date or an unreadable one, and refuses an unknown zone every time", () => {
    for (const iso of [null, undefined, "", "yesterday", "2026-13-01T00:00:00Z"]) expect(fmtDate(iso, "No/Such_Zone")).toBe("—");
    for (let i = 0; i < 2; i++) expect(() => fmtDate("2026-11-04T00:00:00Z", "No/Such_Zone")).toThrow(RangeError);
    expect(fmtDate("2026-11-04T00:00:00Z", "UTC", "date")).toBe("Nov 4, 2026");
  });

  it("follows the computer's own zone, should no zone be given and that one change", () => {
    const before = process.env.TZ;
    const none = undefined as unknown as string;
    try {
      for (const [zone, day] of [["Asia/Tokyo", "Jan 1, 2027"], ["America/Chicago", "Dec 31, 2026"]] as const) {
        process.env.TZ = zone;
        expect(fmtDate("2027-01-01T00:00:00Z", none, "date")).toBe(day);
      }
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });

  it("keeps no more than one formatter for each style, however many zones are asked for", () => {
    const dates = vi.spyOn(Intl, "DateTimeFormat");
    const made = (zone: string, style: "full" | "date" | "short") => {
      const before = dates.mock.calls.length;
      fmtDate("2026-11-04T10:00:00Z", zone, style);
      return dates.mock.calls.length - before;
    };
    try {
      for (const style of ["full", "date", "short"] as const) {
        const zones = ["Asia/Tokyo", "Europe/Paris", "Africa/Cairo", "America/Lima"];
        for (const zone of zones) expect([made(zone, style), made(zone, style)]).toEqual([1, 0]);
        // Only the last is still there: each of the others has to be made again.
        for (const zone of zones.slice(0, -1)) expect(made(zone, style)).toBe(1);
      }
    } finally {
      dates.mockRestore();
    }
  });

  it("makes one formatter for a list of dates, and none for a list of numbers", () => {
    const dates = vi.spyOn(Intl, "DateTimeFormat");
    const numbers = vi.spyOn(Intl, "NumberFormat");
    try {
      for (let i = 0; i < 50; i++) fmtDate(`2026-11-04T10:${10 + i}:00Z`, "Pacific/Auckland"), fmtInt(i);
      expect([dates.mock.calls.length, numbers.mock.calls.length]).toEqual([1, 0]);
    } finally {
      dates.mockRestore();
      numbers.mockRestore();
    }
  });
});

describe("which kind of scan it is", () => {
  it.each([["full", "Full scan: every page"], ["incremental", "Incremental scan: only what changed"], ["urls", "Scan of chosen pages"]])("%s is said in words", (type, words) => {
    expect(scanKind(type)).toBe(words);
  });
});
