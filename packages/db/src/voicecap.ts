import { maskText, shorten } from "@a11yblick/scan-core/light";
import config from "../../../a11yblick.config.ts";
import { stored, storedRecord, storedTexts } from "./stored.ts";
import type { Db } from "./open.ts";
import { csv, latestPages } from "./views.ts";
import type { Csv } from "./views.ts";

// What NVDA, a screen reader, said on a page, from the reports Voicecap
// publishes. It is shown beside the page's results with the day it was read,
// and is never in the score: a program had NVDA read the page and kept what
// it said. Nobody is said to have listened.

export interface ReadPage {
  key: string;
  /** the day NVDA read it, YYYY-MM-DD; null when the report does not say */
  readOn: string | null;
  /** false when the reading stopped before the end, or did not happen */
  complete: boolean;
  result: string | null;
  /** lines spoken: reading through, moving by heading, and by the Tab key */
  lines: { read: number; headings: number; tab: number };
  firstLines: string[];
  /** what Voicecap flagged in what was said */
  problems: number;
  /** what a person who reviewed what was said decided, as Voicecap records it; null when nobody has */
  review: Review | null;
}

export type Review = "reviewed" | "issue" | "fixed";

/** How the pages were chosen, when the report read a sample of a large site. */
export interface Sample {
  /** pages in the site's sitemap when they were chosen */
  sitePages: number;
  /** the groups of page in it, by address: how many there are, and how many were read */
  kinds: { name: string; pages: number; read: number }[];
  /** pages picked at random */
  random: number;
  /** the report says it followed W3C's method, WCAG-EM */
  wcagEm: boolean;
}

export interface Reading {
  address: string;
  screenReader: string;
  madeAt: string;
  copyNote: string | null;
  sample: Sample | null;
  /** the report declares no sample: Voicecap leaves the field out, or null */
  unsampled: boolean;
  pages: ReadPage[];
}

/** Characters in an address that is still taken for one. */
const ADDRESS_MAX = 2_000;

type Json = Record<string, unknown>;
const record = (value: unknown): Json => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {});
const text = (value: unknown, limit = 300): string | null => (typeof value === "string" && value.trim() ? shorten(maskText(value.slice(0, limit * 4).trim()), limit) : null);
const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

function web(address: string, base?: string): URL | null {
  const url = URL.parse(address, base);
  return url && (url.protocol === "https:" || url.protocol === "http:") ? url : null;
}

/** One name for a page however its address is written: no scheme, no last slash, no fragment. */
export function pageKey(address: string, base?: string): string | null {
  const url = web(address, base);
  if (!url) return null;
  // By hand: a pattern for "the last slashes" starts again at every slash there is.
  let end = url.pathname.length;
  while (end > 0 && url.pathname[end - 1] === "/") end--;
  return `${url.host}${url.pathname.slice(0, end)}${url.search}`;
}

/** The report's own words for a decision. One about words that have changed since is none about these. */
function reviewOf(chips: unknown): Review | null {
  if (!Array.isArray(chips) || chips.includes("Changed since review")) return null;
  if (chips.includes("Issue found")) return "issue";
  if (chips.includes("Fixed")) return "fixed";
  return chips.some((c) => typeof c === "string" && (c === "Reviewed, no issues" || /^Checked by .+: not an issue$/.test(c))) ? "reviewed" : null;
}

/** The kinds of page a sample may have before the rest are left out. */
const KINDS_MAX = 100;

/** What to call a group of pages: its name in the report, or where its pages are. */
function kindName(name: unknown, pattern: unknown): string | null {
  const named = text(name, 80);
  const under = text(pattern, 120)?.replace(/\*$/, "") ?? null;
  if (named && named !== "one-off") return named;
  return under === null ? named : under === "/" ? "Pages at the top level of the site" : `Pages under ${under}`;
}

function sampleOf(report: Json): Sample | null {
  const s = record(report.sample);
  if (!Array.isArray(s.types)) return null;
  const kinds = s.types.slice(0, KINDS_MAX).flatMap((item) => {
    const t = record(item);
    const name = kindName(t.name, t.pattern);
    return name && count(t.onSite) ? [{ name, pages: count(t.onSite), read: Math.min(count(t.sampled), count(t.onSite)) }] : [];
  });
  if (!kinds.length || !count(s.sitePages)) return null;
  const random = (report.pages as unknown[]).slice(0, config.voicecap.maxPages).filter((p) => /^random\b/.test(String(record(p).chosen ?? ""))).length;
  return { sitePages: count(s.sitePages), kinds, random, wcagEm: Array.isArray(s.said) && s.said.some((line) => typeof line === "string" && line.includes("WCAG-EM")) };
}

