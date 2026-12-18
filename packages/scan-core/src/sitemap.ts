import { gunzipSync } from "node:zlib";
import { USER_AGENT } from "./render.ts";

// Sitemaps and URL normalization (design §6.1). No browser here: a sitemap
// is fetched as a plain file.

/** Query parameters that track a visit and never change the page. */
const TRACKING = /^(utm_[a-z0-9_]+|gclid|gbraid|wbraid|dclid|fbclid|msclkid|mc_cid|mc_eid|_ga|_gl|_hsenc|_hsmi|hsctatracking|igshid|yclid)$/i;

/**
 * One spelling per page: tracking parameters stripped, query sorted, fragment
 * dropped (kept when the site routes by hash), host lowercased. Returns null
 * for anything that is not an http(s) address.
 */
export function normalizeUrl(input: string, options: { hashRouting?: boolean; base?: string } = {}): string | null {
  let url: URL;
  try {
    url = new URL(input.trim(), options.base);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  url.username = "";
  url.password = "";
  const params = [...url.searchParams.entries()].filter(([name]) => !TRACKING.test(name));
  params.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));
  url.search = "";
  for (const [name, value] of params) url.searchParams.append(name, value);
  if (!(options.hashRouting && /^#!?\//.test(url.hash))) url.hash = "";
  if (url.pathname === "") url.pathname = "/";
  return url.toString();
}

const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, "");

/** Is `url` part of the site at `baseUrl`? Same host (www or not), under the base path. */
export function inScope(url: string, baseUrl: string): boolean {
  let u: URL;
  let base: URL;
  try {
    u = new URL(url);
    base = new URL(baseUrl);
  } catch {
    return false;
  }
  if (bareHost(u.hostname) !== bareHost(base.hostname)) return false;
  const root = base.pathname.endsWith("/") ? base.pathname : `${base.pathname}/`;
  return root === "/" || u.pathname === base.pathname || u.pathname.startsWith(root);
}

export interface SitemapEntry {
  loc: string;
  lastmod: string | null;
}

function decodeXml(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

/**
 * Read one sitemap document: a `<urlset>`, a `<sitemapindex>`, or a plain
 * list of addresses, one per line. Namespaced tags (`<ns:loc>`) are accepted.
 */
export function parseSitemap(text: string): { kind: "index" | "urlset"; entries: SitemapEntry[] } {
  const body = text.replace(/<!--[\s\S]*?-->/g, "");
  if (!/<(?:[\w-]+:)?(?:urlset|sitemapindex)[\s>]/i.test(body)) {
    const lines = body.split(/\r?\n/).map((line) => line.trim()).filter((line) => /^https?:\/\//i.test(line));
    return { kind: "urlset", entries: lines.map((loc) => ({ loc, lastmod: null })) };
  }
  const kind = /<(?:[\w-]+:)?sitemapindex[\s>]/i.test(body) ? "index" : "urlset";
  const item = kind === "index" ? "sitemap" : "url";
  const entries: SitemapEntry[] = [];
  const blocks = body.matchAll(new RegExp(`<(?:[\\w-]+:)?${item}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${item}>`, "gi"));
  for (const block of blocks) {
    // The entry's own <loc>, not one inside an image or video extension.
    const inner = block[1]!.replace(/<(image|video|news|xhtml):[\w-]+[\s\S]*?<\/\1:[\w-]+>/gi, "");
    const loc = /<(?:[\w-]+:)?loc(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?loc>/i.exec(inner);
    if (!loc) continue;
    const lastmod = /<(?:[\w-]+:)?lastmod(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w-]+:)?lastmod>/i.exec(inner);
    const address = decodeXml(loc[1]!);
    if (address) entries.push({ loc: address, lastmod: lastmod ? decodeXml(lastmod[1]!) || null : null });
  }
  return { kind, entries };
}

export interface ReadSitemapOptions {
  /** only addresses inside this site are kept; default: the sitemap's own origin */
  baseUrl?: string;
  /** stop after this many pages */
  max?: number;
  hashRouting?: boolean;
  /** sitemap files read at most, across indexes (default 50) */
  maxFiles?: number;
  /** for tests */
  fetch?: typeof fetch;
}

export interface SitemapResult {
  /** normalized, in scope, in sitemap order, no duplicates */
  urls: SitemapEntry[];
  /** sitemap files read */
  files: string[];
  /** addresses listed that are not part of the site */
  outOfScope: number;
  duplicates: number;
  /** true when `max` cut the list short */
  capped: boolean;
  /** files that could not be read, and why; the rest are still used */
  problems: { url: string; problem: string }[];
}

const MAX_BYTES = 50 * 1024 * 1024; // the sitemap protocol's own limit

async function fetchText(url: string, doFetch: typeof fetch): Promise<string> {
  const response = await doFetch(url, { headers: { "user-agent": USER_AGENT, accept: "application/xml,text/xml,text/plain,*/*" }, redirect: "follow", signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error("larger than 50 MB");
  // A .gz sitemap served as a file (not as a content encoding) arrives still compressed.
  const text = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes, { maxOutputLength: MAX_BYTES }) : bytes;
  return text.toString("utf8");
}

/**
 * Read a sitemap, following sitemap indexes, and return the site's pages. A
 * file that cannot be read is reported and skipped; it does not stop the
 * others.
 */
export async function readSitemap(sitemapUrl: string, options: ReadSitemapOptions = {}): Promise<SitemapResult> {
  const doFetch = options.fetch ?? fetch;
  const baseUrl = options.baseUrl ?? new URL(sitemapUrl).origin + "/";
  const maxFiles = options.maxFiles ?? 50;
  const result: SitemapResult = { urls: [], files: [], outOfScope: 0, duplicates: 0, capped: false, problems: [] };
  const seen = new Set<string>();
  const queue = [sitemapUrl];
  const visited = new Set<string>();

  while (queue.length > 0 && !result.capped) {
    const file = queue.shift()!;
    if (visited.has(file)) continue;
    visited.add(file);
    if (visited.size > maxFiles) {
      result.problems.push({ url: file, problem: `more than ${maxFiles} sitemap files; the rest were not read` });
      break;
    }
    let parsed: ReturnType<typeof parseSitemap>;
    try {
      parsed = parseSitemap(await fetchText(file, doFetch));
    } catch (error) {
      result.problems.push({ url: file, problem: error instanceof Error ? error.message : String(error) });
      continue;
    }
    result.files.push(file);
    if (parsed.kind === "index") {
      for (const entry of parsed.entries) {
        const next = normalizeUrl(entry.loc, { base: file });
        if (next) queue.push(next);
      }
      continue;
    }
    for (const entry of parsed.entries) {
      const url = normalizeUrl(entry.loc, { base: file, ...(options.hashRouting ? { hashRouting: true } : {}) });
      if (!url || !inScope(url, baseUrl)) {
        result.outOfScope++;
        continue;
      }
      if (seen.has(url)) {
        result.duplicates++;
        continue;
      }
      if (options.max !== undefined && result.urls.length >= options.max) {
        result.capped = true;
        break;
      }
      seen.add(url);
      result.urls.push({ loc: url, lastmod: entry.lastmod });
    }
  }
  return result;
}
