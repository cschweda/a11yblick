import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FORMULA_VERSION, loadRuleMap } from "@a11yblick/scan-core";
import { describe, expect, it, vi } from "vitest";
import { answerQuestion, criteriaNames, criteriaTable, crossFigures, createSite, engineDetail, engineFigures, finishScan, imagePages, instanceCounts, issueDetail, issueGroups, issueList, markIssue, openDb, pageList, pointsGained, QUESTIONS, readSite, reviewList, setPageAside, setVerdict, siteEvidence, siteOverview, siteReadings, siteRecord, siteScore, startScan, storePage } from "../src/index.ts";
import type { Db } from "../src/index.ts";
import { SiteRead } from "../src/site-read.ts";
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
  const url = (n: number) => `https://one.test/${n}`;
  const store = (scan: number, n: number, status = "scanned") => {
    const read = status === "scanned";
    // Page n fails some checks, asks about others, and passes the rest.
    const failed = CRITERIA.filter((_, i) => (n + i) % 4 === 0);
    const asked = CRITERIA.filter((_, i) => (n * 3 + i) % 5 === 0);
    const finding = (c: string, outcome: string, label: string) => ({ message: "Said", check: `check-${c}`, title: "A check", criteria: [c], scored: true, kind: n % 2 ? "likely content" : null, rules: [], foundBy: ["axe"], fingerprint: `${outcome}-${c}-${n % 3}`, nodePath: `/p[${n}]`, snippet: "<p>", outcome, label });
    const criteria = CRITERIA.map((criterion) => ({ criterion, outcome: failed.includes(criterion) ? "failed" : asked.includes(criterion) && n % 2 ? "needsReview" : "passed" }));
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
  return { db, site, url, store, start, scan };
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
  // And a scan under way, which moves nothing.
  const running = start();
  for (const n of [1, 6, 14]) store(running, n);
  store(running, 4, "failed");
  return all;
}

/** Every read a screen makes of a site, each by itself or all from one reading. */
const READS: Record<string, (db: Db, site: number, read?: never) => unknown> = {
  score: siteScore,
  overview: (db, site, read) => siteOverview(db, site, NOW, read),
  gains: pointsGained,
  criteria: criteriaTable,
  images: imagePages,
  third: crossFigures,
  readings: siteReadings,
  issues: (db, site, read) => issueList(db, site, { state: "all", scored: "all" }, read),
  groups: (db, site, read) => issueGroups(db, site, {}, read),
  pages: (db, site, read) => pageList(db, site, {}, read),
  byAddress: (db, site, read) => pageList(db, site, { sort: "url" }, read),
  covered: (db, site, read) => pageList(db, site, { status: "covered" }, read),
  failedByAlfa: (db, site, read) => engineDetail(db, site, { engine: "alfa", outcome: "failed" }, read),
  waiting: (db, site, read) => engineDetail(db, site, { engine: "score", outcome: "cantTell" }, read),
  record: (db, site, read) => siteRecord(db, site, NOW, read),
  evidence: siteEvidence,
  ...Object.fromEntries(QUESTIONS.map(({ id }) => [`question ${id}`, (db: Db, site: number, read?: never) => answerQuestion(db, site, id, NOW, read)])),
};

