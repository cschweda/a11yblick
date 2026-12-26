import { openDb, setPageAside, startScan, upsertSite } from "@a11yblick/db";
import { describe, expect, it } from "vitest";
import { QUERY_VARIANTS, SAME_PAGE, SAME_PAGE_HTTP, SET_ASIDE_REASON, discover, offer, offerLinks, readRobots, refusal, rulesFor, shortNotes } from "../src/crawl.ts";
import type { CrawlRules } from "../src/crawl.ts";
import { ALLOW_ALL, parseRobots } from "../src/robots.ts";

const VERSIONS = { scanCore: "t", alfa: "1", axe: "1", chromium: "1", playwright: "1", ruleMap: "1", trust: "1", formula: "1" } as never;
const rules = (over: Partial<CrawlRules> = {}): CrawlRules => ({ baseUrl: "https://site.test/", scope: {}, pageCap: null, depthCap: null, hashRouting: false, robots: ALLOW_ALL, ...over });

function fresh(site: Parameters<typeof upsertSite>[1] = { name: "Site", baseUrl: "https://site.test/" }) {
  const db = openDb(":memory:");
  const row = upsertSite(db, site);
  const scanId = startScan(db, row.id, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 0, state: "discovering" });
  const state = (url: string) => db.prepare("select state, reason from frontier where scan_id = ? and url = ?").get(scanId, url) as { state: string; reason: string | null } | undefined;
  return { db, site: db.prepare("select * from sites where id = ?").get(row.id) as never, scanId, state };
}

