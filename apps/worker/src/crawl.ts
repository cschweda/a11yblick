// The caps below are set in a11yblick.config.ts (`crawl`).
import { crawl as crawlConfig } from "../../../a11yblick.config.ts";
import { frontierAdd, frontierCounts, syncPagesFound, transaction } from "@a11yblick/db";
import type { Db, FrontierSource, SiteRow } from "@a11yblick/db";
import { inScope, normalizeUrl, readSiteFile, readSitemap, slashTwin } from "@a11yblick/scan-core";
import type { ReadSitemapOptions } from "@a11yblick/scan-core";
import { ALLOW_ALL, matches, parseRobots } from "./robots.ts";
import type { Robots } from "./robots.ts";

// Discovery (design §6.1): which addresses a scan visits. Seeds are the
// site's sitemaps and its base page; links found on scanned pages are
// followed as a fallback for a missing or stale sitemap. Everything goes
// through the same gate: in scope, allowed by robots.txt, within the caps
// and the crawl budget.

export interface Scope {
  include?: string[];
  exclude?: string[];
}

export interface CrawlRules {
  baseUrl: string;
  scope: Scope;
  pageCap: number | null;
  depthCap: number | null;
  hashRouting: boolean;
  robots: Robots;
}

/** Variants of one path that differ only in the query string, at most. */
export const QUERY_VARIANTS: number = crawlConfig.queryVariants;
/** Link depth followed when the site sets no cap. */
export const DEFAULT_DEPTH_CAP: number = crawlConfig.defaultDepthCap;
/** Addresses a scan's list holds before links it would only skip are left out of it. */
export const ADDRESSES_NOTED: number = crawlConfig.addressesNoted;
/** Pages visited when the site sets no cap. */
export const DEFAULT_PAGE_CAP: number = crawlConfig.defaultPageCap;

// Files a link may point at that are not pages. They are not loaded just to
// find that out.
const NOT_A_PAGE = /\.(?:pdf|docx?|xlsx?|pptx?|zip|gz|tgz|rar|7z|jpe?g|png|gif|webp|avif|svg|ico|bmp|tiff?|mp[34]|m4[av]|mov|avi|wmv|webm|ogg|wav|css|js|mjs|json|xml|rss|atom|csv|txt|ics|woff2?|ttf|eot|exe|dmg|pkg|apk)$/i;

/** A scope pattern is matched against the path and query; `*` is any run of characters. */
function patternMatches(pattern: string, target: string): boolean {
  const p = pattern.trim();
  if (!p) return false;
  // A pattern that does not start at the root may match anywhere.
  return matches(p.startsWith("/") ? p : `*${p}`, target);
}

/** Why the site's own settings leave this address out, or null when they do not. */
export function outOfScope(url: string, scope: Scope): string | null {
  const u = new URL(url);
  const target = u.pathname + u.search;
  if (scope.exclude?.some((p) => patternMatches(p, target))) return "excluded by the site's scope";
  if (scope.include?.length && !scope.include.some((p) => patternMatches(p, target))) return "not in the site's scope";
  return null;
}

/** Why this address is not visited, or null when it may be. */
export function refusal(url: string, rules: CrawlRules): string | null {
  if (url.length > crawlConfig.addressMaxLength) return "address too long";
  if (!inScope(url, rules.baseUrl)) return "outside the site";
  const why = outOfScope(url, rules.scope);
  if (why) return why;
  if (!rules.robots.allowed(url)) return "disallowed by robots.txt";
  return null;
}

/** Notes as they are stored: they name addresses the site made up, so they have a size. */
export function shortNotes(notes: string[]): string[] {
  const { most, length } = crawlConfig.notes;
  const kept = notes.slice(0, most).map((note) => (note.length > length ? `${note.slice(0, length)}…` : note));
  return notes.length > most ? [...kept, `${notes.length - most} more like these`] : kept;
}

export interface Discovery {
  robots: Robots;
  notes: string[];
}

