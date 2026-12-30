import { crawl as crawlConfig, files as filesConfig } from "../../../a11yblick.config.ts";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import type { LookupFunction } from "node:net";
import { isPrivateAddress, systemResolve } from "@a11yblick/net-policy";
import type { Resolve } from "@a11yblick/net-policy";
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
  if (input.length > crawlConfig.addressMaxLength) return null;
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

/**
 * The same address spelled the other way: with a trailing slash if it has
 * none, without if it has one. Null where there is no other spelling: the
 * root, and a path that ends in a file name ("/report.html").
 */
export function slashTwin(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.pathname === "/" || u.pathname === "") return null;
  if (u.pathname.endsWith("/")) {
    let end = u.pathname.length;
    while (end > 0 && u.pathname[end - 1] === "/") end--;
    u.pathname = u.pathname.slice(0, end);
  }
  else if (/\.[a-z0-9]{1,8}$/i.test(u.pathname)) return null;
  else u.pathname = `${u.pathname}/`;
  return u.toString();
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
  return root === "/" || u.pathname === base.pathname || `${u.pathname}/` === root || u.pathname.startsWith(root);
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
 * its size, and an unclosed tag simply ends the scan. `cut`: it had more
 * entries than are read.
 */
export function parseSitemap(text: string, most: number = crawlConfig.sitemapMaxEntries): { kind: "index" | "urlset"; entries: SitemapEntry[]; cut?: true } {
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
      if (item.loc) {
        if (entries.length >= most) return { kind, entries, cut: true };
        entries.push({ loc: item.loc, lastmod: item.lastmod });
      }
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
    // Line by line: a list of all of them first would hold millions before the limit is looked at.
    for (let from = 0; from < text.length; ) {
      const end = text.indexOf("\n", from);
      const line = text.slice(from, end === -1 ? text.length : end).trim();
      from = end === -1 ? text.length : end + 1;
      if (!/^https?:\/\//i.test(line)) continue;
      if (entries.length >= most) return { kind: "urlset", entries, cut: true };
      entries.push({ loc: line, lastmod: null });
    }
    return { kind: "urlset", entries };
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
  /**
   * How a sitemap file is requested, in place of a direct connection. The
   * worker gives one that goes through the egress proxy, which then decides
   * what may be reached; the reader still keeps to the site's own host.
   */
  transport?: SitemapTransport;
  /** for a site behind one password (design §17.4): cookies sent to that site's own address, and to no other */
  pass?: SitePass;
  /** for tests: how a host name is resolved */
  lookup?: (host: string) => Promise<string[]>;
  /** give up when this fires: the caller's budget of time, or its cancellation */
  signal?: AbortSignal;
  /** asked before each file: true to stop reading (what was read so far is returned) */
  stop?: () => boolean;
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
  /** a part of it that it names itself was not read: too many files, no time left, or a file that did not open */
  partial: boolean;
  /** files that could not be read, and why; the rest are still used */
  problems: { url: string; problem: string }[];
}

const MAX_BYTES: number = crawlConfig.sitemapMaxBytes; // the sitemap protocol's own limit
const MAX_REDIRECTS: number = crawlConfig.sitemapMaxRedirects;


/** What one request returns: enough to follow a redirect or read a body. */
export interface SitemapAnswer {
  status: number;
  location: string | null;
  contentLength: number;
  /** the headers Content-Type and Last-Modified, as given */
  type?: string | null;
  modified?: string | null;
  /** the body is a packed copy (Content-Encoding), so that its length is not the file's */
  packed?: boolean;
  body: AsyncIterable<Uint8Array>;
  cancel(): void;
}

/** What opens a site that stands behind one password: the cookies a visitor has once inside, and the origin they are for. */
export interface SitePass {
  origin: string;
  cookies: { name: string; value: string }[];
}
/** The Cookie header for `url`; undefined for any address but the site's own. */
export const passHeader = (pass: SitePass | undefined, url: string): string | undefined => (pass?.cookies.length && new URL(url).origin === pass.origin ? pass.cookies.map((c) => `${c.name}=${c.value}`).join("; ") : undefined);

export type SitemapTransport = (url: string, signal: AbortSignal, method?: "GET" | "HEAD", cookie?: string) => Promise<SitemapAnswer>;
type Transport = SitemapTransport;

/**
 * The real transport. The name is resolved once, here, by the socket's own
 * lookup: the addresses are vetted and the connection is made to one of the
 * vetted addresses. There is no second resolution for an attacker's DNS to
 * answer differently (rebinding).
 */
function pinnedTransport(allowPrivateHosts: boolean, resolve: Resolve): Transport {
  const lookup: LookupFunction = (hostname, options, callback) => {
    resolve(hostname).then(
      (addresses) => {
        const bad = allowPrivateHosts ? undefined : addresses.find(isPrivateAddress);
        if (addresses.length === 0 || bad !== undefined) {
          callback(new Error(addresses.length === 0 ? "host name does not resolve" : "resolves to a private or local address"), "", 4);
          return;
        }
        const all = addresses.map((address) => ({ address, family: isIP(address) }));
        if (typeof options === "object" && options.all) callback(null, all);
        else callback(null, all[0]!.address, all[0]!.family);
      },
      (error: Error) => callback(error, "", 4),
    );
  };
  return (url, signal, method = "GET", cookie) =>
    new Promise<SitemapAnswer>((resolvePromise, reject) => {
      const send = url.startsWith("https:") ? httpsRequest : httpRequest;
      const request = send(url, { method, lookup, signal, headers: { "user-agent": USER_AGENT, accept: "application/xml,text/xml,text/plain,*/*", "accept-encoding": method === "HEAD" ? "identity" : "gzip, identity", ...(cookie ? { cookie } : {}) } }, (response) => {
        const location = response.headers.location ?? null;
        resolvePromise({
          status: response.statusCode ?? 0,
          location,
          contentLength: Number(response.headers["content-length"] ?? 0),
          type: response.headers["content-type"] ?? null,
          packed: /\S/.test((response.headers["content-encoding"] ?? "").replace(/identity/gi, "")),
          modified: response.headers["last-modified"] ?? null,
          body: response,
          cancel: () => response.destroy(),
        });
      });
      request.on("error", reject);
      request.end();
    });
}

/** A transport over an injected fetch, for tests. */
function fetchTransport(doFetch: typeof fetch): Transport {
  return async (url, signal, method = "GET", cookie) => {
    const response = await doFetch(url, { method, headers: { "user-agent": USER_AGENT, ...(cookie ? { cookie } : {}) }, redirect: "manual", signal });
    const reader = response.body?.getReader();
    return {
      status: response.status,
      location: response.headers.get("location"),
      contentLength: Number(response.headers.get("content-length") ?? 0),
      type: response.headers.get("content-type"),
      modified: response.headers.get("last-modified"),
      body: {
        async *[Symbol.asyncIterator]() {
          if (!reader) return;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) return;
            yield value;
          }
        },
      },
      cancel: () => void reader?.cancel().catch(() => {}),
    };
  };
}

