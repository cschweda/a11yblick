import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRuleMap } from "@a11yblick/scan-core";
import { afterEach, describe, expect, it } from "vitest";
import { exportIssueReport, exportOccurrences, exportReport, exportReview, finishScan, openDb, reviewGroups, reviewList, setVerdict, startScan, storePage, upsertSite } from "../src/index.ts";
import type { Csv, Db, ReviewFilter, ReviewGroup } from "../src/index.ts";

// The long files (design §12.1): read a part at a time, and still the list as the screen has it.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const folders: string[] = [];
afterEach(() => folders.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true })));

/** 60 pages of 24 questions (12 of them on every page) and one failure 24 times: more than two parts of each list. */
function rig(path = ":memory:") {
  const db = openDb(path);
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const scanId = startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 60, state: "scanning" });
  for (let n = 0; n < 60; n++) store(db, site, scanId, n);
  finishScan(db, scanId, "completed");
  return { db, site };
}
function store(db: Db, site: number, scanId: number, n: number) {
  const finding = (outcome: string, i: number) => {
    const own = i >= 12;
    return { check: outcome === "failed" ? "image-alt" : ["link-name", "color-contrast", "focus-visible"][i % 3], outcome, label: outcome === "failed" ? "both-agree" : i % 5 === 0 ? "low-trust-review" : "needs-review", nodePath: `/a[${i}]`, criteria: [["2.4.4", "1.4.3", "2.4.7"][i % 3]], scored: true, kind: null, rules: [{ engine: "axe", ruleId: "r", outcome: "failed", message: 'It says "no", so' }], foundBy: ["axe"], snippet: own ? `<a>${n} ${i}</a>` : `<a>${i}</a>`, fingerprint: outcome === "failed" ? "alt" : `${i}|${own ? n : ""}` };
  };
  storePage(db, site, scanId, {
    url: `https://one.test/${String((n * 7) % 60).padStart(2, "0")}`, status: "scanned", statusReason: null, httpStatus: 200, title: "Page", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], engineComparison: [], unmappedRules: [],
    score: { criteria: [{ criterion: "1.1.1", outcome: "failed" }], passed: 0, failed: 1, needsReview: 0, notApplicable: 0 },
    findings: Array.from({ length: 24 }, (_, i) => [finding("needsReview", i), finding("failed", i)]).flat(),
  } as never, { map: loadRuleMap(), versionsChanged: false });
}
/** The rows, without the row of a file in which nothing is listed, and without what the first says of the file, which carries the time it was made. */
const lines = (file: Csv | null) => rowsOf([...file!.lines]);
const rowsOf = (all: string[]) => all.slice(1).filter((line) => !line.includes("NOTHING IS LISTED")).map((line) => line.replace(/"This file was made by a11yblick.*"\r\n$/s, "\r\n"));
/** A file read up to its `n`th row, then the rest after `then`. */
function interrupted(file: Csv, n: number, then: () => void): string[] {
  const it = file.lines[Symbol.iterator]();
  const got: string[] = [];
  for (let next = it.next(); !next.done; next = it.next()) {
    got.push(next.value);
    if (got.length === n + 1) then();
  }
  return rowsOf(got);
}
/** page and element of a row of the needs review file */
const place = (line: string) => /^One,([^,]+),.*?(\/a\[\d+\])/.exec(line)!.slice(1).join(" ");

/** Verdicts of both kinds, items that are gone, pages of one question under other criteria, and broken JSON. */
function mix(db: Db) {
  db.exec(`
    update review_items set verdict = 'pass', reviewer = 'ada@example.org', note = '=1, "ok"', reviewed_at = '2026-12-20T00:00:00Z' where id % 11 = 0;
    update review_items set verdict = 'fail', reviewer = 'bob@example.org', reviewed_at = '2026-12-20T00:00:00Z' where id % 13 = 0;
    update review_items set present = 0 where id % 17 = 0;
    update review_items set criteria = '["1.4.6"]' where id % 7 = 0;
    update review_items set criteria = '{bad' where id % 101 = 0;
    update review_items set measured = '{"ratio":2.1,"required":4.5,"meets":false,"uniform":true}', measured_meets = 0 where check_id = 'color-contrast' and node_path in ('/a[1]', '/a[13]');
    update review_items set measured = '{bad', measured_meets = 1 where check_id = 'color-contrast' and node_path = '/a[4]';
    update review_items set focus = '{"seen":"none","pixels":1,"strong":1,"width":1,"height":1}', focus_seen = 'none' where check_id = 'focus-visible' and page_id % 2 = 0;
    update engine_notes set body = '{bad' where id % 5 = 0;
  `);
}