export interface DiscoverOptions extends Pick<ReadSitemapOptions, "allowPrivateHosts" | "transport" | "fetch" | "lookup" | "signal" | "pass"> {
  /** asked between requests: true when the scan was cancelled or the worker is stopping */
  stop?: () => boolean;
  /** waits before robots.txt is asked for again; tests make them short */
  robotsWaitsMs?: readonly number[];
}

/** Sitemaps named by robots.txt that are read, at most. */
export const ROBOTS_SITEMAPS: number = crawlConfig.robotsSitemaps;
/** Sitemap files read in one discovery, across every sitemap and index. */
export const SITEMAP_FILES: number = crawlConfig.sitemapFiles;
/** Time one discovery may spend reading sitemaps. */
export const SITEMAP_BUDGET_MS: number = crawlConfig.sitemapBudgetMs;

const bare = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** Wait, looking up every second at most: true when the time was waited out, false when the scan was stopped or its time ran out. */
async function waited(ms: number, over: () => boolean): Promise<boolean> {
  for (const end = Date.now() + ms; ; ) {
    if (over()) return false;
    const left = end - Date.now();
    if (left <= 0) return true;
    await new Promise((resolve) => setTimeout(resolve, Math.min(left, 1000)));
  }
}

/**
 * Read the site's robots.txt. A site without one allows everything. One that
 * does not answer is asked for again: a single dropped connection must not
 * cost a site its whole scan.
 */
export async function readRobots(site: Pick<SiteRow, "base_url" | "robots_override" | "robots_reason">, options: DiscoverOptions, notes: string[]): Promise<Robots> {
  const address = new URL("/robots.txt", site.base_url).toString();
  const { stop, robotsWaitsMs = crawlConfig.robotsWaitsMs, ...net } = options;
  let file = await readSiteFile(address, net);
  let asked = 1;
  for (const wait of robotsWaitsMs) {
    if (file.ok || !file.passing) break;
    if (!(await waited(wait, () => Boolean(net.signal?.aborted) || Boolean(stop?.())))) break;
    file = await readSiteFile(address, net);
    asked++;
  }
  let robots: Robots;
  if (file.ok) {
    robots = parseRobots(file.text);
    if (robots.leftOut) notes.push(`robots.txt has ${robots.leftOut} more rules than are read (${crawlConfig.robotsRules}, ${crawlConfig.robotsWildcards} of them with a *); those are not followed`);
  }
  else if (file.status !== null && file.status >= 400 && file.status < 500) robots = ALLOW_ALL;
  else {
    // The standard: a robots.txt that cannot be read (a server error, no
    // answer) is taken as "do not crawl", not as "anything goes".
    notes.push(`robots.txt could not be read (${file.problem}${asked > 1 ? `; asked ${asked} times` : ""}); nothing is crawled until it can be, unless the site overrides robots.txt`);
    robots = { allowed: () => false, crawlDelayMs: null, sitemaps: [], group: null };
  }
  if (site.robots_override) {
    notes.push(`robots.txt is overridden for this site: ${site.robots_reason ?? "no reason recorded"}`);
    return { ...robots, allowed: () => true };
  }
  return robots;
}

export function rulesFor(site: Pick<SiteRow, "base_url" | "scope" | "page_cap" | "depth_cap" | "hash_routing">, robots: Robots): CrawlRules {
  return {
    baseUrl: site.base_url,
    scope: JSON.parse(site.scope || "{}") as Scope,
    pageCap: site.page_cap,
    depthCap: site.depth_cap,
    hashRouting: site.hash_routing === 1,
    robots,
  };
}

/** Why a page an admin set aside is not visited. */
export const SET_ASIDE_REASON = "set aside by an admin";

/** Why one spelling of a page is set aside; the kept address follows. */
export const SAME_PAGE = "the same page, with or without a trailing slash, as";
/** The same, for the http address of a page on an https site. */
export const SAME_PAGE_HTTP = "the same page, by its http address, as";