describe("what a crawl visits", () => {
  it("keeps notes to a size, whatever addresses a sitemap names", () => {
    const long = shortNotes([...Array.from({ length: 300 }, (_, i) => `sitemap https://site.test/${i}${"x".repeat(100_000)}: HTTP 404`)]);
    expect(JSON.stringify(long).length).toBeLessThan(60_000);
    expect(long.at(-1)).toMatch(/200 more/);
    expect(shortNotes(["one"])).toEqual(["one"]);
  });

  it("keeps to the site, its scope and robots.txt", () => {
    expect(refusal("https://site.test/a", rules())).toBeNull();
    expect(refusal("https://www.site.test/a", rules())).toBeNull();
    expect(refusal("https://other.test/a", rules())).toBe("outside the site");
    expect(refusal("https://site.test/blog/x", rules({ baseUrl: "https://site.test/docs/" }))).toBe("outside the site");
    expect(refusal("https://site.test/archive/2019/x", rules({ scope: { exclude: ["/archive/*"] } }))).toBe("excluded by the site's scope");
    expect(refusal("https://site.test/a?print=1", rules({ scope: { exclude: ["print="] } }))).toBe("excluded by the site's scope");
    expect(refusal("https://site.test/news/x", rules({ scope: { include: ["/docs/*"] } }))).toBe("not in the site's scope");
    expect(refusal("https://site.test/docs/x", rules({ scope: { include: ["/docs/*"] } }))).toBeNull();
    expect(refusal("https://site.test/admin/x", rules({ robots: parseRobots("User-agent: *\nDisallow: /admin/") }))).toBe("disallowed by robots.txt");
  });

  it("normalizes addresses, so one page is one entry", () => {
    const { db, scanId } = fresh();
    expect(offer(db, scanId, "https://site.test/a?b=2&a=1&utm_source=x#top", rules(), { source: "link", depth: 1 })).toBe(true);
    expect(offer(db, scanId, "https://site.test/a?a=1&b=2", rules(), { source: "link", depth: 1 })).toBe(false);
    expect((db.prepare("select url from frontier").all() as { url: string }[]).map((f) => f.url)).toEqual(["https://site.test/a?a=1&b=2"]);
  });

  it("stops noting links it would skip once the list is full, and still lists what it will visit", () => {
    const { db, scanId, state } = fresh();
    const total = () => (db.prepare("select count(*) as n from frontier").get() as { n: number }).n;
    offerLinks(db, scanId, Array.from({ length: 50 }, (_, i) => `https://other.test/${i}`), rules(), 1, 20);
    expect(total()).toBe(20);
    // Links already on the list do not use up room.
    offerLinks(db, scanId, ["https://other.test/1", "https://other.test/2", "https://other.test/99"], rules(), 1, 21);
    expect(state("https://other.test/99")).toEqual({ state: "skipped", reason: "outside the site" });
    offerLinks(db, scanId, ["https://other.test/100", "https://site.test/a", "https://site.test/a/"], rules(), 1, 20);
    expect(state("https://other.test/100")).toBeUndefined();
    expect(state("https://site.test/a")?.state).toBe("pending");
    expect(state("https://site.test/a/")?.reason).toBe(`${SAME_PAGE} https://site.test/a`);
  });

  it("a page an admin set aside is not visited, whoever names it, until it is put back", () => {
    const { db, scanId, state, site } = fresh();
    const siteId = (site as { id: number }).id;
    db.prepare("insert into pages (site_id, url, first_seen, last_seen, latest_status) values (?, 'https://site.test/calendar', '2026-01-01', '2026-01-01', 'failed')").run(siteId);
    const pageId = (db.prepare("select id from pages where url = 'https://site.test/calendar'").get() as { id: number }).id;
    setPageAside(db, pageId, true, "Times out on every scan.", "ada@example.org");
    expect(offer(db, scanId, "https://site.test/calendar", rules(), { source: "sitemap" })).toBe(false);
    expect(state("https://site.test/calendar")).toEqual({ state: "skipped", reason: SET_ASIDE_REASON });
    const again = startScan(db, siteId, { type: "urls", trigger: "user", versions: VERSIONS, pagesFound: 0, state: "discovering" });
    expect(offer(db, again, "https://site.test/calendar", rules(), { source: "list" })).toBe(false);
    setPageAside(db, pageId, false, "", "ada@example.org");
    const later = startScan(db, siteId, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 0, state: "discovering" });
    expect(offer(db, later, "https://site.test/calendar", rules(), { source: "sitemap" })).toBe(true);
  });

  it("the http address of a page on an https site is that page", () => {
    const { db, scanId, state, site } = fresh();
    const siteId = (site as { id: number }).id;
    db.prepare("insert into pages (site_id, url, first_seen, last_seen, latest_status) values (?, 'http://site.test/', '2026-01-01', '2026-01-01', 'scanned')").run(siteId);
    // Named first, it still leads to the https page, which is the one visited.
    expect(offer(db, scanId, "http://site.test/", rules(), { source: "known", depth: 1 })).toBe(true);
    expect(state("https://site.test/")?.state).toBe("pending");
    expect(state("http://site.test/")).toEqual({ state: "skipped", reason: `${SAME_PAGE_HTTP} https://site.test/` });
    // The address named is the one visited, whichever way its slash goes.
    offer(db, scanId, "https://site.test/about", rules(), { source: "sitemap" });
    expect(offer(db, scanId, "http://site.test/about/", rules(), { source: "link", depth: 1 })).toBe(false);
    expect(state("http://site.test/about/")?.reason).toBe(`${SAME_PAGE_HTTP} https://site.test/about`);
  });

  it("http addresses that are not a page on record are not noted once the list is full", () => {
    const { db, scanId, state } = fresh();
    expect(offer(db, scanId, "http://site.test/a", rules(), { source: "link", depth: 1 }, false)).toBe(true);
    expect(state("https://site.test/a")?.state).toBe("pending");
    expect(state("http://site.test/a")).toBeUndefined();
  });

  it("leaves http addresses alone on an http site, on another port, and where a person named the address", () => {
    const { db, scanId, state } = fresh();
    offer(db, scanId, "http://site.test/a", rules({ baseUrl: "http://site.test/" }), { source: "link", depth: 1 });
    expect(state("http://site.test/a")?.state).toBe("pending");
    offer(db, scanId, "http://site.test:8080/b", rules(), { source: "link", depth: 1 });
    expect(state("http://site.test:8080/b")?.state).toBe("pending");
    offer(db, scanId, "http://site.test/c", rules(), { source: "list" });
    expect(state("http://site.test/c")?.state).toBe("pending");
  });

  it("an address with a trailing slash and the same address without one are one page", () => {
    const { db, scanId, state, site } = fresh();
    expect(offer(db, scanId, "https://site.test/about", rules(), { source: "sitemap" })).toBe(true);
    expect(offer(db, scanId, "https://site.test/about/", rules(), { source: "link", depth: 1 })).toBe(false);
    // The second spelling is on record as set aside, with the address it duplicates.
    expect(state("https://site.test/about/")).toEqual({ state: "skipped", reason: `${SAME_PAGE} https://site.test/about` });
    // A file name has no second spelling, and neither has the root.
    expect(offer(db, scanId, "https://site.test/report.html", rules(), { source: "sitemap" })).toBe(true);
    expect(state("https://site.test/report.html/")).toBeUndefined();

    // A page already read under one spelling keeps it, whichever is offered first.
    const siteId = (site as { id: number }).id;
    db.prepare("insert into pages (site_id, url, first_seen, last_seen, latest_status, latest_scanned_result_id) values (?, 'https://site.test/news/', 'x', 'x', 'scanned', 1)").run(siteId);
    expect(offer(db, scanId, "https://site.test/news", rules(), { source: "sitemap" })).toBe(true);
    expect(state("https://site.test/news/")).toMatchObject({ state: "pending" });
    expect(state("https://site.test/news")).toBeUndefined();
  });

  it("a crawl budget stops one address from multiplying through its query string", () => {
    const { db, scanId, state } = fresh();
    for (let i = 1; i <= QUERY_VARIANTS + 5; i++) offer(db, scanId, `https://site.test/search?page=${i}`, rules({ depthCap: 100 }), { source: "link", depth: 1 });
    const visiting = (db.prepare("select count(*) as n from frontier where state = 'pending'").get() as { n: number }).n;
    expect(visiting).toBe(QUERY_VARIANTS);
    expect(state(`https://site.test/search?page=${QUERY_VARIANTS + 1}`)).toEqual({ state: "skipped", reason: "crawl budget: too many variants of one address" });
    // Another address is not affected, nor one whose name merely starts the same.
    expect(offer(db, scanId, "https://site.test/search-help?x=1", rules(), { source: "link", depth: 1 })).toBe(true);
    // What a sitemap or a person names is taken at their word.
    expect(offer(db, scanId, "https://site.test/search?page=999", rules(), { source: "sitemap" })).toBe(true);
  });

  it("holds links to the depth cap and everything to the page cap, and skips files that are not pages", () => {
    const { db, scanId, state } = fresh();
    const capped = rules({ depthCap: 2, pageCap: 3 });
    expect(offer(db, scanId, "https://site.test/deep", capped, { source: "link", depth: 3 })).toBe(false);
    expect(state("https://site.test/deep")!.reason).toBe("beyond the depth cap");
    expect(offer(db, scanId, "https://site.test/report.PDF", capped, { source: "link", depth: 1 })).toBe(false);
    expect(state("https://site.test/report.PDF")!.reason).toBe("not a page");
    for (const p of ["a", "b", "c"]) expect(offer(db, scanId, `https://site.test/${p}`, capped, { source: "link", depth: 1 })).toBe(true);
    expect(offer(db, scanId, "https://site.test/d", capped, { source: "sitemap" })).toBe(false);
    expect(state("https://site.test/d")!.reason).toBe("beyond the page cap");
  });

  it("keeps hash routes apart only for a site that uses them", () => {
    const { db, scanId } = fresh();
    expect(offer(db, scanId, "https://site.test/#/about", rules({ hashRouting: true }), { source: "link", depth: 1 })).toBe(true);
    expect(offer(db, scanId, "https://site.test/#/contact", rules({ hashRouting: true }), { source: "link", depth: 1 })).toBe(true);
    expect(offer(db, scanId, "https://site.test/#section", rules({ hashRouting: true }), { source: "link", depth: 1 })).toBe(true); // the page itself, once
    expect(offer(db, scanId, "https://site.test/#other", rules(), { source: "link", depth: 1 })).toBe(false);
  });
});