const FILTERS: ReviewFilter[] = [{}, { verdict: "all" }, { verdict: "pass" }, { verdict: "fail" }, { standard: "aa", verdict: "all" }, { standard: "other", verdict: "all" }, { agreement: "low-trust-review" }, { criterion: "1.4.3" }, { criterion: "1.4.6", verdict: "all" }, { measured: "fails" }, { measured: "meets" }, { measured: "none" }, { focus: "none" }, { pageId: 1, verdict: "all" }];

/** Values of every field of the filter but the place in the list. A field that is added there and not here fails the typecheck. */
const FIELDS: { [K in Exclude<keyof ReviewFilter, "limit" | "offset">]-?: ReviewFilter[K][] } = { verdict: ["all", "pass"], agreement: ["low-trust-review"], criterion: ["1.4.3"], standard: ["aa", "other"], measured: ["fails", "none"], focus: ["none"], pageId: [1], check: ["color-contrast"], alike: ["0123456789abcdef"] };
const EVERY = Object.entries(FIELDS).reduce<ReviewFilter[]>((all, [field, values]) => all.flatMap((f) => [f, ...values.map((value) => ({ ...f, [field]: value }))]), [{}]);

/** The file and the list on screen, each read to its end. */
function both(db: Db, site: number, filter: ReviewFilter, once: boolean) {
  const rows: ReviewGroup[] = [];
  for (let offset = 0; ; offset += 500) {
    const part = (once ? reviewGroups : reviewList)(db, site, { ...filter, limit: 500, offset }).rows as ReviewGroup[];
    rows.push(...part);
    if (part.length < 500) break;
  }
  const start = (r: ReviewGroup) => `One,${r.url},${once ? r.pagesTotal : 1},${once ? r.pages.map((p) => p.url).filter((url) => url !== r.url).join("; ") : ""},`;
  const file = lines(exportReview(db, site, filter, once));
  return { file: file.map((line, i) => [line.startsWith(rows[i] ? start(rows[i]) : "?"), place(line)]), screen: rows.map((r) => [true, `${r.url} ${r.nodePath}`]) };
}

describe("the needs review file", () => {
  it("is the list on screen for every combination of the filter's fields", { timeout: 60_000 }, () => {
    const { db, site } = rig();
    mix(db);
    db.prepare("update sites set also_show = ? where id = ?").run('["aaa","other"]', site);
    expect(EVERY).toHaveLength(1728);
    let found = 0;
    for (const filter of EVERY)
      for (const once of [true, false]) {
        const { file, screen } = both(db, site, filter, once);
        expect(file, JSON.stringify({ filter, once })).toEqual(screen);
        if (screen.length) found++;
      }
    expect(found).toBeGreaterThan(100);
  });

  it.each(FILTERS)("has the rows of the list on screen, in its order, for %j", (filter) => {
    const { db, site } = rig();
    mix(db);
    db.prepare("update sites set also_show = ? where id = ?").run('["aaa","other"]', site);
    for (const once of [true, false]) {
      const { file, screen } = both(db, site, filter, once);
      expect(file).toEqual(screen);
    }
  });

  it("has no row for a site with nothing in it", () => {
    const { db } = rig();
    const empty = upsertSite(db, { name: "Empty", baseUrl: "https://empty.test/" }).id;
    for (const once of [true, false]) expect(lines(exportReview(db, empty, {}, once))).toEqual([]);
    expect(lines(exportReport(db, empty))).toEqual([]);
    expect(lines(exportOccurrences(db, empty))).toEqual([]);
  });

  it.each([true, false])("loses and repeats nothing when verdicts are given while it is sent (each element once: %s)", (once) => {
    const { db, site } = rig();
    const before = lines(exportReview(db, site, {}, once)).map(place);
    expect(before.length).toBeGreaterThan(700);
    // Three already sent, and one still to come.
    const id = (at: string) => { const [url, path] = at.split(" "); return (db.prepare("select r.id from review_items r join pages p on p.id = r.page_id where p.url = ? and r.node_path = ?").get(url!, path!) as { id: number }).id; };
    const got = interrupted(exportReview(db, site, {}, once), 400, () => { for (const at of [before[20]!, before[21]!, before[22]!, before[650]!]) setVerdict(db, id(at), "pass", "ada@example.org"); }).map(place);
    expect(got).toEqual(before.filter((_, i) => i !== 650));
  });

  it("still lists the other pages of a question when it is judged on one of them, or a page of it goes", () => {
    const { db, site } = rig();
    // 600 questions that are each on two pages, so that some of them are in the second part.
    db.exec("delete from review_items where node_path in ('/a[0]')");
    db.exec("update review_items set check_id = 'link-name', agreement = 'needs-review', node_path = '/a[' || ((id - 1) / 2) || ']', snippet = 'x', criteria = '[\"2.4.4\"]'");
    const before = lines(exportReview(db, site));
    expect(before.length).toBeGreaterThan(600);
    const at = (i: number) => (db.prepare("select r.id from review_items r where r.node_path = ? order by r.id").all(place(before[i]!).split(" ")[1]!) as { id: number }[]).map((r) => r.id);
    const [judged, dropped, gone] = [at(560), at(570), at(580)];
    const got = interrupted(exportReview(db, site), 499, () => {
      setVerdict(db, judged[0]!, "pass", "ada@example.org");
      db.prepare("delete from review_items where id = ?").run(dropped[0]!);
      db.prepare("delete from review_items where id in (?, ?)").run(...(gone as [number, number]));
    });
    const paths = (list: string[]) => list.map((line) => place(line).split(" ")[1]!).sort();
    expect(paths(got)).toEqual(paths(before.filter((_, i) => i !== 580)));
    for (const i of [560, 570]) expect(got.find((line) => line.includes(`,${place(before[i]!).split(" ")[1]},`))).toMatch(/^One,[^,]+,1,,/);
  });
});