/** As it was kept: the worker can write to where it is, so it is read field by field. */
function storedSample(value: string | null): Sample | null {
  if (value === null) return null;
  const s = storedRecord(value);
  const kinds = (Array.isArray(s.kinds) ? s.kinds : []).slice(0, KINDS_MAX).flatMap((item) => {
    const k = record(item);
    const name = text(k.name, 140);
    return name && count(k.pages) ? [{ name, pages: count(k.pages), read: count(k.read) }] : [];
  });
  return kinds.length && count(s.sitePages) ? { sitePages: count(s.sitePages), kinds, random: count(s.random), wcagEm: s.wcagEm === true } : null;
}

/** A Voicecap report as we keep it, or null when it is not one we know how to read. */
export function parseReading(report: unknown): Reading | null {
  const r = record(report);
  if (r.schemaVersion !== 1 || r.kind !== "voicecap-report" || typeof r.siteAddress !== "string" || r.siteAddress.length > ADDRESS_MAX || !Array.isArray(r.pages)) return null;
  const site = web(r.siteAddress);
  if (!site) return null;
  const pages = new Map<string, ReadPage>();
  for (const item of r.pages) {
    const p = record(item);
    const url = typeof p.path === "string" && p.path.length <= ADDRESS_MAX ? web(p.path, site.href) : null;
    if (!url || url.host !== site.host) continue;
    if (pages.size >= config.voicecap.maxPages) break;
    const key = pageKey(url.href)!;
    const spoken = record(p.captured);
    const day = /^(\d{4}-\d{2}-\d{2})/.exec(String(record(p.transcriptsFrom).run ?? ""))?.[1] ?? null;
    pages.set(key, {
      key,
      readOn: day,
      complete: p.status === "transcribed" && !p.readStopped,
      result: text(p.readStopped) ?? text(p.result),
      lines: { read: count(spoken.read), headings: count(spoken.headings), tab: count(spoken.tab) },
      firstLines: (Array.isArray(p.firstLines) ? p.firstLines : []).slice(0, 5).map((line) => text(line)).filter((line) => line !== null),
      problems: Array.isArray(p.flags) ? p.flags.length : 0,
      review: reviewOf(p.review),
    });
  }
  return { address: site.href, screenReader: text(r.screenReader, 40) ?? "A screen reader", madeAt: text(record(r.generated).at, 40) ?? "", copyNote: text(r.readCopyNote), sample: sampleOf(r), unsampled: r.sample === null || r.sample === undefined, pages: [...pages.values()] };
}