interface FetchGuard {
  /** bare hosts a sitemap file may be read from; null: any host */
  hosts: Set<string> | null;
  allowPrivateHosts: boolean;
  transport: Transport;
  resolve: Resolve;
  /** true when the transport vets addresses itself, at connect time */
  pinned: boolean;
  signal?: AbortSignal;
  pass?: SitePass;
}

/** Throws unless `url` may be fetched as a sitemap file. */
async function guard(url: string, g: FetchGuard): Promise<void> {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("not an http(s) address");
  if (g.hosts && !g.hosts.has(bareHost(u.hostname))) throw new Error(`on another host (${u.hostname}); a sitemap file must be on the site's own host`);
  if (g.allowPrivateHosts) return;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  // An address written out is checked here (the socket does not look it up).
  // A name is checked where the connection is made; with an injected
  // transport there is no socket, so it is checked here too.
  if (isIP(host)) {
    if (isPrivateAddress(host)) throw new Error("resolves to a private or local address");
  } else if (!g.pinned) {
    const addresses = await g.resolve(host);
    if (addresses.length === 0) throw new Error("host name does not resolve");
    // Every address, not just the first: a name must not smuggle in a private one.
    if (addresses.some(isPrivateAddress)) throw new Error("resolves to a private or local address");
  }
}

/** Ask for an address, following redirects by hand so that each hop is held to the same rules. Within the time given, and never past the caller's own limit. */
async function follow(url: string, g: FetchGuard, timeoutMs: number, method: "GET" | "HEAD" = "GET"): Promise<SitemapAnswer> {
  const signal = g.signal ? AbortSignal.any([AbortSignal.timeout(timeoutMs), g.signal]) : AbortSignal.timeout(timeoutMs);
  let current = url;
  for (let hop = 0; ; hop++) {
    await guard(current, g);
    const answer = await g.transport(current, signal, method, passHeader(g.pass, current));
    if (answer.status < 300 || answer.status >= 400) return answer;
    answer.cancel();
    if (!answer.location) throw new Error(`HTTP ${answer.status} with no Location`);
    if (hop >= MAX_REDIRECTS) throw new Error("too many redirects");
    current = new URL(answer.location, current).toString();
  }
}

