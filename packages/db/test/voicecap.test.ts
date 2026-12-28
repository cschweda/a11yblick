import { describe, expect, it } from "vitest";
import { createSite, exportReadings, keepReading, openDb, pageKey, pageReading, parseReading, readingsKept, siteReadings, startScan } from "../src/index.ts";

const page = (path: string, more: object = {}) => ({ path, status: "transcribed", readStopped: null, result: "Transcribed.", captured: { read: 36, headings: 4, tab: 29, timeMs: 1000 }, firstLines: ["link, Skip to navigation", "link, write to jo.bloggs@example.org"], flags: [], transcriptsFrom: { run: "2026-11-04_0654", date: null }, ...more });
const report = (pages: object[], more: object = {}) => ({ schemaVersion: 1, kind: "voicecap-report", siteAddress: "https://dvfr.example.org/", screenReader: "NVDA", readCopyNote: null, generated: { at: "2026-11-11T07:21:45-06:00" }, pages, ...more });
const where = { url: "https://voicecap.example.org/dvfr/report.html", shared: "2026-11-11T07:21:45-06:00" };

function world() {
  const db = openDb(":memory:");
  const siteId = createSite(db, { name: "DVFR", baseUrl: "https://dvfr.example.org/" }).id;
  const scanId = startScan(db, siteId, { type: "full", trigger: "user", versions: { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never, pagesFound: 1, state: "scanning" });
  db.prepare("update scans set state = 'completed' where id = ?").run(scanId);
  const add = (url: string, status = "scanned") => {
    const id = Number(db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, ?, '2026-12-01', '2026-12-01')").run(siteId, url).lastInsertRowid);
    db.prepare("insert into page_attempts (scan_id, page_id, status, created_at) values (?, ?, ?, '2026-12-01')").run(scanId, id, status);
    db.prepare("insert into page_results (scan_id, page_id, pairs, passed, failed, needs_review, not_applicable, created_at) values (?, ?, '{}', 1, 0, 0, 0, '2026-12-01')").run(scanId, id);
    return id;
  };
  // Left out of the site by its settings: not one of its pages any more.
  add("https://dvfr.example.org/left-out/", "skipped");
  return { db, siteId, home: add("https://dvfr.example.org/"), about: add("https://dvfr.example.org/about"), other: add("https://dvfr.example.org/new/") };
}

describe("what NVDA said, from Voicecap", () => {
  it("knows a page by its address, whatever its last slash or its fragment", () => {
    expect(pageKey("https://DVFR.example.org/about/#top")).toBe(pageKey("http://dvfr.example.org/about"));
    expect(pageKey("https://dvfr.example.org/?p=1")).not.toBe(pageKey("https://dvfr.example.org/"));
    expect(pageKey("not an address")).toBeNull();
  });

  it("reads a report, and takes email addresses out of what was said", () => {
    const got = parseReading(report([page("/"), page("/about/", { flags: [{}, {}] })]))!;
    expect(got).toMatchObject({ address: "https://dvfr.example.org/", screenReader: "NVDA", madeAt: "2026-11-11T07:21:45-06:00", copyNote: null });
    expect(got.pages[1]).toMatchObject({ readOn: "2026-11-04", complete: true, problems: 2, lines: { read: 36, headings: 4, tab: 29 } });
    expect(JSON.stringify(got)).not.toContain("jo.bloggs");
  });

  it("does not take a page as read when the reading stopped or did not happen", () => {
    const got = parseReading(report([page("/", { readStopped: "The site did not answer." }), page("/about/", { status: "failed", result: "Not read." })]))!;
    expect(got.pages.map((p) => p.complete)).toEqual([false, false]);
  });

  it("refuses what is not a report it knows", () => {
    for (const bad of [null, [], {}, report([], { schemaVersion: 2 }), report([], { siteAddress: "javascript:alert(1)" }), report([], { pages: "none" })]) expect(parseReading(bad)).toBeNull();
    // A page that points at another site is left out, not guessed at.
    expect(parseReading(report([page("https://elsewhere.example/")]))!.pages).toEqual([]);
  });

  it("puts a reading beside the page it is of, and counts the pages that have one", () => {
    const { db, siteId, home, about, other } = world();
    expect(siteReadings(db, siteId)).toBeNull();
    keepReading(db, parseReading(report([page("/"), page("/about/"), page("/left-out/")]))!, where);
    expect(pageReading(db, home)).toMatchObject({ readOn: "2026-11-04", screenReader: "NVDA", reportUrl: where.url, problems: 0 });
    expect(pageReading(db, about)).not.toBeNull();
    expect(pageReading(db, other)).toBeNull();
    expect(siteReadings(db, siteId)!.notRead).toEqual([{ id: expect.any(Number), url: expect.stringMatching(/^https:/) }]);
    expect(siteReadings(db, siteId)).toMatchObject({ pages: 2, of: 3, problemPages: 0, first: "2026-11-04", last: "2026-11-04" });
    expect(readingsKept(db)).toEqual([{ address: "https://dvfr.example.org/", shared: where.shared }]);
  });

  it("replaces a reading with a newer one, and shows the newest of two", () => {
    const { db, home, about } = world();
    keepReading(db, parseReading(report([page("/"), page("/about/")]))!, where);
    keepReading(db, parseReading(report([page("/", { transcriptsFrom: { run: "2026-12-02_0900" } })]))!, { ...where, shared: "later" });
    expect(pageReading(db, home)!.readOn).toBe("2026-12-02");
    expect(pageReading(db, about)).toBeNull();
  });

  it("lists every page of the site with whether NVDA has read it", () => {
    const { db, siteId } = world();
    keepReading(db, parseReading(report([page("/")]))!, where);
    const body = [...exportReadings(db, siteId).lines].join("");
    expect(body).toContain("2026-11-04");
    expect(body).not.toContain("left-out");
    expect(body.split("https://dvfr.example.org/").length - 1).toBeGreaterThanOrEqual(3);
  });
});