describe("the files of issues", () => {
  it("have every element once, open ones first and by page, however many there are", () => {
    const { db, site } = rig();
    db.exec("update occurrences set state = 'fixed', fixed_scan = 1, by_update = id % 2 where id % 5 = 0; update occurrences set state = 'page-gone' where id % 7 = 0; update occurrences set found_by = '{bad', snippet = '=1' where id % 9 = 0");
    const all = db.prepare("select p.url, o.node_path as path, o.state from occurrences o join pages p on p.id = o.page_id order by case o.state when 'open' then 0 when 'fixed' then 1 else 2 end, p.url, o.id").all() as { url: string; path: string; state: string }[];
    const wanted = (rows: typeof all) => rows.map((r) => `${r.url} ${r.path}`);
    const got = (file: string[]) => file.map((line) => /(https:\/\/one\.test\/\d\d),.*?(\/a\[\d+\])/.exec(line)!.slice(1).join(" "));
    expect(all).toHaveLength(1440);
    const open = all.filter((r) => r.state === "open");
    expect(open.length).toBeGreaterThan(500);
    expect(got(lines(exportOccurrences(db, site)))).toEqual(wanted(all));
    expect(got(lines(exportReport(db, site, { state: "all" })))).toEqual(wanted(all));
    expect(got(lines(exportReport(db, site)))).toEqual(wanted(open));
    expect(got(lines(exportIssueReport(db, 1)))).toEqual(wanted(open));
  });

  it("lose and repeat nothing when a scan finds some of them fixed while the file is sent", () => {
    const { db, site } = rig();
    const before = lines(exportReport(db, site));
    const ids = (db.prepare("select o.id from occurrences o join pages p on p.id = o.page_id order by p.url, o.id").all() as { id: number }[]).map((r) => r.id);
    const got = interrupted(exportReport(db, site), 600, () => db.prepare("update occurrences set state = 'fixed', fixed_scan = 1 where id in (?, ?, ?)").run(ids[3]!, ids[4]!, ids[1200]!));
    expect(got).toEqual(before.filter((_, i) => i !== 1200));
  });

  it("hold nothing open in the database between two parts, nor when the reader leaves", () => {
    const folder = mkdtempSync(join(tmpdir(), "a11yblick-exports-"));
    folders.push(folder);
    const { db, site } = rig(join(folder, "a.db"));
    const other = openDb(join(folder, "a.db"), { migrate: false });
    other.exec("pragma busy_timeout = 0");
    for (const file of [exportReview(db, site), exportReview(db, site, {}, false), exportReport(db, site), exportOccurrences(db, site)]) {
      const it = file.lines[Symbol.iterator]();
      for (let i = 0; i < 700; i++) it.next();
      const emptied = () => { other.exec("update sites set name = name"); return (other.prepare("pragma wal_checkpoint(truncate)").get() as { busy: number }).busy; };
      expect(emptied()).toBe(0);
      it.return?.();
      expect(it.next().done).toBe(true);
      expect(emptied()).toBe(0);
    }
    other.close();
    db.close();
  });
});

describe("who said it", () => {
  it.each([["alfa", "Alfa"], ["axe", "axe-core"], ["ibm", "IBM Equal Access"]])("the needs review file credits %s by its own name", (engine, name) => {
    const { db, site } = rig();
    db.prepare("update engine_notes set body = ?").run(JSON.stringify([{ engine, rule: "some-rule", outcome: "failed", message: "Has no name" }]));
    const file = lines(exportReview(db, site));
    expect(file.length).toBeGreaterThan(0);
    for (const line of file) expect(line).toContain(`,${name} some-rule: Has no name,`);
  });
});