/** The https address of a page on an https site, given its http one; null for any other address. */
function secureTwin(url: string, baseUrl: string): string | null {
  const u = new URL(url);
  const base = new URL(baseUrl);
  if (u.protocol !== "http:" || base.protocol !== "https:" || u.port || base.port) return null;
  u.protocol = "https:";
  return u.toString();
}

/**
 * What offering a list of addresses remembers from one to the next, so that
 * the scan's whole list is not counted again for each. A figure is counted
 * when first asked for, and kept in step with what is added after that. It
 * lasts for one call that never waits (`offerAll`): nothing else in the worker
 * runs meanwhile, and only the worker writes the list of a scan under way.
 */
interface Tally {
  /** decided on, and not yet written to the list */
  waiting?: Map<string, Parameters<typeof frontierAdd>[3]>;
  /** addresses on the list, skipped ones included */
  listed?: number;
  /** of those, the ones the scan visits or has visited */
  visiting?: number;
  /** addresses to visit that have a query string, by what comes before it, in lower case */
  variants?: Map<string, number>;
}

/** Write what is waiting, in one transaction: nothing is looked up while others are kept from writing. */
function write(db: Db, scanId: number, { waiting }: Tally): void {
  if (!waiting?.size) return;
  transaction(db, () => {
    for (const [url, facts] of waiting) frontierAdd(db, scanId, url, facts);
  });
  waiting.clear();
}

const TO_VISIT = "state in ('pending', 'claimed', 'done')";
function count(db: Db, scanId: number, tally: Tally, which = ""): number {
  write(db, scanId, tally);
  return (db.prepare(`select count(*) as n from frontier where scan_id = ? ${which}`).get(scanId) as { n: number }).n;
}

/** What the scan's list says of an address; undefined when it is not on it. */
function listedAs(db: Db, scanId: number, url: string, tally: Tally): { state: string; reason: string | null } | undefined {
  const waiting = tally.waiting?.get(url);
  if (waiting) return { state: waiting.skip ? "skipped" : "pending", reason: waiting.skip ?? null };
  return db.prepare("select state, reason from frontier where scan_id = ? and url = ?").get(scanId, url) as { state: string; reason: string | null } | undefined;
}

/** Addresses to visit that differ from this one only in the query string; upper and lower case are taken as one. */
function variantsOf(db: Db, scanId: number, path: string, tally: Tally): number {
  if (!tally.variants) {
    write(db, scanId, tally);
    const rows = db.prepare(`select lower(substr(url, 1, instr(url, '?') - 1)) as path, count(*) as n from frontier where scan_id = ? and ${TO_VISIT} and instr(url, '?') > 0 group by 1`).all(scanId) as { path: string; n: number }[];
    tally.variants = new Map(rows.map((row) => [row.path, row.n]));
  }
  const plain = listedAs(db, scanId, path, tally);
  return (plain && plain.state !== "skipped" ? 1 : 0) + (tally.variants.get(path.toLowerCase()) ?? 0);
}

/** Put an address that is not on the list there, and keep the tally in step. */
function add(db: Db, scanId: number, url: string, facts: Parameters<typeof frontierAdd>[3], tally: Tally): void {
  if (tally.waiting) tally.waiting.set(url, facts);
  else frontierAdd(db, scanId, url, facts);
  if (tally.listed !== undefined) tally.listed++;
  if (facts.skip) return;
  if (tally.visiting !== undefined) tally.visiting++;
  if (tally.variants && url.includes("?")) {
    const path = url.slice(0, url.indexOf("?")).toLowerCase();
    tally.variants.set(path, (tally.variants.get(path) ?? 0) + 1);
  }
}

/** Offer a list of addresses with one tally, writing them down some at a time. */
function offerAll<T>(db: Db, scanId: number, items: T[], work: (item: T, tally: Tally) => void): void {
  const waiting: NonNullable<Tally["waiting"]> = new Map();
  const tally: Tally = { waiting };
  for (const item of items) {
    work(item, tally);
    if (waiting.size >= crawlConfig.writtenAtOnce) write(db, scanId, tally);
  }
  write(db, scanId, tally);
}

