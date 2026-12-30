import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FORMULA_VERSION, loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it, vi } from "vitest";
import { answerQuestion, claimSpotCheck, criteriaNames, criteriaTable, crossFigures, createSite, engineDetail, engineFigures, finishScan, finishSpotCheck, imagePages, imageReport, instanceCounts, issueDetail, issueGroups, issueList, markIssue, oneRead, openDb, othersReport, pageList, pointsGained, QUESTIONS, recentSpotChecks, requestSpotCheck, reviewList, setPageAside, setVerdict, siteEvidence, siteOverview, siteReadings, siteRecord, siteScore, startScan, storePage, transaction } from "../src/index.ts";
import type { Db } from "../src/index.ts";
import { once } from "../src/one-read.ts";
import { latestPages } from "../src/views.ts";

// A screen reads a site's pages once and works everything out from that. What
// it shows must be what each figure is when read by itself, on a site with
// everything a real one has: false positives, verdicts, pages set aside, gone,
// failed and never read, a box in front, results from before formula 5, stored
// values that cannot be read, and a scan under way.
const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: FORMULA_VERSION } as never;
const NOW = new Date("2026-12-26T12:00:00Z");
const CRITERIA = ["1.1.1", "1.4.3", "2.4.4", "2.4.7", "4.1.2"];

function rig(path = ":memory:") {
  const db = openDb(path);
  const site = createSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  return { ...on(db, site, "one"), db };
}

function on(db: Db, site: number, host: string) {
  const url = (n: number) => `https://${host}.test/${n}`;
  const store = (scan: number, n: number, status = "scanned") => {
    const read = status === "scanned";
    // Page n fails some checks, asks about others, and passes the rest.
    const failed = CRITERIA.filter((_, i) => (n + i) % 4 === 0);
    const asked = CRITERIA.filter((_, i) => (n * 3 + i) % 5 === 0);
    const finding = (c: string, outcome: string, label: string) => ({ message: "Said", check: `check-${c}`, title: "A check", criteria: [c], scored: true, kind: n % 2 ? "likely content" : null, rules: [], foundBy: ["axe"], fingerprint: `${outcome}-${c}-${n % 3}`, nodePath: `/p[${n}]`, snippet: "<p>", outcome, label });
    const criteria = CRITERIA.map((criterion) => ({ criterion, outcome: failed.includes(criterion) ? "failed" : asked.includes(criterion) && n % 2 ? "needsReview" : "passed", passed: failed.includes(criterion) ? 1 : 0 }));
    const count = (outcome: string) => criteria.filter((c) => c.outcome === outcome).length;
    const one = (outcome: string) => ({ outcome, failed: 0, cantTell: 0, passed: 1 });
    storePage(db, site, scan, {
      url: url(n), status, statusReason: read ? null : "why", httpStatus: read ? 200 : 500, title: "", timing: {}, network: {}, attempts: 1, rulesFired: [], results: [], unmappedRules: [], contentHash: `h${n}`,
      engineComparison: read ? criteria.map((c, i) => ({ criterion: c.criterion, title: c.criterion, alfa: one((n + i) % 3 ? c.outcome.replace("needsReview", "cantTell") : "notApplicable"), axe: one(c.outcome.replace("needsReview", "cantTell")), reconciled: c.outcome, identical: true, differences: [] })) : [],
      findings: read ? [...failed.map((c) => finding(c, "failed", n % 3 ? "both-agree" : "axe-only")), ...asked.map((c) => finding(c, "needsReview", "needs-review"))] : [],
      crossCheck: read && n % 2 ? { version: "4", criteria: { "1.1.1": "passed", "2.4.2": "failed" }, answers: [], failures: 0, unplaced: 0, alone: [] } : undefined,
      ...(n === 5 ? { popUp: { behind: 9, buttons: ["Close"], pressed: null } } : {}),
      score: read ? { criteria, passed: count("passed"), failed: count("failed"), needsReview: count("needsReview"), notApplicable: 0 } : null,
    } as never, { map: loadRuleMap(), versionsChanged: false });
  };
  const start = () => startScan(db, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 16, state: "scanning" });
  const scan = (statuses: Record<number, string>, leave: number[] = []) => {
    const id = start();
    for (let n = 1; n <= 16; n++) if (!leave.includes(n)) store(id, n, statuses[n]);
    finishScan(db, id, "completed");
  };
  return { site, url, store, start, scan };
}

