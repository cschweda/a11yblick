import { finishScan, pruneSite, saveFocus, saveUnread, saveShot, siteScore, startScan, storeModuleRun, storePage, syncChecks, upsertSite, versionsChanged } from "@a11yblick/db";
import type { Db, SiteScore, StoredPage } from "@a11yblick/db";
import { runModules } from "@a11yblick/module-api";
import type { Module } from "@a11yblick/module-api";
import { labelSet, loadRuleMap, loadTrust, normalizeUrl, readSitemap, scanPage, scanVersions } from "@a11yblick/scan-core";
import type { PageResult, PageStatus, RuleMap, ScanOptions, SitemapResult, TrustTable } from "@a11yblick/scan-core";
import type { Browser } from "playwright";

// A sequential scan of one site (design §16, Phase 1): pages one at a time,
// each stored as soon as it is done, so a scan that is interrupted has lost
// nothing but the page it was on. The worker, its queue and concurrency
// arrive in Phase 2 and call the same storage.
//
// Not here yet: the egress proxy (design §10.1). The sitemap reader refuses
// private addresses itself, but the pages are loaded by Chromium, and until
// Phase 2 puts the proxy in front of it nothing filters where a page's own
// redirects and subresources go. This command is for a person scanning a
// site they chose, from their own machine; it is not the hosted scanner.

export interface ScanSiteOptions {
  /** the site's base address; identifies the site */
  baseUrl: string;
  name?: string;
  /** where the pages come from: a sitemap, or a list */
  sitemap?: string;
  urls?: string[];
  /** folder for page pictures (design §5.6); none are taken without it */
  shots?: string;
  /** scan at most this many pages */
  max?: number;
  contentSelector?: string;
  modules?: Module[];
  ruleMap?: RuleMap;
  trust?: TrustTable;
  /** passed to every page scan (HAR replay, limits) */
  scan?: Pick<ScanOptions, "limits" | "markers">;
  /** HAR file per URL, for scanning a recorded site offline */
  hars?: Record<string, string>;
  fetch?: typeof fetch;
  /** the site is on this machine or a private network (a development server) */
  allowPrivateHosts?: boolean;
  onPage?: (page: PageResult, stored: StoredPage, index: number, total: number) => void;
}

export interface ScanSiteResult {
  siteId: number;
  scanId: number;
  pages: number;
  byStatus: Partial<Record<PageStatus, number>>;
  opened: number;
  stillOpen: number;
  fixed: number;
  notReported: number;
  regressed: number;
  pageGone: number;
  score: SiteScore;
  sitemap: SitemapResult | null;
  moduleProblems: { url: string; module: string; status: string; error: string | null }[];
}

export async function scanSite(db: Db, browser: Browser, options: ScanSiteOptions): Promise<ScanSiteResult> {
  const map = options.ruleMap ?? loadRuleMap();
  const trust = options.trust ?? loadTrust();
  const baseUrl = normalizeUrl(options.baseUrl);
  if (!baseUrl) throw new Error(`not a web address: ${options.baseUrl}`);

  let sitemap: SitemapResult | null = null;
  let urls: string[];
  if (options.sitemap) {
    sitemap = await readSitemap(options.sitemap, { baseUrl, ...(options.max !== undefined ? { max: options.max } : {}), ...(options.fetch ? { fetch: options.fetch } : {}), ...(options.allowPrivateHosts ? { allowPrivateHosts: true } : {}) });
    urls = sitemap.urls.map((entry) => entry.loc);
    if (urls.length === 0) {
      const why = sitemap.problems.map((p) => `${p.url}: ${p.problem}`).join("; ") || `it lists no pages under ${baseUrl}`;
      throw new Error(`nothing to scan from ${options.sitemap}: ${why}`);
    }
  } else {
    const seen = new Set<string>();
    urls = [];
    for (const raw of options.urls ?? []) {
      const url = normalizeUrl(raw);
      if (url && !seen.has(url)) {
        seen.add(url);
        urls.push(url);
      }
    }
    if (options.max !== undefined) urls = urls.slice(0, options.max);
    if (urls.length === 0) throw new Error("nothing to scan: give a sitemap or a list of pages");
  }

  const site = upsertSite(db, {
    name: options.name ?? new URL(baseUrl).hostname,
    baseUrl,
    ...(options.sitemap ? { sitemapUrls: [options.sitemap] } : {}),
    ...(options.contentSelector !== undefined ? { contentSelector: options.contentSelector } : {}),
    ...(options.modules ? { enabledModules: options.modules.map((m) => m.id) } : {}),
  });
  syncChecks(db, map);
  const scanId = startScan(db, site.id, { type: options.sitemap ? "full" : "urls", trigger: "user", versions: scanVersions(browser, map, trust), pagesFound: urls.length });
  const changed = versionsChanged(db, scanId);
  const contentSelector = options.contentSelector ?? site.content_selector ?? undefined;

  const result: ScanSiteResult = { siteId: site.id, scanId, pages: 0, byStatus: {}, opened: 0, stillOpen: 0, fixed: 0, notReported: 0, regressed: 0, pageGone: 0, score: siteScore(db, site.id), sitemap, moduleProblems: [] };
  try {
    for (const [index, url] of urls.entries()) {
      const har = options.hars?.[url];
      const page = await scanPage(browser, url, {
        ...options.scan,
        ruleMap: map,
        trust,
        scopeHosts: [new URL(baseUrl).hostname, `www.${new URL(baseUrl).hostname.replace(/^www\./, "")}`, new URL(baseUrl).hostname.replace(/^www\./, "")],
        ...(contentSelector ? { contentSelector } : {}), ...(site.press_first ? { pressFirst: site.press_first } : {}),
        ...(har ? { har } : {}),
        ...(options.shots ? { screenshot: true } : {}),
      });
      labelSet([page], map);
      // The core result is stored first, in its own transaction. Whatever a
      // module does afterwards cannot touch it.
      const stored = storePage(db, site.id, scanId, page, { map, versionsChanged: changed });
      if (options.shots && page.screenshot) {
        saveShot(db, options.shots, site.id, stored.pageId, scanId, page.screenshot);
        saveFocus(options.shots, site.id, stored.pageId, page.focus ?? []);
        saveUnread(options.shots, site.id, stored.pageId, [...(page.imageText?.pictures ?? []), ...(page.tooWide?.pictures ?? [])]);
      }
      result.pages++;
      result.byStatus[page.status] = (result.byStatus[page.status] ?? 0) + 1;
      result.opened += stored.opened;
      result.stillOpen += stored.stillOpen;
      result.fixed += stored.fixed;
      result.notReported += stored.notReported;
      result.regressed += stored.regressed;
      result.pageGone += stored.pageGone;

      if (options.modules?.length && page.status === "scanned") {
        const runs = await runModules(options.modules, { site: { id: site.id, name: site.name, baseUrl }, page });
        for (const run of runs) {
          try {
            storeModuleRun(db, scanId, stored.pageId, run);
          } catch (error) {
            result.moduleProblems.push({ url, module: run.moduleId, status: "not stored", error: error instanceof Error ? error.message : String(error) });
            continue;
          }
          if (run.status !== "ok") result.moduleProblems.push({ url, module: run.moduleId, status: run.status, error: run.error });
        }
      }
      options.onPage?.(page, stored, index, urls.length);
    }
    finishScan(db, scanId, "completed");
    pruneSite(db, site.id);
  } catch (error) {
    finishScan(db, scanId, "failed");
    throw error;
  }
  result.score = siteScore(db, site.id);
  return result;
}

