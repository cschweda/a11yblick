import { freeSlug } from "./site-names.ts";
import { counting } from "./count.ts";
import { crossStands } from "./cross-pass.ts";
import { alikeFallen, focusStands } from "./focus-pass.ts";
import { symbolStands } from "./symbols.ts";
import { pictureMark } from "./shots.ts";
import { pictureStands } from "./unread-pass.ts";
import { frameOf } from "./embeds.ts";
import { stored, storedPairs, storedPopUp, storedTexts } from "./stored.ts";
import { FORMULA_VERSION, levelOf, maskText, ratio, scoredCriteria, shorten } from "@a11yblick/scan-core/light";
import { forgetAsItWas, keepAsItWas, putBackAsItWas } from "./as-it-was.ts";
import { isAA, isScoredCriterion, leftByPage } from "./standard.ts";
import { imageCount } from "./images.ts";
import { forgetElsewhere, keepLeadsTo, recordElsewhere, thirdPartyOpen } from "./elsewhere.ts";
import { forgetFiles, recordFiles } from "./files.ts";
import { ledgerPage, ledgerReview, ledgerScan } from "./ledger.ts";
import type { LedgerScore } from "./ledger.ts";
import type { CriterionOutcome, CrossFinding, Finding, PageResult, PageStatus, RuleMap, Versions } from "@a11yblick/scan-core";
import config from "../../../a11yblick.config.ts";
import { shownKey } from "./shown.ts";
import { transaction } from "./open.ts";
import type { Db } from "./open.ts";

// Writing a scan into the database, and the issue lifecycle (design §8).
//
// The rule everything here serves: never report a fix that didn't happen.
// An occurrence becomes `fixed` only when its page was scanned again
// successfully and the occurrence was not there. A page that failed, was
// blocked, was unstable or simply was not visited changes nothing.

const now = () => new Date().toISOString();
const json = (value: unknown) => JSON.stringify(value);

export interface SiteInput {
  name: string;
  baseUrl: string;
  sitemapUrls?: string[];
  contentSelector?: string | null;
  /** the button to press first in a box in front of a page (§5.15) */
  pressFirst?: string | null;
  pageCap?: number | null;
  depthCap?: number | null;
  enabledModules?: string[];
  /** include / exclude patterns (§6.1) */
  scope?: { include?: string[]; exclude?: string[] };
  crawlDelayMs?: number;
  hashRouting?: boolean;
  robotsOverride?: { reason: string } | null;
}

export interface SiteRow {
  id: number;
  name: string;
  base_url: string;
  /** its short name, in the address of its screens; null until the app has started once since it could have one */
  slug: string | null;
  sitemap_urls: string;
  content_selector: string | null;
  press_first: string | null;
  page_cap: number | null;
  depth_cap: number | null;
  enabled_modules: string;
  scope: string;
  schedules: string;
  robots_override: number;
  robots_reason: string | null;
  crawl_delay_ms: number;
  hash_routing: number;
  stale_days: number;
  /** JSON: the results outside WCAG 2.1 A and AA this site shows (design §7.7) */
  also_show: string;
  /** what kind of thing it is: a JSON list, from `siteTags` in the config file */
  tags: string;
  concurrency: number | null;
  created_at: string;
}

/** The site for this base URL, created if it is new. Settings given are saved. */
export function upsertSite(db: Db, input: SiteInput): SiteRow {
  const existing = db.prepare("select * from sites where base_url = ?").get(input.baseUrl) as SiteRow | undefined;
  if (!existing) {
    // An id is used once, ever (see migration 0004).
    const last = db.prepare("select max((select last from site_ids where id = 1), (select coalesce(max(id), 0) from sites)) as last").get() as { last: number | null };
    const id = (last.last ?? 0) + 1;
    db.prepare("insert into site_ids (id, last) values (1, ?) on conflict (id) do update set last = excluded.last").run(id);
    db.prepare("insert into sites (id, name, base_url, slug, sitemap_urls, content_selector, page_cap, enabled_modules, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
      id,
      input.name,
      input.baseUrl,
      freeSlug(db, input.baseUrl),
      json(input.sitemapUrls ?? []),
      input.contentSelector ?? null,
      input.pageCap ?? null,
      json(input.enabledModules ?? []),
      now(),
    );
  } else {
    if (input.sitemapUrls) db.prepare("update sites set sitemap_urls = ? where id = ?").run(json(input.sitemapUrls), existing.id);
    if (input.contentSelector !== undefined) db.prepare("update sites set content_selector = ? where id = ?").run(input.contentSelector, existing.id);
    if (input.pageCap !== undefined) db.prepare("update sites set page_cap = ? where id = ?").run(input.pageCap, existing.id);
    if (input.enabledModules) db.prepare("update sites set enabled_modules = ? where id = ?").run(json(input.enabledModules), existing.id);
  }
  const id = (db.prepare("select id from sites where base_url = ?").get(input.baseUrl) as { id: number }).id;
  if (input.pressFirst !== undefined) {
    // What is read of every page changes with it: a page whose content is the same is read again too.
    const changes = db.prepare("update sites set press_first = ? where id = ? and press_first is not ?").run(input.pressFirst, id, input.pressFirst).changes;
    if (changes) db.prepare("update pages set content_hash = null where site_id = ?").run(id);
  }
  if (input.depthCap !== undefined) db.prepare("update sites set depth_cap = ? where id = ?").run(input.depthCap, id);
  if (input.scope) db.prepare("update sites set scope = ? where id = ?").run(json(input.scope), id);
  if (input.crawlDelayMs !== undefined) db.prepare("update sites set crawl_delay_ms = ? where id = ?").run(input.crawlDelayMs, id);
  if (input.hashRouting !== undefined) db.prepare("update sites set hash_routing = ? where id = ?").run(input.hashRouting ? 1 : 0, id);
  if (input.robotsOverride !== undefined) {
    // Overriding robots.txt is for sites the organization owns, and says why.
    if (input.robotsOverride && !input.robotsOverride.reason.trim()) throw new Error("overriding robots.txt needs a reason");
    db.prepare("update sites set robots_override = ?, robots_reason = ? where id = ?").run(input.robotsOverride ? 1 : 0, input.robotsOverride?.reason ?? null, id);
  }
  return db.prepare("select * from sites where base_url = ?").get(input.baseUrl) as unknown as SiteRow;
}

/** Copy the canonical checks from the rule map (design §9, `checks`). */
export function syncChecks(db: Db, map: RuleMap): void {
  const upsert = db.prepare(
    "insert into checks (id, name, criteria, owner, act) values (?, ?, ?, ?, ?) on conflict(id) do update set name = excluded.name, criteria = excluded.criteria, owner = excluded.owner, act = excluded.act",
  );
  transaction(db, () => {
    for (const [id, check] of Object.entries(map.checks)) {
      upsert.run(id, check.title, json(check.criteria), check.editorial ? "content" : "code", json(check.act));
    }
  });
}

export const engineVersions = (v: Versions) => `alfa ${v.alfa} / axe ${v.axe}`;

export interface ScanRow {
  id: number;
  site_id: number;
  type: string;
  state: string;
  pages_found: number;
  pages_done: number;
  status_counts: string;
  engine_versions: string;
  rule_map_version: string;
  formula_version: string;
  started_at: string;
  finished_at: string | null;
}

export interface StartScan {
  type: "full" | "incremental" | "urls";
  trigger: "schedule" | "user" | "hook" | "ci";
  versions: Versions;
  pagesFound: number;
  /** the worker starts in `discovering`; a scan with its pages already listed starts in `scanning` */
  state?: "discovering" | "scanning";
  requestId?: number;
  urls?: string[];
  requestedBy?: string[];
}

export function startScan(db: Db, siteId: number, options: StartScan): number {
  const at = now();
  const { versions } = options;
  const state = options.state ?? "scanning";
  const result = db
    .prepare(
      "insert into scans (site_id, type, trigger, state, pages_found, started_at, last_progress_at, scanning_started_at, versions, engine_versions, rule_map_version, formula_version, request_id, urls, requested_by) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      siteId,
      options.type,
      options.trigger,
      state,
      options.pagesFound,
      at,
      at,
      state === "scanning" ? at : null,
      json(versions),
      engineVersions(versions),
      `${versions.ruleMap} / trust ${versions.trust}`,
      versions.formula,
      options.requestId ?? null,
      options.urls ? json(options.urls) : null,
      json(options.requestedBy ?? []),
    );
  return Number(result.lastInsertRowid);
}