function busy(path?: string) {
  const all = rig(path);
  const { db, site, url, start, store, scan } = all;
  const page = (n: number) => (db.prepare("select id from pages where url = ?").get(url(n)) as { id: number }).id;
  scan({ 15: "failed", 16: "blocked" });
  // 2 fails and keeps its earlier result; 3 is gone; 14 was not visited.
  scan({ 2: "failed", 3: "gone", 15: "failed", 16: "blocked" }, [14]);
  setPageAside(db, page(16), true, "An archive", "ada@example.org");
  const issues = issueList(db, site).all.map((i) => i.id).sort((a, b) => a - b);
  markIssue(db, issues[0]!, "false-positive", "It is decoration.", "ada@example.org");
  markIssue(db, issues[1]!, "acknowledged", "Next year", "ada@example.org");
  const items = reviewList(db, site, { limit: 500 }).rows.map((r) => r.id).sort((a, b) => a - b);
  items.forEach((id, i) => i % 3 < 2 && setVerdict(db, id, i % 3 ? "fail" : "pass", "bo@example.org", "Looked at"));
  // Before formula 5 a result did not say which questions were about which check.
  for (const n of [4, 6, 8]) {
    const row = db.prepare("select id, pairs from page_results where page_id = ? order by scan_id desc limit 1").get(page(n)) as { id: number; pairs: string };
    const pairs = JSON.parse(row.pairs) as Record<string, { asks?: number[] }>;
    for (const pair of Object.values(pairs)) delete pair.asks;
    db.prepare("update page_results set pairs = ? where id = ?").run(JSON.stringify(pairs), row.id);
  }
  // Values that cannot be read: a page's pairs, one pair, a comparison, a cross-check, a box.
  const spoil = (n: number, column: string, value: string) => db.prepare(`update page_results set ${column} = ? where page_id = ?`).run(value, page(n));
  spoil(9, "pairs", "{");
  spoil(10, "pairs", '{"1.1.1":5,"x":{"outcome":"passed"},"1.4.3":{"outcome":"nope"},"2.4.4":{"outcome":"failed","issues":[1,"a",2.5],"asks":["b"]},"2.4.7":{"outcome":"failed"}}');
  spoil(11, "comparison", '[5,{"criterion":"1.1.1"}]');
  spoil(12, "comparison", "{");
  spoil(13, "cross_check", "{");
  spoil(7, "pop_up", "{");
  // Looked at by somebody, outside any scan.
  for (const n of [1, 2]) requestSpotCheck(db, { siteId: site, url: url(n), by: "ada@example.org" });
  finishSpotCheck(db, claimSpotCheck(db)!, { error: "It did not open." });
  // And a scan under way, which moves nothing.
  const running = start();
  for (const n of [1, 6, 14]) store(running, n);
  store(running, 4, "failed");
  return all;
}

