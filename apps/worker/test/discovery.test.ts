import { frontierClaim, frontierDone, frontierReleaseAll, frontierSkip, openDb, startScan, syncPagesFound, upsertSite } from "@a11yblick/db";
import type { Db, SiteRow } from "@a11yblick/db";
import { describe, expect, it } from "vitest";
import { crawl as crawlConfig } from "../../../a11yblick.config.ts";
import { QUERY_VARIANTS, discover, offer, offerLinks } from "../src/crawl.ts";
import type { CrawlRules } from "../src/crawl.ts";
import { ALLOW_ALL } from "../src/robots.ts";

// A long list is offered with counts that are kept, not taken again for every
// address. What is listed, and why, must be what counting every time gives.

const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const rules = (over: Partial<CrawlRules> = {}): CrawlRules => ({ baseUrl: "https://site.test/", scope: {}, pageCap: null, depthCap: null, hashRouting: false, robots: ALLOW_ALL, ...over });
const many = crawlConfig.writtenAtOnce * 2 + 7;

function fresh(pageCap: number | null = null) {
  const db = openDb(":memory:");
  const { id } = upsertSite(db, { name: "Site", baseUrl: "https://site.test/" });
  db.prepare("update sites set page_cap = ? where id = ?").run(pageCap, id);
  const start = (type: "full" | "urls" = "full") => startScan(db, id, { type, trigger: "user", versions: VERSIONS, pagesFound: 0, state: "discovering" });
  return { db, site: db.prepare("select * from sites where id = ?").get(id) as unknown as SiteRow, scanId: start(), start };
}
const list = (db: Db, scanId: number) => db.prepare("select url, depth, source, lastmod, state, reason, lost from frontier where scan_id = ? order by url").all(scanId);
const visiting = (db: Db, scanId: number) => (db.prepare("select count(*) as n from frontier where scan_id = ? and state <> 'skipped'").get(scanId) as { n: number }).n;
const net = (paths: string[]) => ({
  fetch: (async (input: string | URL | Request) => (String(input).endsWith("/sitemap.xml") ? new Response(`<urlset>${paths.map((p) => `<url><loc>https://site.test${p}</loc></url>`).join("")}</urlset>`) : new Response("", { status: 404 }))) as typeof fetch,
  lookup: async () => ["93.184.216.34"],
});

/** Every statement the work runs, and whether a transaction was open. */
function watch(db: Db): { sql: string; inside: boolean }[] {
  const seen: { sql: string; inside: boolean }[] = [];
  const prepare = db.prepare.bind(db);
  db.prepare = ((sql: string) => (seen.push({ sql, inside: db.isTransaction }), prepare(sql))) as typeof db.prepare;
  return seen;
}

describe("offering a long list of addresses", () => {
  // Links of every kind, the page cap reached part way.
  const links = Array.from({ length: many }, (_, i) =>
    [`https://site.test/p${i}`, `https://site.test/p${i - 1}/`, `http://site.test/h${i}`, `https://site.test/Search?p=${i}`, `https://site.test/search?p=${i}`, `https://other.test/${i}`, `https://site.test/f${i}.pdf`, `https://site.test/a_b?p=${i}`, `https://site.test/axb?p=${i}`, `https://site.test/p${i - 9}`][i % 10]!,
  );

  it.each([null, 40, many / 5])("lists what offering them one at a time lists (page cap %s)", (pageCap) => {
    const one = fresh();
    for (const link of links) offer(one.db, one.scanId, link, rules({ pageCap }), { source: "link", depth: 1 });
    const all = fresh();
    offerLinks(all.db, all.scanId, links, rules({ pageCap }), 1);
    expect(list(all.db, all.scanId)).toEqual(list(one.db, one.scanId));
  });

  it("takes upper and lower case as one address with many query strings, and a _ or % in it for itself", () => {
    const { db, scanId } = fresh();
    const some = (path: string, from: number, n: number) => Array.from({ length: n }, (_, i) => `https://site.test/${path}?p=${from + i}`);
    offerLinks(db, scanId, ["https://site.test/search", ...some("Search", 0, QUERY_VARIANTS - 2), ...some("search", 100, 3)], rules(), 1);
    expect(visiting(db, scanId)).toBe(QUERY_VARIANTS);
    offerLinks(db, scanId, [...some("axb", 0, QUERY_VARIANTS), ...some("a_b", 0, 1), ...some("a50x", 0, QUERY_VARIANTS), ...some("a%25", 0, 1)], rules(), 1);
    expect(visiting(db, scanId)).toBe(QUERY_VARIANTS * 3 + 2);
  });

  it("does not count the list again for every address", async () => {
    const { db, site, scanId } = fresh(many);
    const seen = watch(db);
    await discover(db, { id: scanId, type: "full", urls: null }, site, net(Array.from({ length: many }, (_, i) => `/p${i}`)));
    offerLinks(db, scanId, Array.from({ length: many }, (_, i) => `https://site.test/q${i % 50}?p=${i}`), rules(), 1);
    expect(visiting(db, scanId)).toBeGreaterThan(many);
    expect(seen.filter((s) => /count\(\*\)/.test(s.sql)).length).toBeLessThan(25);
  });

  it("keeps others from writing only while it writes, never while it decides", async () => {
    const { db, site, scanId } = fresh();
    const seen = watch(db);
    await discover(db, { id: scanId, type: "full", urls: null }, site, net(Array.from({ length: many }, (_, i) => `/p${i}`)));
    offerLinks(db, scanId, links, rules(), 1);
    const inside = seen.filter((s) => s.inside);
    expect(inside.length).toBeGreaterThan(many);
    expect(inside.filter((s) => !s.sql.startsWith("insert into frontier"))).toEqual([]);
  });

  it("holds the page cap when lanes add links in turn, pages are skipped in between, and a rescan hands links over", () => {
    const { db, scanId, start } = fresh();
    const rescan = start("urls");
    const capped = rules({ pageCap: 30 });
    const page = (n: number) => Array.from({ length: 12 }, (_, i) => `https://site.test/${n}-${i}`);
    offerLinks(db, scanId, page(1), capped, 1);
    offerLinks(db, rescan, page(9), capped, 1); // another scan's list has its own count
    const left = frontierClaim(db, scanId)!;
    const read = frontierClaim(db, scanId)!;
    frontierSkip(db, scanId, left.url, "unchanged since its last scan"); // gives one place back
    frontierDone(db, scanId, read.url);
    offerLinks(db, scanId, page(2), capped, 1);
    offerLinks(db, scanId, page(3), capped, 1);
    expect(visiting(db, scanId)).toBe(30);
    expect(visiting(db, rescan)).toBe(12);
    expect(syncPagesFound(db, scanId)).toBe(30);
    frontierReleaseAll(db, scanId, true);
    offerLinks(db, scanId, page(4), capped, 1);
    expect(visiting(db, scanId)).toBe(30);
  });

  it("a worker stopped part way leaves what was written, and doing it again completes the list", async () => {
    const paths = Array.from({ length: many }, (_, i) => `/p${i}${i % 3 ? "" : "/"}`);
    const whole = fresh(many - 20);
    await discover(whole.db, { id: whole.scanId, type: "full", urls: null }, whole.site, net(paths));

    const { db, site, scanId } = fresh(many - 20);
    const prepare = db.prepare.bind(db);
    let left = crawlConfig.writtenAtOnce + 10;
    db.prepare = ((sql: string) => {
      if (sql.startsWith("insert into frontier") && left-- === 0) throw new Error("stopped");
      return prepare(sql);
    }) as typeof db.prepare;
    await expect(discover(db, { id: scanId, type: "full", urls: null }, site, net(paths))).rejects.toThrow("stopped");
    db.prepare = prepare as typeof db.prepare;
    expect(list(db, scanId)).toHaveLength(crawlConfig.writtenAtOnce);
    await discover(db, { id: scanId, type: "full", urls: null }, site, net(paths));
    expect(list(db, scanId)).toEqual(list(whole.db, whole.scanId));
    expect(db.prepare("select pages_found, note from scans where id = ?").get(scanId)).toEqual(whole.db.prepare("select pages_found, note from scans where id = ?").get(whole.scanId));
  });
});
