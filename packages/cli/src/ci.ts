import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type { Browser } from "playwright";
import config from "../../../a11yblick.config.ts";
import { checkHelp } from "@a11yblick/db";
import { labelSet, loadRuleMap, readSitemap, scanPages, scoreSet } from "@a11yblick/scan-core";
import type { Finding, PageResult, RuleMap } from "@a11yblick/scan-core";
import { showScore } from "./summary.ts";

// `a11yblick ci` (design §17.1): the pages of a pull request's preview are
// scanned, and the same pages of the live site, on the same machine and at
// the same time. Only a scored failure the live site does not have is new.
// What the live site already has is counted and never held against the change.

export interface NewFailure {
  path: string;
  finding: Finding;
}
export interface Compared {
  path: string;
  /** compared: both read. new: not on the live site. unread: the preview's page could not be tested. no-baseline: the live one could not. */
  state: "compared" | "new" | "unread" | "no-baseline";
  reason: string | null;
  known: number;
  fresh: number;
}
export interface Comparison {
  pages: Compared[];
  fresh: NewFailure[];
  /** failures on pages whose live version could not be tested: they may be old or new */
  undecided: NewFailure[];
  known: number;
  /** scored failures of the live pages that the preview no longer has */
  gone: number;
}

const scoredFailures = (page: PageResult | undefined) => (page?.status === "scanned" ? page.findings.filter((f) => f.outcome === "failed" && f.scored) : []);
const missing = (page: PageResult | undefined) => page?.httpStatus === 404 || page?.httpStatus === 410;

/**
 * Match each failure of the preview with one of the live page: by
 * fingerprint, then by its HTML with the preview's address read as the live
 * one, then by its place (the element was edited and still fails). Each live
 * failure answers for one only, so a second copy of an old problem is new.
 */
export function compare(paths: string[], preview: Map<string, PageResult>, live: Map<string, PageResult>, origins: { preview: string; live: string }): Comparison {
  const html = (f: Finding) => `${f.check} ${f.landmark ?? ""} ${(f.snippet ?? f.nodePath ?? "").replaceAll(origins.preview, origins.live)}`;
  const place = (f: Finding) => `${f.check} ${f.nodePath ?? "page"}`;
  const print = (f: Finding) => f.fingerprint ?? html(f);
  // For a page that is new: a problem the live site has anywhere comes from a shared part, not from this change.
  const anywhere = new Set([...live.values()].flatMap((page) => scoredFailures(page).map(print)));
  const out: Comparison = { pages: [], fresh: [], undecided: [], known: 0, gone: 0 };
  for (const path of paths) {
    const now = preview.get(path);
    const was = live.get(path);
    if (!now || now.status !== "scanned") {
      out.pages.push({ path, state: "unread", reason: now ? `${now.status}${now.statusReason ? `: ${now.statusReason}` : ""}` : "not scanned", known: 0, fresh: 0 });
      continue;
    }
    const failures = scoredFailures(now);
    if (was?.status !== "scanned") {
      if (missing(was)) {
        const fresh = failures.filter((f) => !anywhere.has(print(f)));
        out.fresh.push(...fresh.map((finding) => ({ path, finding })));
        out.known += failures.length - fresh.length;
        out.pages.push({ path, state: "new", reason: null, known: failures.length - fresh.length, fresh: fresh.length });
      } else {
        out.undecided.push(...failures.map((finding) => ({ path, finding })));
        out.pages.push({ path, state: "no-baseline", reason: was ? `${was.status}${was.statusReason ? `: ${was.statusReason}` : ""}` : "not scanned", known: 0, fresh: 0 });
      }
      continue;
    }
    let left = failures;
    const old = scoredFailures(was);
    for (const key of [print, html, place]) {
      left = left.filter((f) => {
        const at = old.findIndex((o) => key(o) === key(f));
        if (at < 0) return true;
        old.splice(at, 1);
        return false;
      });
    }
    out.fresh.push(...left.map((finding) => ({ path, finding })));
    out.known += failures.length - left.length;
    out.gone += old.length;
    out.pages.push({ path, state: "compared", reason: null, known: failures.length - left.length, fresh: left.length });
  }
  return out;
}