/** Everything a screen reads of a site, as its route asks for it. */
const READS: Record<string, (db: Db, site: number) => unknown> = {
  score: siteScore,
  overview: (db, site) => siteOverview(db, site, NOW),
  gains: (db, site) => { const { score, byIssue, byCriterion } = pointsGained(db, site); return [score, ...byIssue, ...byCriterion]; },
  criteria: criteriaTable,
  images: imagePages,
  imageReport: (db, site) => imageReport(db, site, ""),
  others: (db, site) => othersReport(db, site, ""),
  third: crossFigures,
  readings: siteReadings,
  spotChecks: (db, site) => recentSpotChecks(db, site, 5),
  issues: (db, site) => issueList(db, site, { state: "all", scored: "all" }),
  groups: issueGroups,
  each: (db, site) => issueList(db, site, { state: "all", scored: "all" }).all.map((i) => issueDetail(db, i.id)),
  ...Object.fromEntries(["", "unread", "unfinished", "covered", "set-aside", "failed", "gone"].map((status) => [`pages ${status}`, (db: Db, site: number) => pageList(db, site, { ...(status ? { status } : {}) })])),
  byAddress: (db, site) => pageList(db, site, { sort: "url" }),
  ...Object.fromEntries((["alfa", "axe", "score"] as const).flatMap((engine) => (["failed", "passed", "cantTell"] as const).map((outcome) => [`${engine} ${outcome}`, (db: Db, site: number) => engineDetail(db, site, { engine, outcome })]))),
  engines: engineFigures,
  record: (db, site) => siteRecord(db, site, NOW),
  evidence: siteEvidence,
  counts: (db, site) => instanceCounts(db, [site]),
  ...Object.fromEntries(QUESTIONS.map(({ id }) => [`question ${id}`, (db: Db, site: number) => answerQuestion(db, site, id, NOW)])),
};
const NAMES = Object.keys(READS);
/** Byte for byte, the order of the keys included. */
const said = (db: Db, site: number, name: string) => JSON.stringify(READS[name]!(db, site));
/** By itself each function reads everything afresh, by the same queries as before there was a `oneRead`. */
const alone = (db: Db, site: number) => Object.fromEntries(NAMES.map((name) => [name, said(db, site, name)]));

/** The busy site, and beside it one never scanned, one without pages, one scanned once, and one scanned twice by the same address numbers. */
function several(path?: string) {
  const all = busy(path);
  const { db } = all;
  const more = (host: string) => on(db, createSite(db, { name: host, baseUrl: `https://${host}.test/` }).id, host);
  const waiting = more("waiting");
  for (const n of [1, 2]) waiting.store(waiting.start(), n);
  const once = more("once");
  once.scan({ 4: "failed", 5: "blocked", 6: "unstable" });
  const twice = more("twice");
  twice.scan({});
  twice.scan({ 7: "blocked" });
  return { ...all, sites: [all.site, waiting.site, more("empty").site, once.site, twice.site] };
}