describe("a site read once for a whole screen", () => {
  it("gives what each read gives by itself, in any order", () => {
    const { db, site } = busy();
    const alone = Object.fromEntries(Object.entries(READS).map(([name, read]) => [name, read(db, site)]));
    for (const names of [Object.keys(READS), Object.keys(READS).reverse()]) {
      const together = readSite(db, site, (read) => Object.fromEntries(names.map((name) => [name, READS[name]!(db, site, read as never)])));
      for (const name of names) expect(together[name], name).toEqual(alone[name]);
    }
  });

  it("takes each page's status and result as one lookup for each of them does", () => {
    const { db, site } = busy();
    const last = (what: string, from: string) => `(select x.${what} from ${from} x join scans s on s.id = x.scan_id where x.page_id = p.id and s.state = 'completed' order by x.scan_id desc limit 1)`;
    const one = db
      .prepare(`select p.url, ${last("status", "page_attempts")} as status, ${last("reason", "page_attempts")} as reason, ${last("http_status", "page_attempts")} as httpStatus, ${last("created_at", "page_attempts")} as triedAt, ${last("created_at", "page_results")} as scannedAt, ${last("id", "page_results")} as resultId, ${last("pop_up", "page_results")} as popUp from pages p where p.site_id = ? order by p.url`)
      .all(site)
      .map((row) => ({ ...row }));
    expect(latestPages(db, site).map(({ url, status, reason, httpStatus, triedAt, scannedAt, resultId, popUp }) => ({ url, status, reason, httpStatus, triedAt, scannedAt, resultId, popUp }))).toEqual(one);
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
              "alone": 2,
              "pairsAlone": 1,
            },
          ],
          [
            13,
            {
              "alone": 2,
              "pairsAlone": 1,
            },
          ],
          [
            8,
            {
              "alone": 2,
              "pairsAlone": 1,
            },
          ],
          [
            14,
            {
              "alone": 2,
              "pairsAlone": 1,
            },
          ],
          [
            4,
            {
              "alone": 2,
              "pairsAlone": 1,
            },
          ],
          [
            9,
            {
              "alone": 2,
              "pairsAlone": 1,
            },
          ],
          [
            15,
            {
              "alone": 1.5,
              "pairsAlone": 0,
            },
          ],
          [
            5,
            {
              "alone": 2,
              "pairsAlone": 1,
            },
          ],
          [
            10,
            {
              "alone": 2,
              "pairsAlone": 1,
            },
          ],
          [
            2,
            {
              "alone": 4,
              "pairsAlone": 2,
            },
          ],
          [
            7,
            {
              "alone": 1.5,
              "pairsAlone": 0,
            },
          ],
        ],
        "held": null,
        "levels": {
          "A": {
            "failed": 9,
            "needsReview": 5,
            "passed": 20,
          },
          "AA": {
            "failed": 4,
            "needsReview": 2,
            "passed": 17,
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
        "score": 74,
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

  it("reads the pages of a site once, and each engine's answers once", () => {
    const { db, site } = busy();
    const prepare = vi.spyOn(db, "prepare");
    const times = (work: () => unknown) => {
      prepare.mockClear();
      work();
      const asked = prepare.mock.calls.map(([sql]) => sql);
      return [asked.filter((sql) => /\br\.pairs\b/.test(sql)).length, asked.filter((sql) => /\bcomparison\b/.test(sql)).length];
    };
    expect(times(() => siteRecord(db, site))).toEqual([1, 1]);
    expect(times(() => siteOverview(db, site))).toEqual([1, 1]);
    expect(times(() => siteEvidence(db, site))).toEqual([1, 1]);
    expect(times(() => issueDetail(db, issueList(db, site).all[0]!.id))[1]).toBe(0);
    const id = issueList(db, site).all[0]!.id;
    expect(times(() => issueDetail(db, id))).toEqual([1, 0]);
    // The evidence page: its figures and the answer to every question.
    expect(times(() => readSite(db, site, (read) => [siteEvidence(db, site, read), ...QUESTIONS.map((q) => answerQuestion(db, site, q.id, NOW, read)), crossFigures(db, site, read)]))).toEqual([1, 1]);
    prepare.mockRestore();
  });

  it("shows an issue as the list has it, whatever its state, and no issue that is not there", () => {
    const { db, site } = busy();
    const { all } = issueList(db, site, { state: "all", scored: "all" });
    expect(new Set(all.map((i) => i.state)).size).toBeGreaterThan(2);
    for (const issue of all) expect(issueDetail(db, issue.id)).toMatchObject(issue);
    expect(issueDetail(db, 999_999)).toBeNull();
  });

  it("is nothing for a site without pages, and for no site", () => {
    const { db } = busy();
    const empty = createSite(db, { name: "Empty", baseUrl: "https://empty.test/" }).id;
    expect(siteRecord(db, empty)).toMatchObject({ score: { score: null, why: "nothing scanned yet" }, pages: [], findings: [] });
    expect(siteEvidence(db, empty)).toMatchObject({ score: { score: null }, scansCompleted: 0 });
    expect([siteRecord(db, 999), siteEvidence(db, 999)]).toEqual([null, null]);
  });

  it("names the criteria as the table does", () => {
    const { db, site } = rig();
    expect(criteriaNames()).toEqual(criteriaTable(db, site).map(({ id, title }) => ({ id, title })));
  });
});

describe("while the scanner writes", () => {
  it("every figure is of the moment the reading began, and the next call sees what changed", () => {
    const dir = mkdtempSync(join(tmpdir(), "a11yblick-"));
    try {
      const { db, site } = busy(join(dir, "a.db"));
      const scanner = openDb(join(dir, "a.db"));
      const before = siteRecord(db, site, NOW)!;
      const during = readSite(db, site, (read) => {
        expect(read.pages.length).toBe(16);
        const id = startScan(scanner, site, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 0, state: "scanning" });
        finishScan(scanner, id, "completed");
        scanner.exec("update issues set state = 'false-positive' where scored = 1; update review_items set verdict = 'pass'");
        return siteRecord(db, site, NOW, read);
      });
      expect(during).toEqual(before);
      expect(db.isTransaction).toBe(false);
      expect(siteRecord(db, site, NOW)!.score.failed).toBeLessThan(before.score.failed);
      expect(siteRecord(db, site, NOW)!.scansTotal).toBe(before.scansTotal + 1);
      scanner.close();
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("is let go when a read fails, and leaves a transaction it is inside alone", () => {
    const { db, site } = busy();
    expect(() => readSite(db, site, () => { throw new Error("stop"); })).toThrow("stop");
    expect(db.isTransaction).toBe(false);
    db.exec("begin");
    siteRecord(db, site);
    instanceCounts(db, null);
    expect(db.isTransaction).toBe(true);
    db.exec("rollback");
  });
});

describe("a reading that may be out of date", () => {
  const PARTS = ["pages", "counts", "score", "gains", "left", "rows", "comparisons", "figures", "asked"] as const;
  const every = (read: SiteRead) => [...PARTS.map((part) => () => read[part]), () => read.ofResults("comparison")];

  it("throws in every part once its call is over, also when that call failed", () => {
    const { db, site } = busy();
    let kept!: SiteRead;
    readSite(db, site, (read) => { for (const part of every((kept = read))) part(); });
    for (const part of every(kept)) expect(part).toThrow("is over");
    expect(() => siteRecord(db, site, NOW, kept)).toThrow("is over");
    expect(() => readSite(db, site, (read) => { kept = read; throw new Error("stop"); })).toThrow("stop");
    for (const part of every(kept)) expect(part).toThrow("is over");
  });

  it("refuses work that waits for something, and what that work reads later throws", async () => {
    const { db, site } = busy();
    let later: unknown;
    const work = async (read: SiteRead) => {
      void read.pages;
      await Promise.resolve();
      try { void read.pages; } catch (error) { later = error; throw error; }
    };
    expect(() => readSite(db, site, work)).toThrow("waits for something");
    expect(db.isTransaction).toBe(false);
    await new Promise((done) => setTimeout(done));
    expect(String(later)).toContain("is over");
  });

  it("throws in every part once the same connection has written, and not after a write that changed nothing", () => {
    const { db, site } = busy();
    const read = new SiteRead(db, site);
    for (const part of every(read)) part();
    db.exec("update issues set state = 'open' where id = -1");
    for (const part of every(read)) expect(part).not.toThrow();
    db.exec("update issues set state = 'false-positive' where scored = 1");
    for (const part of every(read)) expect(part).toThrow("was written to");
    expect(() => siteScore(db, site, read)).toThrow("was written to");
    expect(new SiteRead(db, site).score).toEqual(siteScore(db, site));
  });
});
