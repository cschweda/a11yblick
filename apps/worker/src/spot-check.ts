import { crawl as crawlConfig } from "../../../a11yblick.config.ts";
import { claimSpotCheck, engineNotes, finishSpotCheck } from "@a11yblick/db";
import type { Db, EngineNote, SiteRow, SpotCheck } from "@a11yblick/db";
import { LIMITS, labelSet, scanPage } from "@a11yblick/scan-core";
import type { PageResult, PopUp, RuleMap, ScanOptions, SitePass, TrustTable } from "@a11yblick/scan-core";
import type { Browsers } from "./browsers.ts";
import { readRobots, refusal, rulesFor } from "./crawl.ts";
import type { DiscoverOptions } from "./crawl.ts";
import { cookiesOf, hostsOf } from "./run-scan.ts";

// A spot check (design §6.2): one address, scanned now, ahead of the queue.
// "Did my fix work?" Nothing it finds is written to the site: not to its
// score, its history, its pages or its issues. The whole result goes into
// the spot check's own row, with a comparison against what the last scan
// has on record for that page.

export interface SpotFinding {
  check: string;
  nodePath: string | null;
  snippet: string | null;
  outcome: string;
  label: string;
  foundBy: string[];
  criteria: string[];
  scored: boolean;
  owner: string | null;
  fingerprint: string | null;
  /** what each engine said about it */
  notes: EngineNote[];
}

export interface SpotResult {
  url: string;
  finalUrl: string | null;
  status: string;
  statusReason: string | null;
  title: string | null;
  score: { passed: number; failed: number; needsReview: number; /** the page's figure: 99.9 at most while something is left to do (§7.2) */ value?: number | null } | null;
  /** a box that stood in front of the page (§5.15) */
  popUp?: PopUp;
  criteria: { criterion: string; outcome: string }[];
  findings: SpotFinding[];
  comparison: unknown[];
  /** against the open findings the last scan recorded for this page; null when the page is not on record */
  against: null | {
    lastScanned: string | null;
    /** on record as open, not found now */
    gone: { issueId: number; check: string; nodePath: string | null; scored: boolean }[];
    /** on record as open, found again */
    still: { issueId: number; check: string; nodePath: string | null; scored: boolean }[];
    /** found now, not on record */
    added: { check: string; nodePath: string | null; scored: boolean }[];
  };
  versions: unknown;
}

const key = (fingerprint: string | null, nodePath: string | null) => `${fingerprint ?? "?"}\u0000${nodePath ?? ""}`;

export function summarize(db: Db, siteId: number | null, page: PageResult): SpotResult {
  const findings: SpotFinding[] = page.findings
    .filter((f) => f.outcome !== "passed")
    .map((f) => ({ check: f.check, nodePath: f.nodePath, snippet: f.snippet, outcome: f.outcome, label: f.label, foundBy: f.foundBy, criteria: f.criteria, scored: f.scored, owner: f.kind, fingerprint: f.fingerprint, notes: engineNotes(f) }));
  let against: SpotResult["against"] = null;
  const known = siteId === null ? undefined : (db.prepare("select id from pages where site_id = ? and url = ?").get(siteId, page.url) as { id: number } | undefined);
  if (known && page.status === "scanned") {
    const recorded = db
      .prepare("select i.id as issue_id, i.fingerprint, i.check_id, i.scored, o.node_path from occurrences o join issues i on i.id = o.issue_id where o.page_id = ? and o.state = 'open' and i.state in ('open', 'acknowledged')")
      .all(known.id) as { issue_id: number; fingerprint: string; check_id: string; scored: number; node_path: string | null }[];
    const now = new Set(findings.filter((f) => f.outcome === "failed").map((f) => key(f.fingerprint, f.nodePath)));
    const before = new Set(recorded.map((r) => key(r.fingerprint, r.node_path)));
    const last = db.prepare("select r.created_at from page_results r where r.page_id = ? order by r.id desc limit 1").get(known.id) as { created_at: string } | undefined;
    const item = (r: (typeof recorded)[number]) => ({ issueId: r.issue_id, check: r.check_id, nodePath: r.node_path, scored: r.scored === 1 });
    against = {
      lastScanned: last?.created_at ?? null,
      gone: recorded.filter((r) => !now.has(key(r.fingerprint, r.node_path))).map(item),
      still: recorded.filter((r) => now.has(key(r.fingerprint, r.node_path))).map(item),
      added: findings.filter((f) => f.outcome === "failed" && !before.has(key(f.fingerprint, f.nodePath))).map((f) => ({ check: f.check, nodePath: f.nodePath, scored: f.scored })),
    };
  }
  return {
    url: page.url,
    finalUrl: page.finalUrl,
    status: page.status,
    statusReason: page.statusReason,
    title: page.title,
    score: page.score ? { passed: page.score.passed, failed: page.score.failed, needsReview: page.score.needsReview, value: page.score.score } : null,
    ...(page.popUp ? { popUp: page.popUp } : {}),
    criteria: (page.score?.criteria ?? []).filter((c) => c.outcome !== "notApplicable").map((c) => ({ criterion: c.criterion, outcome: c.outcome })),
    findings,
    comparison: page.engineComparison ?? [],
    against,
    versions: page.versions,
  };
}

