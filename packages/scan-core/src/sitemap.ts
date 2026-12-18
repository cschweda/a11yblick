import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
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

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]{1,6});/gi, (whole, hex: string) => codePoint(parseInt(hex, 16), whole))
    .replace(/&#(\d{1,7});/g, (whole, dec: string) => codePoint(Number(dec), whole))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

function codePoint(n: number, whole: string): string {
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
}

/**
 * Read one sitemap document: a `<urlset>`, a `<sitemapindex>`, or a plain
 * list of addresses, one per line. Namespaced tags (`<ns:loc>`) are accepted.
 *
 * A sitemap is a file from the internet, so this is one pass with indexOf and
 * no backtracking: a malformed or hostile file costs time in proportion to
 * its size, and an unclosed tag simply ends the scan.
 */
export function parseSitemap(text: string): { kind: "index" | "urlset"; entries: SitemapEntry[] } {
  const entries: SitemapEntry[] = [];
  let kind: "index" | "urlset" | null = null;
  let item: { loc: string | null; lastmod: string | null } | null = null;
  /** the <loc> or <lastmod> being read, and its text so far */
  let field: "loc" | "lastmod" | null = null;
  let value = "";
  /** depth inside an extension element (image:, video:, news:, xhtml:) of the current item */
  let foreign = 0;
  let pos = 0;

  while (pos < text.length) {
    const open = text.indexOf("<", pos);
    if (open === -1) {
      if (field) value += text.slice(pos);
      break;
    }
    if (field) value += text.slice(pos, open);
    if (text.startsWith("<!--", open)) {
      const end = text.indexOf("-->", open + 4);
      if (end === -1) break;
      pos = end + 3;
      continue;
    }
    if (text.startsWith("<![CDATA[", open)) {
      const end = text.indexOf("]]>", open + 9);
      if (end === -1) break;
      if (field) value += text.slice(open + 9, end);
      pos = end + 3;
      continue;
    }
    const close = text.indexOf(">", open + 1);
    if (close === -1) break;
    pos = close + 1;
    const tag = text.slice(open + 1, close);
    if (tag.startsWith("?") || tag.startsWith("!")) continue;
    const closing = tag.startsWith("/");
    const selfClosing = tag.endsWith("/");
    let nameEnd = closing ? 1 : 0;
    while (nameEnd < tag.length && !" \t\r\n/".includes(tag[nameEnd]!)) nameEnd++;
    const qualified = tag.slice(closing ? 1 : 0, nameEnd).toLowerCase();
    const colon = qualified.indexOf(":");
    const prefix = colon === -1 ? "" : qualified.slice(0, colon);
    const name = colon === -1 ? qualified : qualified.slice(colon + 1);
    const extension = prefix === "image" || prefix === "video" || prefix === "news" || prefix === "xhtml";

    if (!kind && !closing && (name === "urlset" || name === "sitemapindex")) {
      kind = name === "urlset" ? "urlset" : "index";
      continue;
    }
    if (!kind) continue;
    const itemName = kind === "index" ? "sitemap" : "url";
    if (!item) {
      if (!closing && !selfClosing && !extension && name === itemName) item = { loc: null, lastmod: null };
      continue;
    }
    if (extension) {
      // An image's or a video's own <loc> is not the page's address.
      if (!selfClosing) foreign = Math.max(0, foreign + (closing ? -1 : 1));
      continue;
    }
    if (foreign > 0) continue;
    if (closing && name === itemName) {
      if (item.loc) entries.push({ loc: item.loc, lastmod: item.lastmod });
      item = null;
      field = null;
      continue;
    }
    if (name === "loc" || name === "lastmod") {
      if (!closing && !selfClosing) {
        field = name;
        value = "";
      } else if (closing && field === name) {
        const decoded = decodeEntities(value);
        if (name === "loc") item.loc = item.loc ?? (decoded || null);
        else item.lastmod = decoded || null;
        field = null;
      }
    }
  }

  if (!kind) {
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => /^https?:\/\//i.test(line));
    return { kind: "urlset", entries: lines.map((loc) => ({ loc, lastmod: null })) };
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
  /**
   * Allow sitemap files on loopback and private addresses. Off by default: a
   * sitemap address comes from a person or from another sitemap, and must not
   * be a way to make the scanner read from the server's own network. On only
   * for a site that really is local (a development server, the test suite).
   */
  allowPrivateHosts?: boolean;
  /** for tests */
  fetch?: typeof fetch;
  /** for tests: how a host name is resolved */
  lookup?: (host: string) => Promise<string[]>;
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
const MAX_REDIRECTS = 5;

// Addresses that are never a public website: this machine, private networks,
// link-local (which includes cloud metadata at 169.254.169.254), and the
// ranges set aside for documentation, benchmarking and multicast.
const NOT_PUBLIC = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) NOT_PUBLIC.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["64:ff9b::", 96], ["100::", 64], ["2001:db8::", 32], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) NOT_PUBLIC.addSubnet(net, bits, "ipv6");

/** Is this IP address one a public website cannot have? */
export function isPrivateAddress(address: string): boolean {
  const kind = isIP(address);
  if (kind === 0) return true; // not an address at all
  if (kind === 6) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
    if (mapped) return NOT_PUBLIC.check(mapped[1]!, "ipv4");
    return NOT_PUBLIC.check(address, "ipv6");
  }
  return NOT_PUBLIC.check(address, "ipv4");
}