/**
 * Fetch one sitemap file. Redirects are followed by hand so each hop is held
 * to the same rules, and the body is counted as it arrives so an endless or
 * oversized response is dropped at the limit instead of being read whole.
 */
async function fetchText(url: string, g: FetchGuard): Promise<string> {
  const answer = await follow(url, g, 30_000);
  if (answer.status < 200 || answer.status >= 300) {
    answer.cancel();
    throw new Error(`HTTP ${answer.status}`);
  }
  if (answer.contentLength > MAX_BYTES) {
    answer.cancel();
    throw new Error("larger than 50 MB");
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of answer.body) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) {
      answer.cancel();
      throw new Error("larger than 50 MB");
    }
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  // Compressed, as a content encoding or as a .gz file: the same bytes either way.
  const text = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes, { maxOutputLength: MAX_BYTES }) : bytes;
  return text.toString("utf8");
}

/**
 * Read a sitemap, following sitemap indexes, and return the site's pages. A
 * file that cannot be read is reported and skipped; it does not stop the
 * others.
 */
function guardFor(hosts: string[] | null, options: Pick<ReadSitemapOptions, "allowPrivateHosts" | "transport" | "fetch" | "lookup" | "signal" | "pass">): FetchGuard {
  return {
    ...(options.signal ? { signal: options.signal } : {}),
    ...(options.pass ? { pass: options.pass } : {}),
    hosts: hosts && new Set(hosts.map(bareHost)),
    allowPrivateHosts: (options.allowPrivateHosts ?? false) || options.transport !== undefined,
    transport: options.transport ?? (options.fetch ? fetchTransport(options.fetch) : pinnedTransport(options.allowPrivateHosts ?? false, options.lookup ?? systemResolve)),
    resolve: options.lookup ?? systemResolve,
    // With a transport, addresses are vetted where the connection is made.
    pinned: !options.fetch || options.transport !== undefined,
  };
}

/** `passing`: the trouble may be over in a moment (no answer, a dropped connection, a server error), so asking again is worth it. */
export type SiteFile = { ok: true; text: string } | { ok: false; status: number | null; problem: string; passing: boolean };

/** A network error carries a code (ECONNRESET, ETIMEDOUT); a refusal under the address rules does not. */
function passes(error: unknown, status: number | null): boolean {
  if (status !== null) return status >= 500;
  if (!(error instanceof Error)) return false;
  return typeof (error as NodeJS.ErrnoException).code === "string" || error.name === "TimeoutError" || /^the egress proxy answered 5/.test(error.message);
}

/**
 * Read one small text file from a site's own host (robots.txt), under the
 * same rules as a sitemap file: that host only, no private addresses unless
 * the site is declared local, redirects checked hop by hop, size capped.
 */
export async function readSiteFile(url: string, options: Pick<ReadSitemapOptions, "allowPrivateHosts" | "transport" | "fetch" | "lookup" | "signal" | "pass"> = {}): Promise<SiteFile> {
  try {
    return { ok: true, text: await fetchText(url, guardFor([new URL(url).hostname], options)) };
  } catch (error) {
    const problem = error instanceof Error ? error.message : String(error);
    const said = /^HTTP (\d{3})/.exec(problem);
    const status = said ? Number(said[1]) : null;
    return { ok: false, status, problem, passing: passes(error, status) };
  }
}

/** The scanner's own way out is away or full: nothing was learned about the address that was asked for. */
export class ProxyAway extends Error {}

export interface FileFacts {
  /** the file is there; it is not found; a web page is in its place; or there was no clear answer */
  answer: "file" | "missing" | "page" | "unknown";
  httpStatus: number | null;
  size: number | null;
  /** the date its server gives for it (Last-Modified) */
  modifiedAt: string | null;
  problem: string | null;
}

/**
 * Ask the server a file is on whether it is there, how large it is and what
 * date it gives, without fetching it. Files are often kept on another host
 * than the site's, so any public address may be asked; the rest of the rules
 * for a site's own files hold.
 */