/**
 * Offer an address to the scan. It is recorded either way: to be visited, or
 * skipped with the reason. Returns true when it will be visited.
 */
export function offer(db: Db, scanId: number, raw: string, rules: CrawlRules, facts: { source: FrontierSource; depth?: number | null; lastmod?: string | null }, noteSkipped = true, tally: Tally = {}): boolean {
  let url = normalizeUrl(raw, { hashRouting: rules.hashRouting });
  if (!url) return false;
  // On an https site the http address is the same page: the https one is
  // offered in its place. A person who names an http address gets that one.
  const secure = crawlConfig.httpAddressIsHttpsPage && facts.source !== "list" ? secureTwin(url, rules.baseUrl) : null;
  if (secure) {
    const visited = offer(db, scanId, secure, rules, facts, noteSkipped, tally);
    // Written down where there is a stored copy to retire, or room for a note.
    const stored = db.prepare("select 1 from pages where site_id = (select site_id from scans where id = ?) and url = ?").get(scanId, url);
    if ((stored || noteSkipped) && !refusal(url, rules) && !listedAs(db, scanId, url, tally)) {
      const reason = listedAs(db, scanId, secure, tally)?.reason;
      const kept = reason?.startsWith(SAME_PAGE) ? reason.slice(SAME_PAGE.length + 1) : secure;
      add(db, scanId, url, { source: facts.source, depth: facts.depth ?? null, lastmod: facts.lastmod ?? null, skip: `${SAME_PAGE_HTTP} ${kept}` }, tally);
    }
    return visited;
  }
  // One page, two spellings (with and without a trailing slash): the first
  // one offered is visited. When only the other spelling has a result on
  // record, that one is kept instead, so the page keeps its history.
  const twin = crawlConfig.slashTwinsAreOnePage ? slashTwin(url) : null;
  if (twin && facts.source !== "list" && !listedAs(db, scanId, url, tally) && !listedAs(db, scanId, twin, tally)) {
    const read = (address: string) => Boolean(db.prepare("select 1 from pages where site_id = (select site_id from scans where id = ?) and url = ? and latest_scanned_result_id is not null").get(scanId, address));
    if (read(twin) && !read(url)) url = twin;
  }
  if (listedAs(db, scanId, url, tally)) return false;
  let why = refusal(url, rules);
  // A page an admin set aside (§7.3) is not visited, whoever names it,
  // until it is put back.
  if (!why && db.prepare("select 1 from pages where site_id = (select site_id from scans where id = ?) and url = ? and set_aside_at is not null").get(scanId, url)) why = SET_ASIDE_REASON;
  if (!why && twin && facts.source !== "list") {
    const other = url === twin ? slashTwin(twin) : twin;
    const row = other ? listedAs(db, scanId, other, tally) : undefined;
    if (row && !row.reason?.startsWith(SAME_PAGE)) why = `${SAME_PAGE} ${other}`;
  }
  // Addresses a person or a sitemap named are taken at their word; links are
  // held to the budget, which is what stops calendars, search results and
  // filters from producing addresses without end.
  if (!why && facts.source === "link") {
    const u = new URL(url);
    if (NOT_A_PAGE.test(u.pathname)) why = "not a page";
    else if (facts.depth !== null && facts.depth !== undefined && facts.depth > (rules.depthCap ?? DEFAULT_DEPTH_CAP)) why = "beyond the depth cap";
    else if (u.search && variantsOf(db, scanId, `${u.origin}${u.pathname}`, tally) >= QUERY_VARIANTS) why = "crawl budget: too many variants of one address";
  }
  if (!why && facts.source !== "list" && (tally.visiting ??= count(db, scanId, tally, `and ${TO_VISIT}`)) >= (rules.pageCap ?? DEFAULT_PAGE_CAP)) why = "beyond the page cap";
  // The two reasons always kept are read later, and there are never more of
  // them than there are pages.
  if (why && !noteSkipped && why !== SET_ASIDE_REASON && !why.startsWith(SAME_PAGE)) return false;
  add(db, scanId, url, { source: facts.source, depth: facts.depth ?? null, lastmod: facts.lastmod ?? null, ...(why ? { skip: why } : {}) }, tally);
  return !why;
}