/** At most `max` paths: one of each section of the site first, so each kind of page is seen, then the rest in order. */
export function choose(paths: string[], max: number): string[] {
  const all = [...new Set(paths)];
  if (all.length <= max) return all;
  const sections = new Set<string>();
  const first = all.filter((path) => {
    const [, section = "", next] = path.split("/");
    const key = next ? `${section}/*` : section === "" ? "/" : `*`;
    if (key === "*" || sections.has(key)) return false;
    sections.add(key);
    return true;
  });
  const chosen = new Set([...first, ...all].slice(0, first.length + all.length));
  return [...chosen].slice(0, max).sort((a, b) => all.indexOf(a) - all.indexOf(b));
}

export type Verdict = "clear" | "new-failures" | "undecided";
export interface CiResult {
  verdict: Verdict;
  comparison: Comparison;
  scores: { preview: number | null; live: number | null };
  /** pages the site has and this run left out */
  leftOut: number;
  origins: { preview: string; live: string };
}

/** Clear only when every page asked for was tested and nothing was left undecided. */
export function verdictOf(c: Comparison): Verdict {
  if (c.fresh.length) return "new-failures";
  return c.undecided.length || c.pages.length === 0 || c.pages.some((p) => p.state === "unread") ? "undecided" : "clear";
}