const systemLookup = async (host: string) => (await lookup(host, { all: true })).map((a) => a.address);

interface FetchGuard {
  /** bare hosts a sitemap file may be read from */
  hosts: Set<string>;
  allowPrivateHosts: boolean;
  fetch: typeof fetch;
  lookup: (host: string) => Promise<string[]>;
}

/** Throws unless `url` may be fetched as a sitemap file. */
async function guard(url: string, g: FetchGuard): Promise<void> {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("not an http(s) address");
  if (!g.hosts.has(bareHost(u.hostname))) throw new Error(`on another host (${u.hostname}); a sitemap file must be on the site's own host`);
  if (g.allowPrivateHosts) return;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : await g.lookup(host);
  if (addresses.length === 0) throw new Error("host name does not resolve");
  // Every address, not just the first: a name must not smuggle in a private one.
  if (addresses.some(isPrivateAddress)) throw new Error("resolves to a private or local address");
}

/**
 * Fetch one sitemap file. Redirects are followed by hand so each hop is held
 * to the same rules, and the body is counted as it arrives so an endless or
 * oversized response is dropped at the limit instead of being read whole.
 *
 * This check and the request resolve the name separately, so it narrows the
 * opening and does not close it; in production all of the scanner's traffic
 * also goes through the egress proxy, which pins the address (design §10.1).
 */
async function fetchText(url: string, g: FetchGuard): Promise<string> {
  let current = url;
  let response: Response | null = null;
  for (let hop = 0; ; hop++) {
    await guard(current, g);
    response = await g.fetch(current, { headers: { "user-agent": USER_AGENT, accept: "application/xml,text/xml,text/plain,*/*" }, redirect: "manual", signal: AbortSignal.timeout(30_000) });
    if (response.status < 300 || response.status >= 400) break;
    const location = response.headers.get("location");
    await response.body?.cancel().catch(() => {});
    if (!location) throw new Error(`HTTP ${response.status} with no Location`);
    if (hop >= MAX_REDIRECTS) throw new Error("too many redirects");
    current = new URL(location, current).toString();
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`HTTP ${response.status}`);
  }
  if (Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) {
    await response.body?.cancel().catch(() => {});
    throw new Error("larger than 50 MB");
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (response.body) {
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel().catch(() => {});
        throw new Error("larger than 50 MB");
      }
      chunks.push(value);
    }
  }
  const bytes = Buffer.concat(chunks);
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
  const baseUrl = options.baseUrl ?? new URL(sitemapUrl).origin + "/";
  // Sitemap files are read from the site's own host and the host of the
  // sitemap that was asked for, and nowhere else: an index cannot send the
  // scanner to a third host.
  const g: FetchGuard = {
    hosts: new Set([bareHost(new URL(baseUrl).hostname), bareHost(new URL(sitemapUrl).hostname)]),
    allowPrivateHosts: options.allowPrivateHosts ?? false,
    fetch: options.fetch ?? fetch,
    lookup: options.lookup ?? systemLookup,
  };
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
      parsed = parseSitemap(await fetchText(file, g));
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