/** A plain-text account of a site scan. Never says "compliant". */
export function siteSummary(db: Db, result: ScanSiteResult): string {
  const s = result.score;
  const lines: string[] = [];
  const statuses = Object.entries(result.byStatus).map(([status, n]) => `${n} ${status}`).join(", ");
  lines.push(`Scan ${result.scanId}: ${result.pages} pages (${statuses})`);
  if (result.sitemap) {
    const sm = result.sitemap;
    lines.push(`  sitemap: ${sm.files.length} file${sm.files.length === 1 ? "" : "s"}, ${sm.urls.length} pages${sm.capped ? " (cut short by --max)" : ""}, ${sm.outOfScope} outside the site, ${sm.duplicates} duplicates`);
    for (const problem of sm.problems) lines.push(`  sitemap problem: ${problem.url}: ${problem.problem}`);
  }
  lines.push(
    s.score === null
      ? `  Automated WCAG 2.1 AA score: — (${s.why})`
      : `  Automated WCAG 2.1 AA score: ${s.score.toFixed(1)}${s.provisional ? ` PROVISIONAL (${s.pagesNotRead} more pages could not be read)` : ""}  (${s.passed} page-criterion pairs passed, ${s.failed} failed; ${s.needsReview} need review; ${s.pagesIncluded} pages included, ${s.pagesExcluded.length} excluded` +
          (s.falsePositives ? `; ${s.falsePositives} marked false positive` : "") +
          ")",
  );
  lines.push(`  occurrences this scan: ${result.opened} new, ${result.stillOpen} still open, ${result.fixed} fixed, ${result.notReported ? `${result.notReported} no longer reported since the tests changed, ` : ""}${result.regressed} back after a fix, ${result.pageGone} on pages now gone`);
  const issues = db.prepare("select case when by_update = 1 then 'not-reported' else state end as state, scored, count(*) as n from issues where site_id = ? group by 1, 2").all(result.siteId) as { state: string; scored: number; n: number }[];
  const count = (state: string, scored: number) => issues.filter((i) => i.state === state && i.scored === scored).reduce((n, i) => n + i.n, 0);
  lines.push(`  issues: ${count("open", 1)} open that affect the score, ${count("open", 0)} open that do not (AAA, best practice), ${count("fixed", 1) + count("fixed", 0)} fixed, ${count("not-reported", 1) + count("not-reported", 0)} no longer reported since the tests changed, ${count("page-gone", 1) + count("page-gone", 0)} on pages now gone`);
  const top = db
    .prepare(
      "select i.check_id, i.criteria, i.label, i.owner, count(o.id) as n, count(distinct o.page_id) as pages from issues i join occurrences o on o.issue_id = i.id and o.state = 'open' where i.site_id = ? and i.state = 'open' and i.scored = 1 group by i.id order by n desc, i.id limit 10",
    )
    .all(result.siteId) as { check_id: string; criteria: string; label: string | null; owner: string | null; n: number; pages: number }[];
  for (const issue of top) {
    lines.push(`    ${issue.check_id} [${(JSON.parse(issue.criteria) as string[]).join(", ")}]: ${issue.n} occurrence${issue.n === 1 ? "" : "s"} on ${issue.pages} page${issue.pages === 1 ? "" : "s"}${issue.owner ? `, ${issue.owner}` : ""}${issue.label && issue.label !== "new" ? `, ${issue.label}` : ""}`);
  }
  for (const problem of result.moduleProblems) lines.push(`  module ${problem.module} ${problem.status} on ${problem.url}: ${problem.error ?? ""}`);
  return lines.join("\n");
}
