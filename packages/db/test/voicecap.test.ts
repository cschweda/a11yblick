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

  it("says how a sample was chosen, only as far as the report does", () => {
    const { db, siteId } = world();
    const types = [{ name: "Publication", pattern: "/about/*", onSite: 1113, sampled: 21 }, { name: "one-off", pattern: "/apps/*", onSite: 5, sampled: 5 }, { name: null, pattern: "/*", onSite: 6, sampled: 9 }, { name: "Empty", pattern: "/x/*", onSite: 0, sampled: 0 }, "nonsense"];
    const chosen = [page("/", { chosen: "one-off page: every one is in" }), page("/about/", { chosen: "random (seed 1)" })];
    keepReading(db, parseReading(report(chosen, { sample: { sitePages: 2466, types, said: ["Chosen by WCAG-EM."] } }))!, where);
    expect(siteReadings(db, siteId)!.sample).toEqual({ sitePages: 2466, random: 1, wcagEm: true, kinds: [{ name: "Publication", pages: 1113, read: 21 }, { name: "Pages under /apps/", pages: 5, read: 5 }, { name: "Pages at the top level of the site", pages: 6, read: 6 }] });
    expect([...exportReadings(db, siteId).lines].join("")).toContain("no, not in the sample");
    expect(siteReadings(db, siteId)!.wholeList).toBeNull();
    // Damaged where it is kept: no sample is claimed.
    for (const bad of ["{", "[]", '{"sitePages":5,"kinds":"x"}']) {
      db.prepare("update voicecap_reports set sample = ?").run(bad);
      expect(siteReadings(db, siteId)!.sample).toBeNull();
    }
    keepReading(db, parseReading(report([page("/")]))!, where);
    expect(siteReadings(db, siteId)!.sample).toBeNull();
    for (const none of [{ sample: null }, { sample: { types: [] } }, { sample: { types, sitePages: 0 } }]) expect(parseReading(report([page("/")], none))!.sample).toBeNull();
  });

  it("says that the whole list was read only when the report declares no sample and every page was read to the end", () => {
    const { db, siteId } = world();
    const whole = (pages: object[], more: object) => {
      keepReading(db, parseReading(report(pages, more))!, where);
      return siteReadings(db, siteId)!.wholeList;
    };
    expect(whole([page("/"), page("/about/")], { sample: null })).toBe(2);
    expect(whole([page("/"), page("/about/", { readStopped: "It stopped." })], { sample: null })).toBeNull();
    // A report without a sample leaves the field out.
    expect(whole([page("/")], {})).toBe(1);
    // One that cannot be read says nothing either way, nor does one kept before this was.
    expect(whole([page("/")], { sample: { types: "x" } })).toBeNull();
    db.exec("update voicecap_reports set sample = null");
    expect(siteReadings(db, siteId)!.wholeList).toBeNull();
  });

  it("counts a person's review as Voicecap words it, and not one of words that have changed since", () => {
    const { db, siteId, home } = world();
    const decided = (...review: unknown[]) => parseReading(report([page("/", { review })]))!.pages[0]!.review;
    expect([decided("Reviewed, no issues"), decided("Heard live by Pat Lee", "Checked by Pat Lee, 6 October 2026: not an issue"), decided("Issue found"), decided("Fixed")]).toEqual(["reviewed", "reviewed", "issue", "fixed"]);
    expect([decided(), decided("Heard live by Pat Lee"), decided("Reviewed, no issues", "Changed since review"), decided({}, 7), parseReading(report([page("/", { review: "Fixed" })]))!.pages[0]!.review]).toEqual([null, null, null, null, null]);
    // Of the pages read to the end only.
    keepReading(db, parseReading(report([page("/", { review: ["Issue found"] }), page("/about/", { review: ["Reviewed, no issues"], readStopped: "It stopped." })]))!, where);
    expect(siteReadings(db, siteId)).toMatchObject({ pages: 1, reviewed: 1, reviewIssues: 1 });
    expect(pageReading(db, home)!.review).toBe("issue");
    expect([...exportReadings(db, siteId).lines].join("")).toContain("yes, issue found");
    db.exec("update voicecap_pages set review = 'anything'");
    expect(siteReadings(db, siteId)!.reviewed).toBe(0);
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