export interface SpotOptions {
  db: Db;
  browsers: Browsers;
  map: RuleMap;
  trust: TrustTable;
  scan?: Partial<ScanOptions>;
  /** how robots.txt is fetched: through the egress proxy, as in a scan */
  net?: DiscoverOptions;
  /** what opens a site that stands behind one password (design §17.4) */
  pass?: (site: { id: number; base_url: string }) => Promise<SitePass | null>;
  log: (event: Record<string, unknown>) => void;
}

type Rules = Pick<SiteRow, "base_url" | "scope" | "page_cap" | "depth_cap" | "hash_routing" | "robots_override" | "robots_reason" | "content_selector" | "press_first">;

/** A page that belongs to no site is checked as its server's only page: robots.txt is obeyed, and there is nobody to set it aside. */
export const noSite = (url: string): Rules => ({ base_url: new URL("/", url).toString(), scope: "{}", page_cap: null, depth_cap: null, hash_routing: 0, robots_override: 0, robots_reason: null, content_selector: null, press_first: null });

/** Take the oldest waiting spot check, if there is one, and run it. Resolves when it is done. */
export async function runSpotCheck(options: SpotOptions): Promise<SpotCheck | null> {
  const { db } = options;
  const check = claimSpotCheck(db);
  if (!check) return null;
  options.log({ event: "spot-check", id: check.id, url: check.url });
  try {
    const site = check.siteId === null ? noSite(check.url) : (db.prepare("select * from sites where id = ? and deleting_at is null").get(check.siteId) as SiteRow | undefined);
    if (!site) throw new Error("the site no longer exists");
    // The same gate as a scan (§6.1): the site's scope and its robots.txt
    // decide what may be fetched, whoever asks and however.
    const pass = check.siteId === null ? null : ((await options.pass?.({ id: check.siteId, base_url: site.base_url })) ?? null);
    const robots = await readRobots(site, { ...options.net, ...(pass ? { pass } : {}), signal: AbortSignal.timeout(crawlConfig.robotsBudgetSpotMs) }, []);
    const refused = refusal(check.url, rulesFor(site, robots));
    if (refused) throw new Error(`not checked: ${refused}`);
    const contentSelector = site.content_selector ?? undefined;
    const usual = options.scan?.limits ?? LIMITS;
    const limits = { ...usual, pageMs: Math.min(usual.pageMs ?? Infinity, crawlConfig.spotPageMs) };
    const pageOptions: ScanOptions = { ...options.scan, limits, ruleMap: options.map, trust: options.trust, scopeHosts: hostsOf(site.base_url), ...(contentSelector ? { contentSelector } : {}), ...(site.press_first ? { pressFirst: site.press_first } : {}), ...(pass ? { cookies: cookiesOf(pass) } : {}) };
    const page = await options.browsers.use((browser) => scanPage(browser, check.url, pageOptions));
    labelSet([page], options.map);
    finishSpotCheck(db, check, { result: summarize(db, check.siteId, page) });
  } catch (error) {
    finishSpotCheck(db, check, { error: error instanceof Error ? error.message.split("\n")[0]! : String(error) });
  }
  return check;
}
