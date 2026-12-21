import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSite, deleteSite, openDb, pageList, pruneSite, purgeDeletedSites, RETENTION, scanDetail, scanList, scoreHistory, siteScore } from "@a11yblick/db";
import type { Db } from "@a11yblick/db";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scanSite } from "../src/scan-site.ts";
import { testSite } from "./site.ts";
import type { TestSite } from "./site.ts";

// Retention (design §9, §16 Phase 4): twenty scans of one site, and the
// database stops growing once the oldest scans' page records are dropped.

let browser: Browser;
let site: TestSite;
let db: Db;
let dir: string;
let file: string;
const count = (sql: string, ...args: number[]) => (db.prepare(sql).get(...args) as { n: number }).n;
const pages = () => (db.prepare("pragma page_count").get() as { page_count: number }).page_count;

beforeAll(async () => {
  browser = await chromium.launch();
  site = await testSite({ "/": { templateDefect: true }, "/about/": { templateDefect: true }, "/contact/": { templateDefect: true, unlabeledField: true }, "/news/": { paragraphs: 3 } });
  dir = mkdtempSync(join(tmpdir(), "a11yblick-retention-"));
  file = join(dir, "test.db");
  db = openDb(file);
}, 60_000);
afterAll(async () => {
  db.close();
  await site.close();
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("retention", () => {
  const sizes: number[] = [];
  const scores: (number | null)[] = [];
  let siteId = 0;

  it("keeps the database flat across twenty scans", async () => {
    for (let i = 0; i < 20; i++) {
      const result = await scanSite(db, browser, { baseUrl: `${site.origin}/`, sitemap: site.url("/sitemap.xml"), allowPrivateHosts: true });
      siteId = result.siteId;
      scores.push(siteScore(db, siteId).score);
      sizes.push(pages());
    }
    const perScan = count("select count(*) as n from page_results where scan_id = (select max(id) from scans)");
    expect(perScan).toBeGreaterThan(2);
    // Page results: the newest ten scans' worth, and nothing older.
    expect(count("select count(*) as n from page_results")).toBe(perScan * RETENTION.keepScans);
    expect(count("select count(distinct scan_id) as n from page_results")).toBe(RETENTION.keepScans);
    expect(count("select count(distinct scan_id) as n from page_attempts")).toBe(RETENTION.keepScans);
    // The file grew while the first ten scans filled it. After that only the
    // scan ledger grows (design §9.1: it is kept for years, on purpose), and
    // by no more than its own entries account for.
    const later = db.prepare("select id from scans order by id limit 1 offset ?").get(RETENTION.keepScans + 1) as { id: number };
    const ledgerBytes = count("select coalesce(sum(length(entry) + length(coalesce(url, '')) * 2 + 300), 0) as n from scan_ledger where scan_id > ?", later.id);
    const pageSize = count("select page_size as n from pragma_page_size");
    const grew = sizes[19]! - sizes[RETENTION.keepScans + 1]!;
    expect(grew).toBeGreaterThan(0);
    expect(grew).toBeLessThanOrEqual(Math.ceil((ledgerBytes / pageSize) * 1.5) + 4);
    expect(count("select count(*) as n from scan_ledger where kind = 'page'")).toBe(perScan * 20);
    expect(sizes[RETENTION.keepScans + 1]!).toBeGreaterThan(sizes[0]!);
    expect(statSync(file).size).toBeGreaterThan(0);
  }, 300_000);

  it("never changes the score, and keeps every scan and every point of the trend", () => {
    expect(new Set(scores).size).toBe(1);
    expect(scanList(db, siteId).total).toBe(20);
    expect(scoreHistory(db, siteId).filter((p) => p.cause === "scan").length).toBe(20);
    const rows = scanList(db, siteId, { limit: 50 }).rows;
    expect(rows.filter((r) => r.pruned).length).toBe(20 - RETENTION.keepScans);
    const oldest = rows.at(-1)!;
    expect(oldest.pruned).toBe(true);
    expect(oldest.pagesDone).toBeGreaterThan(0);
    expect(oldest.score).toBe(scores[0]);
    expect(scanDetail(db, oldest.id)!.total).toBe(0);
    expect(scanDetail(db, rows[0]!.id)!.total).toBeGreaterThan(0);
  });

  it("keeps a page's newest result however old it is: the score is made of those", () => {
    // Keep only the newest scan's detail, then take that scan's record of one page away, as an incremental scan that skipped the page would leave it.
    const before = siteScore(db, siteId);
    const newest = count("select max(id) as n from scans");
    const page = (db.prepare("select page_id from page_results where scan_id = ? order by page_id limit 1").get(newest) as { page_id: number }).page_id;
    db.prepare("delete from page_results where scan_id = ? and page_id = ?").run(newest, page);
    db.prepare("delete from page_attempts where scan_id = ? and page_id = ?").run(newest, page);
    const kept = count("select max(scan_id) as n from page_results where page_id = ?", page);
    expect(kept).toBeLessThan(newest);
    pruneSite(db, siteId, 1);
    expect(count("select count(*) as n from page_results where page_id = ?", page)).toBe(1);
    expect(count("select scan_id as n from page_results where page_id = ?", page)).toBe(kept);
    expect(siteScore(db, siteId)).toEqual(before);
    expect(pageList(db, siteId).rows.every((p) => p.status === "scanned")).toBe(true);
  });
});

describe("site ids", () => {
  it("are never given to another site, even after the newest site is deleted", () => {
    const first = createSite(db, { name: "One", baseUrl: "https://one.example.org/" });
    deleteSite(db, first.id);
    purgeDeletedSites(db, new Date(Date.now() + 3_600_000));
    expect(db.prepare("select 1 from sites where id = ?").get(first.id)).toBeUndefined();
    const second = createSite(db, { name: "Two", baseUrl: "https://two.example.org/" });
    expect(second.id).toBeGreaterThan(first.id);
  });
});