describe("a site read once for a whole screen", () => {
  it("gives what each read gives by itself, byte for byte, in any order", () => {
    const { db, sites } = several();
    for (const site of sites) {
      const expected = alone(db, site);
      for (const names of [NAMES, NAMES.toReversed()]) oneRead(db, () => names.forEach((name) => expect(said(db, site, name), name).toBe(expected[name])));
    }
  });

  it("never gives one site what was read of another", () => {
    const { db, sites } = several();
    const expected = sites.map((site) => alone(db, site));
    expect(new Set(expected.map((e) => e.record)).size).toBe(sites.length);
    oneRead(db, () => NAMES.forEach((name) => sites.forEach((site, i) => expect(said(db, site, name), `${name} of ${site}`).toBe(expected[i]![name]))));
  });

  it("keeps two databases apart", () => {
    const [a, b] = [busy(), rig()];
    b.scan({});
    const expected = [alone(a.db, a.site), alone(b.db, b.site)];
    oneRead(a.db, () => oneRead(b.db, () => NAMES.forEach((name) => expect([said(a.db, a.site, name), said(b.db, b.site, name)], name).toEqual(expected.map((e) => e[name])))));
  });

  // What is remembered is shared by all that ask, so no read may change it. Here nobody can.
  it("is changed by no read", () => {
    const { db, site } = busy();
    const expected = alone(db, site);
    const { freeze } = Object;
    const no = () => { throw new TypeError("changed what is shared"); };
    const deep = <T>(value: T): T => {
      if (typeof value !== "object" || value === null || Object.isFrozen(value)) return value;
      if (value instanceof Map) (value.forEach(deep), Object.assign(value, { set: no, delete: no, clear: no }));
      if (value instanceof Set) Object.assign(value, { add: no, delete: no, clear: no });
      Object.values(value).forEach(deep);
      return freeze(value);
    };
    const spy = vi.spyOn(Object, "freeze").mockImplementation(deep as never);
    try {
      oneRead(db, () => [...NAMES, ...NAMES].forEach((name) => expect(said(db, site, name), name).toBe(expected[name])));
      expect(spy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
    oneRead(db, () => expect(() => latestPages(db, site).sort()).toThrow(TypeError));
  });

  // These figures were worked out by the code as it was before pages were read once.
  it("counts what was counted before", () => {
    const { db, site } = busy();
    const { score, passed, failed, needsReview, pagesIncluded, pagesNotRead, pagesSetAside, pagesCovered, falsePositives, held } = siteScore(db, site);
    const record = siteRecord(db, site, NOW)!;
    const { levels, engines } = siteOverview(db, site, NOW);
    expect({ score, passed, failed, needsReview, pagesIncluded, pagesNotRead, pagesSetAside, pagesCovered, falsePositives, held, levels, engines, own: engineFigures(db, site), failures: record.engineFailures, third: crossFigures(db, site), gains: [...pointsGained(db, site).byIssue] }).toMatchInlineSnapshot(`
      {
        "engines": {
          "alfaOnly": 0,
          "axeOnly": 3,
          "both": 10,
          "failed": 13,
          "own": 0,
          "separately": 0,
        },
        "failed": 13,
        "failures": {
          "alfa": {
            "counted": 8,
            "waiting": 0,
          },
          "axe": {
            "counted": 9,
            "waiting": 0,
          },
        },
        "falsePositives": 3,
        "gains": [
          [
            6,
            {
              "alone": 1.9,
              "pairsAlone": 1,
            },
          ],
          [
            13,
            {
              "alone": 1.9,
              "pairsAlone": 1,
            },
          ],
          [
            8,
            {
              "alone": 1.9,
              "pairsAlone": 1,
            },
          ],
          [
            14,
            {
              "alone": 1.9,
              "pairsAlone": 1,
            },
          ],
          [
            4,
            {
              "alone": 1.9,
              "pairsAlone": 1,
            },
          ],
          [
            9,
            {
              "alone": 1.9,
              "pairsAlone": 1,
            },
          ],
          [
            15,
            {
              "alone": 0,
              "pairsAlone": 0,
            },
          ],
          [
            5,
            {
              "alone": 1.9,
              "pairsAlone": 1,
            },
          ],
          [
            10,
            {
              "alone": 1.9,
              "pairsAlone": 1,
            },
          ],
          [
            2,
            {
              "alone": 3.7,
              "pairsAlone": 2,
            },
          ],
          [
            7,
            {
              "alone": 0,
              "pairsAlone": 0,
            },
          ],
        ],
        "held": null,
        "levels": {
          "A": {
            "failed": 9,
            "passed": 20,
            "waiting": 2,
          },
          "AA": {
            "failed": 4,
            "passed": 17,
            "waiting": 2,
          },
        },
        "needsReview": 7,
        "own": {
          "alfa": {
            "checks": 32,
            "couldNotTell": 3,
            "failed": 10,
            "passed": 22,
            "score": 68.8,
          },
          "axe": {
            "checks": 46,
            "couldNotTell": 4,
            "failed": 12,
            "passed": 34,
            "score": 73.9,
          },
        },
        "pagesCovered": 1,
        "pagesIncluded": 13,
        "pagesNotRead": 1,
        "pagesSetAside": 1,
        "passed": 37,
        "score": 68.5,
        "third": {
          "checks": 8,
          "couldNotTell": 0,
          "failed": 4,
          "notRun": 1,
          "of": 12,
          "onlyIt": 0,
          "onlyScore": 0,
          "pages": 4,
          "passed": 4,
          "reviewPages": 0,
          "same": 3,
          "score": 50,
          "toReview": 0,
          "unshared": {
            "failed": 4,
            "passed": 1,
          },
          "version": "4",
        },
      }
    `);
  });

  it("reads the pages and the engines' answers once, beside the score's own reading of them", () => {
    const { db, site } = busy();
    const prepare = vi.spyOn(db, "prepare");
    const times = (work: () => unknown) => {
      prepare.mockClear();
      oneRead(db, work);
      const asked = prepare.mock.calls.map(([sql]) => sql);
      return [asked.filter((sql) => /\br\.pairs\b/.test(sql)).length, asked.filter((sql) => /\br\.comparison\b/.test(sql)).length];
    };
    const issue = issueList(db, site).all[0]!.id;
    expect(times(() => siteRecord(db, site))).toEqual([2, 1]);
    expect(times(() => siteOverview(db, site))).toEqual([2, 1]);
    expect(times(() => issueDetail(db, issue))).toEqual([1, 0]);
    // The evidence page: its figures and the answer to every question.
    expect(times(() => [siteEvidence(db, site), ...QUESTIONS.map((q) => answerQuestion(db, site, q.id, NOW)), crossFigures(db, site)])).toEqual([2, 1]);
    prepare.mockRestore();
  });

  it("names the criteria as the table does", () => {
    const { db, site } = rig();
    expect(criteriaNames()).toEqual(criteriaTable(db, site).map(({ id, title }) => ({ id, title })));
  });
});

describe("what was read is never out of date", () => {
  it("while the scanner writes every figure is of the moment the reading began, and the next reading sees what changed", () => {
    const dir = mkdtempSync(join(tmpdir(), "a11yblick-"));
    try {
      const { db, site } = busy(join(dir, "a.db"));
      const scanner = openDb(join(dir, "a.db"));
      const before = alone(db, site);
      oneRead(db, () => {
        said(db, site, "score");
        const id = startScan(scanner, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 0, state: "scanning" });
        finishScan(scanner, id, "completed");
        scanner.exec("update issues set state = 'false-positive' where scored = 1; update review_items set verdict = 'pass'");
        for (const name of NAMES) expect(said(db, site, name), name).toBe(before[name]);
      });
      const after = alone(db, site);
      expect(after.score).not.toBe(before.score);
      oneRead(db, () => NAMES.forEach((name) => expect(said(db, site, name), name).toBe(after[name])));
      scanner.close();
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("is read again after a write by the same connection, and after that write is taken back", () => {
    const { db, site } = busy();
    const before = alone(db, site);
    const all = (expected: Record<string, string>) => NAMES.forEach((name) => expect(said(db, site, name), name).toBe(expected[name]));
    const write = () => db.exec("savepoint s; update issues set state = 'false-positive' where scored = 1; update page_results set pairs = '{}' where page_id % 2 = 0");
    db.exec("begin");
    write();
    const changed = alone(db, site);
    db.exec("rollback to s");
    expect(NAMES.filter((name) => changed[name] !== before[name]).length).toBeGreaterThan(20);
    oneRead(db, () => {
      all(before);
      write();
      all(changed);
      db.exec("rollback to s");
      all(before);
    });
    db.exec("rollback");
    all(before);
  });

  it("is kept for one reading only: outside, and in the next, everything is read anew", () => {
    const { db, site } = busy();
    let n = 0;
    const read = () => once(db, site, "test", () => ++n);
    expect([read(), read()]).toEqual([1, 2]);
    expect(oneRead(db, () => [read(), read(), oneRead(db, read), once(db, site + 1, "test", () => 0), read()])).toEqual([3, 3, 3, 0, 3]);
    expect([oneRead(db, read), read()]).toEqual([4, 5]);
    expect(() => oneRead(db, () => { read(); throw new Error("stop"); })).toThrow("stop");
    expect([oneRead(db, read), db.isTransaction]).toEqual([7, false]);
  });

  it("refuses work that waits for something, and gives that work nothing remembered", async () => {
    const { db, site } = busy();
    let n = 0;
    const read = () => once(db, site, "test", () => ++n);
    const later: number[] = [];
    expect(() => oneRead(db, async () => { later.push(read()); await Promise.resolve(); later.push(read(), read()); throw new Error("nobody's"); })).toThrow("waits for something");
    expect(db.isTransaction).toBe(false);
    await new Promise((done) => setTimeout(done));
    expect(later).toEqual([1, 2, 3]);
  });

  it("plays no part when a score is settled, and leaves a transaction it is inside alone", () => {
    const { db, site } = busy();
    transaction(db, () => {
      oneRead(db, () => siteRecord(db, site));
      expect(db.isTransaction).toBe(true);
      const { score } = siteScore(db, site);
      markIssue(db, issueList(db, site).all[0]!.id, "false-positive", "It is decoration.", "ada@example.org");
      expect(siteScore(db, site).score).not.toBe(score);
    });
  });
});