// Text from the scanned page goes into a comment on GitHub: in a fence longer
// than any in it, where nothing is a link, a heading or a mention.
function fenced(text: string, lang = ""): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = "`".repeat(longest + 1);
  return `${fence}${lang}\n${text}\n${fence}`;
}
const plain = (text: string) => text.replace(/[\r\n]+/g, " ").replace(/[\\`*_[\]<>|#@~]/g, (c) => `&#${c.charCodeAt(0)};`);
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

function describe({ path, finding }: NewFailure, map: RuleMap): string {
  const help = checkHelp(finding.check, map.checks[finding.check]?.title ?? finding.check);
  const where = finding.snippet ?? finding.nodePath;
  return [`#### ${plain(help.title)}`, `On ${plain(path)}, WCAG ${finding.criteria.join(", ")}. Found by ${finding.label === "own-check" ? "a11yblick's own check" : finding.foundBy.map((e) => (e === "axe" ? "axe-core" : "Alfa")).join(" and ")}.`, ...(where ? [fenced(where.slice(0, 1200), finding.snippet ? "html" : "")] : []), `**How to fix it:** ${help.fix}`].join("\n\n");
}

export function markdown(result: CiResult, map: RuleMap): string {
  const { comparison: c, scores, leftOut, origins, verdict } = result;
  const unread = c.pages.filter((p) => p.state === "unread");
  const noBase = c.pages.filter((p) => p.state === "no-baseline");
  const tested = c.pages.length - unread.length;
  const lines = [
    verdict === "new-failures" ? `### Accessibility: ${n(c.fresh.length, "new failure")}` : verdict === "clear" ? "### Accessibility: no new failures" : "### Accessibility: could not be fully checked",
    `${n(tested, "page")} of the [preview](${origins.preview}/) tested with two rule engines and compared with [the live site](${origins.live}/).`,
  ];
  if (c.fresh.length) {
    lines.push(...c.fresh.slice(0, config.ci.shownInReport).map((f) => describe(f, map)));
    if (c.fresh.length > config.ci.shownInReport) lines.push(`And ${c.fresh.length - config.ci.shownInReport} more.`);
  }
  if (c.undecided.length) lines.push(`**Old or new is not known** for ${n(c.undecided.length, "failure")}: the live version of ${n(noBase.length, "page")} could not be tested.`, ...c.undecided.slice(0, config.ci.shownInReport).map((f) => describe(f, map)));
  if (unread.length) lines.push(`**Not tested:**\n\n${unread.map((p) => `- ${plain(p.path)} (${plain(p.reason ?? "")})`).join("\n")}`);
  const facts = [`Automated WCAG 2.1 AA score of these pages: live ${showScore(scores.live)}, preview ${showScore(scores.preview)}.`];
  if (c.known) facts.push(`${n(c.known, "failure")} the live site already has ${c.known === 1 ? "is" : "are"} not counted against this change.`);
  if (c.gone) facts.push(`${n(c.gone, "failure")} of the live site ${c.gone === 1 ? "is" : "are"} gone in the preview.`);
  if (leftOut) facts.push(`${n(leftOut, "more page")} of the site ${leftOut === 1 ? "was" : "were"} not tested.`);
  lines.push(facts.join(" "), `<sub>a11yblick ${config.instance.version}. Automated checks find some accessibility problems, not all of them; a person still has to check the rest.</sub>`);
  return lines.join("\n\n") + "\n";
}

export interface CiOptions {
  preview: string;
  live: string;
  /** paths to compare; none: the preview's sitemap */
  paths?: string[];
  sitemap?: string;
  max?: number;
  concurrency?: number;
  /** the sites are on this machine or a private network */
  local?: boolean;
  out?: string;
  log?: (line: string) => void;
}

export async function ci(browser: Browser, options: CiOptions): Promise<CiResult> {
  const origins = { preview: new URL(options.preview).origin, live: new URL(options.live).origin };
  const map = loadRuleMap();
  let paths = options.paths ?? [];
  let found = paths.length;
  if (paths.length === 0) {
    // The preview's own sitemap, so that a page the change adds is in it. It
    // names pages, and further sitemap files, by the live site's address.
    const swap = (url: string) => (url.startsWith(origins.live + "/") ? origins.preview + url.slice(origins.live.length) : url);
    const read = await readSitemap(origins.preview + (options.sitemap ?? "/sitemap.xml"), { baseUrl: origins.live + "/", ...(options.local ? { allowPrivateHosts: true } : {}), fetch: (input, init) => fetch(swap(String(input instanceof Request ? input.url : input)), init) });
    const all = read.urls.map(({ loc }) => new URL(loc)).map((u) => u.pathname + u.search);
    if (all.length === 0) throw new Error(`no pages in the preview's sitemap${read.problems.length ? ` (${JSON.stringify(read.problems[0])})` : ""}; name them with --page`);
    found = new Set(all).size;
    paths = choose(all, options.max ?? config.ci.maxPages);
  }
  const urls = [...paths.map((p) => origins.preview + p), ...paths.map((p) => origins.live + p)];
  const pages = await scanPages(browser, urls, {
    ruleMap: map,
    concurrency: options.concurrency ?? config.ci.concurrency,
    refusePaths: [...config.ci.refusePaths],
    onPage: (page) => options.log?.(`${page.status === "scanned" ? showScore(page.score?.score ?? null).padStart(5) : page.status}  ${page.url}`),
  });
  const half = (from: number) => pages.slice(from, from + paths.length);
  const [now, was] = [half(0), half(paths.length)];
  labelSet(now, map);
  labelSet(was, map);
  const byPath = (list: PageResult[]) => new Map(paths.map((path, i) => [path, list[i]!]));
  const comparison = compare(paths, byPath(now), byPath(was), origins);
  // The two scores are of the same pages: those read on both sides.
  const both = paths.map((_, i) => i).filter((i) => now[i]!.status === "scanned" && was[i]!.status === "scanned");
  const score = (list: PageResult[]) => scoreSet(both.map((i) => list[i]!), map).score;
  const result: CiResult = { verdict: verdictOf(comparison), comparison, scores: { preview: score(now), live: score(was) }, leftOut: Math.max(0, found - paths.length), origins };
  if (options.out) {
    const dir = resolve(options.out);
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/report.md`, markdown(result, map));
    writeFileSync(`${dir}/result.json`, JSON.stringify(result, null, 2) + "\n");
  }
  return result;
}