/**
 * Offer the links found on a page. Pages that make up links without end would
 * fill the database with addresses nobody will visit, so once the list holds
 * `addressesNoted` of them, a link that would be skipped is not written down.
 */
export function offerLinks(db: Db, scanId: number, links: string[], rules: CrawlRules, depth: number, addressesNoted: number = ADDRESSES_NOTED): void {
  // The room is looked at again only when what was left at the last look may
  // be used up; a list that is full stays full.
  let room: number | null = null;
  let full = false;
  offerAll(db, scanId, links, (link, tally) => {
    if (room === null || (!full && room <= 0)) full = (room = addressesNoted - (tally.listed ??= count(db, scanId, tally))) <= 0;
    offer(db, scanId, link, rules, { source: "link", depth }, !full, tally);
    room--;
  });
}

/**
 * Fill a new scan's frontier with its seeds. Safe to run again after an
 * interruption: an address already known is left as it is.
 */
export async function discover(db: Db, scan: { id: number; type: string; urls: string | null }, site: SiteRow, options: DiscoverOptions = {}): Promise<Discovery> {
  const notes: string[] = [];
  const { stop: _stop, robotsWaitsMs: _waits, ...net } = options;
  // What the scan is doing while it prepares, for whoever is watching (§6.4).
  const step = (doing: string | null) => db.prepare("update scans set step = ? where id = ?").run(doing?.slice(0, crawlConfig.notes.length) ?? null, scan.id);
  step("Reading robots.txt");
  const robots = await readRobots(site, { ...options, signal: AbortSignal.timeout(crawlConfig.robotsBudgetMs) }, notes);
  const rules = rulesFor(site, robots);

  if (scan.type === "urls") {
    for (const url of JSON.parse(scan.urls ?? "[]") as string[]) offer(db, scan.id, url, rules, { source: "list" });
  } else {
    // Sitemaps: the ones set for the site, else the ones robots.txt names,
    // else the usual place.
    const configured = JSON.parse(site.sitemap_urls || "[]") as string[];
    // What robots.txt names is the site's own word, not an admin's: only
    // sitemaps on the site's own host are taken from it, and only a few.
    const siteHost = bare(new URL(site.base_url).hostname);
    const named = robots.sitemaps.filter((address) => {
      try {
        const u = new URL(address);
        return (u.protocol === "http:" || u.protocol === "https:") && bare(u.hostname) === siteHost;
      } catch {
        return false;
      }
    });
    const elsewhere = robots.sitemaps.length - named.length;
    if (!configured.length && elsewhere > 0) notes.push(`robots.txt names ${elsewhere} sitemap${elsewhere === 1 ? "" : "s"} on another host; not read`);
    if (!configured.length && named.length > ROBOTS_SITEMAPS) notes.push(`robots.txt names ${named.length} sitemaps; the first ${ROBOTS_SITEMAPS} are read`);
    // A site in a folder of a larger one has its own sitemap there, if any:
    // robots.txt speaks for the whole host and may not name it.
    const own = !configured.length && new URL(site.base_url).pathname !== "/" ? new URL("sitemap.xml", site.base_url).toString() : null;
    const sitemaps = configured.length ? configured : named.length ? named.slice(0, ROBOTS_SITEMAPS) : [new URL("/sitemap.xml", site.base_url).toString()];
    if (own && !sitemaps.includes(own)) sitemaps.unshift(own);
    let listed = 0;
    // Sitemaps a site names that were not read to their end. How many addresses they hold is not known: each stands for
    // at least one that was not read, so that the site is not said to be read whole (store.ts, endScan).
    let cut = !configured.length && named.length > ROBOTS_SITEMAPS ? named.length - ROBOTS_SITEMAPS : 0;
    // One budget of files and of time for the whole discovery, however many
    // sitemaps and indexes there are.
    let filesLeft = SITEMAP_FILES;
    const budget = AbortSignal.timeout(SITEMAP_BUDGET_MS);
    for (const sitemap of sitemaps) {
      if (options.stop?.()) break;
      if (filesLeft <= 0 || budget.aborted) {
        notes.push(`sitemap ${sitemap}: not read; this scan's budget for sitemap files was used up`);
        cut++;
        continue;
      }
      let result;
      step(`Reading the sitemap ${sitemap}`);
      try {
        result = await readSitemap(sitemap, { baseUrl: site.base_url, hashRouting: rules.hashRouting, max: rules.pageCap ?? DEFAULT_PAGE_CAP, maxFiles: filesLeft, signal: budget, ...(options.stop ? { stop: options.stop } : {}), ...net });
      } catch (error) {
        notes.push(`sitemap ${sitemap}: ${error instanceof Error ? error.message : String(error)}`);
        cut++;
        continue;
      }
      filesLeft -= Math.max(1, result.files.length + result.problems.length);
      offerAll(db, scan.id, result.urls, (entry, tally) => {
        if (offer(db, scan.id, entry.loc, rules, { source: "sitemap", lastmod: entry.lastmod ?? null }, true, tally)) listed++;
      });
      // The usual place being empty is not worth a note; a sitemap someone
      // set up and that cannot be read is.
      const guessed = sitemap === own || (!configured.length && !robots.sitemaps.length);
      for (const problem of result.problems) if (!guessed) notes.push(`sitemap ${problem.url}: ${problem.problem}`);
      if (result.capped) notes.push(`sitemap ${sitemap} lists more pages than the page cap; the rest were left out`);
      if (result.capped || result.partial || (!guessed && result.files.length === 0)) cut++;
      if (result.outOfScope) notes.push(`sitemap ${sitemap} lists ${result.outOfScope} address${result.outOfScope === 1 ? "" : "es"} outside the site`);
    }
    if (cut) db.prepare("update scans set beyond = ? where id = ?").run(cut, scan.id);
    if (listed === 0) notes.push("no sitemap pages were found; the scan follows links from the base page");
    step("Adding the pages already on record, and setting duplicate addresses aside");
    offer(db, scan.id, site.base_url, rules, { source: "base", depth: 0 });
    // Pages the site is known to have, even if no sitemap or link leads to
    // them any more: they are visited so that what became of them is seen
    // rather than assumed (a page that is gone is recorded as gone).
    // Each keeps the depth it was found at, so links are followed no
    // further from it than before.
    const known = db.prepare("select url, depth from pages where site_id = ? and (latest_status is null or latest_status not in ('gone', 'redirected-out', 'skipped', 'not-html')) order by url").all(site.id) as { url: string; depth: number | null }[];
    offerAll(db, scan.id, known, (page, tally) => offer(db, scan.id, page.url, rules, { source: "known", depth: page.depth }, true, tally));
  }

  const counts = frontierCounts(db, scan.id);
  // Each duplicate names the address it duplicates: counted together, not one note apiece.
  let twins = 0;
  for (const [reason, n] of Object.entries(counts.skippedBy)) {
    if (reason.startsWith(SAME_PAGE) || reason.startsWith(SAME_PAGE_HTTP)) twins += n;
    else notes.push(`${n} address${n === 1 ? "" : "es"} skipped: ${reason}`);
  }
  if (twins) notes.push(`${twins} address${twins === 1 ? " was" : "es were"} set aside as a second spelling of a page already listed (the same address with and without a trailing slash, or by http and https); each such page is scanned once`);
  step(null);
  syncPagesFound(db, scan.id);
  db.prepare("update scans set note = ? where id = ?").run(JSON.stringify(shortNotes(notes)), scan.id);
  return { robots, notes: shortNotes(notes) };
}