describe("robots.txt and discovery", () => {
  const serve = (files: Record<string, { status?: number; body?: string }>) =>
    (async (input: string | URL | Request) => {
      const file = files[new URL(String(input)).pathname];
      return new Response(file?.body ?? "", { status: file?.status ?? (file ? 200 : 404) });
    }) as typeof fetch;
  const net = (files: Record<string, { status?: number; body?: string }>) => ({ fetch: serve(files), lookup: async () => ["93.184.216.34"] });
  const urlset = (paths: string[]) => `<urlset>${paths.map((p) => `<url><loc>https://site.test${p}</loc></url>`).join("")}</urlset>`;

  it("a site without robots.txt allows everything; one that cannot be read allows nothing", async () => {
    const site = { base_url: "https://site.test/", robots_override: 0, robots_reason: null };
    const notes: string[] = [];
    expect((await readRobots(site, net({}), notes)).allowed("https://site.test/x")).toBe(true);
    expect(notes).toEqual([]);
    expect((await readRobots(site, { ...net({ "/robots.txt": { status: 503 } }), robotsWaitsMs: [] }, notes)).allowed("https://site.test/x")).toBe(false);
    expect(notes[0]).toMatch(/robots.txt could not be read \(HTTP 503\)/);
  });

  // December 26, 2026: one connection was cut before any answer, and the whole
  // night's scan of that site visited nothing (see proxy-transport.test.ts).
  describe("a robots.txt that does not answer is asked for again", () => {
    const site = { base_url: "https://site.test/", robots_override: 0, robots_reason: null };
    const dropped = () => Object.assign(new Error("socket hang up"), { code: "ECONNRESET" });
    /** Answers in turn; the last one stands for every request after it. */
    const turns = (...answers: (() => Response)[]) => {
      const seen = { asked: 0 };
      const fetch = (async () => answers[Math.min(seen.asked++, answers.length - 1)]!()) as unknown as typeof globalThis.fetch;
      return { seen, net: { fetch, lookup: async () => ["93.184.216.34"], robotsWaitsMs: [1, 1, 1] } };
    };
    const fail = () => { throw dropped(); };
    const file = () => new Response("User-agent: *\nDisallow: /private/\n");

    it("and followed once it is read, with nothing to note", async () => {
      for (const first of [fail, () => new Response("", { status: 503 })]) {
        const { seen, net: options } = turns(first, first, file);
        const notes: string[] = [];
        const robots = await readRobots(site, options, notes);
        expect([robots.allowed("https://site.test/x"), robots.allowed("https://site.test/private/x")]).toEqual([true, false]);
        expect(seen.asked).toBe(3);
        expect(notes).toEqual([]);
      }
    });

    it("a set number of times: then nothing is crawled, and the note says how often it was asked", async () => {
      const { seen, net: options } = turns(fail);
      const notes: string[] = [];
      expect((await readRobots(site, options, notes)).allowed("https://site.test/x")).toBe(false);
      expect(seen.asked).toBe(4);
      expect(notes).toEqual([expect.stringMatching(/^robots\.txt could not be read \(socket hang up; asked 4 times\); nothing is crawled/)]);
    });

    it("but not when the server has answered that there is none, or the address may not be reached", async () => {
      const none = turns(() => new Response("", { status: 404 }));
      expect((await readRobots(site, none.net, [])).allowed("https://site.test/x")).toBe(true);
      expect(none.seen.asked).toBe(1);
      const inside = turns(file);
      let looked = 0;
      expect((await readRobots(site, { ...inside.net, lookup: async () => (looked++, ["10.0.0.1"]) }, [])).allowed("https://site.test/x")).toBe(false);
      expect(looked).toBe(1);
    });

    it("and the wait ends when the scan is stopped or its time is up", async () => {
      const long = turns(fail);
      await readRobots(site, { ...long.net, robotsWaitsMs: [60_000], signal: AbortSignal.timeout(20) }, []);
      expect(long.seen.asked).toBe(1);
      const stopped = turns(fail);
      const began = Date.now();
      await readRobots(site, { ...stopped.net, robotsWaitsMs: [60_000], stop: () => Date.now() - began > 200 }, []);
      expect(stopped.seen.asked).toBe(1);
    });
  });

  it("an admin can override robots.txt for a site, with a reason that is recorded", async () => {
    const { db, site, scanId, state } = fresh();
    const files = { "/robots.txt": { body: "User-agent: *\nDisallow: /\n" }, "/sitemap.xml": { body: urlset(["/a"]) } };
    await discover(db, { id: scanId, type: "full", urls: null }, site, net(files));
    expect(state("https://site.test/a")).toEqual({ state: "skipped", reason: "disallowed by robots.txt" });

    expect(() => upsertSite(db, { name: "Site", baseUrl: "https://site.test/", robotsOverride: { reason: " " } })).toThrow(/needs a reason/);
    upsertSite(db, { name: "Site", baseUrl: "https://site.test/", robotsOverride: { reason: "Our own site; the rule is there for search engines." } });
    const again = startScan(db, 1, { type: "full", trigger: "user", versions: VERSIONS, pagesFound: 0, state: "discovering" });
    const { notes } = await discover(db, { id: again, type: "full", urls: null }, db.prepare("select * from sites where id = 1").get() as never, net(files));
    expect(db.prepare("select state from frontier where scan_id = ? and url = ?").get(again, "https://site.test/a")).toEqual({ state: "pending" });
    expect(notes).toContain("robots.txt is overridden for this site: Our own site; the rule is there for search engines.");
  });

  it("uses the sitemaps robots.txt names when the site sets none, and says what it left out", async () => {
    const { db, site, scanId } = fresh();
    const { notes } = await discover(db, { id: scanId, type: "full", urls: null }, site, net({ "/robots.txt": { body: "Sitemap: https://site.test/maps/all.xml\nUser-agent: *\nDisallow: /private/\n" }, "/maps/all.xml": { body: urlset(["/a", "/private/b", "/c"]) } }));
    const rows = db.prepare("select url, state, source from frontier where scan_id = ? order by url").all(scanId) as { url: string; state: string; source: string }[];
    expect(rows).toEqual([
      { url: "https://site.test/", state: "pending", source: "base" },
      { url: "https://site.test/a", state: "pending", source: "sitemap" },
      { url: "https://site.test/c", state: "pending", source: "sitemap" },
      { url: "https://site.test/private/b", state: "skipped", source: "sitemap" },
    ]);
    expect(notes).toContain("1 address skipped: disallowed by robots.txt");
    expect(db.prepare("select pages_found from scans where id = ?").get(scanId)).toEqual({ pages_found: 3 });
    expect(rulesFor(site, ALLOW_ALL).baseUrl).toBe("https://site.test/");
  });

  it("a site in a folder reads its own sitemap there, and its home page is one page with or without the slash", async () => {
    const { db, site, scanId, state } = fresh({ name: "Pools", baseUrl: "https://site.test/pools/" });
    const files = { "/robots.txt": { body: "Sitemap: https://site.test/sitemap.xml\n" }, "/sitemap.xml": { body: urlset(["/", "/about/"]) }, "/pools/sitemap.xml": { body: urlset(["/pools", "/pools/hours", "/pools/hours/"]) } };
    await discover(db, { id: scanId, type: "full", urls: null }, site, net(files));
    const visited = () => (db.prepare("select url from frontier where scan_id = ? and state = 'pending' order by url").all(scanId) as { url: string }[]).map((row) => row.url);
    expect(visited()).toEqual(["https://site.test/pools", "https://site.test/pools/hours"]);
    expect(state("https://site.test/pools/")?.reason).toBe(`${SAME_PAGE} https://site.test/pools`);
    offerLinks(db, scanId, ["https://site.test/pools/", "https://site.test/pools/hours/", "https://site.test/about/", "https://site.test/pools-old/"], rulesFor(site, ALLOW_ALL), 1);
    expect(visited()).toHaveLength(2);

    // Without one there, nothing is said about it: it was only a guess.
    const none = fresh({ name: "Pools", baseUrl: "https://site.test/pools/" });
    const { notes } = await discover(none.db, { id: none.scanId, type: "full", urls: null }, none.site, net({ "/robots.txt": files["/robots.txt"], "/sitemap.xml": { body: urlset(["/pools/a"]) } }));
    expect(none.state("https://site.test/pools/a")?.state).toBe("pending");
    expect(notes.join(" ")).not.toContain("pools/sitemap.xml");
  });

  it("reads only a few sitemaps named by robots.txt, and none on another host", async () => {
    const { db, site, scanId } = fresh();
    const asked: string[] = [];
    const files: Record<string, { status?: number; body?: string }> = { "/robots.txt": { body: ["https://elsewhere.test/evil.xml", ...Array.from({ length: 8 }, (_, i) => `https://site.test/map-${i}.xml`)].map((a) => `Sitemap: ${a}`).join("\n") } };
    for (let i = 0; i < 8; i++) files[`/map-${i}.xml`] = { body: urlset([`/page-${i}`]) };
    const inner = net(files);
    const counting = { ...inner, fetch: (async (input: string | URL | Request, init?: RequestInit) => (asked.push(String(input)), inner.fetch(input, init))) as typeof fetch };
    const { notes } = await discover(db, { id: scanId, type: "full", urls: null }, site, counting);
    expect(asked.filter((a) => a.includes("elsewhere.test"))).toEqual([]);
    expect(asked.filter((a) => /map-\d/.test(a))).toHaveLength(5);
    expect(notes).toContain("robots.txt names 1 sitemap on another host; not read");
    expect(notes).toContain("robots.txt names 8 sitemaps; the first 5 are read");
    expect((db.prepare("select count(*) as n from frontier where scan_id = ? and source = 'sitemap'").get(scanId) as { n: number }).n).toBe(5);
  });

  it("stops reading sitemaps when the scan is cancelled", async () => {
    const { db, site, scanId } = fresh();
    const files: Record<string, { status?: number; body?: string }> = { "/robots.txt": { body: "Sitemap: https://site.test/a.xml\nSitemap: https://site.test/b.xml\n" }, "/a.xml": { body: urlset(["/a"]) }, "/b.xml": { body: urlset(["/b"]) } };
    const inner = net(files);
    let read = 0;
    const counting = { ...inner, fetch: (async (input: string | URL | Request, init?: RequestInit) => (/\.xml$/.test(String(input)) && read++, inner.fetch(input, init))) as typeof fetch };
    await discover(db, { id: scanId, type: "full", urls: null }, site, { ...counting, stop: () => read >= 1 });
    expect((db.prepare("select url from frontier where scan_id = ? and source = 'sitemap'").all(scanId) as { url: string }[]).map((f) => f.url)).toEqual(["https://site.test/a"]);
  });

  it("a URL-list scan visits the listed pages and nothing else", async () => {
    const { db, site } = fresh();
    const scanId = startScan(db, 1, { type: "urls", trigger: "user", versions: VERSIONS, pagesFound: 0, state: "discovering", urls: ["https://site.test/a", "https://elsewhere.test/b", "https://site.test/a#x"] });
    await discover(db, { id: scanId, type: "urls", urls: JSON.stringify(["https://site.test/a", "https://elsewhere.test/b", "https://site.test/a#x"]) }, site, net({ "/sitemap.xml": { body: urlset(["/zzz"]) } }));
    expect(db.prepare("select url, state, reason from frontier where scan_id = ? order by url").all(scanId)).toEqual([
      { url: "https://elsewhere.test/b", state: "skipped", reason: "outside the site" },
      { url: "https://site.test/a", state: "pending", reason: null },
    ]);
  });
});