export function finishScan(db: Db, scanId: number, state: "completed" | "failed" | "cancelled" = "completed"): void {
  transaction(db, () => endScan(db, scanId, state));
}

function endScan(db: Db, scanId: number, state: "completed" | "failed" | "cancelled"): void {
  const siteId = (db.prepare("select site_id from scans where id = ?").get(scanId) as { site_id: number } | undefined)?.site_id;
  // Before this scan counts: what the figure was under the rule as it is now.
  if (state === "completed" && siteId !== undefined) ruleStepNow(db, siteId);
  db.prepare("update scans set state = ?, finished_at = ?, current_url = null where id = ?").run(state, now(), scanId);
  // What it found and did not read, before the score says that every page was read.
  if (state === "completed")
    db.prepare(`update scans set
        beyond = coalesce(beyond, 0) + (select count(*) from frontier f where f.scan_id = scans.id and (f.state = 'pending' or f.state = 'skipped' and (f.reason like 'beyond the %' or f.reason like 'crawl budget%' or (f.reason like 'read by scan % while this one ran' and not exists (select 1 from scans o where o.state = 'completed' and f.reason = 'read by scan ' || o.id || ' while this one ran'))))),
        robots_out = (select count(*) from frontier f where f.scan_id = scans.id and f.state = 'skipped' and f.reason = 'disallowed by robots.txt')
      where id = ? and type <> 'urls'`).run(scanId);
  // A completed scan settles the score; that moment goes into its history, and the same score into the ledger.
  let settled: SiteScore | null = null;
  if (state === "completed") {
    const scan = db.prepare("select site_id from scans where id = ?").get(scanId) as { site_id: number } | undefined;
    if (scan) {
      relabelOwners(db, scan.site_id);
      // Gone from its page for good. Not one that another scan, still under way, no longer found: that one may be cancelled.
      db.prepare("delete from review_items where site_id = ? and present = 0 and verdict = 'unreviewed' and reopened is null and id not in (select item_id from review_before where scan_id <> ?) and page_id in (select page_id from page_results where scan_id = ?)").run(scan.site_id, scanId, scanId);
      reopenPasses(db, scan.site_id, scanId);
      const scored = scoreOf(db, scan.site_id, scorePages(db, scan.site_id));
      writeScore(db, scan.site_id, { cause: "scan", scanId }, scored);
      settled = scored.score;
    }
  }
  // One that did not complete speaks against nothing, and leaves nothing behind.
  if (state === "completed") forgetAsItWas(db, scanId);
  else leftNothing(db, scanId);
  if (siteId !== undefined) db.prepare("update review_items set reopen_scan = null where site_id = ? and reopen_scan = ?").run(siteId, scanId);
  ledgerScan(db, scanId, settled ? ledgerScore(settled) : null, now());
}

/**
 * A scan that was cancelled or failed. What it wrote to the questions is taken
 * back, and an address that another scan left to it is that scan's to read again.
 */
export function leftNothing(db: Db, scanId: number): void {
  putBackAsItWas(db, scanId);
  db.prepare("update frontier set state = 'pending', reason = null where state = 'skipped' and reason = ? and scan_id in (select id from scans where state in ('discovering', 'scanning', 'stalled', 'paused', 'queued'))").run(`read by scan ${scanId} while this one ran`);
}

/** The passes given to many at once, or for a part no engine can enter, that this scan spoke against are open again, and each says who had given it. */
function reopenPasses(db: Db, siteId: number, scanId: number): void {
  const reopen = db.prepare("update review_items set reopened = json_object('by', reviewer, 'at', reviewed_at, 'scan', ?, 'on', ?), verdict = 'unreviewed', reviewer = null, note = null, reviewed_at = null, basis = null, alike_less = null, passed_snippet = null, passed_evidence = null where id = ?");
  // Said on the item, or, where a later scan has written to it since, on what is kept of it from before that one.
  const against = db.prepare("select id from review_items where site_id = ?1 and verdict = 'pass' and (basis is not null or passed_evidence is not null) and (reopen_scan = ?2 or id in (select item_id from review_before where json_extract(was, '$.reopen_scan') = ?2))").all(siteId, scanId) as { id: number }[];
  const at = now();
  for (const id of new Set([...against.map((r) => r.id), ...alikeFallen(db, siteId)])) reopen.run(scanId, at, id);
}

const ledgerScore = (score: SiteScore): LedgerScore => ({ score: score.score, passed: score.passed, failed: score.failed, needsReview: score.needsReview, waiting: score.waiting, pagesIncluded: score.pagesIncluded, pagesExcluded: score.pagesExcluded.length, falsePositives: score.falsePositives, held: score.held, formula: FORMULA_VERSION });

/**
 * Content or code, seen across the site (design §5.7). Pages are stored one
 * at a time, so each finding arrives with the label a single page can give
 * it. Once a scan is complete the site-wide rule can be applied: the same
 * finding at the same place on at least half the scanned pages, and at
 * least two, sits in a shared layout, and is a developer's to fix. A site
 * with a content-area selector is labelled by that alone. The label is never
 * part of the score or of an issue's identity.
 */
export function relabelOwners(db: Db, siteId: number): number {
  const site = db.prepare("select content_selector from sites where id = ?").get(siteId) as { content_selector: string | null } | undefined;
  if (!site || site.content_selector) return 0;
  const scanned = (db.prepare("select count(*) as n from pages where site_id = ? and latest_status = 'scanned'").get(siteId) as { n: number }).n;
  const shared = db
    .prepare(
      `select o.issue_id, max(n) as pages from (
         select o.issue_id, o.node_path, count(distinct o.page_id) as n from occurrences o join issues i on i.id = o.issue_id
         where i.site_id = ? and o.state = 'open' and o.node_path is not null group by o.issue_id, o.node_path
       ) o group by o.issue_id`,
    )
    .all(siteId) as { issue_id: number; pages: number }[];
  let changed = 0;
  for (const row of shared) {
    if (row.pages >= 2 && row.pages * 2 >= scanned) changed += Number(db.prepare("update issues set owner = 'likely code' where id = ? and owner is not 'likely code'").run(row.issue_id).changes);
  }
  return changed;
}

/** Write the site's score, as it stands now, into its history (design §7.6). */
export function recordScore(db: Db, siteId: number, entry: ScoreEntry): void {
  writeScore(db, siteId, entry, scoreOf(db, siteId, scorePages(db, siteId)));
}

interface ScoreEntry {
  cause: "scan" | "review";
  scanId?: number;
  note?: string;
}