/** Keep a report in place of the last one for the same address. */
export function keepReading(db: Db, reading: Reading, from: { url: string; shared: string }, now: Date = new Date()): void {
  db.exec("begin immediate");
  try {
    db.prepare("delete from voicecap_pages where address = ?").run(reading.address);
    db.prepare("delete from voicecap_reports where address = ?").run(reading.address);
    db.prepare("insert into voicecap_reports (address, report_url, shared, made_at, screen_reader, copy_note, sample, fetched_at) values (?, ?, ?, ?, ?, ?, ?, ?)").run(reading.address, from.url, from.shared, reading.madeAt, reading.screenReader, reading.copyNote, reading.sample ? JSON.stringify(reading.sample) : reading.unsampled ? "{}" : null, now.toISOString());
    const add = db.prepare("insert into voicecap_pages (address, page_key, read_on, complete, result, lines, first_lines, problems, review) values (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    for (const p of reading.pages) add.run(reading.address, p.key, p.readOn, p.complete ? 1 : 0, p.result, JSON.stringify(p.lines), JSON.stringify(p.firstLines), p.problems, p.review);
    db.exec("commit");
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

/** The reports held, and the stamp each had, so that an unchanged one is not fetched again. */
export function readingsKept(db: Db): { address: string; shared: string }[] {
  return (db.prepare("select address, shared from voicecap_reports order by address").all() as { address: string; shared: string }[]).map((r) => ({ ...r }));
}

export interface PageReading extends Omit<ReadPage, "key"> {
  screenReader: string;
  copyNote: string | null;
  reportUrl: string;
}

interface Row {
  read_on: string | null;
  complete: number;
  result: string | null;
  lines: string;
  first_lines: string;
  problems: number;
  review: string | null;
  screen_reader: string;
  copy_note: string | null;
  report_url: string;
}

/** The newest reading of one address: two reports can hold the same page. */
function newest(db: Db): (url: string) => PageReading | null {
  const find = db.prepare("select p.*, r.screen_reader, r.copy_note, r.report_url from voicecap_pages p join voicecap_reports r on r.address = p.address where p.page_key = ? order by coalesce(p.read_on, '') desc, p.address limit 1");
  return (url) => {
    const key = pageKey(url);
    const row = key === null ? undefined : (find.get(key) as Row | undefined);
    if (!row) return null;
    const lines = storedRecord(row.lines);
    return {
      readOn: row.read_on,
      complete: row.complete === 1,
      result: row.result,
      lines: { read: count(lines.read), headings: count(lines.headings), tab: count(lines.tab) },
      firstLines: storedTexts(stored(row.first_lines)),
      problems: row.problems,
      review: row.review === "reviewed" || row.review === "issue" || row.review === "fixed" ? row.review : null,
      screenReader: row.screen_reader,
      copyNote: row.copy_note,
      reportUrl: row.report_url,
    };
  };
}

/** What NVDA said on a page, or null when no report has it. */
export function pageReading(db: Db, pageId: number): PageReading | null {
  const page = db.prepare("select url from pages where id = ?").get(pageId) as { url: string } | undefined;
  return page ? newest(db)(page.url) : null;
}

function pagesOf(db: Db, siteId: number): { id: number; url: string; reading: PageReading | null }[] {
  const find = newest(db);
  // The pages its score is made of: not one that is gone, or that the site's settings leave out.
  return latestPages(db, siteId).filter((p) => p.included).map((p) => ({ id: p.pageId, url: p.url, reading: find(p.url) }));
}

export interface SiteReadings {
  screenReader: string;
  /** pages of this site it read to the end */
  pages: number;
  /** pages in this site's score */
  of: number;
  /** pages where the reading stopped or did not happen */
  incomplete: number;
  /** the first pages that no report has, and how many there are */
  notRead: { id: number; url: string }[];
  notReadCount: number;
  problemPages: number;
  /** of the pages read to the end, how many a person has reviewed what was said on, and on how many of those an issue stands */
  reviewed: number;
  reviewIssues: number;
  first: string | null;
  last: string | null;
  copyNote: string | null;
  /** how its pages were chosen, when one report has them all and read a sample */
  sample: Sample | null;
  /** pages on the list Voicecap was given, when the report declares no sample and NVDA read every one to the end */
  wholeList: number | null;
  reports: string[];
}

/** How much of a site NVDA has read, or null when no report has any page of it. */
export function siteReadings(db: Db, siteId: number): SiteReadings | null {
  if (!db.prepare("select 1 from voicecap_reports limit 1").get()) return null;
  const all = pagesOf(db, siteId);
  const read = all.map((p) => p.reading).filter((r) => r !== null);
  if (!read.length) return null;
  const without = all.filter((p) => p.reading === null);
  const reports = [...new Set(read.map((r) => r.reportUrl))];
  const from = reports.length === 1 ? (db.prepare("select sample, (select count(*) from voicecap_pages p where p.address = r.address) as listed, (select count(*) from voicecap_pages p where p.address = r.address and p.complete = 1) as finished from voicecap_reports r where report_url = ? limit 1").get(reports[0]!) as { sample: string | null; listed: number; finished: number } | undefined) : undefined;
  const days = read.map((r) => r.readOn).filter((d) => d !== null).sort();
  return {
    screenReader: read[0]!.screenReader,
    pages: read.filter((r) => r.complete).length,
    of: all.length,
    incomplete: read.filter((r) => !r.complete).length,
    notRead: without.slice(0, 20).map(({ id, url }) => ({ id, url })),
    notReadCount: without.length,
    problemPages: read.filter((r) => r.problems > 0).length,
    reviewed: read.filter((r) => r.complete && r.review !== null).length,
    reviewIssues: read.filter((r) => r.complete && r.review === "issue").length,
    first: days[0] ?? null,
    last: days.at(-1) ?? null,
    copyNote: read.find((r) => r.copyNote)?.copyNote ?? null,
    sample: storedSample(from?.sample ?? null),
    wholeList: from?.sample === "{}" && from.listed === from.finished ? from.listed : null,
    reports,
  };
}

const REVIEWED: Record<Review, string> = { reviewed: "yes, no issues", issue: "yes, issue found", fixed: "yes, issue fixed" };

/** Every page of the site, and whether a screen reader has read it. `link` says which report addresses may be given: the worker can write to where they are kept. */
export function exportReadings(db: Db, siteId: number, now: Date = new Date(), link: (address: string) => string | null = (address) => address): Csv {
  const not = siteReadings(db, siteId)?.sample ? "no, not in the sample" : "no";
  const rows = pagesOf(db, siteId).map(({ url, reading: r }) => (r ? [url, r.complete ? "yes" : "not to the end", r.readOn ?? "", r.screenReader, r.problems, r.lines.read, r.lines.headings, r.lines.tab, r.firstLines.join(" / "), r.copyNote ?? r.result ?? "", link(r.reportUrl) ?? "", r.review ? REVIEWED[r.review] : "no"] : [url, not, "", "", "", "", "", "", "", "", "", ""]));
  return csv(db, siteId, "screen-reader", ["page URL", "read by a screen reader", "read on", "screen reader", "problems Voicecap flagged", "lines spoken reading through", "lines spoken by heading", "lines spoken by Tab key", "first lines spoken", "note", "Voicecap report", "reviewed by a person"], rows, now);
}