export async function askFile(url: string, options: Pick<ReadSitemapOptions, "allowPrivateHosts" | "transport" | "fetch" | "lookup" | "signal" | "pass"> = {}): Promise<FileFacts> {
  const g = guardFor(null, options);
  const none = { httpStatus: null, size: null, modifiedAt: null };
  const good = (a: SitemapAnswer) => a.status >= 200 && a.status < 300;
  try {
    const isPage = (a: SitemapAnswer) => /^\s*(?:text\/html|application\/xhtml\+xml)\b/i.test(a.type ?? "");
    let answer = await follow(url, g, filesConfig.askTimeoutMs, "HEAD").catch((error: unknown) => {
      if (error instanceof ProxyAway) throw error;
      return null;
    });
    answer?.cancel();
    // Some servers answer this short question wrongly, or not at all. No file
    // is called missing before it has been asked for the way a visitor would.
    if (!answer || !good(answer) || isPage(answer)) {
      answer = await follow(url, g, filesConfig.askTimeoutMs);
      answer.cancel();
    }
    if (answer.status === 404 || answer.status === 410) return { ...none, answer: "missing", httpStatus: answer.status, problem: null };
    if (!good(answer)) return { ...none, answer: "unknown", httpStatus: answer.status, problem: `HTTP ${answer.status}` };
    if (isPage(answer)) return { ...none, answer: "page", httpStatus: answer.status, problem: null };
    const given = Date.parse(answer.modified ?? "");
    const dated = given <= Date.now() && new Date(given).getUTCFullYear() >= filesConfig.earliestYear;
    return { answer: "file", httpStatus: answer.status, size: !answer.packed && Number.isSafeInteger(answer.contentLength) && answer.contentLength > 0 ? answer.contentLength : null, modifiedAt: dated ? new Date(given).toISOString() : null, problem: null };
  } catch (error) {
    if (error instanceof ProxyAway) throw error;
    return { ...none, answer: "unknown", problem: (error instanceof Error ? error.message : String(error)).slice(0, 200) };
  }
}

export async function readSitemap(sitemapUrl: string, options: ReadSitemapOptions = {}): Promise<SitemapResult> {
  const baseUrl = options.baseUrl ?? new URL(sitemapUrl).origin + "/";
  // Sitemap files are read from the site's own host and the host of the
  // sitemap that was asked for, and nowhere else: an index cannot send the
  // scanner to a third host.
  const g = guardFor([new URL(baseUrl).hostname, new URL(sitemapUrl).hostname], options);

  const maxFiles = options.maxFiles ?? 50;
  const result: SitemapResult = { urls: [], files: [], outOfScope: 0, duplicates: 0, capped: false, partial: false, problems: [] };
  const seen = new Set<string>();
  const queue = [sitemapUrl];
  const visited = new Set<string>();
  // An index can name millions of files: only as many are noted as can be read, and one more, which says that there were more.
  const noted = new Set(queue);

  while (queue.length > 0 && !result.capped) {
    const file = queue.shift()!;
    if (visited.has(file)) continue;
    visited.add(file);
    if (visited.size > maxFiles) {
      result.problems.push({ url: file, problem: `more than ${maxFiles} sitemap files; the rest were not read` });
      result.partial = true;
      break;
    }
    // The caller's limits are checked before every file, not only between
    // sitemaps: an index of many slow files stops where the limit falls.
    if (options.signal?.aborted || options.stop?.()) {
      result.problems.push({ url: file, problem: options.signal?.aborted ? "not read: the time allowed for reading sitemaps ran out" : "not read: the scan was stopped" });
      result.partial = true;
      break;
    }
    let parsed: ReturnType<typeof parseSitemap>;
    try {
      parsed = parseSitemap(await fetchText(file, g));
    } catch (error) {
      result.problems.push({ url: file, problem: error instanceof Error ? error.message : String(error) });
      // The first is the one that was asked for: whether there ought to be one is the caller's to judge.
      if (file !== sitemapUrl) result.partial = true;
      continue;
    }
    result.files.push(file);
    if (parsed.cut) {
      result.problems.push({ url: file, problem: `more than ${crawlConfig.sitemapMaxEntries} entries; the rest were not read` });
      result.partial = true;
    }
    if (parsed.kind === "index") {
      for (const entry of parsed.entries) {
        const next = normalizeUrl(entry.loc, { base: file });
        if (!next || noted.has(next)) continue;
        noted.add(next);
        queue.push(next);
        if (noted.size > maxFiles) break;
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