/** `scored` must have been worked out from the database as it is now: it is written down as it is. */
function writeScore(db: Db, siteId: number, entry: ScoreEntry, { score, read }: Scored): void {
  // A score moved by a person's decision is in the ledger too, as that.
  if (entry.cause === "review") ledgerReview(db, siteId, entry.note ?? null, ledgerScore(score), now());
  const images = imageCount(db, siteId, read);
  // The tests are those of the last completed scan; the formula is this version's, which has just worked the number out.
  const versions = db.prepare("select engine_versions, rule_map_version from scans where site_id = ? and state = 'completed' order by id desc limit 1").get(siteId) as { engine_versions: string; rule_map_version: string } | undefined;
  db.prepare(
    "insert into score_history (site_id, scan_id, cause, note, at, score, passed, failed, needs_review, waiting, pages_included, pages_excluded, false_positives, provisional, pages_not_read, engine_versions, rule_map_version, formula_version, image_pages) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(siteId, entry.scanId ?? null, entry.cause, entry.note ?? null, now(), score.score, score.passed, score.failed, score.needsReview, score.waiting, score.pagesIncluded, score.pagesExcluded.length, score.falsePositives, score.provisional ? 1 : 0, score.pagesNotRead, versions?.engine_versions ?? null, versions?.rule_map_version ?? null, FORMULA_VERSION, images.looked ? images.pages : null);
}

/**
 * A person's judgment of uncertain results. It never turns one into a passed
 * or a failed test, but the last one settled lets a score reach 100, and one
 * taken back keeps it from it (§7.2). When the site's score changes, that
 * goes into its history and the ledger.
 *
 * `work` may change verdicts and nothing else the score is worked out from.
 * The pages and their results are read once for the score before it and the
 * score after it: the transaction keeps every other writer out in between.
 */
export function judged<T>(db: Db, siteId: number, note: string, work: () => T): T {
  return transaction(db, () => {
    const pages = scorePages(db, siteId).map((page) => ({ ...page, outcomes: storedPairs(page.pairs) }));
    const was = scoreOf(db, siteId, pages);
    ruleStepNow(db, siteId, was);
    const before = was.score.score;
    const done = work();
    const after = scoreOf(db, siteId, pages);
    if (after.score.score !== before) writeScore(db, siteId, { cause: "review", note }, after);
    return done;
  });
}

/** How the note of an entry begins that is there because the rule changed. Older entries begin so too. */
const RULE_CHANGED = "The rule changed, not the site.";
export const ruleChanged = (note: string | null): boolean => note?.startsWith(RULE_CHANGED) ?? false;

/**
 * The newest entry of a site's score history that is there because the rule
 * changed, or 0. What says how a score has moved begins there: a figure
 * before it was worked out another way, and the difference is not the site's.
 */
export const ruleStep = (db: Db, siteId: number): number => (db.prepare("select max(id) as id from score_history where site_id = ? and cause = 'review' and substr(note, 1, ?) = ?").get(siteId, RULE_CHANGED.length, RULE_CHANGED) as { id: number | null }).id ?? 0;

/**
 * If the newest entry of a site's history was worked out by another rule: one
 * entry that says so, with the figure this rule gives for the same results.
 * Asked before anything else is written, so that no scan and no person's
 * decision is ever taken for the change of the rule. Written when the number
 * is the same too: those before it may not be.
 */
function ruleStepNow(db: Db, siteId: number, scored?: Scored): void {
  const last = db.prepare("select score, formula_version from score_history where site_id = ? order by id desc limit 1").get(siteId) as { score: number | null; formula_version: string | null } | undefined;
  if (!last || last.formula_version === FORMULA_VERSION) return;
  const now = scored ?? scoreOf(db, siteId, scorePages(db, siteId));
  if (last.score === null && now.score.score === null) return;
  writeScore(db, siteId, { cause: "review", note: `${RULE_CHANGED} The score is now the share of all checks that is confirmed as passed. A check with a question that no person has judged a pass counts as not yet passed. Until now such checks were left out, and only kept the score from 100. They are still not counted as failures. 100 requires that every page was read, that no reported question is unresolved, and that nothing on a page was left untested behind a box.${last.score === now.score.score ? " This site’s score is the same under both rules." : ""}` }, now);
}

/** After an update that changed how the score is worked out: the entry above, for every site, so that no score changes silently. */
export function recordFormula(db: Db): void {
  // A scan under way is no reason to wait: the figure is that of the last completed one.
  for (const { id } of db.prepare("select id from sites where deleting_at is null").all() as { id: number }[])
    transaction(db, () => {
      ruleStepNow(db, id);
      // A case in which a score is 99.9 at most was added in 1.0.92. The calculation is the same, so its version is too.
      const last = db.prepare("select score from score_history where site_id = ? order by id desc limit 1").get(id) as { score: number | null } | undefined;
      if (last?.score !== 100) return;
      const now = scoreOf(db, id, scorePages(db, id));
      if (now.score.held === "third") writeScore(db, id, { cause: "review", note: "A case was added to the rule, and the site did not change. Third-party content that the site links to or shows now keeps the score at 99.9 at most until the automated test finds nothing in it or a person passes it, with a note." }, now);
    });
}

/** Move a scan between the states it passes through while it runs (§6.4). */
export function setScanState(db: Db, scanId: number, state: "discovering" | "scanning" | "paused" | "finalizing" | "stalled", options: { pauseReason?: string | null } = {}): void {
  const at = now();
  if (state === "scanning") db.prepare("update scans set state = 'scanning', pause_reason = null, last_progress_at = ?, scanning_started_at = coalesce(scanning_started_at, ?) where id = ?").run(at, at, scanId);
  else if (state === "paused") db.prepare("update scans set state = 'paused', pause_reason = ?, current_url = null where id = ?").run(options.pauseReason ?? null, scanId);
  else db.prepare("update scans set state = ?, last_progress_at = ? where id = ?").run(state, at, scanId);
}

/**
 * §8.4: did the engines or the rule map change since this site's previous
 * completed scan? The formula is left out: it counts issues, and makes none. If so, issues that are new in this scan
 * may be a rule change rather than a site change, and say so.
 */
export function versionsChanged(db: Db, scanId: number): boolean {
  const scan = db.prepare("select * from scans where id = ?").get(scanId) as unknown as ScanRow;
  const previous = db.prepare("select * from scans where site_id = ? and id < ? and state = 'completed' order by id desc limit 1").get(scan.site_id, scanId) as ScanRow | undefined;
  if (!previous) return false;
  return previous.engine_versions !== scan.engine_versions || previous.rule_map_version !== scan.rule_map_version;
}

/** Statuses that mean the page itself is no longer there to be fixed (§8.2). */
export const PAGE_GONE: ReadonlySet<PageStatus> = new Set(["gone", "redirected-out", "skipped", "not-html"]);

interface OccurrenceRow {
  id: number;
  issue_id: number;
  node_path: string | null;
  state: "open" | "fixed" | "page-gone";
  by_update: number;
}

interface IssueRow {
  id: number;
  state: "open" | "fixed" | "page-gone" | "false-positive" | "acknowledged";
  label: string | null;
}

export interface StoredPage {
  pageId: number;
  status: PageStatus;
  /** null unless the page was scanned */
  resultId: number | null;
  opened: number;
  stillOpen: number;
  fixed: number;
  /** gone, but first read since the tests changed: perhaps because of that, so not called fixed (§8.3) */
  notReported: number;
  regressed: number;
  pageGone: number;
}

export interface StoreOptions {
  map: RuleMap;
  /** from versionsChanged(), once per scan */
  versionsChanged: boolean;
  /** a page retired without being visited (a duplicate address): recorded, but not counted among the scan's pages */
  uncounted?: boolean;
}

/**
 * Store one page of a scan and move its occurrences and issues through their
 * lifecycle. Everything for the page happens in one transaction, and storing
 * the same page of the same scan twice changes nothing the second time.
 */
export function storePage(db: Db, siteId: number, scanId: number, page: PageResult, options: StoreOptions): StoredPage {
  return transaction(db, () => {
    const at = now();
    db.prepare("insert into pages (site_id, url, first_seen, last_seen) values (?, ?, ?, ?) on conflict(site_id, url) do update set last_seen = excluded.last_seen").run(siteId, page.url, at, at);
    const pageId = (db.prepare("select id from pages where site_id = ? and url = ?").get(siteId, page.url) as { id: number }).id;

    const firstTime = !db.prepare("select 1 from page_attempts where scan_id = ? and page_id = ?").get(scanId, pageId);
    db.prepare(
      "insert into page_attempts (scan_id, page_id, status, reason, http_status, timing, network, attempts, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?) " +
        "on conflict(scan_id, page_id) do update set status = excluded.status, reason = excluded.reason, http_status = excluded.http_status, timing = excluded.timing, network = excluded.network, attempts = excluded.attempts",
    ).run(scanId, pageId, page.status, page.statusReason, page.httpStatus, json(page.timing), json(page.network), page.attempts, at);
    db.prepare("update pages set latest_status = ? where id = ?").run(page.status, pageId);
    if (firstTime && !options.uncounted) {
      const scan = db.prepare("select status_counts from scans where id = ?").get(scanId) as { status_counts: string };
      const counts = JSON.parse(scan.status_counts) as Record<string, number>;
      counts[page.status] = (counts[page.status] ?? 0) + 1;
      db.prepare("update scans set pages_done = pages_done + 1, status_counts = ?, current_url = ?, last_progress_at = ? where id = ?").run(json(counts), page.url, at, scanId);
    }

    const stored: StoredPage = { pageId, status: page.status, resultId: null, opened: 0, stillOpen: 0, fixed: 0, notReported: 0, regressed: 0, pageGone: 0 };
    const touched = new Set<number>();

    if (PAGE_GONE.has(page.status)) {
      // The page is gone or out of scope: its occurrences are neither open
      // nor fixed.
      const open = db.prepare("select id, issue_id from occurrences where page_id = ? and state = 'open'").all(pageId) as { id: number; issue_id: number }[];
      for (const row of open) {
        db.prepare("update occurrences set state = 'page-gone' where id = ?").run(row.id);
        touched.add(row.issue_id);
        stored.pageGone++;
      }
      keepAsItWas(db, scanId, pageId);
      db.prepare("update review_items set present = 0 where page_id = ?").run(pageId);
      forgetFiles(db, pageId);
      forgetElsewhere(db, pageId);
    } else if (page.status === "scanned") {
      const carried = new Set<string>();
      const issueIdsByCriterion = storeFindings(db, siteId, scanId, pageId, page, options, stored, touched, carried);
      page = stillFailing(page, carried);
      stored.resultId = storeResult(db, scanId, pageId, page, issueIdsByCriterion, at);
      storeReviewItems(db, siteId, scanId, pageId, page);
      db.prepare("update pages set title = ? where id = ?").run(shorten(maskText(page.title?.trim() ?? ""), 300) || null, pageId);
      if (page.links) {
        recordFiles(db, siteId, pageId, page.links, page.hiddenLinks, at);
        keepLeadsTo(db, scanId, pageId, recordElsewhere(db, siteId, pageId, page.links, page.hiddenLinks, page.embeds));
      }
    }
    // failed, blocked, unstable: the attempt is recorded and nothing else
    // moves. Occurrences on the page stay exactly as they were.

    for (const issueId of touched) refreshIssue(db, issueId, scanId);
    // What this scan found on this page, for good (design §9.1).
    ledgerPage(db, siteId, scanId, page, at);
    // Still being read when its scan, paused, was cancelled: the scan has ended, and this is taken back with the rest.
    const { state } = db.prepare("select state from scans where id = ?").get(scanId) as { state: string };
    if (state === "cancelled" || state === "failed") putBackAsItWas(db, scanId);
    return stored;
  });
}

function storeFindings(db: Db, siteId: number, scanId: number, pageId: number, page: PageResult, options: StoreOptions, stored: StoredPage, touched: Set<number>, carried: Set<string>): Map<string, Set<number>> {
  const failing = page.findings.filter((f) => f.outcome === "failed" && f.fingerprint);
  const byFingerprint = new Map<string, Finding[]>();
  for (const finding of failing) byFingerprint.set(finding.fingerprint!, [...(byFingerprint.get(finding.fingerprint!) ?? []), finding]);

  const issueIdsByCriterion = new Map<string, Set<number>>();
  const seen = new Set<number>(); // occurrence ids present in this result

  for (const [fingerprint, findings] of byFingerprint) {
    const first = findings[0]!;
    const criteria = [...new Set(findings.flatMap((f) => f.criteria))].sort();
    const scored = findings.some((f) => f.scored) ? 1 : 0;
    let issue = db.prepare("select id, state, label from issues where site_id = ? and fingerprint = ?").get(siteId, fingerprint) as IssueRow | undefined;
    if (!issue) {
      const label = options.versionsChanged ? "engine-update" : "new";
      const result = db
        .prepare("insert into issues (site_id, fingerprint, check_id, criteria, scored, owner, state, first_seen_scan, last_seen_scan, label) values (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)")
        .run(siteId, fingerprint, first.check, json(criteria), scored, first.kind, scanId, scanId, label);
      issue = { id: Number(result.lastInsertRowid), state: "open", label };
    } else {
      // The criteria follow the rule map; identity (the fingerprint) does not.
      const known = db.prepare("select criteria from issues where id = ?").get(issue.id) as { criteria: string };
      const merged = [...new Set([...(JSON.parse(known.criteria) as string[]).filter((c) => (options.map.checks[first.check]?.criteria ?? []).includes(c)), ...criteria])].sort();
      db.prepare("update issues set criteria = ?, scored = ?, owner = coalesce(?, owner), last_seen_scan = ? where id = ?").run(
        json(merged),
        merged.some((c) => scoredIds(options.map).has(c)) ? 1 : 0,
        first.kind,
        scanId,
        issue.id,
      );
    }
    touched.add(issue.id);
    for (const finding of findings) {
      for (const criterion of finding.criteria) issueIdsByCriterion.set(criterion, (issueIdsByCriterion.get(criterion) ?? new Set()).add(issue.id));
    }

    // Match this result's findings to the occurrences already known for this
    // issue on this page: by element path first. What is left over on both
    // sides is paired in order, because an element that moved (a paragraph
    // was added above it) is still the same occurrence, not a fix plus a new
    // defect.
    const known = db.prepare("select id, issue_id, node_path, state, by_update from occurrences where issue_id = ? and page_id = ? and state != 'page-gone' order by state = 'open' desc, id").all(issue.id, pageId) as unknown as OccurrenceRow[];
    const free = new Map(known.map((o) => [o.id, o]));
    const pending: Finding[] = [];
    const matched: [Finding, OccurrenceRow][] = [];
    for (const finding of [...findings].sort((a, b) => (a.nodePath ?? "").localeCompare(b.nodePath ?? ""))) {
      const same = [...free.values()].find((o) => o.node_path === finding.nodePath);
      if (same) {
        free.delete(same.id);
        matched.push([finding, same]);
      } else pending.push(finding);
    }
    for (const finding of pending) {
      const moved = [...free.values()][0];
      if (moved) {
        free.delete(moved.id);
        matched.push([finding, moved]);
      } else {
        const result = db
          .prepare("insert into occurrences (issue_id, page_id, node_path, snippet, found_by, agreement, criteria, note_id, state, first_seen_scan, last_seen_scan, opened_scan) values (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)")
          .run(issue.id, pageId, finding.nodePath, finding.snippet, json(finding.foundBy), finding.label, json(finding.criteria), noteId(db, finding), scanId, scanId, scanId);
        seen.add(Number(result.lastInsertRowid));
        stored.opened++;
      }
    }
    for (const [finding, occurrence] of matched) {
      const back = occurrence.state === "fixed" && !occurrence.by_update;
      if (back) stored.regressed++;
      else stored.stillOpen++;
      db.prepare("update occurrences set node_path = ?, snippet = ?, found_by = ?, agreement = ?, criteria = ?, note_id = ?, state = 'open', last_seen_scan = ?, fixed_scan = null, by_update = 0, opened_scan = coalesce(?, opened_scan) where id = ?").run(
        finding.nodePath,
        finding.snippet,
        json(finding.foundBy),
        finding.label,
        json(finding.criteria),
        noteId(db, finding),
        scanId,
        back ? scanId : null,
        occurrence.id,
      );
      seen.add(occurrence.id);
    }
  }

  // The page was scanned successfully and these are not on it any more: fixed,
  // if the tests are the ones that last found them. If they changed in between,
  // that may be why, and nobody can say it was fixed. (The formula only adds up: it takes no finding away.)
  const open = db.prepare("select o.id, o.issue_id, o.node_path, o.snippet, o.criteria, (select n.body from engine_notes n where n.id = o.note_id) as notes, i.check_id, i.state, seen.engine_versions is not gone.engine_versions or seen.rule_map_version is not gone.rule_map_version or coalesce((select case when json_valid(r.pop_up) then json_extract(r.pop_up, '$.behind') end from page_results r where r.scan_id = o.last_seen_scan and r.page_id = o.page_id), 0) > 0 or (select case when json_valid(r.pop_up) then json_extract(r.pop_up, '$.pressed') end from page_results r where r.scan_id = o.last_seen_scan and r.page_id = o.page_id) is not ? as by_update from occurrences o join issues i on i.id = o.issue_id join scans seen on seen.id = o.last_seen_scan join scans gone on gone.id = ? where o.page_id = ? and o.state = 'open'").all(page.popUp?.pressed ?? null, scanId, pageId) as { id: number; issue_id: number; node_path: string | null; snippet: string | null; criteria: string; notes: string | null; check_id: string; state: string; by_update: number }[];
  // Still on the page as it was, and passed by the W3C's rule where an engine fails it: it was never
  // a failure, so nobody fixed it. It is taken back, not counted as a fix; the ledger keeps what earlier scans said.
  // "As it was" is its HTML too: a broken list that was emptied is another list, and that is a fix.
  // The same when a box stood in front of the page in either scan (§5.15): what it covers or uncovers, nobody fixed.
  // And when a button was pressed first in one of the two only: that is another state of the page.
  const covered = (page.popUp?.behind ?? 0) > 0;
  const excepted = new Set(page.findings.filter((f) => f.exception && f.nodePath).map((f) => `${f.check}\u0000${f.nodePath}\u0000${f.snippet}`));
  for (const row of open) {
    if (seen.has(row.id)) continue;
    // It is inside a frame, and a frame of the page gave no content this time: nobody knows that it is gone.
    // Any frame, because one can hold another, and only the innermost is known by name.
    if (page.framesUnread?.length && frameOf(row.notes)) {
      for (const criterion of criteriaIn(row.criteria)) {
        carried.add(criterion);
        issueIdsByCriterion.set(criterion, (issueIdsByCriterion.get(criterion) ?? new Set()).add(row.issue_id));
      }
      continue;
    }
    if (excepted.has(`${row.check_id}\u0000${row.node_path}\u0000${row.snippet}`)) {
      db.prepare("delete from occurrences where id = ?").run(row.id);
      const left = db.prepare("select count(*) as n from occurrences where issue_id = ?").get(row.issue_id) as { n: number };
      if (left.n === 0 && row.state === "open") {
        db.prepare("delete from issues where id = ?").run(row.issue_id);
        touched.delete(row.issue_id);
      } else touched.add(row.issue_id);
      continue;
    }
    const unsure = row.by_update === 1 || covered;
    db.prepare("update occurrences set state = 'fixed', fixed_scan = ?, by_update = ? where id = ?").run(scanId, unsure ? 1 : 0, row.id);
    touched.add(row.issue_id);
    if (unsure) stored.notReported++;
    else stored.fixed++;
  }
  return issueIdsByCriterion;
}

const criteriaIn = (kept: string): string[] => storedTexts(stored(kept));

/** The page's result with these criteria failed, for failures that stand because their frame could not be read. */
function stillFailing(page: PageResult, carried: ReadonlySet<string>): PageResult {
  if (carried.size === 0 || !page.score) return page;
  const criteria = page.score.criteria.map((c) => (carried.has(c.criterion) && c.outcome !== "failed" ? { ...c, outcome: "failed" as const, failed: 1 } : c));
  const count = (outcome: string) => criteria.filter((c) => c.outcome === outcome).length;
  const [passed, failed, needsReview] = [count("passed"), count("failed"), count("needsReview")];
  return { ...page, score: { ...page.score, criteria, passed, failed, needsReview, notApplicable: count("notApplicable"), score: ratio(passed, failed, needsReview, true) } };
}

/** Whether an engine behind the score reported the item as a failure, and did not only ask. */
export const reportedFailure = (agreement: string): boolean => agreement === "low-trust-review" || /-failed-/.test(agreement);

const NOTE_MAX = 400;
/** What each engine said about an element: its rules, their answers and their reasons, each said once. */
export function engineNotes(finding: Pick<Finding, "rules">): EngineNote[] {
  const seen = new Set<string>();
  return finding.rules
    .map((r): EngineNote => ({ engine: r.engine, rule: r.ruleId, outcome: r.outcome, message: r.outcome === "passed" ? "" : r.message.replace(/\s+/g, " ").trim().slice(0, NOTE_MAX), ...(r.frame ? { frame: r.frame } : {}) }))
    .filter((n) => !seen.has(json(n)) && seen.add(json(n)));
}

/** The notes' row: one for all the elements the engines said the same of. */
function noteId(db: Db, finding: Finding): number | null {
  const cross = finding.label === "ibm-only" ? (finding as CrossFinding) : null;
  if (finding.rules.length === 0 && !cross) return null;
  const body = json(cross ? [{ engine: "ibm", rule: cross.check.replace(/^ibm-/, ""), outcome: "failed", message: cross.message.slice(0, NOTE_MAX) } satisfies EngineNote] : engineNotes(finding));
  db.prepare("insert into engine_notes (body) values (?) on conflict(body) do nothing").run(body);
  return (db.prepare("select id from engine_notes where body = ?").get(body) as { id: number }).id;
}

const scoredIdCache = new WeakMap<RuleMap, Set<string>>();
function scoredIds(map: RuleMap): Set<string> {
  let ids = scoredIdCache.get(map);
  if (!ids) scoredIdCache.set(map, (ids = new Set(scoredCriteria(map).map((c) => c.id))));
  return ids;
}

/** One engine's answer about one element, and its own reason. */
export interface EngineNote {
  engine: string;
  rule: string;
  outcome: string;
  message: string;
  /** the host of the embedded frame the element is in */
  frame?: string;
}

export interface Pair {
  outcome: CriterionOutcome;
  /** issues that fail this criterion on this page */
  issues: number[];
  /** it failed, and a test passed it elsewhere on the page: that is what is left when the failure is marked a false positive. Where this is not said, as in a result from before 1.0.101, nothing is */
  alsoPassed?: true;
  /** the questions put to a person about it (review items); none in a result from before formula 5 */
  asks?: number[];
}

function storeResult(db: Db, scanId: number, pageId: number, page: PageResult, issueIdsByCriterion: Map<string, Set<number>>, at: string): number {
  const score = page.score!;
  const pairs: Record<string, Pair> = {};
  for (const row of score.criteria) {
    if (row.outcome === "notApplicable") continue;
    // Kept as what the tests alone say: a question beside a pass is in `asks`, and is counted with its verdict (count.ts).
    pairs[row.criterion] = { outcome: row.outcome === "needsReview" && row.passed > 0 ? "passed" : row.outcome, issues: row.outcome === "failed" ? [...(issueIdsByCriterion.get(row.criterion) ?? [])].sort((a, b) => a - b) : [], ...(row.outcome === "failed" && row.passed > 0 ? { alsoPassed: true as const } : {}) };
  }
  db.prepare(
    "insert into page_results (page_id, scan_id, pairs, passed, failed, needs_review, not_applicable, comparison, images_unread, cross_check, pop_up, frames_unread, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) " +
      "on conflict(scan_id, page_id) do update set pairs = excluded.pairs, passed = excluded.passed, failed = excluded.failed, needs_review = excluded.needs_review, not_applicable = excluded.not_applicable, comparison = excluded.comparison, images_unread = excluded.images_unread, cross_check = excluded.cross_check, pop_up = excluded.pop_up, frames_unread = excluded.frames_unread",
  ).run(pageId, scanId, json(pairs), score.passed, score.failed, score.needsReview, score.notApplicable, json(page.engineComparison), page.imageText?.unread ?? null, crossOf(page), page.popUp ? json(page.popUp) : null, page.framesUnread?.length ?? null, at);
  const id = (db.prepare("select id from page_results where scan_id = ? and page_id = ?").get(scanId, pageId) as { id: number }).id;
  // A page that was read is a page of the site again, whoever set it aside.
  db.prepare("update pages set latest_scanned_result_id = ?, content_hash = coalesce(?, content_hash), set_aside_at = null, set_aside_by = null, set_aside_reason = null where id = ?").run(id, page.contentHash ?? null, pageId);
  return id;
}

/** What is kept of the third engine for the page: its answers, not its elements, which are in Needs review. */
function crossOf(page: PageResult): string | null {
  if (page.crossCheck === undefined) return null;
  if (page.crossCheck === null) return json({ ran: false });
  const { version, criteria, failures, alone, unplaced } = page.crossCheck;
  return json({ version, criteria, failures, alone: alone.length, unplaced });
}

/**
 * Questions about no one element have nothing to tell them apart by, and
 * become one, with everything that was said. What was said is its evidence:
 * when something is added, a pass given before falls.
 */
function onceEach(review: Finding[]): Finding[] {
  const out: Finding[] = [];
  const whole = new Map<string, Finding>();
  for (const f of review) {
    const first = f.nodePath === null ? whole.get(f.fingerprint!) : undefined;
    if (first) {
      first.rules = [...first.rules, ...f.rules];
      if (reportedFailure(f.label)) first.label = f.label;
      continue;
    }
    const one = f.nodePath === null ? { ...f } : f;
    if (f.nodePath === null) whole.set(f.fingerprint!, one);
    out.push(one);
  }
  for (const f of whole.values()) f.evidence ??= shownKey(f.rules.map((r) => json([r.engine, r.ruleId, r.outcome, r.message])).sort());
  return out;
}

function storeReviewItems(db: Db, siteId: number, scanId: number, pageId: number, page: PageResult): void {
  const present = new Set<number>();
  keepAsItWas(db, scanId, pageId);
  const review = onceEach([...page.findings.filter((f) => f.outcome === "needsReview" && f.fingerprint), ...(page.crossCheck?.alone ?? [])]);
  // The third engine's rules are not in the rule map: their names are kept as they come up.
  const named = db.prepare("insert into checks (id, name, criteria, owner, act) values (?, ?, ?, 'code', '[]') on conflict(id) do update set name = excluded.name, criteria = excluded.criteria");
  for (const f of page.crossCheck?.alone ?? []) named.run(f.check, f.title, json(f.criteria));
  // Contrast measured for the element, when the scan measured it (§5.9). Only
  // for the AA check: the measurement is against WCAG 1.4.3's ratios.
  const measures = new Map((page.contrast ?? []).map((m) => [m.nodePath, m]));
  // Where each is in the page's picture, to be shown there.
  const places = new Map((page.screenshot?.places ?? []).map((p) => [p.path, p]));
  // One item per fingerprint and element on the page.
  const missed = new Set(page.imageText?.missed ?? []);
  for (const finding of review) {
    // Read in an earlier scan and asked about then: that question stands, and the same image is not asked about twice.
    if (finding.check === "image-not-read" && db.prepare("select 1 from review_items where page_id = ? and check_id = 'image-of-text' and present = 1 and node_path is ? and snippet is ?").get(pageId, finding.nodePath, finding.snippet)) continue;
    const measure = finding.check === "color-contrast" && finding.nodePath ? (measures.get(finding.nodePath) ?? null) : null;
    const measured = measure ? json(measure) : null;
    const meets = measure ? (measure.meets ? 1 : 0) : null;
    const look = finding.check === "focus-visible" && finding.nodePath ? page.focus?.find((f) => f.nodePath === finding.nodePath) : undefined;
    const focus = look ? json({ seen: look.seen, pixels: look.pixels, strong: look.strong, hidden: look.hidden, cursor: look.cursor, width: look.width, height: look.height }) : null;
    const read = finding.check === "image-of-text" ? page.imageText?.asked.find((i) => i.nodePath === finding.nodePath) : undefined;
    const imageText = read ? json({ words: read.words, missing: read.missing, pdf: read.pdf }) : null;
    const kept = (finding.check === "image-not-read" ? page.imageText?.pictures : finding.check === "too-wide" ? page.tooWide?.pictures : undefined)?.find((p) => p.nodePath === finding.nodePath);
    // The same for an element too wide for a narrow window, as it looks there, and how far it reaches (§5.17).
    const wide = finding.check === "too-wide" ? page.tooWide?.asked.find((w) => w.nodePath === finding.nodePath) : undefined;
    const tooWide = wide && wide.right !== null ? json({ right: wide.right, cut: wide.cut }) : null;
    const picture = kept ? json({ width: kept.width, height: kept.height, mark: pictureMark(kept.png) }) : null;
    const at = finding.nodePath ? places.get(finding.nodePath) : undefined;
    const place = at ? json({ x: at.x, y: at.y, w: at.w, h: at.h }) : null;
    const existing = db
      .prepare("select id, basis, note, snippet, passed_snippet, passed_evidence from review_items where page_id = ? and fingerprint = ? and node_path is ?")
      .get(pageId, finding.fingerprint!, finding.nodePath) as { id: number; basis: string | null; note: string | null; snippet: string | null; passed_snippet: string | null; passed_evidence: string | null } | undefined;
    if (existing) {
      // Passed because of what was measured, and that is no longer what is
      // measured: the question is open again (§5.9). So it is when an engine
      // now calls it a failure and the pass did not answer that with a reason.
      // Marked now, and open again when this scan completes.
      const against = existing.basis === "measured" && !(measure?.meets && measure.uniform && (finding.label === "needs-review" || (reportedFailure(finding.label) && existing.note)))
        // The same for one passed because it showed only a symbol.
        || (existing.basis === "symbol" && !symbolStands(finding.label, finding.snippet))
        // And for one passed because it, or others built the same way, changed clearly with keyboard focus.
        || ((existing.basis === "focus" || existing.basis === "alike") && !focusStands(finding.label, look, existing.passed_snippet ?? existing.snippet, finding.snippet))
        // And for one passed with its group, which only the third engine asked about.
        || (existing.basis === "cross" && !crossStands(finding.label, existing.passed_snippet ?? existing.snippet, finding.snippet))
        // And for an image passed with others shown beside it, when it is another image now.
        || (existing.basis === "picture" && !pictureStands(finding.label, existing.passed_snippet ?? existing.snippet, finding.snippet))
        // And for a part no engine can enter, when something else is in it now (§5.16), or an element that can no longer be scrolled to (§5.17).
        || (existing.passed_evidence !== null && existing.passed_evidence !== (finding.evidence ?? null));
      db.prepare("update review_items set present = 1, snippet = ?, agreement = ?, criteria = ?, measured = ?, measured_meets = ?, focus = ?, focus_seen = ?, image_text = ?, place = ?, picture = ?, evidence = ?, too_wide = ?, note_id = ?, last_seen_scan = ?, reopen_scan = ? where id = ?").run(finding.snippet, finding.label, json(finding.criteria), measured, meets, focus, look?.seen ?? null, imageText, place, picture, finding.evidence ?? null, tooWide, noteId(db, finding), scanId, against ? scanId : null, existing.id);
      present.add(existing.id);
    } else {
      const result = db
        .prepare("insert into review_items (site_id, fingerprint, page_id, check_id, node_path, snippet, agreement, criteria, measured, measured_meets, focus, focus_seen, image_text, place, picture, evidence, too_wide, note_id, first_seen_scan, last_seen_scan) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(siteId, finding.fingerprint!, pageId, finding.check, finding.nodePath, finding.snippet, finding.label, json(finding.criteria), measured, meets, focus, look?.seen ?? null, imageText, place, picture, finding.evidence ?? null, tooWide, noteId(db, finding), scanId, scanId);
      present.add(Number(result.lastInsertRowid));
    }
  }
  // Gone from the page: marked absent. A judged item is kept, in case the same
  // thing comes back; one nobody judged is dropped once the scan is completed
  // (`endScan`), because until then the score still counts it as waiting.
  const rows = db.prepare("select id, verdict, agreement, check_id, node_path from review_items where page_id = ? and present = 1").all(pageId) as { id: number; verdict: string; agreement: string; check_id: string; node_path: string | null }[];
  for (const row of rows) {
    if (present.has(row.id)) continue;
    // The third engine was not run this time: nothing is known to have gone.
    if (row.agreement === "ibm-only" && !page.crossCheck) continue;
    // The image it is about was not read this time, or may be among those that were not.
    if (row.agreement !== "ibm-only" && (row.check_id === "image-of-text" || row.check_id === "image-not-read") && (!page.imageText || page.imageText.unread > 0 || (row.node_path !== null && missed.has(row.node_path)))) continue;
    db.prepare("update review_items set present = 0 where id = ?").run(row.id);
  }
  // What was open on the page in this scan. The score reads it from the last completed scan, not from the items
  // themselves, which a scan under way is already changing (§7.3).
  db.prepare(`update page_results set left_open = (select json_group_array(id) from review_items where page_id = ? and present = 1 and ${isAA("criteria")}) where scan_id = ? and page_id = ?`).run(pageId, scanId, pageId);
  // Each check keeps which questions are about it: a later scan that is still running may drop one, and must move nothing.
  const kept = db.prepare("select pairs from page_results where scan_id = ? and page_id = ?").get(scanId, pageId) as { pairs: string };
  const pairs = storedPairs(kept.pairs) ?? {};
  for (const pair of Object.values(pairs)) pair.asks = [];
  for (const item of db.prepare("select id, criteria from review_items where page_id = ? and present = 1 order by id").all(pageId) as { id: number; criteria: string }[]) for (const criterion of new Set(storedTexts(stored(item.criteria)))) {
    // A question that stands from an earlier scan, about a check this one had no answer for: the check waits too.
    if (!pairs[criterion] && !present.has(item.id) && isScoredCriterion(criterion)) pairs[criterion] = { outcome: "needsReview", issues: [], asks: [] };
    pairs[criterion]?.asks!.push(item.id);
  }
  db.prepare("update page_results set pairs = ? where scan_id = ? and page_id = ?").run(json(pairs), scanId, pageId);
}

/**
 * An issue's state follows its occurrences (§8.3). A reviewer's
 * `false-positive` or `acknowledged` is never overwritten here.
 */
function refreshIssue(db: Db, issueId: number, scanId: number): void {
  const issue = db.prepare("select id, state, label, by_update from issues where id = ?").get(issueId) as unknown as IssueRow & { by_update: number };
  const counts = Object.fromEntries((db.prepare("select state, count(*) as n from occurrences where issue_id = ? group by state").all(issueId) as { state: string; n: number }[]).map((r) => [r.state, r.n]));
  const open = counts.open ?? 0;
  const fixed = counts.fixed ?? 0;
  // open: at least one open occurrence. fixed: every occurrence is fixed
  // (page-gone ones aside), none merely unscanned. page-gone: nothing left
  // but page-gone occurrences.
  const next = open > 0 ? "open" : fixed > 0 ? "fixed" : "page-gone";
  if (issue.state === "false-positive" || issue.state === "acknowledged") return;
  // One element in doubt, and the issue as a whole is not called fixed.
  db.prepare("update issues set by_update = ? = 'fixed' and exists (select 1 from occurrences where issue_id = issues.id and state = 'fixed' and by_update = 1) where id = ?").run(next, issueId);
  if (next === issue.state) return;
  if (next === "open" && issue.state === "fixed" && !issue.by_update) {
    // It was fixed and it is back.
    db.prepare("update issues set state = 'open', label = 'regressed', last_seen_scan = ? where id = ?").run(scanId, issueId);
  } else {
    db.prepare("update issues set state = ? where id = ?").run(next, issueId);
  }
}

/** A reviewer's decision about an issue (§8.3). Needs a reason. */
export function markIssue(db: Db, issueId: number, state: "false-positive" | "acknowledged" | "open", reason: string, by: string | null = null): void {
  if (state !== "open" && reason.trim() === "") throw new Error("a reason is required");
  transaction(db, () => {
    const issue = db.prepare("select site_id, state from issues where id = ?").get(issueId) as { site_id: number; state: string } | undefined;
    if (!issue) throw new Error("no such issue");
    // The same decision again may change its reason. It moves nothing, so it is no new step in the history or the ledger.
    const again = issue.state === state;
    db.prepare("update issues set state = ?, reason = ?, decided_by = ?, decided_at = ? where id = ?").run(state, state === "open" ? null : reason.trim(), state === "open" ? null : by, state === "open" ? null : now(), issueId);
    if (state === "open") {
      // Back under the lifecycle's control.
      const scan = db.prepare("select last_seen_scan from issues where id = ?").get(issueId) as { last_seen_scan: number };
      refreshIssue(db, issueId, scan.last_seen_scan);
    }
    // A false positive is the one decision that moves the score (§8.3), in
    // either direction. It never moves silently: the step is in the history.
    if (!again && (state === "false-positive" || issue.state === "false-positive")) {
      recordScore(db, issue.site_id, { cause: "review", note: state === "false-positive" ? `issue ${issueId} marked a false positive${by ? ` by ${by}` : ""}` : `issue ${issueId} no longer marked a false positive${by ? ` (${by})` : ""}` });
    }
  });
}

/** How a page an admin set aside is named where pages are listed by status. It is not a page status (§5.2): no scan gives it. */
export const SET_ASIDE = "set-aside";

/**
 * Set a page aside (§7.3), or put it back. Only a page with no scanned
 * result can be set aside: a page that was read has findings, and taking
 * those out of the score is not what this is for. Needs a reason. The
 * score's standing may change with it, so the moment goes into the history
 * and the ledger, with who and why.
 */
export function setPageAside(db: Db, pageId: number, aside: boolean, reason: string, by: string | null = null): void {
  transaction(db, () => {
    const page = db.prepare("select site_id, url, set_aside_at, (select count(*) from page_results r where r.page_id = pages.id) as results from pages where id = ?").get(pageId) as { site_id: number; url: string; set_aside_at: string | null; results: number } | undefined;
    if (!page) throw new Error("no such page");
    if (aside) {
      if (page.set_aside_at) return;
      if (reason.trim() === "") throw new Error("a reason is required");
      if (page.results > 0) throw new Error("This page has been read, so it has a result and stays in the score. Only a page no scan has managed to read can be set aside.");
      db.prepare("update pages set set_aside_at = ?, set_aside_by = ?, set_aside_reason = ? where id = ?").run(now(), by, reason.trim(), pageId);
    } else {
      if (!page.set_aside_at) return;
      db.prepare("update pages set set_aside_at = null, set_aside_by = null, set_aside_reason = null where id = ?").run(pageId);
    }
    recordScore(db, page.site_id, { cause: "review", note: `page ${page.url} ${aside ? "set aside" : "put back among the site's pages"}${by ? ` by ${by}` : ""}${aside ? `: ${reason.trim()}` : ""}` });
  });
}

export interface SiteScore {
  /** null: no page has a scored result; shown as "—" with `why` */
  score: number | null;
  passed: number;
  failed: number;
  needsReview: number;
  /** of those, the checks with a question no person has judged a pass: in the score as not yet passed (§7.2). The rest are settled, and in no figure */
  waiting: number;
  pagesIncluded: number;
  pagesExcluded: { url: string; status: string | null }[];
  /** pages that could not be read and have no earlier result to stand for them */
  pagesNotRead: number;
  /** pages an admin set aside: never read, in no figure, and not waited for (§7.3) */
  pagesSetAside: number;
  /** (page, criterion) pairs taken out of the failures by a reviewer */
  falsePositives: number;
  /**
   * The figure covers only the pages that were read: `pagesNotRead` pages of
   * the site have no result, so it is not the site's score yet (§7.3).
   */
  provisional: boolean;
  /** why there is no score, or why the score is provisional */
  why: string | null;
  /**
   * No test failed, and the score is still not 100, because something is left
   * (§7.2): pages not read, pages set aside unread, or results that wait for
   * a person or that a person confirmed as failures.
   */
  held: "unread" | "part" | "limits" | "aside" | "covered" | "review" | "tests" | "third" | null;
  /** a scan has looked for every page of the site and come to its end; until one has, the figure is of the pages somebody chose */
  wholeSite: boolean;
  /** addresses the last such scan found and did not read, because they are past its limits */
  pagesBeyond: number;
  /** addresses it found that robots.txt keeps scanners out of */
  robotsLeftOut: number;
  /** why there is no score, in one word */
  noScore: "not-scanned" | "unread" | "no-page" | "waiting" | "nothing" | null;
  /** pages that opened with a box in front, so that what is behind it was not fully tested (§5.15) */
  pagesCovered: number;
}

/**
 * The site's Automated WCAG 2.1 AA score (§7.2, §7.3): pooled over each
 * page's latest `scanned` result. Pages now gone or redirected out drop out;
 * pages that failed, were blocked or were unstable keep their last scanned
 * result. A failed pair whose every issue a reviewer marked false positive
 * no longer counts as failed, and is counted in `falsePositives`. What each
 * pair counts as is worked out in count.ts.
 */
export function siteScore(db: Db, siteId: number): SiteScore {
  return scoreOf(db, siteId, scorePages(db, siteId)).score;
}

/** A page as the score reads it. */
interface ScorePage {
  id: number;
  url: string;
  set_aside_at: string | null;
  latest_status: string | null;
  pairs: string | null;
  pop_up: string | null;
  third_party: string | null;
  /** `pairs`, when it has been read already */
  outcomes?: Record<string, Pair> | null;
}

/** A site's score, and the pages in it whose results could be read. */
interface Scored {
  score: SiteScore;
  read: Set<number>;
}

function scorePages(db: Db, siteId: number): ScorePage[] {
  // Only completed scans count (§6.3, §6.4): the score does not move while a
  // scan runs, and a cancelled or failed scan never reaches it. For each
  // page: its status in the last completed scan that visited it, and its
  // last scanned result from a completed scan.
  return db
    .prepare(
      `select p.id, p.url, p.set_aside_at,
        (select a.status from page_attempts a join scans s on s.id = a.scan_id where a.page_id = p.id and s.state = 'completed' order by a.scan_id desc limit 1) as latest_status,
        (select r.pairs from page_results r join scans s on s.id = r.scan_id where r.page_id = p.id and s.state = 'completed' order by r.scan_id desc limit 1) as pairs,
        (select r.pop_up from page_results r join scans s on s.id = r.scan_id where r.page_id = p.id and s.state = 'completed' order by r.scan_id desc limit 1) as pop_up,
        (select r.third_party from page_results r join scans s on s.id = r.scan_id where r.page_id = p.id and s.state = 'completed' order by r.scan_id desc limit 1) as third_party
       from pages p where p.site_id = ? order by p.url`,
    )
    .all(siteId) as unknown as ScorePage[];
}

/** What the last completed scan of the whole site came to know of what it did not read. */
function lookedFor(db: Db, siteId: number): Pick<SiteScore, "wholeSite" | "pagesBeyond" | "robotsLeftOut"> {
  const last = db.prepare("select beyond, robots_out from scans where site_id = ? and state = 'completed' and type <> 'urls' order by id desc limit 1").get(siteId) as { beyond: number | null; robots_out: number | null } | undefined;
  return { wholeSite: last !== undefined, pagesBeyond: last?.beyond ?? 0, robotsLeftOut: last?.robots_out ?? 0 };
}

/** Whether third-party content that the counted pages led to still needs a person (§7.2): a repair on the site does not change that. */
export const thirdPartyWaits = (db: Db, siteId: number): boolean =>
  thirdPartyOpen(db, siteId, scorePages(db, siteId).filter((p) => p.latest_status !== null && p.pairs && !PAGE_GONE.has(p.latest_status as PageStatus)).map((p) => p.third_party));

/** The score of these pages, with the verdicts and false positives as they are now. */
function scoreOf(db: Db, siteId: number, pages: ScorePage[]): Scored {
  const counts = counting(db, siteId);
  const out: SiteScore = { score: null, passed: 0, failed: 0, needsReview: 0, waiting: 0, pagesIncluded: 0, pagesExcluded: [], pagesNotRead: 0, pagesSetAside: 0, falsePositives: 0, provisional: false, why: null, held: null, pagesCovered: 0, noScore: null, ...lookedFor(db, siteId) };
  const included = new Set<number>();
  const read = new Set<number>();
  for (const page of pages) {
    if (page.latest_status === null) continue; // seen only by a scan that has not completed
    const outcomes = page.outcomes === undefined ? storedPairs(page.pairs) : page.outcomes;
    // A result that cannot be read whole says nothing: the page counts as not read.
    if (!outcomes || PAGE_GONE.has(page.latest_status as PageStatus)) {
      // A page of the site that no completed scan has managed to read. One
      // an admin set aside is not waited for; it is counted as set aside,
      // and the score says so.
      const waitedFor = !PAGE_GONE.has(page.latest_status as PageStatus);
      if (waitedFor && page.set_aside_at) out.pagesSetAside++;
      else if (waitedFor) out.pagesNotRead++;
      out.pagesExcluded.push({ url: page.url, status: waitedFor && page.set_aside_at ? SET_ASIDE : page.pairs && waitedFor ? "failed" : page.latest_status });
      continue;
    }
    out.pagesIncluded++;
    included.add(page.id);
    if (storedPopUp(page.pop_up)?.behind) out.pagesCovered++;
    read.add(page.id);
    for (const [criterion, pair] of Object.entries(outcomes)) {
      const outcome = counts.of(page.id, criterion, pair);
      if (outcome === "other") continue;
      out[outcome]++;
      if (outcome === "needsReview" && counts.open(page.id, criterion, pair)) out.waiting++;
      if (pair.outcome === "failed" && outcome !== "failed") out.falsePositives++;
    }
  }
  const total = out.passed + out.failed;
  // Part of a site (§7.3): the figure is given, and marked provisional, so
  // that it is never read as the whole site's. `scoring.whenPagesUnread`
  // set to "none" withholds it instead.
  const partial = out.pagesNotRead > 0 && out.pagesIncluded > 0;
  const of = out.pagesIncluded + out.pagesNotRead;
  const unread = `${out.pagesNotRead} of ${of} ${of === 1 ? "page" : "pages"} could not be read`;
  if (partial && config.scoring.whenPagesUnread === "none") {
    out.why = `Not scored: ${unread}. A score is given only when every page was read.`;
    out.noScore = "unread";
  } else if (total > 0) {
    if (out.failed === 0) {
      // A box in front comes before what waits for a person: until it is closed, the list is not complete.
      const left = () => {
        const pages = (db.prepare(leftByPage()).all(siteId) as { page_id: number; review: number; tests: number }[]).filter((r) => included.has(r.page_id));
        return pages.some((r) => r.review) ? "review" : pages.length ? "tests" : null;
      };
      out.held = out.pagesNotRead > 0 ? "unread" : !out.wholeSite ? "part" : out.pagesBeyond > 0 ? "limits" : out.pagesSetAside > 0 ? "aside" : out.pagesCovered > 0 ? "covered" : (left() ?? (thirdPartyOpen(db, siteId, pages.filter((p) => included.has(p.id)).map((p) => p.third_party)) ? "third" : null));
    }
    out.score = ratio(out.passed, out.failed, out.waiting, out.held !== null);
    if (!partial && out.pagesSetAside > 0) out.why = `${out.pagesSetAside} ${out.pagesSetAside === 1 ? "page was" : "pages were"} set aside by an admin and ${out.pagesSetAside === 1 ? "is" : "are"} not in this figure.`;
    if (partial) {
      out.provisional = true;
      out.why = `Provisional: ${unread}, so this figure covers only the ${out.pagesIncluded} that ${out.pagesIncluded === 1 ? "was" : "were"}. It becomes the site's score when every page has been read.`;
    }
  }
  else {
    out.noScore = pages.every((p) => p.latest_status === null) ? "not-scanned" : out.pagesIncluded === 0 ? (out.pagesNotRead > 0 ? "unread" : "no-page") : out.needsReview > 0 ? "waiting" : "nothing";
    out.why = { "not-scanned": "nothing scanned yet", unread: "no page could be scanned", "no-page": "no page could be scanned", waiting: "every check has a question that no person has judged a pass", nothing: "nothing applicable on the scanned pages" }[out.noScore];
  }
  return { score: out, read };
}

/** What discovery knows about a page: its sitemap date and its distance from the base page. */
export function notePage(db: Db, siteId: number, url: string, facts: { lastmod?: string | null; depth?: number | null }): void {
  if (facts.lastmod !== undefined) db.prepare("update pages set lastmod = ? where site_id = ? and url = ?").run(facts.lastmod, siteId, url);
  if (facts.depth !== undefined) db.prepare("update pages set depth = ? where site_id = ? and url = ?").run(facts.depth, siteId, url);
}

// levelOf is re-exported for callers that label issues by level.
export { levelOf };
