import { aboutFile } from "./csv-about.ts";
import { stored, storedComparison, storedCounts, storedMeasure, storedNotes, storedNumbers, storedPairs, storedPopUp, storedReopened, storedRecord, storedTexts, storedVersions } from "./stored.ts";
import config from "../../../a11yblick.config.ts";
import { LEDGER_HEADER, eachLedgerEntry, ledgerCsvRow } from "./ledger.ts";
import type { LedgerFilter } from "./ledger.ts";
import { levelOf, loadRuleMap, lowTrustWhy, notTestable, ratio, scoredCriteria } from "@a11yblick/scan-core/light";
import type { PopUp, RuleMap } from "@a11yblick/scan-core";
import { counting } from "./count.ts";
import type { RecordCheck } from "./auth.ts";
import { elsewhereCounts, elsewhereShown } from "./elsewhere.ts";
import { NOT_FRAMED, countEmbedded, frameOf, embeddedIssues, othersHost, supplierName, thirdPartyFailures } from "./embeds.ts";
import type { EmbeddedTests, ThirdParty } from "./embeds.ts";
import type { Counting } from "./count.ts";
import { checkHelp, faultHelp, faultOf, registerAct } from "./help.ts";
import { imagePages } from "./images.ts";
import type { ImagePages } from "./images.ts";
import type { Db } from "./open.ts";
import { once } from "./one-read.ts";
import { isAA, leftByPage, listed } from "./standard.ts";
import { focusGroupIds } from "./focus-pass.ts";
import { crossGroupIds } from "./cross-pass.ts";
import { sameAsShown, shownKey } from "./shown.ts";
import { filesLinked, publicFiles } from "./files.ts";
import type { PublicFile } from "./files.ts";
import type { IsArchived, IsExternal } from "./file-servers.ts";
import { judged, PAGE_GONE, reportedFailure, ruleChanged, ruleStep, SET_ASIDE, siteScore, thirdPartyWaits } from "./store.ts";
import type { EngineNote, Pair, SiteScore } from "./store.ts";
import { BEYOND, tagsOf } from "./sites.ts";
import type { Beyond } from "./sites.ts";
import { isSlug } from "./site-names.ts";

// What the web app's screens read (design §11.2). Everything here is a
// read; nothing here can move a score. The one number, the Automated WCAG
// 2.1 AA score, always comes from siteScore(): the breakdowns on these
// screens are counted from the same pages and the same pairs, and a test
// holds them to the same totals.

let cachedMap: RuleMap | null = null;
const map = (): RuleMap => {
  if (!cachedMap) {
    cachedMap = loadRuleMap();
    registerAct(cachedMap.checks);
  }
  return cachedMap;
};
const round1 = (n: number) => Math.round(n * 10) / 10;

// ---------------------------------------------------------------- the pages

interface Latest {
  pageId: number;
  url: string;
  /** its status in the last completed scan that visited it */
  status: string | null;
  pairs: Record<string, Pair> | null;
  scannedAt: string | null;
  /** when not read: the scanner's reason, the HTTP status, and when it tried */
  reason: string | null;
  httpStatus: number | null;
  triedAt: string | null;
  /** counted in the score */
  included: boolean;
  /** set aside by an admin (§7.3): when, by whom and why */
  setAside: SetAside | null;
}

export interface SetAside {
  at: string;
  by: string | null;
  reason: string | null;
}

/** When the site's last scan was completed. */
export const lastScanAt = (db: Db, siteId: number): string | null => (db.prepare("select max(finished_at) as at from scans where site_id = ? and state = 'completed'").get(siteId) as { at: string | null }).at;

/** Each page with the result the score uses for it (§7.3): the same pages, the same rule, as siteScore(). */
export const latestPages = (db: Db, siteId: number, onlyPageId?: number): Latest[] => (onlyPageId === undefined ? once(db, siteId, "pages", () => readPages(db, siteId)) : readPages(db, siteId, onlyPageId));

function readPages(db: Db, siteId: number, onlyPageId?: number): Latest[] {
  const rows = db
    .prepare(
      `select p.id, p.url, p.set_aside_at, p.set_aside_by, p.set_aside_reason,
        (select a.status from page_attempts a join scans s on s.id = a.scan_id where a.page_id = p.id and s.state = 'completed' order by a.scan_id desc limit 1) as status,
        (select a.reason from page_attempts a join scans s on s.id = a.scan_id where a.page_id = p.id and s.state = 'completed' order by a.scan_id desc limit 1) as reason,
        (select a.http_status from page_attempts a join scans s on s.id = a.scan_id where a.page_id = p.id and s.state = 'completed' order by a.scan_id desc limit 1) as http_status,
        (select a.created_at from page_attempts a join scans s on s.id = a.scan_id where a.page_id = p.id and s.state = 'completed' order by a.scan_id desc limit 1) as tried_at,
        (select r.pairs from page_results r join scans s on s.id = r.scan_id where r.page_id = p.id and s.state = 'completed' order by r.scan_id desc limit 1) as pairs,
        (select r.created_at from page_results r join scans s on s.id = r.scan_id where r.page_id = p.id and s.state = 'completed' order by r.scan_id desc limit 1) as scanned_at
       from pages p where p.site_id = ?${onlyPageId === undefined ? "" : " and p.id = ?"} order by p.url`,
    )
    .all(...(onlyPageId === undefined ? [siteId] : [siteId, onlyPageId])) as { id: number; url: string; set_aside_at: string | null; set_aside_by: string | null; set_aside_reason: string | null; status: string | null; reason: string | null; http_status: number | null; tried_at: string | null; pairs: string | null; scanned_at: string | null }[];
  return rows.map((row) => {
    const pairs = storedPairs(row.pairs);
    return { pageId: row.id, url: row.url, status: row.status, pairs, scannedAt: row.scanned_at, reason: row.reason, httpStatus: row.http_status, triedAt: row.tried_at, included: row.status !== null && pairs !== null && !PAGE_GONE.has(row.status as never), setAside: row.set_aside_at ? { at: row.set_aside_at, by: row.set_aside_by, reason: row.set_aside_reason } : null };
  });
}

function falsePositives(db: Db, siteId: number): Set<number> {
  return new Set((db.prepare("select id from issues where site_id = ? and state = 'false-positive'").all(siteId) as { id: number }[]).map((r) => r.id));
}

// ------------------------------------------------------------ points gained

export interface Gain {
  /** points the site's score would gain if this alone were fixed */
  alone: number;
  /** (page, criterion) pairs that would pass */
  pairsAlone: number;
}

export interface CriterionGain {
  criterion: string;
  /** open issues that fail it somewhere */
  issues: number[];
  /** points gained if every one of them were fixed */
  together: number;
}

export interface Gains {
  score: number | null;
  byIssue: Map<number, Gain>;
  byCriterion: Map<string, CriterionGain>;
}

/**
 * "Fix this to gain points", by simulation (§7.5): take the issue's
 * occurrences away, count the score again, report the difference. A
 * criterion fails on a page while any issue fails it there, so fixing one of
 * three may gain nothing: the criterion figures say what fixing all of them
 * would.
 */
export const pointsGained = (db: Db, siteId: number): Gains => once(db, siteId, "gains", () => gainsOf(db, siteId));

function gainsOf(db: Db, siteId: number): Gains {
  const fp = falsePositives(db, siteId);
  const counts = counting(db, siteId);
  let passed = 0;
  let failed = 0;
  let waiting = 0;
  // Pairs that would pass, and those that would only stop failing: a question is open there too.
  type Freed = { pass: number; wait: number };
  const none = (): Freed => ({ pass: 0, wait: 0 });
  const alone = new Map<number, Freed>();
  const byCriterion = new Map<string, { pairs: Freed; issues: Set<number> }>();
  for (const page of latestPages(db, siteId)) {
    if (!page.included) continue;
    for (const [criterion, pair] of Object.entries(page.pairs!)) {
      const outcome = counts.of(page.pageId, criterion, pair);
      if (outcome === "passed") passed++;
      if (counts.waits(page.pageId, criterion, pair)) waiting++;
      if (outcome !== "failed") continue;
      const then = counts.open(page.pageId, criterion, pair) ? "wait" : "pass";
      failed++;
      const live = pair.issues.filter((id) => !fp.has(id));
      // The only issue failing this criterion on this page: fixing it turns the pair.
      if (live.length === 1) {
        const mine = alone.get(live[0]!) ?? none();
        mine[then]++;
        alone.set(live[0]!, mine);
      }
      const entry = byCriterion.get(criterion) ?? { pairs: none(), issues: new Set<number>() };
      // A failed pair with no issue behind it cannot be fixed by fixing issues.
      if (live.length > 0) entry.pairs[then]++;
      for (const id of live) entry.issues.add(id);
      byCriterion.set(criterion, entry);
    }
  }
  const total = passed + failed;
  // The one formula, from scan-core: what "points if fixed" promises is what the score then does.
  // While a page is unread, set aside or behind a box, or a check did not finish, no repair brings the site to 100. Asked only when one would.
  let open: boolean | undefined;
  const unfinished = () => {
    if (open === undefined) {
      const { pagesNotRead, pagesSetAside, pagesCovered } = scoreShown(db, siteId);
      const included = new Set(latestPages(db, siteId).flatMap((page) => (page.included ? [page.pageId] : [])));
      // The same list the score itself is held by: a check that did not finish among them.
      open = pagesNotRead + pagesSetAside + pagesCovered > 0 || (db.prepare(leftByPage()).all(siteId) as { page_id: number }[]).some((r) => included.has(r.page_id)) || thirdPartyWaits(db, siteId);
    }
    return open;
  };
  const figure = (passed: number, failed: number, waiting: number) => {
    const plain = ratio(passed, failed, waiting);
    return plain === 100 && unfinished() ? ratio(passed, failed, waiting, true) : plain;
  };
  // A pair that stops failing and has a question open waits for a person from then on.
  const score = figure(passed, failed, waiting);
  const gain = (freed: Freed) => (total > 0 && score !== null ? round1((figure(passed + freed.pass, failed - freed.pass - freed.wait, waiting + freed.wait) ?? score) - score) : 0);
  const issues = new Map<number, Gain>();
  for (const entry of byCriterion.values()) for (const id of entry.issues) if (!issues.has(id)) issues.set(id, { alone: gain(alone.get(id) ?? none()), pairsAlone: alone.get(id)?.pass ?? 0 });
  return {
    score,
    byIssue: issues,
    byCriterion: new Map([...byCriterion].map(([criterion, entry]) => [criterion, { criterion, issues: [...entry.issues].sort((a, b) => a - b), together: gain(entry.pairs) }])),
  };
}

// ---------------------------------------------------------------- the sites

export interface SiteSummary {
  id: number;
  name: string;
  baseUrl: string;
  /** what kind of thing it is, from `siteTags` in the config file */
  tags: string[];
  score: number | null;
  /** the score covers only the pages that were read (§7.3) */
  provisional: boolean;
  /** no test failed and it is still not 100: why (§7.2) */
  held: SiteScore["held"];
  /** checks that wait for a person, each in the score as not yet passed */
  waiting: number;
  /** pages with a part behind a box that was not fully tested (§5.15) */
  pagesCovered: number;
  pagesNotRead: number;
  /** pages an admin set aside: in no figure, and not waited for (§7.3) */
  pagesSetAside: number;
  why: string | null;
  pagesIncluded: number;
  /** files its pages visibly link to (§17.2): not in the score */
  files: { count: number; complete: boolean } | null;
  openIssues: { content: number; code: number; other: number };
  failing: Failing;
  /** the score each time it was settled, oldest first (the last 20), since the way of scoring last changed */
  trend: { at: string; score: number | null }[];
}

const OWNERS = { "likely content": "content", "likely code": "code" } as const;

function openByOwner(db: Db, siteId: number): { content: number; code: number; other: number } {
  const out = { content: 0, code: 0, other: 0 };
  for (const row of db.prepare("select owner, count(*) as n from issues where site_id = ? and state = 'open' and scored = 1 group by owner").all(siteId) as { owner: string | null; n: number }[]) {
    out[OWNERS[row.owner as keyof typeof OWNERS] ?? "other"] += row.n;
  }
  return out;
}

/**
 * What the open, scored issues amount to. An issue is one problem in one
 * way of writing the page's code, so their number says little: one problem
 * on 27 pages can be 3 issues, or 1. Pages and elements say how much there is.
 * These figures are of the site's own pages. What fails inside content
 * embedded from another address, which only its supplier can repair, is
 * counted by itself in `thirdParty`. The score counts both.
 */
export interface Failing {
  pages: number;
  elements: number;
  /** open issues: each is one problem in one way of writing it */
  groups: number;
  /** different checks failed */
  problems: number;
  /** of the elements, whose each likely is */
  content: number;
  code: number;
  other: number;
  thirdParty: ThirdParty;
  /**
   * Found fixed by a scan that read the page again. An element whose problem
   * is still open on its page under another issue was rewritten, not fixed,
   * and is not here. `pages` had a failure and have none now.
   */
  fixed: {
    pages: number;
    elements: number;
    groups: number;
    /** elements gone when their page was first read after the tests changed: not called fixed (§8.3) */
    notReported: number;
  };
}

function failing(db: Db, siteId: number): Failing {
  const { ids, ...embedded } = thirdPartyFailures(db, siteId);
  const thirdParty = { ...embedded, elsewhere: elsewhereShown(db, siteId) };
  const row = db
    .prepare(`select count(distinct o.page_id) as pages, count(*) as elements, count(distinct i.id) as groups, count(distinct i.check_id) as problems,
                count(*) filter (where i.owner = 'likely content') as content, count(*) filter (where i.owner = 'likely code') as code
              from occurrences o join issues i on i.id = o.issue_id
             where i.site_id = ? and i.scored = 1 and i.state = 'open' and o.state = 'open' and o.id not in (select value from json_each(?))`)
    .get(siteId, JSON.stringify(ids)) as Omit<Failing, "other" | "fixed" | "thirdParty">;
  const fixed = db
    // Each list is made once and looked things up in. Asking of every element
    // whether another is still open reads the whole page again each time, and
    // a page can have as many as it likes.
    .prepare(`with still as materialized (
                select o.page_id, i.check_id, min(i.id) as one, max(i.id) as other from occurrences o join issues i on i.id = o.issue_id
                 where i.site_id = ? and i.scored = 1 and i.state in ('open', 'acknowledged') and o.state = 'open' group by o.page_id, i.check_id),
              done as materialized (
                select o.page_id, o.issue_id, o.by_update, case when i.by_update = 1 then 'not-reported' else i.state end as state from occurrences o join issues i on i.id = o.issue_id left join still s on s.page_id = o.page_id and s.check_id = i.check_id
                 where i.site_id = ? and i.scored = 1 and i.state in ('open', 'acknowledged', 'fixed') and o.state = 'fixed' and (s.one is null or (s.one = i.id and s.other = i.id)))
              select (select count(*) from done where by_update = 0) as elements,
                     (select count(*) from done where by_update = 1) as notReported,
                     (select count(*) from (select page_id from done where by_update = 0 except select page_id from still except select page_id from done where by_update = 1)) as pages,
                     (select count(distinct issue_id) from done where state = 'fixed') as groups`)
    .get(siteId, siteId) as Failing["fixed"];
  return { ...row, other: row.elements - row.content - row.code, thirdParty, fixed: { ...fixed } };
}

/** The sites this user may see (`null`: all of them), for the Sites screen. */
/** Parts of the site's address that its settings leave out of every scan: no figure covers them, and each screen with a score says so. */
export function partsLeftOut(db: Db, siteId: number): number {
  const row = db.prepare("select scope from sites where id = ?").get(siteId) as { scope: string } | undefined;
  return storedTexts(storedRecord(row?.scope).exclude).length;
}
/** The parts of its address the settings limit every scan to; 0, the whole of it. What is outside them is in no figure either. */
export function onlyParts(db: Db, siteId: number): number {
  const row = db.prepare("select scope from sites where id = ?").get(siteId) as { scope: string } | undefined;
  return storedTexts(storedRecord(row?.scope).include).length;
}
export type CoveredScore = SiteScore & { partsLeftOut: number; onlyParts: number };
/** What siteScore() says, for a screen that shows it in several places. */
export const scoreShown = (db: Db, siteId: number): SiteScore => once(db, siteId, "score", () => siteScore(db, siteId));
const coveredScore = (db: Db, siteId: number): CoveredScore => ({ ...scoreShown(db, siteId), partsLeftOut: partsLeftOut(db, siteId), onlyParts: onlyParts(db, siteId) });

/** Of a site's failed and waiting tests, those that content embedded from other addresses alone keeps from passing. */
export const embeddedTests = (db: Db, siteId: number): EmbeddedTests => countEmbedded(db, siteId, () => latestPages(db, siteId).filter((p) => p.included));

export function siteSummaries(db: Db, visible: number[] | null): SiteSummary[] {
  const rows = db.prepare("select id, name, base_url, tags from sites where deleting_at is null order by name collate nocase").all() as { id: number; name: string; base_url: string; tags: string }[];
  return rows
    .filter((row) => visible === null || visible.includes(row.id))
    .map((row) => {
      const score = siteScore(db, row.id);
      const trend = (db.prepare("select at, score from (select id, at, score from score_history where site_id = ? and id >= ? order by id desc limit 20) order by id").all(row.id, ruleStep(db, row.id)) as { at: string; score: number | null }[]).map((r) => ({ at: r.at, score: r.score }));
      return { id: row.id, name: row.name, baseUrl: row.base_url, tags: tagsOf(row.tags), score: score.score, provisional: score.provisional, pagesNotRead: score.pagesNotRead, pagesSetAside: score.pagesSetAside, why: score.why, held: score.held, waiting: score.waiting, pagesCovered: score.pagesCovered, pagesIncluded: score.pagesIncluded, files: filesLinked(db, row.id), openIssues: openByOwner(db, row.id), failing: failing(db, row.id), trend };
    });
}

export interface ScorePoint {
  at: string;
  score: number | null;
  cause: "scan" | "review";
  note: string | null;
  /** the figure moved because the way of scoring changed: neither a scan nor a person moved it */
  byRule: boolean;
  scanId: number | null;
  pagesIncluded: number;
  /** some pages had no result when this was settled: the figure covered only the rest (§7.3) */
  provisional: boolean;
  pagesNotRead: number;
  /** checks that waited for a person, in this figure as not yet passed; null in entries from before 1.0.45 */
  waiting: number | null;
  /** set when the versions differ from the point before: a step here may be the tools, not the site (§7.6) */
  versionChange: string | null;
}

/**
 * The newest points of a site's score, oldest first. Scans and people's
 * decisions are limited apart from each other: however many decisions there
 * are, they never push the scans out of view.
 */
/** Which versions of the engines, the rule map and the formula two scores differ in, as they were stamped; null when in none. */
interface Stamped { engine_versions: string | null; rule_map_version: string | null; formula_version: string | null }
function toolsChanged(before: Stamped | undefined, row: Stamped): string | null {
  if (!before) return null;
  const changes: string[] = [];
  if (before.engine_versions !== row.engine_versions) changes.push(`engines: ${before.engine_versions ?? "?"} → ${row.engine_versions ?? "?"}`);
  if (before.rule_map_version !== row.rule_map_version) changes.push(`rule map: ${before.rule_map_version ?? "?"} → ${row.rule_map_version ?? "?"}`);
  if (before.formula_version !== row.formula_version) changes.push(`score formula: ${before.formula_version ?? "?"} → ${row.formula_version ?? "?"}`);
  return changes.length ? changes.join("; ") : null;
}

export function scoreHistory(db: Db, siteId: number, limit = 200): ScorePoint[] {
  const newest = (cause: string) => `select id from (select id from score_history where site_id = ? and cause = '${cause}' order by id desc limit ?)`;
  const rows = db.prepare(`select * from score_history where id in (${newest("scan")}) or id in (${newest("review")}) order by id`).all(siteId, limit, siteId, limit) as unknown as {
    at: string;
    score: number | null;
    cause: "scan" | "review";
    note: string | null;
    scan_id: number | null;
    pages_included: number;
    provisional: number;
    pages_not_read: number;
    waiting: number | null;
    engine_versions: string | null;
    rule_map_version: string | null;
    formula_version: string | null;
  }[];
  return rows.map((row, i) => {
    return { at: row.at, score: row.score, cause: row.cause, note: row.note, byRule: row.cause === "review" && ruleChanged(row.note), scanId: row.scan_id, pagesIncluded: row.pages_included, provisional: row.provisional === 1, pagesNotRead: row.pages_not_read, waiting: row.waiting, versionChange: toolsChanged(rows[i - 1], row) };
  });
}

export interface LevelCount {
  passed: number;
  failed: number;
  waiting: number;
}

export interface FixFirst {
  issueId: number;
  check: string;
  title: string;
  criteria: string[];
  owner: string | null;
  pages: number;
  alone: number;
  /** the criterion where fixing its issues together gains the most, when that is more than this alone */
  together: { criterion: string; issues: number; points: number } | null;
}

export interface SiteOverview {
  /** files its pages visibly link to (§17.2): not in the score */
  files: { count: number; complete: boolean } | null;
  score: Omit<CoveredScore, "pagesExcluded"> & { pagesExcluded: number; excluded: { status: string; pages: number }[] };
  /** results older than the stale limit still count, and are said to (§7.3) */
  stale: { days: number; results: number };
  levels: { A: LevelCount; AA: LevelCount };
  /** open findings behind the score, by how the two engines stand on them (§5.8) */
  agreement: Record<string, number>;
  /** the score's failed checks, by which engine found the failure; the parts add up to score.failed */
  engines: EngineSplit;
  /** what each engine alone reports; beside the score, never in its place */
  engineFigures: EngineFigures;
  /** of the failed and waiting checks, those only embedded content keeps from passing (§10.6) */
  embedded: EmbeddedTests;
  /** items waiting for a person, by why they are uncertain */
  reviewByLabel: Record<string, number>;
  /** pages with an image a screen reader may not be able to read (§5.12) */
  images: ImagePages;
  failing: Failing;
  openIssues: { content: number; code: number; other: number };
  needsReview: number;
  falsePositiveIssues: number;
  acknowledgedIssues: number;
  confirmedByReview: number;
  notTestable: { id: string; title: string; level: string }[];
  fixFirst: FixFirst[];
  recentlyFixed: { issueId: number; check: string; title: string; fixedAt: string; pages: number }[];
  regressed: { issueId: number; check: string; title: string; pages: number }[];
  trend: ScorePoint[];
  versions: { engines: string; ruleMap: string; formula: string; at: string } | null;
}

/**
 * How the two engines stand behind the one score: each failed check (a
 * criterion on a page) by who found the failure. This is not a score per
 * engine, and there is none (design §5.8): the engines test different rule
 * sets, so two such numbers would not be comparable.
 */
export interface EngineSplit {
  /** failed checks in the score */
  failed: number;
  /** both engines failed the same element */
  both: number;
  /** each engine failed the check, on different elements */
  separately: number;
  /** only Alfa failed it: axe-core passed it, could not tell, or has no rule for it */
  alfaOnly: number;
  /** only axe-core failed it */
  axeOnly: number;
  /** neither engine failed it: a11yblick's own check did (design §5.11) */
  own: number;
}

type Source = "both" | "alfa" | "axe" | "own";
/** Who a finding with this agreement label is credited to. */
const sourceOf = (label: string): Source => (label.startsWith("own-") ? "own" : label.startsWith("alfa") ? "alfa" : label.startsWith("axe") ? "axe" : "both");
const sourceWord = (engine: string) => ({ alfa: "Alfa", axe: "axe-core", ibm: "IBM Equal Access" })[engine] ?? engine;
/** The sources of one element, for a file: its engines, or a11yblick's own check. */
const sourcesOf = (o: { foundBy: string[]; agreement: string }) => (o.agreement === "own-check" ? ["a11yblick"] : o.foundBy.map(sourceWord));

function engineSplit(db: Db, siteId: number, pages: Latest[], counts: Counting): EngineSplit {
  const fp = falsePositives(db, siteId);
  const kinds = new Map<string, Set<Source>>();
  const rows = db
    .prepare("select o.page_id, o.issue_id, o.agreement, o.criteria from occurrences o join issues i on i.id = o.issue_id where i.site_id = ? and i.scored = 1 and o.state = 'open'")
    .all(siteId) as { page_id: number; issue_id: number; agreement: string; criteria: string }[];
  for (const row of rows) {
    if (fp.has(row.issue_id)) continue;
    const kind = sourceOf(row.agreement);
    for (const criterion of storedTexts(stored(row.criteria))) {
      const key = `${row.page_id}|${criterion}`;
      const set = kinds.get(key) ?? new Set<Source>();
      set.add(kind);
      kinds.set(key, set);
    }
  }
  const split: EngineSplit = { failed: 0, both: 0, separately: 0, alfaOnly: 0, axeOnly: 0, own: 0 };
  for (const page of pages) {
    if (!page.included) continue;
    for (const [criterion, pair] of Object.entries(page.pairs!)) {
      if (counts.of(page.pageId, criterion, pair) !== "failed") continue;
      split.failed++;
      const found = kinds.get(`${page.pageId}|${criterion}`);
      if (!found || found.has("both")) split.both++;
      else if (found.has("alfa") && found.has("axe")) split.separately++;
      else if (found.has("alfa")) split.alfaOnly++;
      else if (found.has("axe")) split.axeOnly++;
      else split.own++;
    }
  }
  return split;
}

export const titleOf = (checkId: string, name: string | null | undefined) => checkHelp(checkId, name ?? map().checks[checkId]?.title ?? checkId).title;
/** The same for a failure: what is wrong, not what should be so. */
export const failureOf = (checkId: string, name: string | null | undefined) => faultOf(checkId, name ?? map().checks[checkId]?.title ?? checkId);

export function siteOverview(db: Db, siteId: number, now: Date = new Date()): SiteOverview {
  const m = map();
  const score = coveredScore(db, siteId);
  const pages = latestPages(db, siteId);
  const counts = counting(db, siteId);
  const site = db.prepare("select stale_days from sites where id = ?").get(siteId) as { stale_days: number } | undefined;
  const staleDays = site?.stale_days ?? config.crawl.defaultStaleDays;
  const staleBefore = new Date(now.getTime() - staleDays * 86_400_000).toISOString();

  const levels = { A: { passed: 0, failed: 0, waiting: 0 }, AA: { passed: 0, failed: 0, waiting: 0 } };
  const levelByCriterion = new Map(scoredCriteria(m).map((c) => [c.id, c.level as "A" | "AA"]));
  let stale = 0;
  const excluded = new Map<string, number>();
  for (const page of pages) {
    if (page.status === null) continue;
    if (!page.included) {
      const under = page.setAside && !PAGE_GONE.has(page.status as never) ? SET_ASIDE : page.status;
      excluded.set(under, (excluded.get(under) ?? 0) + 1);
      continue;
    }
    if (page.scannedAt && page.scannedAt < staleBefore) stale++;
    for (const [criterion, pair] of Object.entries(page.pairs!)) {
      const level = levelByCriterion.get(criterion);
      const outcome = counts.of(page.pageId, criterion, pair);
      if (!level) continue;
      if (outcome === "passed" || outcome === "failed") levels[level][outcome]++;
      else if (counts.waits(page.pageId, criterion, pair)) levels[level].waiting++;
    }
  }

  const count = (sql: string) => (db.prepare(sql).get(siteId) as { n: number }).n;
  const tally = (sql: string) => Object.fromEntries((db.prepare(sql).all(siteId) as { label: string; n: number }[]).map((r) => [r.label, r.n]));
  const gains = pointsGained(db, siteId);

  const open = db
    .prepare(
      `select i.id, i.check_id, c.name, i.criteria, i.owner, (select count(distinct o.page_id) from occurrences o where o.issue_id = i.id and o.state = 'open') as pages
       from issues i left join checks c on c.id = i.check_id where i.site_id = ? and i.state = 'open' and i.scored = 1`,
    )
    .all(siteId) as { id: number; check_id: string; name: string | null; criteria: string; owner: string | null; pages: number }[];
  // What only a supplier can repair is not something to fix first: it is listed by itself.
  const embeddedAlone = embeddedIssues(db, siteId);
  const fixFirst: FixFirst[] = open
    .filter((row) => !embeddedAlone.has(row.id))
    .map((row) => {
      const criteria = storedTexts(stored(row.criteria));
      const alone = gains.byIssue.get(row.id)?.alone ?? 0;
      let together: FixFirst["together"] = null;
      for (const criterion of criteria) {
        const group = gains.byCriterion.get(criterion);
        if (group && group.issues.includes(row.id) && group.issues.length > 1 && group.together > alone && group.together > (together?.points ?? 0)) together = { criterion, issues: group.issues.length, points: group.together };
      }
      return { issueId: row.id, check: row.check_id, title: failureOf(row.check_id, row.name), criteria, owner: row.owner, pages: row.pages, alone, together };
    })
    .sort((a, b) => b.alone - a.alone || (b.together?.points ?? 0) - (a.together?.points ?? 0) || b.pages - a.pages || a.issueId - b.issueId)
    .slice(0, 10);

  const shown = isShown("i.criteria", alsoShown(db, siteId), "i.scored = 1");
  const recentlyFixed = (
    db
      .prepare(
        `select i.id, i.check_id, c.name, max(s.finished_at) as fixed_at, count(distinct o.page_id) as pages
         from issues i left join checks c on c.id = i.check_id join occurrences o on o.issue_id = i.id and o.state = 'fixed' join scans s on s.id = o.fixed_scan
         where i.site_id = ? and i.state = 'fixed' and i.by_update = 0 and ${shown} group by i.id order by fixed_at desc, i.id desc limit 10`,
      )
      .all(siteId) as { id: number; check_id: string; name: string | null; fixed_at: string; pages: number }[]
  ).map((row) => ({ issueId: row.id, check: row.check_id, title: failureOf(row.check_id, row.name), fixedAt: row.fixed_at, pages: row.pages }));

  const regressed = (
    db
      .prepare(
        `select i.id, i.check_id, c.name, (select count(distinct o.page_id) from occurrences o where o.issue_id = i.id and o.state = 'open') as pages
         from issues i left join checks c on c.id = i.check_id where i.site_id = ? and i.state = 'open' and i.label = 'regressed' and ${shown} order by i.last_seen_scan desc, i.id limit 10`,
      )
      .all(siteId) as { id: number; check_id: string; name: string | null; pages: number }[]
  ).map((row) => ({ issueId: row.id, check: row.check_id, title: failureOf(row.check_id, row.name), pages: row.pages }));

  const last = db.prepare("select engine_versions, rule_map_version, formula_version, finished_at from scans where site_id = ? and state = 'completed' order by id desc limit 1").get(siteId) as
    | { engine_versions: string; rule_map_version: string; formula_version: string; finished_at: string }
    | undefined;
  const untestable = new Set(notTestable(m));

  const { pagesExcluded, ...rest } = score;
  return {
    files: filesLinked(db, siteId),
    score: { ...rest, pagesExcluded: pagesExcluded.length, excluded: [...excluded].map(([status, n]) => ({ status, pages: n })).sort((a, b) => b.pages - a.pages) },
    stale: { days: staleDays, results: stale },
    levels,
    agreement: tally("select o.agreement as label, count(*) as n from occurrences o join issues i on i.id = o.issue_id where i.site_id = ? and i.state = 'open' and i.scored = 1 and o.state = 'open' group by o.agreement"),
    engines: engineSplit(db, siteId, pages, counts),
    engineFigures: engineFigures(db, siteId),
    embedded: countEmbedded(db, siteId, () => pages.filter((p) => p.included)),
    reviewByLabel: tally("select agreement as label, count(*) as n from review_items where site_id = ? and present = 1 and verdict = 'unreviewed' and " + isAA("criteria") + " group by agreement"),
    images: imagePages(db, siteId),
    openIssues: openByOwner(db, siteId),
    failing: failing(db, siteId),
    needsReview: count(`select count(*) as n from review_items where site_id = ? and present = 1 and verdict = 'unreviewed' and ${isAA("criteria")}`),
    falsePositiveIssues: count(`select count(*) as n from issues i where i.site_id = ? and i.state = 'false-positive' and ${shown}`),
    acknowledgedIssues: count(`select count(*) as n from issues i where i.site_id = ? and i.state = 'acknowledged' and ${shown}`),
    confirmedByReview: count(`select count(*) as n from review_items where site_id = ? and present = 1 and verdict = 'fail' and ${isAA("criteria")}`),
    notTestable: scoredCriteria(m).filter((c) => untestable.has(c.id)),
    fixFirst,
    recentlyFixed,
    regressed,
    trend: scoreHistory(db, siteId),
    versions: last ? { engines: last.engine_versions, ruleMap: last.rule_map_version, formula: last.formula_version, at: last.finished_at } : null,
  };
}

// ---------------------------------------------------------- success criteria

export interface CriterionRow {
  id: string;
  title: string;
  level: "A" | "AA";
  /** whether any automated rule covers it. Of one that none covers, a11yblick can still ask a person (§5.17), and it then has pages that wait or are settled */
  automated: boolean;
  /** not-testable: no automated rule covers it; a person has to check */
  status: "failing" | "needs review" | "passing" | "settled by a person" | "not applicable" | "not testable automatically";
  pagesFailing: number;
  pagesPassing: number;
  /** a question about it is not answered, or a person judged it a failure */
  pagesWaiting: number;
  /** no engine passed it, and a person judged every question a pass or marked the failure a false positive: in no figure */
  pagesSettled: number;
  issues: number;
  understanding: string;
}

/** The W3C's "Understanding" page for a criterion. */
export const understandingUrl = (title: string) =>
  `https://www.w3.org/WAI/WCAG21/Understanding/${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}.html`;

/** Every WCAG 2.1 A and AA criterion by its name, in the order of the table: the rule map's, the same for every site. */
export const criteriaNames = (): { id: string; title: string }[] => scoredCriteria(map()).map((c) => ({ id: c.id, title: c.title }));

/** Every WCAG 2.1 A and AA criterion, and how the site stands on each. */
export function criteriaTable(db: Db, siteId: number): CriterionRow[] {
  const m = map();
  const fp = falsePositives(db, siteId);
  const untestable = new Set(notTestable(m));
  const tally = new Map<string, { failing: number; passing: number; waiting: number; settled: number; issues: Set<number> }>();
  const counts = counting(db, siteId);
  for (const page of latestPages(db, siteId)) {
    if (!page.included) continue;
    for (const [criterion, pair] of Object.entries(page.pairs!)) {
      const entry = tally.get(criterion) ?? { failing: 0, passing: 0, waiting: 0, settled: 0, issues: new Set<number>() };
      const outcome = counts.of(page.pageId, criterion, pair);
      if (outcome === "failed") {
        entry.failing++;
        for (const id of pair.issues) if (!fp.has(id)) entry.issues.add(id);
      } else if (outcome === "passed") entry.passing++;
      else if (outcome === "needsReview") entry[counts.waits(page.pageId, criterion, pair) ? "waiting" : "settled"]++;
      tally.set(criterion, entry);
    }
  }
  return scoredCriteria(m).map((criterion) => {
    const entry = tally.get(criterion.id);
    const status: CriterionRow["status"] = entry?.failing ? "failing" : entry?.waiting ? "needs review" : entry?.passing ? "passing" : entry?.settled ? "settled by a person" : untestable.has(criterion.id) ? "not testable automatically" : "not applicable";
    return {
      id: criterion.id,
      title: criterion.title,
      level: criterion.level as "A" | "AA",
      automated: !untestable.has(criterion.id),
      status,
      pagesFailing: entry?.failing ?? 0,
      pagesPassing: entry?.passing ?? 0,
      pagesWaiting: entry?.waiting ?? 0,
      pagesSettled: entry?.settled ?? 0,
      issues: entry?.issues.size ?? 0,
      understanding: understandingUrl(criterion.title),
    };
  });
}

// ------------------------------------------------------------------- issues

export interface IssueFilter {
  state?: string;
  /** "third-party": every open element is in content embedded from another address. "own": the rest, which the site can fix */
  owner?: "own" | "content" | "code" | "other" | "third-party";
  criterion?: string;
  level?: "A" | "AA" | "other";
  label?: string;
  engine?: Source;
  /** scored issues only (the default), unscored only, or all */
  scored?: "yes" | "no" | "all";
  q?: string;
  sort?: string;
  dir?: "asc" | "desc";
  limit?: number;
  offset?: number;
  /** also what the site's settings do not show; for the program's own use, never set from a request */
  hiddenToo?: boolean;
}

export interface IssueRow {
  id: number;
  check: string;
  title: string;
  criteria: string[];
  level: string | null;
  scored: boolean;
  owner: string | null;
  /** when every open element is in content embedded from another address: whose, by host and known name; empty otherwise */
  embedded: { host: string; name: string | null }[];
  severity: string | null;
  state: string;
  label: string | null;
  reason: string | null;
  pages: number;
  openOccurrences: number;
  occurrences: number;
  /** elements a scan has found fixed, and the pages where none of this issue is left */
  fixedOccurrences: number;
  fixedPages: number;
  /** which engine reported it, across its open occurrences */
  foundBy: Source | "mixed";
  enginesAgree: boolean;
  firstSeen: string;
  lastSeen: string;
  pointsAlone: number;
}

const ENGINE_LABELS: Record<NonNullable<IssueFilter["engine"]>, string[]> = { both: ["both-agree"], alfa: ["alfa-only", "alfa-failed-axe-unsure"], axe: ["axe-only", "axe-failed-alfa-unsure"], own: ["own-check"] };

function foundBy(agreements: string[]): IssueRow["foundBy"] {
  const kinds = new Set(agreements.map(sourceOf));
  if (kinds.size === 1) return [...kinds][0] as IssueRow["foundBy"];
  return kinds.size === 0 ? "both" : "mixed";
}

const ISSUE_SORTS: Record<string, (a: IssueRow, b: IssueRow) => number> = {
  points: (a, b) => a.pointsAlone - b.pointsAlone,
  pages: (a, b) => a.pages - b.pages,
  occurrences: (a, b) => a.openOccurrences - b.openOccurrences,
  title: (a, b) => a.title.localeCompare(b.title),
  criteria: (a, b) => (a.criteria[0] ?? "~").localeCompare(b.criteria[0] ?? "~", undefined, { numeric: true }),
  owner: (a, b) => (a.owner ?? "~").localeCompare(b.owner ?? "~"),
  state: (a, b) => a.state.localeCompare(b.state),
  first: (a, b) => a.firstSeen.localeCompare(b.firstSeen),
  last: (a, b) => a.lastSeen.localeCompare(b.lastSeen),
  id: (a, b) => a.id - b.id,
};

/** Every issue of a site that matches the filter, sorted; `rows` is one screenful of them. */
export function issueList(db: Db, siteId: number, filter: IssueFilter = {}): { total: number; rows: IssueRow[]; all: IssueRow[] } {
  const m = map();
  const where = ["i.site_id = ?"];
  const args: (string | number)[] = [siteId];
  const state = filter.state ?? "open";
  if (state === "fixed" || state === "not-reported") where.push(`i.state = 'fixed' and i.by_update = ${state === "fixed" ? 0 : 1}`);
  else if (state !== "all") (where.push("i.state = ?"), args.push(state));
  if (filter.owner && filter.owner !== "third-party" && filter.owner !== "own") where.push(filter.owner === "content" ? "i.owner = 'likely content'" : filter.owner === "code" ? "i.owner = 'likely code'" : "(i.owner is null or i.owner not in ('likely content', 'likely code'))");
  if (filter.label) (where.push("i.label = ?"), args.push(filter.label));
  const scored = filter.scored ?? "yes";
  if (scored !== "all") where.push(scored === "yes" ? "i.scored = 1" : "i.scored = 0");
  if (!filter.hiddenToo) where.push(isShown("i.criteria", alsoShown(db, siteId), "i.scored = 1"));
  if (filter.engine) where.push(`exists (select 1 from occurrences o where o.issue_id = i.id and o.agreement in (${ENGINE_LABELS[filter.engine].map((l) => `'${l}'`).join(", ")}))`);

  const gains = pointsGained(db, siteId);
  const embedded = embeddedIssues(db, siteId);
  // Whose it is, is one answer: a supplier's group is not also the site's content or code.
  if (filter.owner) where.push(`i.id ${filter.owner === "third-party" ? "" : "not "}in (${[...embedded.keys()].join(", ")})`);
  let rows = (
    db
      .prepare(
        `select i.id, i.check_id, c.name, i.criteria, i.scored, i.owner, i.severity, case when i.state = 'fixed' and i.by_update = 1 then 'not-reported' else i.state end as state, i.label, i.reason,
          (select count(distinct o.page_id) from occurrences o where o.issue_id = i.id and o.state = 'open') as pages,
          (select count(*) from occurrences o where o.issue_id = i.id and o.state = 'open') as unsettledoccurrences,
          (select count(*) from occurrences o where o.issue_id = i.id) as occurrences,
          (select count(*) from occurrences o where o.issue_id = i.id and o.state = 'fixed' and o.by_update = 0) as fixed,
          (select count(*) from (select o.page_id from occurrences o where o.issue_id = i.id and o.state = 'fixed' and o.by_update = 0 except select x.page_id from occurrences x where x.issue_id = i.id and (x.state = 'open' or x.by_update = 1))) as fixed_pages,
          (select group_concat(distinct o.agreement) from occurrences o where o.issue_id = i.id) as agreements,
          fs.started_at as first_seen, ls.started_at as last_seen
         from issues i left join checks c on c.id = i.check_id join scans fs on fs.id = i.first_seen_scan join scans ls on ls.id = i.last_seen_scan
         where ${where.join(" and ")}`,
      )
      .all(...args) as {
      id: number;
      check_id: string;
      name: string | null;
      criteria: string;
      scored: number;
      owner: string | null;
      severity: string | null;
      state: string;
      label: string | null;
      reason: string | null;
      pages: number;
      unsettledoccurrences: number;
      occurrences: number;
      fixed: number;
      fixed_pages: number;
      agreements: string | null;
      first_seen: string;
      last_seen: string;
    }[]
  ).map((row): IssueRow => {
    const criteria = storedTexts(stored(row.criteria));
    const agreements = (row.agreements ?? "").split(",").filter(Boolean);
    return {
      id: row.id,
      check: row.check_id,
      title: failureOf(row.check_id, row.name),
      criteria,
      level: levelOf(m, criteria),
      scored: row.scored === 1,
      owner: row.owner,
      embedded: (embedded.get(row.id) ?? []).map((host) => ({ host, name: supplierName(host) })),
      severity: row.severity,
      state: row.state,
      label: row.label,
      reason: row.reason,
      pages: row.pages,
      openOccurrences: row.unsettledoccurrences,
      occurrences: row.occurrences,
      fixedOccurrences: row.fixed,
      fixedPages: row.fixed_pages,
      foundBy: foundBy(agreements),
      enginesAgree: agreements.length > 0 && agreements.every((label) => label === "both-agree"),
      firstSeen: row.first_seen,
      lastSeen: row.last_seen,
      pointsAlone: gains.byIssue.get(row.id)?.alone ?? 0,
    };
  });

  if (filter.criterion) rows = rows.filter((row) => row.criteria.includes(filter.criterion!));
  if (filter.level) rows = rows.filter((row) => (filter.level === "other" ? row.level !== "A" && row.level !== "AA" : row.level === filter.level));
  if (filter.q?.trim()) {
    const q = filter.q.trim().toLowerCase();
    rows = rows.filter((row) => row.title.toLowerCase().includes(q) || row.check.toLowerCase().includes(q) || row.criteria.some((c) => c.startsWith(q)));
  }
  const sort = (Object.hasOwn(ISSUE_SORTS, filter.sort ?? "") ? ISSUE_SORTS[filter.sort ?? ""] : undefined) ?? ISSUE_SORTS.points!;
  const descending = (filter.dir ?? (filter.sort && filter.sort !== "points" && filter.sort !== "pages" && filter.sort !== "occurrences" ? "asc" : "desc")) === "desc";
  rows.sort((a, b) => (descending ? -sort(a, b) : sort(a, b)) || b.pages - a.pages || a.id - b.id);
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 500);
  const offset = Math.max(filter.offset ?? 0, 0);
  return { total: rows.length, rows: rows.slice(offset, offset + limit), all: rows };
}

/** Issues under the success criterion they fail (an issue that fails two is under both). */
export interface IssueGroup {
  /** the criterion's number; null for the group of checks that belong to no WCAG 2.1 A or AA criterion */
  criterion: string | null;
  title: string;
  level: string | null;
  /** the W3C's explanation of the criterion */
  understanding: string | null;
  issues: IssueRow[];
  /** distinct pages with an open occurrence of any of them */
  pages: number;
  /** open occurrences of all of them */
  elements: number;
}

/** The issue list, grouped by success criterion in WCAG's own order. The same filter as the table; never paged. */
export function issueGroups(db: Db, siteId: number, filter: IssueFilter = {}): { total: number; groups: IssueGroup[] } {
  const { all } = issueList(db, siteId, filter);
  const known = new Map(scoredCriteria(map()).map((c) => [c.id, c]));
  const byCriterion = new Map<string, IssueRow[]>();
  for (const issue of all) {
    const own = issue.criteria.filter((c) => known.has(c) && (!filter.criterion || c === filter.criterion));
    for (const key of own.length ? own : [""]) byCriterion.set(key, [...(byCriterion.get(key) ?? []), issue]);
  }
  const order = (id: string) => (id === "" ? [99, 0, 0] : id.split(".").map(Number));
  const groups = [...byCriterion]
    .sort(([a], [b]) => {
      const [x, y] = [order(a), order(b)];
      return x[0]! - y[0]! || x[1]! - y[1]! || x[2]! - y[2]!;
    })
    .map(([id, issues]): IssueGroup => {
      const criterion = known.get(id);
      const ids = issues.map((i) => i.id);
      const pages = (db.prepare(`select count(distinct page_id) as n from occurrences where state = 'open' and issue_id in (${ids.map(() => "?").join(", ")})`).get(...ids) as { n: number }).n;
      return {
        criterion: criterion?.id ?? null,
        title: criterion?.title ?? "Not a WCAG 2.1 A or AA criterion",
        level: criterion?.level ?? null,
        understanding: criterion ? understandingUrl(criterion.title) : null,
        issues,
        pages,
        elements: issues.reduce((n, i) => n + i.openOccurrences, 0),
      };
    });
  return { total: all.length, groups };
}

export interface OccurrenceRow {
  id: number;
  pageId: number;
  url: string;
  nodePath: string | null;
  snippet: string | null;
  foundBy: string[];
  agreement: string;
  criteria: string[];
  state: string;
  firstSeen: string;
  lastSeen: string;
  /** when the page was read again and this was not on it any more */
  fixedAt: string | null;
  /** what each engine said about it; empty for results from before it was kept */
  notes: EngineNote[];
}

export interface IssueDetail extends IssueRow {
  siteId: number;
  help: ReturnType<typeof checkHelp>;
  criteriaInfo: { id: string; title: string; level: string; understanding: string }[];
  rules: string[];
  /** each engine's own rules for this check, with the engine's page for each */
  engineRules: Record<"alfa" | "axe", { id: string; url: string }[]>;
  act: string[];
  decidedBy: string | null;
  decidedAt: string | null;
  gain: { alone: number; together: { criterion: string; issues: number; points: number }[] };
  /** for an issue that is fixed or no longer reported: the last page found without it, the scan that read it, and that scan's entry in the ledger */
  fixed: { at: string; scanId: number; pages: number; elements: number; ledger: { seq: number; hash: string } | null } | null;
  occurrencesTotal: number;
  occurrenceRows: OccurrenceRow[];
}

const OCCURRENCE_ORDER = "case o.state when 'open' then 0 when 'fixed' then 1 else 2 end, p.url, o.id";

function occurrenceRows(db: Db, where: string, args: (string | number)[], limit: number, offset = 0): OccurrenceRow[] {
  return (
    db
      .prepare(
        `select o.id, o.page_id, p.url, o.node_path, o.snippet, o.found_by, o.agreement, o.criteria, case when o.state = 'fixed' and o.by_update = 1 then 'not-reported' else o.state end as state, fs.started_at as first_seen, ls.started_at as last_seen, coalesce(xa.created_at, xs.finished_at) as fixed_at, n.body as notes
         from occurrences o join pages p on p.id = o.page_id left join engine_notes n on n.id = o.note_id left join page_attempts xa on xa.scan_id = o.fixed_scan and xa.page_id = o.page_id join scans fs on fs.id = o.first_seen_scan join scans ls on ls.id = o.last_seen_scan left join scans xs on xs.id = o.fixed_scan
         where ${where} order by ${OCCURRENCE_ORDER} limit ? offset ?`,
      )
      .all(...args, limit, offset) as { id: number; page_id: number; url: string; node_path: string | null; snippet: string | null; found_by: string; agreement: string; criteria: string; state: string; first_seen: string; last_seen: string; fixed_at: string | null; notes: string | null }[]
  ).map((row) => ({
    id: row.id,
    pageId: row.page_id,
    url: row.url,
    nodePath: row.node_path,
    snippet: row.snippet,
    foundBy: storedTexts(stored(row.found_by)),
    agreement: row.agreement,
    criteria: storedTexts(stored(row.criteria)),
    state: row.state,
    firstSeen: row.first_seen,
    lastSeen: row.last_seen,
    fixedAt: row.fixed_at,
    notes: storedNotes(row.notes),
  }));
}

/**
 * An engine's own page for each of its rules. axe-core's is the address the
 * engine itself gives with a result: Deque's page for the rule, at the
 * version the rule map was built from.
 */
export function engineRules(rules: string[], axeVersion: string): Record<"alfa" | "axe", { id: string; url: string }[]> {
  const docs = axeVersion.split(".").slice(0, 2).join(".");
  const of = (engine: string) => rules.filter((rule) => rule.startsWith(`${engine}:`)).map((rule) => rule.slice(engine.length + 1));
  return {
    alfa: of("alfa").map((id) => ({ id, url: `https://alfa.siteimprove.com/rules/${id}` })),
    axe: of("axe").map((id) => ({ id, url: `https://dequeuniversity.com/rules/axe/${docs}/${id}` })),
  };
}

/** When an issue was found to be fixed, and what shows it. */
export function fixedFacts(db: Db, issueId: number): IssueDetail["fixed"] {
  const last = db
    .prepare(
      `select coalesce(a.created_at, s.finished_at) as at, o.fixed_scan as scan from occurrences o join scans s on s.id = o.fixed_scan
       left join page_attempts a on a.scan_id = o.fixed_scan and a.page_id = o.page_id where o.issue_id = ? and o.state = 'fixed' order by at desc limit 1`,
    )
    .get(issueId) as { at: string; scan: number } | undefined;
  if (!last?.at) return null;
  const counts = db.prepare("select count(*) as elements, count(distinct page_id) as pages from occurrences where issue_id = ? and state = 'fixed'").get(issueId) as { elements: number; pages: number };
  const entry = db.prepare("select seq, hash from scan_ledger where scan_id = ? and kind = 'scan' order by seq desc limit 1").get(last.scan) as { seq: number; hash: string } | undefined;
  return { at: last.at, scanId: last.scan, pages: counts.pages, elements: counts.elements, ledger: entry ? { seq: entry.seq, hash: entry.hash } : null };
}

export function issueDetail(db: Db, issueId: number, options: { limit?: number; offset?: number } = {}): IssueDetail | null {
  const base = db.prepare("select site_id, decided_by, decided_at from issues where id = ?").get(issueId) as { site_id: number; decided_by: string | null; decided_at: string | null } | undefined;
  if (!base) return null;
  const m = map();
  const row = issueList(db, base.site_id, { state: "all", scored: "all", limit: 500, hiddenToo: true }).all.find((r) => r.id === issueId);
  if (!row) return null;
  const gains = pointsGained(db, base.site_id);
  const check = m.checks[row.check];
  const together = row.criteria
    .map((criterion) => gains.byCriterion.get(criterion))
    .filter((group): group is CriterionGain => Boolean(group && group.issues.includes(issueId) && group.issues.length > 1))
    .map((group) => ({ criterion: group.criterion, issues: group.issues.length, points: group.together }));
  return {
    ...row,
    siteId: base.site_id,
    help: faultHelp(row.check, check?.title ?? row.title),
    criteriaInfo: row.criteria.map((id) => {
      const info = m.criteria.find((c) => c.id === id);
      return { id, title: info?.title ?? "", level: info?.level ?? "", understanding: info ? understandingUrl(info.title) : "" };
    }),
    rules: check?.rules ?? [],
    engineRules: engineRules(check?.rules ?? [], m.engines.axe),
    act: check?.act ?? [],
    decidedBy: base.decided_by,
    decidedAt: base.decided_at,
    gain: { alone: gains.byIssue.get(issueId)?.alone ?? 0, together },
    fixed: row.state === "fixed" || row.state === "not-reported" ? fixedFacts(db, issueId) : null,
    occurrencesTotal: row.occurrences,
    occurrenceRows: occurrenceRows(db, "o.issue_id = ?", [issueId], Math.min(options.limit ?? 100, 500), options.offset ?? 0),
  };
}

/**
 * Where each of these issues is: the addresses of the first few pages it is
 * still open on, so a list of issues can say exactly where to look and names
 * as many as it counts. An issue open nowhere is listed where it was.
 */
export function issuePages(db: Db, issueIds: number[], limit: number = config.crawl.issuePagesShown): Record<number, { id: number; url: string }[]> {
  const find = db.prepare(
    `select p.id, p.url from occurrences o join pages p on p.id = o.page_id where o.issue_id = ?
       and (o.state = 'open' or not exists (select 1 from occurrences x where x.issue_id = o.issue_id and x.state = 'open'))
     group by p.id order by p.url limit ?`,
  );
  return Object.fromEntries(issueIds.map((id) => [id, find.all(id, limit) as { id: number; url: string }[]]));
}

/**
 * The pages to read again to find out whether an issue is fixed: every page
 * the issue is still open on. A page set aside is left alone (design §7.3),
 * and so is one that has gone.
 */
export function issueRescanPages(db: Db, issueId: number): { siteId: number; urls: string[] } | null {
  const issue = db.prepare("select site_id from issues where id = ?").get(issueId) as { site_id: number } | undefined;
  if (!issue) return null;
  const rows = db
    .prepare(
      `select distinct p.url from occurrences o join pages p on p.id = o.page_id
       where o.issue_id = ? and o.state = 'open' and p.set_aside_at is null
         and (p.latest_status is null or p.latest_status not in (${[...PAGE_GONE].map((status) => `'${status}'`).join(", ")}))
       order by p.url`,
    )
    .all(issueId) as { url: string }[];
  return { siteId: issue.site_id, urls: rows.map((row) => row.url) };
}

/**
 * The site's pages that a pasted list names (design §6.3): whole addresses, or
 * the part after the site's name, in any order and with anything between them.
 * An address counts with and without its last slash, and without what follows
 * a # unless that says which page it is, because that is how people copy them. What is no page of this site is
 * said back, never scanned: a scan would add it to the site's pages.
 */
export function pagesNamed(db: Db, siteId: number, pasted: string): { urls: string[]; setAside: string[]; unknown: string[] } {
  const site = db.prepare("select base_url, hash_routing from sites where id = ?").get(siteId) as { base_url: string; hash_routing: number } | undefined;
  if (!site) return { urls: [], setAside: [], unknown: [] };
  // On a site whose pages are told apart by what follows the #, that part is the page.
  const plain = (url: string) => url.replace(site.hash_routing ? /#(?!\/).*$/s : /#.*$/s, "").replace(/\/(?=$|[?#])/g, "");
  const known = new Map<string, { url: string; set_aside_at: string | null; latest_status: string | null }[]>();
  for (const page of db.prepare("select url, set_aside_at, latest_status from pages where site_id = ? order by url").all(siteId) as { url: string; set_aside_at: string | null; latest_status: string | null }[]) {
    const same = known.get(plain(page.url));
    if (same) same.push(page);
    else known.set(plain(page.url), [page]);
  }
  const find = (word: string) => {
    // On a site that is a folder of another, a path may be written from the site's own start.
    for (const written of word.startsWith("/") ? [word, `${site.base_url.replace(/\/$/, "")}${word}`] : [word]) {
      if (!URL.canParse(written, site.base_url)) continue;
      const url = new URL(written, site.base_url).href;
      const same = known.get(plain(url)) ?? [];
      // Stored with and without the slash: the one written, if a scan has read it, else the one that was read.
      const read = same.filter((p) => p.latest_status === "scanned");
      const page = read.find((p) => p.url === url) ?? read[0] ?? same.find((p) => p.url === url) ?? same[0];
      if (page) return page;
    }
    return null;
  };
  const found = { urls: new Set<string>(), setAside: new Set<string>(), unknown: new Set<string>() };
  const take = (page: { url: string; set_aside_at: string | null }) => (page.set_aside_at ? found.setAside : found.urls).add(page.url);
  for (const word of new Set(pasted.split(/\s+/).filter(Boolean))) {
    const whole = find(word);
    if (whole) take(whole);
    // An address may hold a comma; if it is none as it stands, what is between the commas and quotes is looked at.
    else
      for (const part of word.split(/[,;"'<>]+/).filter(Boolean)) {
        const page = find(part);
        if (page) take(page);
        else found.unknown.add(part);
      }
  }
  return { urls: [...found.urls], setAside: [...found.setAside], unknown: [...found.unknown] };
}

// -------------------------------------------------------------------- pages

export interface PageRow {
  id: number;
  url: string;
  status: string | null;
  lastScanned: string | null;
  /** this page's own share of passed pairs; not a second score, a way to sort */
  pageScore: number | null;
  passedCriteria: number;
  failedCriteria: number;
  /** checks that wait for a person: not failed, and in its score as not yet passed */
  waitingCriteria: number;
  /** open issues that count toward the score, as of the page's last completed scan */
  openIssues: number;
  /** questions about A or AA nobody has judged, as of the same scan */
  needsReview: number;
  included: boolean;
  /** when the latest attempt did not read the page: the scanner's reason and when it tried */
  reason: string | null;
  httpStatus: number | null;
  triedAt: string | null;
  /** set aside by an admin: in no figure, not visited by scans, until it is put back */
  setAside: SetAside | null;
}

export interface PageFilter {
  status?: string;
  q?: string;
  sort?: string;
  dir?: "asc" | "desc";
  limit?: number;
  offset?: number;
}

const PAGE_SORTS: Record<string, (a: PageRow, b: PageRow) => number> = {
  url: (a, b) => a.url.localeCompare(b.url),
  status: (a, b) => (a.status ?? "~").localeCompare(b.status ?? "~"),
  scanned: (a, b) => (a.lastScanned ?? "").localeCompare(b.lastScanned ?? ""),
  score: (a, b) => (a.pageScore ?? 101) - (b.pageScore ?? 101),
  failed: (a, b) => a.failedCriteria - b.failedCriteria,
  issues: (a, b) => a.openIssues - b.openIssues,
  review: (a, b) => a.needsReview - b.needsReview,
};

/** One page's row. `issues` and `review` are its open scored issues and its unjudged review items. */
function pageRow(page: Latest, counts: Counting, issues: number, review: number, left: boolean): PageRow {
  let passed = 0;
  let failed = 0;
  let waiting = 0;
  // A page that is in no score, such as a second spelling of another, has no figures: what an old scan found on it is not how it stands.
  const pairs = page.included ? page.pairs : null;
  for (const [criterion, pair] of Object.entries(pairs ?? {})) {
    const outcome = counts.of(page.pageId, criterion, pair);
    if (outcome === "passed") passed++;
    else if (outcome === "failed") failed++;
    if (counts.waits(page.pageId, criterion, pair)) waiting++;
  }
  return {
    id: page.pageId,
    url: page.url,
    status: page.status,
    lastScanned: page.scannedAt,
    pageScore: pairs ? ratio(passed, failed, waiting, left) : null,
    passedCriteria: passed,
    failedCriteria: failed,
    waitingCriteria: waiting,
    openIssues: issues,
    needsReview: review,
    included: page.included,
    reason: page.status === "scanned" ? null : page.reason,
    httpStatus: page.httpStatus,
    triedAt: page.triedAt,
    setAside: page.setAside,
  };
}

/**
 * What was open on each page in its last completed scan, less what a person
 * has settled since: the moment the rest of its row is of. The issues and the
 * questions themselves are already being changed by a scan under way (§7.3).
 */
function openOn(db: Db, siteId: number, onlyPageId?: number): (page: Latest) => { issues: number; review: number } {
  const settled = new Set((db.prepare("select id from issues where site_id = ? and state in ('false-positive', 'acknowledged')").all(siteId) as { id: number }[]).map((r) => r.id));
  const review = new Map(
    (
      db
        .prepare(
          // A result kept before migration 26 has no list of its own questions: they are counted as they stand.
          `select p.id as page_id, case when r.left_open is null then (select count(*) from review_items where page_id = p.id and present = 1 and verdict = 'unreviewed' and ${isAA("criteria")})
              else (select count(*) from json_each(case when json_valid(r.left_open) then r.left_open else '[]' end) j join review_items i on i.id = j.value and i.page_id = p.id where i.verdict = 'unreviewed') end as n
           from pages p join page_results r on r.id = (select r2.id from page_results r2 join scans s on s.id = r2.scan_id where r2.page_id = p.id and s.state = 'completed' order by r2.scan_id desc limit 1)
           where p.site_id = ?${onlyPageId === undefined ? "" : " and p.id = ?"}`,
        )
        .all(...(onlyPageId === undefined ? [siteId] : [siteId, onlyPageId])) as { page_id: number; n: number }[]
    ).map((r) => [r.page_id, r.n]),
  );
  return (page) => {
    if (!page.included) return { issues: 0, review: 0 };
    const issues = new Set(Object.values(page.pairs ?? {}).flatMap((pair) => (pair.outcome === "failed" ? pair.issues : [])));
    return { issues: [...issues].filter((id) => !settled.has(id)).length, review: review.get(page.pageId) ?? 0 };
  };
}

/** Pages with something about A or AA left for a person: none of them shows 100 (§7.2). */

/** One page's row, read for that page alone: the cost does not grow with the site. */
function onePageRow(db: Db, siteId: number, pageId: number): PageRow | null {
  const page = latestPages(db, siteId, pageId)[0];
  if (!page) return null;
  const open = openOn(db, siteId, pageId)(page);
  return pageRow(page, counting(db, siteId), open.issues, open.review, db.prepare(`${leftByPage()} and page_id = ?`).get(siteId, pageId) !== undefined);
}

/**
 * The site's pages: those in the score, those a scan could not read, those
 * not scanned yet and those set aside. An address that scans leave out
 * (another spelling of a page, or outside what the settings scan), or that
 * leads to no web page of the site any more, is no page to work on: it is
 * counted in `leftOut`, and listed only when "left-out" or its status is asked for.
 */
export function pageList(db: Db, siteId: number, filter: PageFilter = {}): { total: number; rows: PageRow[]; all: PageRow[]; leftOut: number } {
  const counts = counting(db, siteId);
  const openHere = openOn(db, siteId);
  const unfinished = db.prepare(leftByPage()).all(siteId) as { page_id: number; covered: number; tests: number }[];
  const left = new Set(unfinished.map((r) => r.page_id));
  const out = (row: PageRow) => PAGE_GONE.has(row.status as never) && row.setAside === null;
  let rows = latestPages(db, siteId).map((page) => {
    const open = openHere(page);
    return pageRow(page, counts, open.issues, open.review, left.has(page.pageId));
  });
  // "unread": pages of the site with no result to score from, the ones that make a score provisional (§7.3).
  // A page an admin set aside is not among them: it is listed under "set-aside".
  if (filter.status === "unread") rows = rows.filter((row) => row.status !== null && !row.included && !row.setAside && !PAGE_GONE.has(row.status as never));
  else if (filter.status === "unfinished") {
    // Pages on which a test did not finish: an image not read, or no answer from the third engine (§7.2).
    const unfinishedTests = new Set(unfinished.filter((r) => r.tests).map((r) => r.page_id));
    rows = rows.filter((row) => row.included && unfinishedTests.has(row.id));
  } else if (filter.status === "covered") {
    // Pages that opened with a box in front (§5.15): read, and not fully.
    const covered = new Set(unfinished.filter((r) => r.covered).map((r) => r.page_id));
    rows = rows.filter((row) => row.included && covered.has(row.id));
  } else if (filter.status === SET_ASIDE) rows = rows.filter((row) => row.setAside !== null);
  else if (filter.status === "left-out") rows = rows.filter(out);
  else if (filter.status) rows = rows.filter((row) => (filter.status === "not-scanned" ? row.status === null : row.status === filter.status));
  if (filter.q?.trim()) {
    const q = filter.q.trim().toLowerCase();
    rows = rows.filter((row) => row.url.toLowerCase().includes(q));
  }
  let leftOut = 0;
  if (!filter.status) {
    const kept = rows.filter((row) => !out(row));
    leftOut = rows.length - kept.length;
    rows = kept;
  }
  const sort = (Object.hasOwn(PAGE_SORTS, filter.sort ?? "") ? PAGE_SORTS[filter.sort ?? ""] : undefined) ?? PAGE_SORTS.failed!;
  const descending = (filter.dir ?? (filter.sort === "url" || filter.sort === "status" || filter.sort === "score" ? "asc" : "desc")) === "desc";
  rows.sort((a, b) => (descending ? -sort(a, b) : sort(a, b)) || a.url.localeCompare(b.url));
  const limit = Math.min(Math.max(filter.limit ?? 50, 1), 500);
  const offset = Math.max(filter.offset ?? 0, 0);
  return { total: rows.length, rows: rows.slice(offset, offset + limit), all: rows, leftOut };
}

export interface PageFinding extends OccurrenceRow {
  issueId: number;
  check: string;
  title: string;
  /** what is wrong and how to fix it, in plain words */
  help: ReturnType<typeof checkHelp>;
  /** each engine's own rules for this check, with the engine's page for each */
  engineRules: Record<"alfa" | "axe", { id: string; url: string }[]>;
  issueState: string;
  owner: string | null;
  scored: boolean;
}

export interface PageDetail {
  id: number;
  siteId: number;
  url: string;
  row: PageRow;
  /** per criterion: the outcome on this page */
  criteria: { id: string; title: string; level: string; outcome: string; issues: number[] }[];
  /** success criteria with nothing on this page to test: counted, not listed (they are in no figure) */
  notApplicable: number;
  findings: PageFinding[];
  /** about WCAG 2.1 A and AA; the rest is in `reviewOther` */
  review: ReviewRow[];
  reviewOther: ReviewRow[];
  /** Alfa and axe-core side by side, criterion by criterion, with every difference explained (§5.8) */
  comparison: unknown[];
  /** a box that stood in front of the page when it was last read (§5.15) */
  popUp: PopUp | null;
  /** tests that did not finish when the page was last read: images not read, and the third engine */
  unfinished: { images: number; crossCheck: boolean; /** frames that gave no content */ frames: number };
  history: { scanId: number; at: string; scanType: string; scanState: string; status: string; reason: string | null; httpStatus: number | null }[];
}

export function pageDetail(db: Db, pageId: number): PageDetail | null {
  const page = db.prepare("select id, site_id, url from pages where id = ?").get(pageId) as { id: number; site_id: number; url: string } | undefined;
  if (!page) return null;
  const m = map();
  const row = onePageRow(db, page.site_id, pageId);
  if (!row) return null;
  const latest = db.prepare("select r.pairs, r.comparison, r.not_applicable, r.pop_up, r.images_unread, r.frames_unread, case when json_valid(r.cross_check) then json_extract(r.cross_check, '$.ran') end as crossed from page_results r join scans s on s.id = r.scan_id where r.page_id = ? and s.state = 'completed' order by r.scan_id desc limit 1").get(pageId) as { pairs: string; comparison: string; not_applicable: number; pop_up: string | null; images_unread: number | null; frames_unread: number | null; crossed: number | null } | undefined;
  const counts = counting(db, page.site_id);
  const pairs = storedPairs(latest?.pairs) ?? {};
  const criteria = Object.entries(pairs)
    .map(([id, pair]) => {
      const info = m.criteria.find((c) => c.id === id);
      const outcome = counts.of(page.id, id, pair);
      return { id, title: info?.title ?? "", level: info?.level ?? "", outcome: outcome === "other" ? pair.outcome : outcome === "passed" && pair.outcome === "failed" ? "passed (false positive set aside)" : outcome, issues: pair.issues };
    })
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  const visible = shownIn(db, page.site_id);
  const info = new Map((db.prepare("select i.id, i.check_id, c.name, i.state, i.owner, i.scored from issues i left join checks c on c.id = i.check_id where i.id in (select issue_id from occurrences where page_id = ?)").all(pageId) as { id: number; check_id: string; name: string | null; state: string; owner: string | null; scored: number }[]).map((r) => [r.id, r]));
  const issueOf = new Map((db.prepare("select id, issue_id from occurrences where page_id = ?").all(pageId) as { id: number; issue_id: number }[]).map((r) => [r.id, r.issue_id]));
  const findings = occurrenceRows(db, "o.page_id = ? and o.state != 'page-gone'", [pageId], 500).map((occurrence): PageFinding => {
    const issue = info.get(issueOf.get(occurrence.id)!)!;
    const title = failureOf(issue.check_id, issue.name);
    return { ...occurrence, issueId: issue.id, check: issue.check_id, title, help: faultHelp(issue.check_id, title), engineRules: engineRules(m.checks[issue.check_id]?.rules ?? [], m.engines.axe), issueState: issue.state, owner: issue.owner, scored: issue.scored === 1 };
  }).filter((f) => visible(f.criteria, f.scored));
  const history = (
    db
      .prepare("select a.scan_id, a.created_at, s.type, s.state, a.status, a.reason, a.http_status from page_attempts a join scans s on s.id = a.scan_id where a.page_id = ? order by a.scan_id desc limit 50")
      .all(pageId) as { scan_id: number; created_at: string; type: string; state: string; status: string; reason: string | null; http_status: number | null }[]
  ).map((r) => ({ scanId: r.scan_id, at: r.created_at, scanType: r.type, scanState: r.state, status: r.status, reason: r.reason, httpStatus: r.http_status }));
  return { id: page.id, siteId: page.site_id, url: page.url, row, criteria, notApplicable: latest?.not_applicable ?? 0, findings, review: reviewList(db, page.site_id, { pageId, verdict: "all", standard: "aa", limit: 500 }).rows, reviewOther: reviewList(db, page.site_id, { pageId, verdict: "all", standard: "other", limit: 500 }).rows, comparison: withUntested(storedComparison<Kept>(latest?.comparison), pairs).map((c) => { const now = pairs[c.criterion] ? counts.of(page.id, c.criterion, pairs[c.criterion]!) : "other"; return { ...c, reconciled: now === "other" ? c.reconciled : now, differences: told(c.differences), questions: questionsOf(db, page.id, c.criterion, pairs[c.criterion]) }; }), popUp: storedPopUp(latest?.pop_up), unfinished: { images: latest?.images_unread ?? 0, crossCheck: latest?.crossed === 0, frames: latest?.frames_unread ?? 0 }, history };
}

// -------------------------------------------------------------------- scans

export interface ScanListRow {
  id: number;
  type: string;
  trigger: string;
  state: string;
  startedAt: string;
  finishedAt: string | null;
  pagesFound: number;
  /** pages the scan opened or tried to */
  pagesDone: number;
  /** of these, the pages it read and tested */
  pagesRead: number;
  byStatus: Record<string, number>;
  requestedBy: string[];
  engines: string;
  ruleMap: string;
  formula: string;
  notes: string[];
  pauseReason: string | null;
  /** the score as it was settled when this scan completed */
  score: number | null;
  /** its page-by-page record was dropped by retention */
  pruned: boolean;
}

interface ScanSql {
  id: number;
  type: string;
  trigger: string;
  state: string;
  started_at: string;
  finished_at: string | null;
  pages_found: number;
  pages_done: number;
  status_counts: string;
  requested_by: string;
  engine_versions: string;
  rule_map_version: string;
  formula_version: string;
  note: string | null;
  pause_reason: string | null;
  score: number | null;
  pruned_at: string | null;
}

function scanRows(db: Db, where: string, args: (string | number)[], limit: number, offset: number): ScanListRow[] {
  const rows = db.prepare(`select s.*, (select h.score from score_history h where h.scan_id = s.id order by h.id desc limit 1) as score from scans s where ${where} order by s.id desc limit ? offset ?`).all(...args, limit, offset) as unknown as ScanSql[];
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    trigger: r.trigger,
    state: r.state,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    pagesFound: r.pages_found,
    pagesDone: r.pages_done,
    pagesRead: storedCounts(r.status_counts).scanned ?? 0,
    byStatus: storedCounts(r.status_counts),
    requestedBy: storedTexts(stored(r.requested_by)),
    engines: r.engine_versions,
    ruleMap: r.rule_map_version,
    formula: r.formula_version,
    notes: storedTexts(stored(r.note)),
    pauseReason: r.pause_reason,
    score: r.score,
    pruned: r.pruned_at !== null,
  }));
}

export function scanList(db: Db, siteId: number, options: { limit?: number; offset?: number } = {}): { total: number; rows: ScanListRow[] } {
  const total = (db.prepare("select count(*) as n from scans where site_id = ?").get(siteId) as { n: number }).n;
  return { total, rows: scanRows(db, "s.site_id = ?", [siteId], Math.min(options.limit ?? 50, 200), options.offset ?? 0) };
}

export interface ScanPageRow {
  pageId: number;
  url: string;
  status: string;
  reason: string | null;
  httpStatus: number | null;
  at: string;
  failed: number | null;
  needsReview: number | null;
}

/** One scan and the pages it has visited so far: for a running scan, its partial results (§6.4). */
export function scanDetail(db: Db, scanId: number, options: { status?: string; limit?: number; offset?: number } = {}): { scan: ScanListRow; siteId: number; total: number; pages: ScanPageRow[] } | null {
  const row = db.prepare("select site_id from scans where id = ?").get(scanId) as { site_id: number } | undefined;
  if (!row) return null;
  const scan = scanRows(db, "s.id = ?", [scanId], 1, 0)[0]!;
  const where = options.status ? "a.scan_id = ? and a.status = ?" : "a.scan_id = ?";
  const args = options.status ? [scanId, options.status] : [scanId];
  const total = (db.prepare(`select count(*) as n from page_attempts a where ${where}`).get(...args) as { n: number }).n;
  const pages = (
    db
      .prepare(
        `select a.page_id, p.url, a.status, a.reason, a.http_status, a.created_at, r.failed, r.needs_review
         from page_attempts a join pages p on p.id = a.page_id left join page_results r on r.scan_id = a.scan_id and r.page_id = a.page_id
         where ${where} order by case a.status when 'scanned' then 1 else 0 end, p.url limit ? offset ?`,
      )
      .all(...args, Math.min(options.limit ?? 100, 500), options.offset ?? 0) as { page_id: number; url: string; status: string; reason: string | null; http_status: number | null; created_at: string; failed: number | null; needs_review: number | null }[]
  ).map((r) => ({ pageId: r.page_id, url: r.url, status: r.status, reason: r.reason, httpStatus: r.http_status, at: r.created_at, failed: r.failed, needsReview: r.needs_review }));
  return { scan, siteId: row.site_id, total, pages };
}

// -------------------------------------------------------------- needs review

/** What this site shows of the results outside WCAG 2.1 A and AA. Nothing, unless its settings say so (§7.7). */
export function alsoShown(db: Db, siteId: number): Beyond[] {
  const row = db.prepare("select also_show from sites where id = ?").get(siteId) as { also_show: string } | undefined;
  const listed = stored(row?.also_show);
  return Array.isArray(listed) ? BEYOND.filter((kind) => listed.includes(kind)) : [];
}

const aaaIds = () => map().criteria.filter((c) => c.level === "AAA").map((c) => c.id);

/** The same rule in SQL. `scored` is a condition that already means A or AA, where the row has one. */
export const isShown = (column: string, also: Beyond[], scored: string = isAA(column)): string => {
  const isAAA = `exists (select 1 from json_each(${listed(column)}) where value in (${aaaIds().map((id) => `'${id}'`).join(", ")}))`;
  return `(${[scored, ...(also.includes("aaa") ? [isAAA] : []), ...(also.includes("other") ? [`not ${isAAA}`] : [])].join(" or ")})`;
};

/** Whether a result of this site is shown, by its criteria and whether it counts toward the score. */
/** `null`: a page that belongs to no site, which shows what every site shows by default. */
export function shownIn(db: Db, siteId: number | null): (criteria: string[], scored: boolean) => boolean {
  const also = siteId === null ? [] : alsoShown(db, siteId);
  const aaa = new Set(aaaIds());
  return (criteria, scored) => scored || also.includes(criteria.some((id) => aaa.has(id)) ? "aaa" : "other");
}

/** False for an issue its site's settings keep out of sight, however it was come by. */
export function issueShown(db: Db, issueId: number): boolean {
  const issue = db.prepare("select site_id, criteria, scored from issues where id = ?").get(issueId) as { site_id: number; criteria: string; scored: number } | undefined;
  return issue ? shownIn(db, issue.site_id)(storedTexts(stored(issue.criteria)), issue.scored === 1) : false;
}

export { isAA };

export interface ReviewRow {
  id: number;
  pageId: number;
  url: string;
  check: string;
  title: string;
  nodePath: string | null;
  snippet: string | null;
  /** what is wrong if it is a failure, and how to fix it */
  help: { wrong: string; fix: string };
  /** why it is uncertain: the engines could not tell, or the rule is not trusted to decide (§5.8) */
  agreement: string;
  criteria: string[];
  /** contrast measured from the page as drawn (§5.9): evidence, never a result */
  measured: import("@a11yblick/scan-core").ContrastMeasure | null;
  /** the element seen with and without keyboard focus (§5.10): evidence, never a result */
  focus: Omit<import("@a11yblick/scan-core").FocusEvidence, "nodePath" | "before" | "after"> | null;
  /** an image full of text: how many words were read in it, and how many the page does not have */
  imageText: { words: number; missing: number; pdf: boolean } | null;
  /** wider than a window 320 pixels wide (§5.17): how far it reaches there, and whether the rest is cut off */
  tooWide: { right: number; cut: boolean } | null;
  /** where the element is in the page's picture */
  place: { x: number; y: number; w: number; h: number } | null;
  /** the size of the picture kept of an image that could not be read (§5.12), or of an element too wide for a narrow window (§5.17) */
  picture: { width: number; height: number } | null;
  lastSeenScan: number;
  /** names what a verdict rests on, as it is now: sent back with a pass */
  shown: string;
  verdict: "unreviewed" | "pass" | "fail";
  reviewer: string | null;
  note: string | null;
  reviewedAt: string | null;
  /** "measured": passed with every other item whose measured contrast meets the ratio; "symbol": with every other control that shows only a symbol (§5.9); "focus": with every other element seen to change clearly with keyboard focus; "alike": with its group of elements built the same way (§5.10); "cross": the same, for what only the third engine asks about (§5.14); "picture": with the other images shown beside it, which the scanner could not read (§5.12) */
  basis: "measured" | "symbol" | "focus" | "alike" | "cross" | "picture" | null;
  /** a scan opened it again: who had passed it with others, when, and which scan */
  reopened: { by: string; at: string; scan: number; on: string } | null;
  /** what each engine said about it; empty for results from before it was kept */
  notes: EngineNote[];
  /** inside content from another address: whose, by known name or host. A pass of it needs a note (§10.9) */
  thirdParty: string | null;
}

export interface ReviewFilter {
  verdict?: string;
  /** one question only */
  check?: string;
  /** one group of elements built the same way: of which no picture with keyboard focus was taken (§5.10), or which only the third engine asks about (§5.14) */
  alike?: string;
  agreement?: string;
  criterion?: string;
  /** "aa": about a WCAG 2.1 A or AA criterion; "other": everything else. Left out: both */
  standard?: "aa" | "other";
  measured?: "fails" | "meets" | "none";
  focus?: import("@a11yblick/scan-core").FocusSeen;
  pageId?: number;
  limit?: number;
  offset?: number;
}

/** `named`: the query names the page, or the items themselves. `alike`: the part of it that is the same for every item of a group. */
function reviewWhere(db: Db, siteId: number, filter: ReviewFilter, named = Boolean(filter.pageId)): { where: string; args: (string | number)[]; alike: { where: string; args: string[] } } {
  // With a page named, its own index is the short way: without the plus sign
  // SQLite takes the site's and reads every item of the site (sixth audit).
  const where = [named ? "+r.site_id = ?" : "r.site_id = ?", "r.present = 1", isShown("r.criteria", alsoShown(db, siteId))];
  const args: (string | number)[] = [siteId];
  const alike = { where: "", args: [] as string[] };
  const same = (column: (typeof SAME)[number], value: string) => {
    where.push(`r.${column} = ?`);
    args.push(value);
    alike.where += ` and r.${column} = ?`;
    alike.args.push(value);
  };
  const verdict = filter.verdict ?? "unreviewed";
  if (verdict !== "all") same("verdict", verdict);
  if (filter.agreement) same("agreement", filter.agreement);
  if (filter.check) same("check_id", filter.check);
  if (filter.alike) (where.push("r.id in (select value from json_each(?))"), args.push(JSON.stringify([...focusGroupIds(db, siteId, filter.alike), ...crossGroupIds(db, siteId, filter.alike)])));
  if (filter.pageId) (where.push("r.page_id = ?"), args.push(filter.pageId));
  if (filter.standard) where.push(`${filter.standard === "aa" ? "" : "not "}${isAA("r.criteria")}`);
  if (filter.measured) where.push(filter.measured === "none" ? "r.measured_meets is null" : `r.measured_meets = ${filter.measured === "meets" ? 1 : 0}`);
  if (filter.focus) same("focus_seen", filter.focus);
  if (filter.criterion) (where.push(`exists (select 1 from json_each(${listed("r.criteria")}) where value = ?)`), args.push(filter.criterion));
  return { where: where.join(" and "), args, alike };
}

/** What a verdict on one item rests on, and whether it was judged. A scan or another person can change it while someone looks at the list. */
const SEEN = ["verdict", "reviewer", "agreement", "snippet", "measured", "focus_seen", "image_text", "picture", "evidence", "too_wide"] as const;
const seenOf = (r: Record<(typeof SEEN)[number], string | null>): string => shownKey(SEEN.map((column) => JSON.stringify(r[column])));
/** The items that are the same as this one, itself among them: a group as it stands now. */
const groupSeen = (db: Db, id: number, own: string): string => shownKey([own, ...(db.prepare(`select r.id from review_items g join review_items r on ${sameAs} where g.id = ? order by r.id`).all(id) as { id: number }[]).map((r) => String(r.id))]);

const REVIEW_ORDER = "r.check_id, p.url, r.id";

function reviewRows(db: Db, where: string, args: (string | number)[], tail = ""): ReviewRow[] {
  const others = new Map<number, (host: string) => boolean>();
  const whose = (siteId: number, notes: string | null): string | null => {
    const host = frameOf(notes);
    if (!host) return null;
    if (!others.has(siteId)) others.set(siteId, othersHost(db, siteId));
    return others.get(siteId)!(host) ? (supplierName(host) ?? host) : null;
  };
  return (
    db
      .prepare(
        `select r.id, r.site_id, r.page_id, p.url, r.check_id, c.name, r.node_path, r.snippet, r.agreement, r.criteria, r.measured, r.focus, r.image_text, r.place, r.picture, r.focus_seen, r.evidence, r.too_wide, r.last_seen_scan, r.verdict, r.reviewer, r.note, r.reviewed_at, r.basis, r.reopened, n.body as notes
         from review_items r join pages p on p.id = r.page_id left join engine_notes n on n.id = r.note_id left join checks c on c.id = r.check_id where ${where} order by ${REVIEW_ORDER} ${tail}`,
      )
      .all(...args) as { id: number; site_id: number; page_id: number; url: string; check_id: string; name: string | null; node_path: string | null; snippet: string | null; agreement: string; criteria: string; measured: string | null; focus: string | null; image_text: string | null; place: string | null; picture: string | null; focus_seen: string | null; evidence: string | null; too_wide: string | null; last_seen_scan: number; verdict: ReviewRow["verdict"]; reviewer: string | null; note: string | null; reviewed_at: string | null; basis: ReviewRow["basis"]; reopened: string | null; notes: string | null }[]
  ).map((r) => ({ id: r.id, pageId: r.page_id, url: r.url, check: r.check_id, title: titleOf(r.check_id, r.name), help: (({ wrong, fix }) => ({ wrong, fix }))(checkHelp(r.check_id, titleOf(r.check_id, r.name))), nodePath: r.node_path, snippet: r.snippet, agreement: r.agreement, criteria: storedTexts(stored(r.criteria)), measured: storedMeasure(r.measured), focus: storedNumbers<NonNullable<ReviewRow["focus"]>>(r.focus, "pixels", "strong", "width", "height"), imageText: storedNumbers<NonNullable<ReviewRow["imageText"]>>(r.image_text, "words", "missing"), tooWide: storedNumbers<NonNullable<ReviewRow["tooWide"]>>(r.too_wide, "right"), place: storedNumbers<NonNullable<ReviewRow["place"]>>(r.place, "x", "y", "w", "h"), picture: storedNumbers<NonNullable<ReviewRow["picture"]>>(r.picture, "width", "height"), lastSeenScan: r.last_seen_scan, shown: seenOf(r), verdict: r.verdict, reviewer: r.reviewer, note: r.note, reviewedAt: r.reviewed_at, basis: r.basis, reopened: storedReopened(r.reopened), notes: storedNotes(r.notes), thirdParty: whose(r.site_id, r.notes) }));
}

export function reviewList(db: Db, siteId: number, filter: ReviewFilter = {}): { total: number; rows: ReviewRow[] } {
  const { where, args } = reviewWhere(db, siteId, filter);
  const total = (db.prepare(`select count(*) as n from review_items r where ${where}`).get(...args) as { n: number }).n;
  return { total, rows: reviewRows(db, where, [...args, Math.min(filter.limit ?? 50, 500), filter.offset ?? 0], "limit ? offset ?") };
}

// The same question asked on several pages: one check, at one place, about
// the same HTML, uncertain for the same reason, with the same contrast
// measured, the same seen of its focus, the same in a part no engine can enter and the same reach in a narrow window. If any of these differs it is another question: the same menu
// link over another background must be judged by itself.
const SAME = ["check_id", "node_path", "snippet", "agreement", "measured", "focus_seen", "image_text", "evidence", "too_wide", "verdict", "reviewer", "basis"] as const;
// The list on screen and its file group and order by these same words.
const GROUPED = `group by ${SAME.map((column) => `r.${column}`).join(", ")}`;
const GROUP_ORDER = "order by items desc, r.check_id, id";
const sameAs = "r.site_id = g.site_id and r.present = 1 and r.check_id = g.check_id and r.node_path is g.node_path and r.snippet is g.snippet and r.agreement = g.agreement and r.measured is g.measured and r.focus_seen is g.focus_seen and r.image_text is g.image_text and r.evidence is g.evidence and r.too_wide is g.too_wide and r.verdict = g.verdict and r.reviewer is g.reviewer and r.basis is g.basis";

export interface ReviewQuestion {
  check: string;
  title: string;
  criteria: string[];
  elements: number;
  items: number;
  pages: number;
}

/** What waits, by question, the one on the most elements first. */
export function reviewQuestions(db: Db, siteId: number, filter: ReviewFilter = {}): ReviewQuestion[] {
  const { where, args } = reviewWhere(db, siteId, { ...filter, verdict: "unreviewed" });
  const rows = db
    .prepare(
      `select q.check_id, c.name, q.criteria, q.items, q.pages, e.elements from
         (select r.check_id, min(r.criteria) as criteria, count(*) as items, count(distinct r.page_id) as pages from review_items r where ${where} group by r.check_id) q
         join (select check_id, count(*) as elements from (select r.check_id from review_items r where ${where} ${GROUPED}) group by check_id) e on e.check_id = q.check_id
         left join checks c on c.id = q.check_id order by e.elements desc, q.check_id`,
    )
    .all(...args, ...args) as { check_id: string; name: string | null; criteria: string; items: number; pages: number; elements: number }[];
  return rows.map((r) => ({ check: r.check_id, title: titleOf(r.check_id, r.name), criteria: storedTexts(stored(r.criteria)), elements: r.elements, items: r.items, pages: r.pages }));
}

export interface ReviewGroup extends ReviewRow {
  /** how many items one judgment covers */
  items: number;
  /** the pages it is on, as many as are listed */
  pages: { id: number; url: string }[];
  pagesTotal: number;
}

/** Needs review with each element once, those on the most pages first. */
export function reviewGroups(db: Db, siteId: number, filter: ReviewFilter = {}): { total: number; items: number; rows: ReviewGroup[] } {
  const { where, args } = reviewWhere(db, siteId, filter);
  const counted = db.prepare(`select count(*) as total, coalesce(sum(n), 0) as items from (select count(*) as n from review_items r where ${where} ${GROUPED})`).get(...args) as { total: number; items: number };
  const groups = db
    .prepare(`select min(r.id) as id, count(*) as items, count(distinct r.page_id) as pages from review_items r where ${where} ${GROUPED} ${GROUP_ORDER} limit ? offset ?`)
    .all(...args, Math.min(filter.limit ?? 50, 500), filter.offset ?? 0) as { id: number; items: number; pages: number }[];
  if (groups.length === 0) return { ...counted, rows: [] };
  const rows = new Map(reviewRows(db, `r.id in (${groups.map(() => "?").join(", ")})`, groups.map((g) => g.id)).map((r) => [r.id, r]));
  const pages = db.prepare(`select distinct p.id, p.url from review_items g join review_items r on ${sameAs} join pages p on p.id = r.page_id where g.id = ? order by p.url limit ?`);
  return { ...counted, rows: groups.map((g) => ({ ...rows.get(g.id)!, shown: groupSeen(db, g.id, rows.get(g.id)!.shown), items: g.items, pagesTotal: g.pages, pages: pages.all(g.id, config.crawl.reviewPagesShown) as { id: number; url: string }[] })) };
}

/**
 * The same list for a file: every group, 500 at a time, in the order they are
 * in when it begins. The groups are found once, with the items in each, not
 * again for every part; each later part groups its own items again, so what
 * was judged or has gone since the file began is not sent as it was.
 */
function* reviewGroupParts(db: Db, siteId: number, filter: ReviewFilter): Generator<(ReviewRow & Pick<ReviewGroup, "pages" | "pagesTotal">)[]> {
  // Only what is alike in a group narrows what is read. The rest of the filter
  // cannot: "other pages" are all with the same question, in the filter or not.
  const find = (among?: string) => {
    const { where, args, alike } = reviewWhere(db, siteId, filter, among !== undefined);
    // "limit -1" takes nothing away: it has SQLite work out `listed` once for each item.
    return db
      .prepare(
        `select min(id) filter (where listed) as id, count(*) filter (where listed) as items, count(distinct page_id) filter (where listed) as pages, group_concat(id) as same
         from (select r.id, r.page_id, ${SAME.map((column) => `r.${column}`).join(", ")}, (${where}) as listed from review_items r
           where ${among === undefined ? "" : "r.id in (select value from json_each(?)) and +"}r.site_id = ? and r.present = 1${alike.where} limit -1) r
         ${GROUPED} having items > 0 ${GROUP_ORDER}`,
      )
      .all(...args, ...(among === undefined ? [] : [among]), siteId, ...alike.args) as { id: number; items: number; pages: number; same: string }[];
  };
  const all = find();
  const pagesOf = db.prepare("select distinct p.id, p.url from review_items r join pages p on p.id = r.page_id where r.id in (select value from json_each(?)) order by p.url limit ?");
  for (let at = 0; at < all.length; at += PART) {
    const part = all.slice(at, at + PART);
    const groups = at === 0 ? part : find(`[${part.map((g) => g.same).join(",")}]`);
    const rows = new Map(reviewRows(db, "r.id in (select value from json_each(?))", [JSON.stringify(groups.map((g) => g.id))]).map((r) => [r.id, r]));
    yield groups.flatMap((g) => {
      const row = rows.get(g.id);
      return row ? [{ ...row, pagesTotal: g.pages, pages: pagesOf.all(`[${g.same}]`, config.crawl.reviewPagesShown) as { id: number; url: string }[] }] : [];
    });
  }
}

export { reportedFailure } from "./store.ts";

/**
 * A person's judgment of an uncertain item. It is recorded and counted
 * beside the score ("confirmed by review"). It never makes a test passed or
 * failed (§7.4, §8.3); 100 waits until every one is judged a pass (§7.2).
 */
export function setVerdict(db: Db, itemId: number, verdict: "unreviewed" | "pass" | "fail", reviewer: string, note: string | null = null, options: { everywhere?: boolean; shown?: string | undefined; ownOnly?: boolean } = {}): { siteId: number; items: number } {
  const item = db.prepare("select r.site_id, r.verdict, r.agreement, r.measured_meets, n.body as notes from review_items r left join engine_notes n on n.id = r.note_id where r.id = ?").get(itemId) as { site_id: number; verdict: string; agreement: string; measured_meets: number | null; notes: string | null } | undefined;
  if (!item) throw new Error("no such item");
  // An engine reported a failure, and this says that it is wrong: a false positive, which always carries its reason (§8.3).
  if (verdict === "pass" && reportedFailure(item.agreement) && !note?.trim()) throw new Error("A reason is required: an engine reported this as a failure.");
  // The same for a contrast measured below what WCAG asks: a pass says the measurement does not settle it, and why.
  if (verdict === "pass" && item.measured_meets === 0 && !note?.trim()) throw new Error("A reason is required: its contrast measured below what WCAG asks for.");
  // Somebody else's content is passed with a note of why, or what its author answered (§10.9).
  const frame = frameOf(item.notes);
  if (verdict === "pass" && frame && othersHost(db, item.site_id)(frame) && !note?.trim()) throw new Error("A note is required: this is inside third-party content. Say why it passes, or paste the e-mail that says so.");
  // One judgment for the same element on every page never writes over another person's.
  if (options.everywhere && verdict !== "unreviewed" && item.verdict !== "unreviewed") throw new Error("Someone has judged this already. Load the page again to see their verdict.");
  const which = options.everywhere ? `id in (select r.id from review_items g join review_items r on ${sameAs} where g.id = ?)` : "id = ?";
  // An editor changes or takes back their own verdict; another person's is an admin's to change (§10.2).
  const others = () => options.ownOnly && db.prepare(`select 1 from review_items where ${which.replace("?", "?1")} and verdict <> 'unreviewed' and reviewer is not ?2 limit 1`).get(itemId, reviewer);
  const done = judged(db, item.site_id, verdict === "unreviewed" ? `a verdict in Needs review was taken back` : `a result in Needs review was judged a ${verdict}`, () => {
    if (others()) throw new Error("Another person gave this verdict. Only they or an admin can change it.");
    if (options.shown !== undefined) {
      const own = seenOf(db.prepare(`select ${SEEN.join(", ")} from review_items where id = ?`).get(itemId) as Parameters<typeof seenOf>[0]);
      // For a whole group: also that no page has joined it, or taken another's place, since it was shown.
      sameAsShown(options.everywhere ? groupSeen(db, itemId, own) : own, options.shown);
    }
    return verdict === "unreviewed"
      ? db.prepare(`update review_items set verdict = 'unreviewed', reviewer = null, note = null, reviewed_at = null, basis = null, passed_evidence = null where ${which}`).run(itemId)
      : // A pass covers what was there: when a scan finds something else in a closed part, it falls (§5.16).
        db.prepare(`update review_items set verdict = ?1, reviewer = ?2, note = ?3, reviewed_at = ?4, basis = null, reopen_scan = null, passed_evidence = case when ?1 = 'pass' then evidence end where ${which.replace("?", "?5")}`).run(verdict, reviewer, note?.trim() || null, new Date().toISOString(), itemId);
  });
  return { siteId: item.site_id, items: Number(done.changes) };
}

// What may be passed on its measurement (§5.9): the background is one plain
// colour, the ratio meets WCAG 1.4.3, and it was measured at every pixel behind
// the words with both colours as drawn (`pixels`, since 1.0.112): an earlier
// measurement could take faded text for solid. Over a picture or gradient a
// person looks: how well words read there is more than a ratio.
const CONTRAST = "r.site_id = ? and r.present = 1 and r.check_id = 'color-contrast'";
const PLAIN = "json_extract(case when json_valid(r.measured) then r.measured end, '$.uniform') = 1";
/** An engine behind the score called it a failure: `reportedFailure`, in SQL. */
const REPORTED = "(r.agreement = 'low-trust-review' or r.agreement like '%-failed-%')";
/** The engines could not tell, and none called it a failure. */
const SEEN_WHOLE = "json_extract(case when json_valid(r.measured) then r.measured end, '$.pixels') > 0";
const ENOUGH = `${CONTRAST} and ${NOT_FRAMED} and r.agreement = 'needs-review' and r.measured_meets = 1 and ${PLAIN} and ${SEEN_WHOLE}`;
/** An engine called it a failure, and it measures well enough. */
const REPORTED_ENOUGH = `${CONTRAST} and ${NOT_FRAMED} and ${REPORTED} and r.measured_meets = 1 and ${PLAIN} and ${SEEN_WHOLE}`;

interface HowMany {
  elements: number;
  items: number;
}
export interface MeasuredEnough {
  /** not judged, and may be passed on the measurement */
  waiting: HowMany & { shown: string };
  /** the same, but an engine called it a failure: passing these takes a written reason */
  reported: HowMany & { shown: string };
  /** contrast not judged that no bulk pass covers: measured too low, over a picture or gradient, measured the earlier way, not measured */
  left: { short: HowMany; picture: HowMany; earlier: HowMany; unmeasured: HowMany };
  /** passed that way, and standing */
  passed: HowMany;
}

const enoughShown = (db: Db, siteId: number, which: string): string => shownKey((db.prepare(`select r.id, r.measured, r.snippet from review_items r where ${which} and r.verdict = 'unreviewed' order by r.id`).all(siteId) as { id: number; measured: string | null; snippet: string | null }[]).map((r) => `${r.id} ${r.measured ?? ""} ${r.snippet ?? ""}`));

export function measuredEnough(db: Db, siteId: number): MeasuredEnough {
  const count = (where: string) => db.prepare(`select count(*) as elements, coalesce(sum(n), 0) as items from (select count(*) as n from review_items r where ${where} ${GROUPED})`).get(siteId) as unknown as HowMany;
  const open = "and r.verdict = 'unreviewed'";
  return {
    waiting: { ...count(`${ENOUGH} ${open}`), shown: enoughShown(db, siteId, ENOUGH) },
    reported: { ...count(`${REPORTED_ENOUGH} ${open}`), shown: enoughShown(db, siteId, REPORTED_ENOUGH) },
    left: {
      short: count(`${CONTRAST} ${open} and r.measured_meets = 0`),
      picture: count(`${CONTRAST} ${open} and r.measured_meets = 1 and ${PLAIN} is not 1`),
      earlier: count(`${CONTRAST} ${open} and r.measured_meets = 1 and ${PLAIN} and ${SEEN_WHOLE} is not 1`),
      unmeasured: count(`${CONTRAST} ${open} and r.measured_meets is null`),
    },
    passed: count("r.site_id = ? and r.present = 1 and r.basis = 'measured'"),
  };
}

/**
 * One person's pass for every item not judged yet whose measured contrast is
 * enough. Each item keeps who and when, and that it rests on the measurement:
 * a later scan that no longer measures it so opens it again. Never writes
 * over a verdict. `reported`: those an engine called a failure instead, with
 * the reason why it is wrong, kept on each.
 */
export function passMeasured(db: Db, siteId: number, reviewer: string, options: { reported?: boolean; reason?: string | null; shown?: string } = {}): number {
  const reason = options.reported ? options.reason?.trim() || null : null;
  if (options.reported && !reason) throw new Error("A reason is required: an engine reported these as failures.");
  const which = options.reported ? REPORTED_ENOUGH : ENOUGH;
  const what = options.reported ? "every contrast failure reported by an engine that measured well enough was passed" : "every result measured well enough was passed";
  return judged(db, siteId, what, () => {
    sameAsShown(enoughShown(db, siteId, which), options.shown);
    return Number(db.prepare(`update review_items as r set verdict = 'pass', reviewer = ?, note = ?, reviewed_at = ?, basis = 'measured', reopen_scan = null where ${which} and r.verdict = 'unreviewed'`).run(reviewer, reason, new Date().toISOString(), siteId).changes);
  });
}

/** Take back every pass given that way. Verdicts given one at a time stay. */
export function withdrawMeasured(db: Db, siteId: number): number {
  return judged(db, siteId, "the passes given on the measured contrast were taken back", () => Number(db.prepare("update review_items set verdict = 'unreviewed', reviewer = null, note = null, reviewed_at = null, basis = null where site_id = ? and basis = 'measured'").run(siteId).changes));
}

// ------------------------------------------------------------------- trust

/** What this instance has done, counted when asked: the live half of the "Can I trust this?" page. */
export interface InstanceCounts {
  sites: number;
  /** completed scans */
  scans: number;
  /** pages read and tested by both engines, over every completed scan still on record */
  pagesRead: number;
  /** page-and-criterion checks behind the current scores */
  checks: { passed: number; failed: number };
  /** the failed checks, by which engine found the failure */
  engines: EngineSplit;
  /** results waiting for a person, kept out of the score */
  needsReview: number;
  /** issues a reviewer took out of the score */
  falsePositives: number;
  /** pages whose last result was not counted: failed to load, blocked, unstable */
  pagesNotCounted: number;
  lastScanAt: string | null;
  versions: Record<string, string> | null;
}

/** `siteIds` null: every site. Otherwise only those (a person sees counts for the sites they may see). */
export function instanceCounts(db: Db, siteIds: number[] | null): InstanceCounts {
  const ids = (db.prepare("select id from sites where deleting_at is null").all() as { id: number }[]).map((r) => r.id).filter((id) => siteIds === null || siteIds.includes(id));
  const out: InstanceCounts = { sites: ids.length, scans: 0, pagesRead: 0, checks: { passed: 0, failed: 0 }, engines: { failed: 0, both: 0, separately: 0, alfaOnly: 0, axeOnly: 0, own: 0 }, needsReview: 0, falsePositives: 0, pagesNotCounted: 0, lastScanAt: null, versions: null };
  let lastId = 0;
  for (const id of ids) {
    const scans = db.prepare("select count(*) as n, coalesce(sum(json_extract(case when json_valid(status_counts) then status_counts end, '$.scanned')), 0) as pages, max(id) as last from scans where site_id = ? and state = 'completed'").get(id) as { n: number; pages: number; last: number | null };
    out.scans += scans.n;
    out.pagesRead += scans.pages;
    lastId = Math.max(lastId, scans.last ?? 0);
    const score = siteScore(db, id);
    out.checks.passed += score.passed;
    out.checks.failed += score.failed;
    out.pagesNotCounted += score.pagesExcluded.length;
    const split = engineSplit(db, id, latestPages(db, id), counting(db, id));
    for (const key of ["failed", "both", "separately", "alfaOnly", "axeOnly", "own"] as const) out.engines[key] += split[key];
    out.needsReview += (db.prepare(`select count(*) as n from review_items where site_id = ? and present = 1 and verdict = 'unreviewed' and ${isAA("criteria")}`).get(id) as { n: number }).n;
    out.falsePositives += (db.prepare("select count(*) as n from issues where site_id = ? and state = 'false-positive'").get(id) as { n: number }).n;
  }
  if (lastId) {
    const last = db.prepare("select versions, finished_at from scans where id = ?").get(lastId) as { versions: string; finished_at: string };
    out.lastScanAt = last.finished_at;
    out.versions = storedVersions(last.versions);
  }
  return out;
}

// ------------------------------------------------- each engine's own figure

/**
 * What one engine alone reports for a site: the same ratio as the score,
 * over the checks (a criterion on a page) that engine settled by itself.
 *
 * This is a figure for comparing with other tools, shown beside the score
 * and never in its place (design §5.8, decided December 20, 2026). The two
 * engines test different sets of rules, so `checks` differs between them and
 * the two figures are not a contest. The combined score pools more checks, so
 * it can be above or below either figure.
 * A reviewer's false positives are not applied: this is what the engine said.
 */
export interface EngineFigure {
  score: number | null;
  passed: number;
  failed: number;
  /** checks it could not decide */
  couldNotTell: number;
  /** passed + failed */
  checks: number;
}
export interface EngineFigures {
  alfa: EngineFigure;
  axe: EngineFigure;
}

/** What the two engines made of each page in the score that has a comparison, by address. */
const comparisons = (db: Db, siteId: number): readonly { id: number; url: string; kept: Kept[] }[] =>
  once(db, siteId, "comparisons", () => {
    const included = new Set(latestPages(db, siteId).filter((p) => p.included).map((p) => p.pageId));
    const rows = db
      .prepare(
        `select p.id, p.url, (select r.comparison from page_results r join scans s on s.id = r.scan_id where r.page_id = p.id and s.state = 'completed' order by r.scan_id desc limit 1) as comparison
         from pages p where p.site_id = ? order by p.url`,
      )
      .all(siteId) as { id: number; url: string; comparison: string | null }[];
    return rows.filter((row) => included.has(row.id) && row.comparison !== null).map(({ id, url, comparison }) => ({ id, url, kept: storedComparison<Kept>(comparison) }));
  });

function tallyEngines(rows: readonly { kept: Kept[] }[], scored: Set<string>): EngineFigures {
  const blank = (): EngineFigure => ({ score: null, passed: 0, failed: 0, couldNotTell: 0, checks: 0 });
  const out: EngineFigures = { alfa: blank(), axe: blank() };
  for (const row of rows) {
    for (const entry of row.kept) {
      if (!scored.has(entry.criterion)) continue;
      for (const engine of ["alfa", "axe"] as const) {
        const outcome = entry[engine]?.outcome;
        if (outcome === "passed") out[engine].passed++;
        else if (outcome === "failed") out[engine].failed++;
        else if (outcome === "cantTell") out[engine].couldNotTell++;
      }
    }
  }
  for (const engine of ["alfa", "axe"] as const) {
    out[engine].checks = out[engine].passed + out[engine].failed;
    out[engine].score = ratio(out[engine].passed, out[engine].failed);
  }
  return out;
}

/** Each engine's own figure for the site as it stands: the pages in the score, each at its latest result. */
export const engineFigures = (db: Db, siteId: number): EngineFigures => once(db, siteId, "engines", () => tallySite(db, siteId));

function tallySite(db: Db, siteId: number): EngineFigures {
  const scored = new Set(scoredCriteria(map()).map((c) => c.id));
  return tallyEngines(comparisons(db, siteId), scored);
}

/**
 * The checks behind an engine's own figure, one by one: the criterion, the
 * page, what each engine said there, what it counts as in the score, and why
 * the two differ. So that "Alfa alone: 3 failed" can be opened and read.
 */
export interface EngineDetailRow {
  pageId: number;
  url: string;
  criterion: string;
  title: string;
  alfa: { outcome: string; failed: number; cantTell: number; passed: number };
  axe: { outcome: string; failed: number; cantTell: number; passed: number };
  /** what the score counts this check as now: the two reconciled, and a reviewer's false positives applied */
  reconciled: string;
  differences: Told[];
  /** what was put to a person about this check on this page, and what became of it */
  questions: Questions;
  /** the issues behind a failure, each with how to fix it, and who marked it a false positive, when and why */
  issues: { id: number; title: string; state: string; wrong: string; fix: string; by: string | null; at: string | null; reason: string | null }[];
}

type Told = { kind: string; check: string | null; count: number; rules: string[]; explanation: string; suggestion: string };

export interface Questions {
  waiting: number;
  pass: number;
  fail: number;
  /** the latest verdict */
  last: { by: string; at: string; note: string | null } | null;
  /** what is wrong if it is a failure, and how to fix it: one for each check asked about */
  help: { title: string; wrong: string; fix: string }[];
}

type Kept = Omit<EngineDetailRow, "pageId" | "url" | "questions" | "issues">;

/**
 * The stored comparison, and every check of the page it leaves out because
 * neither engine tested for it: such a check counts too, so the list behind
 * its number has to show it.
 */
function withUntested(kept: Kept[], pairs: Record<string, Pair>): Kept[] {
  const there = new Set(kept.map((c) => c.criterion));
  const none = { outcome: "notApplicable", failed: 0, cantTell: 0, passed: 0 };
  const why: Told = { kind: "not-tested", check: null, count: 0, rules: [], explanation: "Neither Alfa nor axe-core found anything to test for this criterion on this page. The question comes from the third engine, IBM’s, or from one of a11yblick’s own checks.", suggestion: "" };
  return [...kept, ...Object.entries(pairs).filter(([id, pair]) => !there.has(id) && pair.outcome !== "notApplicable").map(([id, pair]): Kept => ({ criterion: id, title: map().criteria.find((c) => c.id === id)?.title ?? "", alfa: none, axe: none, reconciled: pair.outcome, differences: [why] }))];
}

/** What was put to a person about one criterion on one page: as the settled result has it (`asks`), with the verdicts as they stand now. */
function questionsOf(db: Db, pageId: number, criterion: string, pair?: Pair): Questions {
  const rows = db
    .prepare(`select r.check_id, c.name, r.verdict, r.reviewer, r.reviewed_at, r.note from review_items r left join checks c on c.id = r.check_id where r.page_id = ? and exists (select 1 from json_each(${listed("r.criteria")}) where value = ?) and ${pair?.asks ? "r.id in (select value from json_each(?))" : "r.present = 1"} order by r.reviewed_at, r.id`)
    .all(pageId, criterion, ...(pair?.asks ? [JSON.stringify(pair.asks)] : [])) as { check_id: string; name: string | null; verdict: "unreviewed" | "pass" | "fail"; reviewer: string | null; reviewed_at: string | null; note: string | null }[];
  const n = (verdict: string) => rows.filter((r) => r.verdict === verdict).length;
  const last = rows.filter((r) => r.reviewer && r.reviewed_at).at(-1);
  const help = [...new Map(rows.map((r) => [r.check_id, r.name])).entries()].map(([id, name]) => {
    const h = checkHelp(id, titleOf(id, name));
    return { title: h.title, wrong: h.wrong, fix: h.fix };
  });
  // One a scan under way has dropped was never answered: until that scan is complete, it waits.
  const dropped = pair?.asks ? pair.asks.length - rows.length : 0;
  return { waiting: n("unreviewed") + dropped, pass: n("pass"), fail: n("fail"), last: last ? { by: last.reviewer!, at: last.reviewed_at!, note: last.note } : null, help };
}

/** Which engine's rule was not trusted alone. */
const lowTrustOf = (d: Told): "alfa" | "axe" => (d.rules.some((r) => r.startsWith("axe:")) || d.explanation.startsWith("Only axe-core") ? "axe" : "alfa");

/**
 * Why the engines differ, as kept when the page was scanned. What it said
 * about a person's part is left out: that changes afterwards, and is told
 * from the verdicts (`Questions`).
 */
const told = (differences: Told[] | undefined): Told[] =>
  (differences ?? []).map((d) => (d.kind === "low-trust" ? { ...d, explanation: lowTrustWhy(lowTrustOf(d) === "axe" ? "axe-core" : "Alfa"), suggestion: "" } : d.kind === "unsure" ? { ...d, suggestion: "" } : d));

/** How the checks listed stand with a person, so that a check that passed with a question open is never called simply passed. */
export interface Standing {
  /** checks with a question nobody has answered */
  waiting: number;
  /** checks where every question was judged a pass */
  judgedPass: number;
  /** checks where a person judged something a failure, and nothing is waiting */
  judgedFail: number;
  /** of the rest, checks that count as passed because a reviewer marked every failure behind them a false positive */
  falsePositive: number;
}

/**
 * `engine: "score"` lists the checks by what the score counts them as (a
 * reviewer's false positives applied), whichever engine settled them: the
 * list behind a figure of the success criteria table.
 */
export function engineDetail(db: Db, siteId: number, filter: { engine: "alfa" | "axe" | "score"; outcome: "failed" | "passed" | "cantTell" | "settled"; criterion?: string; limit?: number; offset?: number }): { total: number; rows: EngineDetailRow[]; countedAs: Record<string, number>; standing: Standing } {
  const scored = new Set(scoredCriteria(map()).map((c) => c.id));
  const included = new Map(latestPages(db, siteId).filter((p) => p.included).map((p) => [p.pageId, p.pairs!]));
  const counts = counting(db, siteId);
  const outcomeIs = (pageId: number, entry: Kept): boolean => {
    if (filter.engine !== "score") return entry[filter.engine]?.outcome === filter.outcome;
    const pair = included.get(pageId)?.[entry.criterion];
    if (!pair) return false;
    const is = counts.of(pageId, entry.criterion, pair);
    // In the score: what waits is one list, and what a person settled, which is in no figure, another.
    if (is === "needsReview") return filter.outcome === (counts.waits(pageId, entry.criterion, pair) ? "cantTell" : "settled");
    return is === filter.outcome;
  };
  const all: Omit<EngineDetailRow, "questions" | "issues">[] = [];
  const countedAs: Record<string, number> = {};
  // The questions the settled result asked: a scan under way changes which are present, and must change nothing here.
  const verdicts = new Map<number, string>();
  const byCheck = new Map<string, number[]>();
  for (const r of db.prepare(`select id, page_id, criteria, verdict, present from review_items where site_id = ? and ${isAA("criteria")}`).all(siteId) as { id: number; page_id: number; criteria: string; verdict: string; present: number }[]) {
    verdicts.set(r.id, r.verdict);
    if (r.present) for (const criterion of storedTexts(stored(r.criteria))) byCheck.set(`${r.page_id}:${criterion}`, [...(byCheck.get(`${r.page_id}:${criterion}`) ?? []), r.id]);
  }
  const standing: Standing = { waiting: 0, judgedPass: 0, judgedFail: 0, falsePositive: 0 };
  for (const page of comparisons(db, siteId)) {
    for (const entry of withUntested(page.kept, included.get(page.id) ?? {})) {
      if (!scored.has(entry.criterion) || !outcomeIs(page.id, entry) || (filter.criterion && entry.criterion !== filter.criterion)) continue;
      const pair = included.get(page.id)?.[entry.criterion];
      const now = pair ? counts.of(page.id, entry.criterion, pair) : "other";
      const counted = now === "other" ? entry.reconciled : now;
      countedAs[counted] = (countedAs[counted] ?? 0) + 1;
      const said = (pair?.asks ?? byCheck.get(`${page.id}:${entry.criterion}`) ?? []).map((id) => verdicts.get(id) ?? "unreviewed"); // dropped by a scan under way: only an unanswered one ever is
      if (said.includes("unreviewed")) standing.waiting++;
      else if (said.includes("fail")) standing.judgedFail++;
      else if (pair?.outcome === "failed" && counted !== "failed") standing.falsePositive++;
      else if (said.includes("pass")) standing.judgedPass++;
      all.push({ pageId: page.id, url: page.url, criterion: entry.criterion, title: entry.title, alfa: entry.alfa, axe: entry.axe, reconciled: counted, differences: told(entry.differences) });
    }
  }
  // A caller that wants only the counts gets no rows, so there is nothing to put in order.
  if (filter.limit !== 0) all.sort((a, b) => a.criterion.localeCompare(b.criterion, "en", { numeric: true }) || a.url.localeCompare(b.url));
  const offset = filter.offset ?? 0;
  const issue = db.prepare("select i.id, i.check_id, c.name, i.state, i.decided_by, i.decided_at, i.reason from issues i left join checks c on c.id = i.check_id where i.id = ?");
  const rows = all.slice(offset, offset + Math.min(filter.limit ?? 50, 500)).map((row): EngineDetailRow => {
    const issues = (included.get(row.pageId)?.[row.criterion]?.issues ?? []).flatMap((id) => {
      const i = issue.get(id) as { id: number; check_id: string; name: string | null; state: string; decided_by: string | null; decided_at: string | null; reason: string | null } | undefined;
      if (!i) return [];
      const title = failureOf(i.check_id, i.name);
      const help = faultHelp(i.check_id, title);
      return [{ id: i.id, title, state: i.state, wrong: help.wrong, fix: help.fix, by: i.decided_by, at: i.decided_at, reason: i.reason }];
    });
    return { ...row, questions: questionsOf(db, row.pageId, row.criterion, included.get(row.pageId)?.[row.criterion]), issues };
  });
  return { total: all.length, rows, countedAs, standing };
}

// ------------------------------------------------------- the public summary

/** What the summary is given by the accounts database (auth.publicSettings): the worker cannot reach it. */
export interface PublicChoice {
  owner: string;
  contactName: string;
  contactEmail: string;
  siteIds: number[];
}

/** The sites and whether each is on the summary, for the admin's form. */
export function publicSites(db: Db, shown: number[]): { id: number; name: string; baseUrl: string; shown: boolean }[] {
  const on = new Set(shown);
  return (db.prepare("select id, name, base_url from sites where deleting_at is null order by name collate nocase, id").all() as { id: number; name: string; base_url: string }[]).map((s) => ({ id: s.id, name: s.name, baseUrl: s.base_url, shown: on.has(s.id) }));
}

/**
 * Everything a person who is not signed in may see, and no more: for each
 * site an admin has put on the summary, its name and address, its score, when
 * it was last scanned, how many pages the score covers, the tests passed and
 * failed and waiting for a person that make it, each engine's own figure and
 * why the score leaves out some of its failures (counts, never which), and the
 * score each time a scan settled it, ending at the score as it is now. No
 * finding, no page address, no issue count, no name
 * of anyone but the contact. Which sites, and whether there is a summary at
 * all, is decided in the accounts database; this only reads.
 */
export interface PublicSummary {
  owner: string;
  contact: { name: string; email: string };
  sites: {
    name: string;
    /** what kind of thing it is, from `siteTags` in the config file (decided January 1, 2027) */
    tags: string[];
    /** its short name, where its own public page is: /summary/<slug>. Null when it has none */
    slug: string | null;
    address: string;
    score: number | null;
    /** the tests behind the score: one success criterion on one page is one */
    passed: number;
    failed: number;
    /** and those that wait for a person, each in the score as not yet passed: with it the score can be worked out. A number, never which */
    waiting: number;
    /** what each engine reports by itself, beside the score and never in its place (§5.8), and why the score leaves out what it leaves out of its failures */
    splits: Record<"alfa" | "axe", { score: number | null; passed: number; failed: number; notCounted: NotCounted }>;
    /** where the picture of its home page is, when there is one */
    picture: string | null;
    /** when an admin supplied that picture; null when a scan took it */
    pictureSuppliedAt: string | null;
    pages: number;
    /** the files its pages visibly link to: how many, how many of them are external, and, unless the site’s settings keep them back, the first of them by name and where the whole list is (`list` is null when they do). Never their grades, nor the pages that link to them */
    files: { count: number; complete: boolean; external: number | null; first: PublicFile[]; list: string | null } | null;
    /** the score covers only the pages that were read: `pagesNotRead` pages have no result (§7.3) */
    provisional: boolean;
    /** pages that could not be read; above zero, the score is provisional */
    pagesNotRead: number;
    /** pages an admin set aside: a count, so that the figure is never read as covering them */
    pagesSetAside: number;
    /** how many parts of the address its settings leave out of every scan: a count, never which */
    partsLeftOut: number;
    /** how many parts of the address its settings limit every scan to; 0, the whole of it */
    onlyParts: number;
    /** whether a scan has looked for every page of the site; if not, the score is of chosen pages */
    wholeSite: boolean;
    /** addresses found and not read, past the limits of a scan; and those robots.txt keeps scanners out of: counts, never which */
    pagesBeyond: number;
    robotsLeftOut: number;
    /** why there is no score, in one word */
    noScore: SiteScore["noScore"];
    /** no test failed and it is still not 100: why, in one word (§7.2). Never what is left */
    held: SiteScore["held"];
    /** of the failed and waiting tests, how many only content embedded from other addresses keeps from passing: never whose */
    embedded: { failed: number; waiting: number };
    /** story maps, dashboards, videos and forms on other services that its pages lead to (§10.9): how many, how many were tested at their own address, how many of those fail. Never which. Not in the score */
    elsewhere: { items: number; confirmed: number; tested: number; failing: number };
    lastScanAt: string | null;
    /** when the way of scoring last changed, where the site had a score before: older ones are in no figure here */
    scoredSince: string | null;
    /** the first score by the present way of scoring and the change since, when there are two */
    first: { score: number; at: string } | null;
    change: number | null;
    scans: number;
    trend: PublicScore[];
  }[];
  engines: { alfa: string; axe: string } | null;
  /** the last comparison of all stored results with the ledger (§9.1): counts for the whole instance */
  record: PublicRecord | null;
}
/** What a site's own public page has (/summary/<slug>): the summary's own figures of that one site, and nothing more. */
export type PublicSitePage = Omit<PublicSummary, "sites"> & { site: PublicSummary["sites"][number] };
/** That page's data, from the summary: null for a site that is not on it, or that does not exist, which are not told apart. */
export function publicSitePage(summary: PublicSummary, slug: string): PublicSitePage | null {
  const { sites, ...rest } = summary;
  const site = isSlug(slug) ? sites.find((s) => s.slug === slug) : undefined;
  return site ? { ...rest, site } : null;
}
/** One score in a site's history: when, what gave it, and the counts it is made of. */
export interface PublicScore {
  at: string;
  score: number;
  provisional: boolean;
  /** the kind of scan; or a person's decision between scans; or a change in the way of scoring, worked out from the results there were */
  by: "full" | "incremental" | "urls" | "decision" | "rule";
  pages: number;
  passed: number;
  failed: number;
  /** null where it was not kept with the score */
  waiting: number | null;
  /** the versions of the engines, the rule map and the formula, where they are not those of the score before in this list; null when they are */
  tools: string | null;
}
export type PublicRecord = Pick<RecordCheck, "at" | "ok" | "pages" | "same" | "before" | "differing"> & { /** the daily comparison has not been made for two days */ late: boolean };

// Anyone may open the summary, and on a large site the engines' figures take
// half a second to add up. They change only when a scan ends or a page is set
// aside or put back, so they are kept until then.
interface KeptFigures {
  key: string;
  figures: EngineFigures;
  /** the checks each engine failed */
  failures: Record<"alfa" | "axe", { pageId: number; criterion: string; kinds: string[] }[]>;
}
const figuresOf = new WeakMap<Db, Map<number, KeptFigures>>();
function keptFigures(db: Db, siteId: number): KeptFigures {
  const key = JSON.stringify([
    db.prepare("select max(id) as scan, max(finished_at) as at, count(*) as n from scans where site_id = ? and state = 'completed'").get(siteId),
    db.prepare("select count(*) as pages, count(set_aside_at) as aside, max(set_aside_at) as at, max(latest_scanned_result_id) as result from pages where site_id = ?").get(siteId),
  ]);
  const all = figuresOf.get(db) ?? new Map<number, KeptFigures>();
  figuresOf.set(db, all);
  const kept = all.get(siteId);
  if (kept?.key === key) return kept;
  const rows = comparisons(db, siteId);
  const scored = new Set(scoredCriteria(map()).map((c) => c.id));
  const failedBy = (engine: "alfa" | "axe") => rows.flatMap((row) => row.kept.filter((c) => scored.has(c.criterion) && c[engine]?.outcome === "failed").map((c) => ({ pageId: row.id, criterion: c.criterion, kinds: (c.differences ?? []).filter((d) => d.kind !== "low-trust" || lowTrustOf(d) === engine).map((d) => d.kind) })));
  const now: KeptFigures = { key, figures: tallyEngines(rows, scored), failures: { alfa: failedBy("alfa"), axe: failedBy("axe") } };
  all.set(siteId, now);
  return now;
}

/** Of the checks one engine failed by itself, how many the score does not count as failed, by the reason. */
export interface NotCounted {
  /** the case is on the published list of those the W3C's own rule passes (§5.8) */
  exception: number;
  /** referred to a person, and it waits */
  waiting: number;
  /** referred to a person, who judged every question about it a pass */
  person: number;
  /** a person marked every failure behind it as incorrect, with a reason */
  marked: number;
  /** none of these, or several of them together: said as it is, never put down to one reason */
  other: number;
}

/**
 * The one reason that holds for a check an engine failed, or null when the
 * score counts it as failed. Where several hold together, none is given for
 * all of them: `other`. `waits`: whether what this engine referred to a person
 * still waits, whatever else is open about the check.
 */
export function whyNotCounted(pair: Pair, counted: string, waits: boolean, kinds: readonly string[]): keyof NotCounted | null {
  if (counted === "failed") return null;
  const why: (keyof NotCounted)[] = [];
  if (pair.outcome === "failed") why.push("marked");
  // A question about the same check can come from elsewhere: only a rule not trusted alone sends this engine's failure to a person.
  if (kinds.includes("low-trust")) why.push(waits ? "waiting" : "person");
  if (kinds.includes("w3c-exception")) why.push("exception");
  return why.length === 1 ? why[0]! : "other";
}

function notCounted(db: Db, siteId: number, failures: KeptFigures["failures"]): Record<"alfa" | "axe", NotCounted> {
  const none = (): NotCounted => ({ exception: 0, waiting: 0, person: 0, marked: 0, other: 0 });
  const out = { alfa: none(), axe: none() };
  if (failures.alfa.length + failures.axe.length === 0) return out;
  const pairs = new Map(latestPages(db, siteId).filter((p) => p.included).map((p) => [p.pageId, p.pairs!]));
  // A person's decision changes the answer at any time, so this part is never kept.
  const counts = counting(db, siteId);
  const referred = db.prepare("select r.verdict, n.body as notes from review_items r left join engine_notes n on n.id = r.note_id where r.id in (select value from json_each(?)) and r.agreement = 'low-trust-review'");
  /** Whether a report of this engine's own, referred to a person, still waits. Where the items do not say whose they are, the check as a whole answers. */
  const waitsFor = (engine: "alfa" | "axe", pageId: number, criterion: string, pair: Pair): boolean => {
    const own = (referred.all(JSON.stringify(pair.asks ?? [])) as { verdict: string; notes: string | null }[]).filter((r) => storedNotes(r.notes).some((n) => n.engine === engine && n.outcome === "failed"));
    return own.length ? own.some((r) => r.verdict !== "pass") : counts.waits(pageId, criterion, pair);
  };
  for (const engine of ["alfa", "axe"] as const) {
    for (const { pageId, criterion, kinds } of failures[engine]) {
      const pair = pairs.get(pageId)?.[criterion];
      const why = pair ? whyNotCounted(pair, counts.of(pageId, criterion, pair), kinds.includes("low-trust") && waitsFor(engine, pageId, criterion, pair), kinds) : "other";
      if (why) out[engine][why]++;
    }
  }
  return out;
}

/** `pictured`: when the picture of a site's home page was taken, or null when there is none. */
export function publicSummary(db: Db, choice: PublicChoice, pictured: (siteId: number) => number | null = () => null, options: { isExternal?: IsExternal | null; isArchived?: IsArchived | null; namesFiles?: (siteId: number) => boolean; /** when an admin supplied the picture, in place of the scan's */ suppliedAt?: (siteId: number) => number | null; each?: <T>(siteId: number, make: () => T) => T; record?: RecordCheck | null } = {}): PublicSummary {
  /** Works a site out, or gives what was worked out before: the caller knows what has changed. */
  const each = options.each ?? ((_siteId, make) => make());
  const files = (siteId: number) => {
    const linked = filesLinked(db, siteId);
    if (!linked) return null;
    // Names only where the caller says that they may be public: an intranet's are not.
    const named = options.namesFiles?.(siteId) === true;
    const { files: first, external } = publicFiles(db, siteId, options.isExternal ?? null, named ? config.publicSummary.filesOnCard : 0, options.isArchived ?? null);
    return { ...linked, external, first, list: named ? `/api/public/files/${siteId}` : null };
  };
  const chosen = new Set(choice.siteIds);
  const sites = (db.prepare("select id, name, slug, base_url, tags from sites where deleting_at is null order by name collate nocase, id").all() as { id: number; name: string; slug: string | null; base_url: string; tags: string }[]).filter((site) => chosen.has(site.id));
  let versions: { alfa?: string; axe?: string } | null = null;
  let newest = "";
  const embedded = (id: number) => (({ failed, waiting }) => ({ failed, waiting }))(embeddedTests(db, id));
  const own = (f: EngineFigure, apart: NotCounted) => ({ score: f.score, passed: f.passed, failed: f.failed, notCounted: apart });
  const lastScan = (siteId: number) => db.prepare("select finished_at, versions from scans where site_id = ? and state = 'completed' order by id desc limit 1").get(siteId) as { finished_at: string; versions: string } | undefined;
  const worked = (site: { id: number; name: string; base_url: string }) => {
    const score = siteScore(db, site.id);
    const { figures, failures } = keptFigures(db, site.id);
    const apart = notCounted(db, site.id, failures);
    // The newest scores that scans gave, and the first: it is what the change is counted from. Where the way of
    // scoring changed the figure, that is the figure it became: the change shown is the site's own.
    const step = ruleStep(db, site.id);
    type Row = Omit<PublicScore, "by" | "provisional" | "tools"> & Stamped & { id: number; provisional: number; cause: string; type: string | null };
    const kept = "h.id, h.at, h.score, h.provisional, h.cause, h.pages_included as pages, h.passed, h.failed, h.waiting, h.engine_versions, h.rule_map_version, h.formula_version, s.type from score_history h left join scans s on s.id = h.scan_id";
    const point = ({ id, type, cause, provisional, engine_versions, rule_map_version, formula_version, ...p }: Row, before?: Row): PublicScore => ({ ...p, tools: toolsChanged(before, { engine_versions, rule_map_version, formula_version }), provisional: provisional === 1, by: cause !== "scan" ? (id === step ? "rule" : "decision") : type === "full" || type === "incremental" ? type : "urls" });
    const given = (order: "asc" | "desc", n: number) => db.prepare(`select ${kept} where h.site_id = ? and h.id >= ? and (h.cause = 'scan' or h.id = ?) and h.score is not null order by h.id ${order} limit ?`).all(site.id, step, step, n) as unknown as Row[];
    const recent = given("desc", 199).reverse();
    const listed = [...given("asc", 1).filter((p) => p.id !== recent[0]?.id), ...recent];
    const trend = listed.map((p, i) => point(p, listed[i - 1]));
    // A person's decision moves the score between scans: the line ends at the score as it is, or it would contradict it.
    const settled = db.prepare(`select ${kept} where h.site_id = ? order by h.id desc limit 1`).get(site.id) as unknown as (Omit<Row, "score"> & { score: number | null }) | undefined;
    if (settled && settled.score !== null && settled.score !== trend.at(-1)?.score) trend.push(point({ ...settled, score: settled.score }, listed.at(-1)));
    // Setting an unread page aside, or putting it back, changes how the present score stands and not the figure.
    if (trend.length > 0) trend.at(-1)!.provisional = score.provisional;
    const changedAt = step ? (db.prepare("select at from score_history where id = ?").get(step) as { at: string }).at : null;
    const last = lastScan(site.id);
    const first = trend[0] ?? null;
    return {
      name: site.name,
      address: site.base_url,
      score: score.score,
      passed: score.passed,
      failed: score.failed,
      waiting: score.waiting,
      embedded: embedded(site.id),
      elsewhere: elsewhereCounts(db, site.id),
      splits: { alfa: own(figures.alfa, apart.alfa), axe: own(figures.axe, apart.axe) },
      provisional: score.provisional,
      pages: score.pagesIncluded,
      files: files(site.id),
      pagesNotRead: score.pagesNotRead,
      pagesSetAside: score.pagesSetAside,
      partsLeftOut: partsLeftOut(db, site.id),
      onlyParts: onlyParts(db, site.id),
      wholeSite: score.wholeSite,
      pagesBeyond: score.pagesBeyond,
      robotsLeftOut: score.robotsLeftOut,
      noScore: score.noScore,
      held: score.held,
      lastScanAt: last?.finished_at ?? null,
      scoredSince: changedAt,
      first: first && trend.length > 1 ? { score: first.score, at: first.at } : null,
      change: first && trend.length > 1 && score.score !== null ? round1(score.score - first.score) : null,
      // A check counts when it read a page or gave a score. An incremental scan
      // that finds nothing changed reads no page and still gives one, which is
      // in the trend; a scan that reached nothing does neither.
      scans: (
        db
          .prepare(
            "select count(*) as n from scans s where s.site_id = ? and s.state = 'completed' and (s.pages_done > 0 or exists (select 1 from score_history h where h.scan_id = s.id and h.cause = 'scan' and h.score is not null))",
          )
          .get(site.id) as { n: number }
      ).n,
      trend,
    };
  };
  const out = sites.map((site) => {
    const last = lastScan(site.id);
    if (last && last.finished_at > newest) {
      newest = last.finished_at;
      versions = storedVersions(last.versions);
    }
    const taken = pictured(site.id);
    const supplied = options.suppliedAt?.(site.id) ?? null;
    // Not kept with the rest: its settings can change it without a scan or a score.
    return { ...each(site.id, () => worked(site)), tags: tagsOf(site.tags), slug: site.slug && isSlug(site.slug) ? site.slug : null, picture: taken === null ? null : `/api/public/picture/${site.id}?v=${taken}`, pictureSuppliedAt: supplied === null ? null : new Date(supplied).toISOString() };
  });
  const v = versions as { alfa?: string; axe?: string } | null;
  return { owner: choice.owner, contact: { name: choice.contactName, email: choice.contactEmail }, sites: out, engines: v?.alfa && v.axe ? { alfa: v.alfa, axe: v.axe } : null, record: publicRecord(options.record ?? null) };
}

/** Of the last comparison with the ledger, what anyone may read. */
export const publicRecord = (r: RecordCheck | null): PublicRecord | null => r && { at: r.at, ok: r.ok, pages: r.pages, same: r.same, before: r.before, differing: r.differing, late: Date.now() - Date.parse(r.at) > 2 * config.recordCheck.everyHours * 3_600_000 };

// ----------------------------------------------------------- a site's record

/**
 * A site's record, for handing to someone outside the team: the score with
 * each engine's own figure, every page with its address and result, the open
 * findings under their success criteria, and every scan, newest first.
 */
export interface SiteRecord {
  site: { id: number; name: string; address: string };
  madeAt: string;
  score: CoveredScore;
  engines: EngineFigures;
  /** of the checks each engine failed by itself, how many the score counts as failed, and how many have a question waiting */
  engineFailures: Record<"alfa" | "axe", { counted: number; waiting: number }>;
  split: EngineSplit;
  needsReview: number;
  falsePositives: number;
  versions: { engines: string; ruleMap: string; formula: string; at: string } | null;
  pages: PageRow[];
  findings: IssueGroup[];
  findingsTotal: number;
  scans: ScanListRow[];
  scansTotal: number;
  notTestable: { id: string; title: string; level: string }[];
}

function engineFailures(db: Db, siteId: number, engine: "alfa" | "axe"): { counted: number; waiting: number } {
  const { countedAs, standing } = engineDetail(db, siteId, { engine, outcome: "failed", limit: 0 });
  return { counted: countedAs.failed ?? 0, waiting: standing.waiting };
}

export function siteRecord(db: Db, siteId: number, now: Date = new Date()): SiteRecord | null {
  const site = db.prepare("select id, name, base_url from sites where id = ?").get(siteId) as { id: number; name: string; base_url: string } | undefined;
  if (!site) return null;
  const overview = siteOverview(db, siteId, now);
  const findings = issueGroups(db, siteId, { state: "open", scored: "all" });
  const scans = scanList(db, siteId, { limit: 200 });
  return {
    site: { id: site.id, name: site.name, address: site.base_url },
    madeAt: now.toISOString(),
    score: coveredScore(db, siteId),
    engines: engineFigures(db, siteId),
    engineFailures: { alfa: engineFailures(db, siteId, "alfa"), axe: engineFailures(db, siteId, "axe") },
    split: overview.engines,
    needsReview: overview.needsReview,
    falsePositives: overview.falsePositiveIssues,
    versions: overview.versions,
    pages: pageList(db, siteId, { limit: 500 }).all,
    findings: findings.groups,
    findingsTotal: findings.total,
    scans: scans.rows,
    scansTotal: scans.total,
    notTestable: overview.notTestable,
  };
}

// ------------------------------------------------------ answers for auditors

/**
 * What an auditor asks about a site, read straight from the database: when
 * it was first and last scanned, every score that was settled, every scan,
 * and what the ledger holds for it.
 */
export interface SiteEvidence {
  site: { id: number; name: string; address: string; addedAt: string | null };
  score: CoveredScore;
  engines: EngineFigures;
  firstScanAt: string | null;
  lastScanAt: string | null;
  scansCompleted: number;
  scans: ScanListRow[];
  history: ScorePoint[];
  ledger: { entries: number; pages: number; first: string | null; last: string | null };
}

export function siteEvidence(db: Db, siteId: number): SiteEvidence | null {
  const site = db.prepare("select id, name, base_url, created_at from sites where id = ?").get(siteId) as { id: number; name: string; base_url: string; created_at: string | null } | undefined;
  if (!site) return null;
  const span = db.prepare("select min(finished_at) as first, max(finished_at) as last, count(*) as n from scans where site_id = ? and state = 'completed'").get(siteId) as { first: string | null; last: string | null; n: number };
  const ledger = db.prepare("select count(*) as entries, sum(kind = 'page') as pages, min(at) as first, max(at) as last from scan_ledger where site_id = ?").get(siteId) as { entries: number; pages: number | null; first: string | null; last: string | null };
  return {
    site: { id: site.id, name: site.name, address: site.base_url, addedAt: site.created_at },
    score: coveredScore(db, siteId),
    engines: engineFigures(db, siteId),
    firstScanAt: span.first,
    lastScanAt: span.last,
    scansCompleted: span.n,
    scans: scanList(db, siteId, { limit: 200 }).rows,
    history: scoreHistory(db, siteId).reverse(),
    ledger: { entries: ledger.entries, pages: ledger.pages ?? 0, first: ledger.first, last: ledger.last },
  };
}

/** The ledger, as filtered, for a spreadsheet: one row for each entry, with its hash. */
export function exportLedger(db: Db, filter: LedgerFilter, now: Date = new Date()): Csv {
  function* lines() {
    yield BOM + LEDGER_HEADER.map(field).join(",") + "\r\n";
    for (const row of eachLedgerEntry(db, filter)) yield ledgerCsvRow(row).map(field).join(",") + "\r\n";
  }
  return { filename: `a11yblick-ledger-${now.toISOString().slice(0, 10)}.csv`, lines: lines() };
}

// --------------------------------------------------------------------- CSV

/** One CSV field. A cell that a spreadsheet would run as a formula is made plain text: the snippets come from other people's pages. */
function field(value: unknown): string {
  let text = value === null || value === undefined ? "" : Array.isArray(value) ? value.join("; ") : String(value);
  if (typeof value !== "number" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export interface Csv {
  filename: string;
  /** lines, the header first; each ends with CRLF */
  lines: Iterable<string>;
}

const BOM = "\uFEFF";
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "site";

/** The last column of every file: what the file is (`csv-about.ts`). */
const ABOUT = "about this file";

export function csv(db: Db, siteId: number, name: string, header: string[], rows: Iterable<unknown[]>, now: Date): Csv {
  const site = db.prepare("select name, base_url as address from sites where id = ?").get(siteId) as { name: string; address: string } | undefined;
  return csvFile(site?.name ?? "site", name, header, rows, now, { address: site?.address ?? null, lastScan: lastScanAt(db, siteId) });
}

/** The same for rows that are not in the scan database. */
export function csvFile(whose: string, name: string, header: string[], rows: Iterable<unknown[]>, now: Date, site: { address?: string | null; lastScan?: string | null } = {}): Csv {
  function* lines() {
    yield BOM + [...header, ABOUT].map(field).join(",") + "\r\n";
    let first = true;
    for (const row of rows) {
      yield [...row, first ? aboutFile(name, whose, { ...site, now, empty: false }) : ""].map(field).join(",") + "\r\n";
      first = false;
    }
    if (first) yield [...header.map(() => ""), aboutFile(name, whose, { ...site, now, empty: true })].map(field).join(",") + "\r\n";
  }
  return { filename: `a11yblick-${slug(whose)}-${name}-${now.toISOString().slice(0, 10)}.csv`, lines: lines() };
}

const ownerWord = (owner: string | null) => owner ?? "";
/** Said in every file of what fails inside content from another address. */
const thirdParty = (from: string) => `third party: ${from}. Only whoever made or supplies this content can fix it`;
const foundByWord = (found: IssueRow["foundBy"]) => ({ both: "Alfa and axe-core", alfa: "Alfa", axe: "axe-core", own: "a11yblick's own check", mixed: "Alfa on some elements, axe-core on others" })[found];

/** Rows of a file read at a time. */
const PART = 500;

/**
 * The rows of a long list for a file, a part at a time and each once. The
 * first part is the list's own; the rest are put in order once and read by
 * number, because sorting the whole list again for every part is slow.
 */
function* inParts<T extends { id: number }>(first: T[], order: () => { id: number }[], read: (ids: string) => T[]): Generator<T> {
  yield* first;
  if (first.length < PART) return;
  const sent = new Set(first.map((row) => row.id));
  const rest = order().flatMap(({ id }) => (sent.has(id) ? [] : [id]));
  for (let at = 0; at < rest.length; at += PART) yield* read(JSON.stringify(rest.slice(at, at + PART)));
}

/** An issue's elements, in the order the issue lists them. `where` begins with the issue. */
function occurrencesFor(db: Db, where: string, issueId: number): Generator<OccurrenceRow> {
  return inParts(
    occurrenceRows(db, where, [issueId], PART),
    () => db.prepare(`select o.id from occurrences o join pages p on p.id = o.page_id where ${where} order by ${OCCURRENCE_ORDER}`).all(issueId) as { id: number }[],
    // The plus sign: by number, not through every element of the issue.
    (ids) => occurrenceRows(db, `+${where} and o.id in (select value from json_each(?))`, [issueId, ids], PART),
  );
}

/** The four exports of design §12.1. Each takes the filter of the table it is downloaded from. */
export function exportIssues(db: Db, siteId: number, filter: IssueFilter = {}, now: Date = new Date()): Csv {
  const m = map();
  const { all } = issueList(db, siteId, filter);
  const example = db.prepare("select p.url, o.node_path, o.snippet from occurrences o join pages p on p.id = o.page_id where o.issue_id = ? order by case o.state when 'open' then 0 else 1 end, p.url limit 1");
  function* rows() {
    for (const row of all) {
      const help = faultHelp(row.check, m.checks[row.check]?.title ?? row.title);
      const first = example.get(row.id) as { url: string; node_path: string | null; snippet: string | null } | undefined;
      yield [row.id, row.embedded.length ? thirdParty(row.embedded.map((e) => e.name ?? e.host).join(", ")) : ownerWord(row.owner), row.title, row.criteria, row.level ?? "", m.checks[row.check]?.rules ?? [], foundByWord(row.foundBy), row.enginesAgree ? "yes" : "no", row.severity ?? "", row.state, row.label ?? "", row.pages, row.openOccurrences, row.pointsAlone, row.firstSeen, row.lastSeen, help.wrong, help.fix, first?.node_path ?? "", first?.url ?? "", first?.snippet ?? "", help.url];
    }
  }
  return csv(db, siteId, "issues", ["id", "owner", "check", "criteria", "level", "rule ids", "found by", "engines agree", "severity", "state", "label", "pages affected", "open occurrences", "points gained alone (simulated)", "first seen", "last seen", "what's wrong", "how to fix", "element path", "example URL", "example HTML (redacted)", "help URL"], rows(), now);
}

export function exportOccurrences(db: Db, siteId: number, filter: IssueFilter = {}, now: Date = new Date()): Csv {
  const { all } = issueList(db, siteId, filter);
  function* rows() {
    for (const issue of all) {
      for (const o of occurrencesFor(db, "o.issue_id = ?", issue.id)) yield [issue.id, issue.title, o.url, o.nodePath ?? "", o.snippet ?? "", sourcesOf(o), o.agreement, o.state, o.firstSeen, o.lastSeen];
    }
  }
  return csv(db, siteId, "occurrences", ["issue id", "check", "page URL", "element path", "HTML (redacted)", "found by", "engines", "state", "first seen", "last seen"], rows(), now);
}

const REPORT_HEADER = ["site", "site address", "page URL", "WCAG success criteria", "criterion names", "level", "counts toward the score", "issue id", "issue", "check", "what's wrong", "how to fix", "whose", "severity", "element path", "HTML (redacted)", "found by", "engines", "state", "label", "first seen on this page", "last seen on this page", "help URL", "what the engines said"];

/** Where an element is: its path, or whose embedded frame it is inside; empty for the page as a whole. */
const placeOf = (nodePath: string | null, notes: EngineNote[]) => {
  const frame = notes.find((n) => n.frame)?.frame;
  return nodePath ?? (frame ? `Inside an embedded frame from ${frame}` : "");
};
const saidOf = (notes: EngineNote[]) => notes.filter((n) => n.message).map((n) => `${sourceWord(n.engine)} ${n.rule}: ${n.message}`).join(" | ");

/** The report's rows for one site: one per element on a page, each carrying everything needed to act on it. */
function* reportRows(db: Db, siteId: number, filter: IssueFilter, only?: number, onPage?: number): Generator<unknown[]> {
  const m = map();
  const site = db.prepare("select name, base_url from sites where id = ?").get(siteId) as { name: string; base_url: string } | undefined;
  if (!site) return;
  const names = new Map(scoredCriteria(m).map((c) => [c.id, c.title]));
  const others = othersHost(db, siteId);
  const whose = (owner: string | null, notes: EngineNote[]) => {
    const frame = notes.find((n) => n.frame)?.frame;
    return frame && others(frame) ? thirdParty(supplierName(frame) ?? frame) : ownerWord(owner);
  };
  // One issue alone, or a list of open issues, is a list of what is still to
  // fix: open elements only, not those fixed or on a page that has gone.
  const where = only === undefined && (filter.state ?? "open") !== "open" ? "o.issue_id = ?" : "o.issue_id = ? and o.state = 'open'";
  const here = onPage === undefined ? null : new Set((db.prepare("select distinct issue_id as id from occurrences where page_id = ? and state = 'open'").all(onPage) as { id: number }[]).map((o) => o.id));
  const place = onPage === undefined ? where : `${where} and o.page_id = ${Number(onPage)}`;
  for (const issue of issueList(db, siteId, filter).all) {
    if ((only !== undefined && issue.id !== only) || (here && !here.has(issue.id))) continue;
    const help = faultHelp(issue.check, m.checks[issue.check]?.title ?? issue.title);
    const criteria = issue.criteria.map((c) => (names.has(c) ? `${c} ${names.get(c)}` : c));
    for (const o of occurrencesFor(db, place, issue.id)) {
      yield [site.name, site.base_url, o.url, issue.criteria, criteria, issue.level ?? "", issue.scored ? "yes" : "no", issue.id, issue.title, issue.check, help.wrong, help.fix, whose(issue.owner, o.notes), issue.severity ?? "", placeOf(o.nodePath, o.notes), o.snippet ?? "", sourcesOf(o), o.agreement, o.state, issue.label ?? "", o.firstSeen, o.lastSeen, help.url, saidOf(o.notes)];
    }
  }
}

/**
 * The full report for one site: every element behind every issue in the
 * filter, one row each, with the success criterion, what is wrong, how to
 * fix it and the page it is on. A row needs no other file to be understood.
 */
export function exportReport(db: Db, siteId: number, filter: IssueFilter = {}, now: Date = new Date()): Csv {
  return csv(db, siteId, "report", REPORT_HEADER, reportRows(db, siteId, filter), now);
}

/** The same report for one issue: every element still open, on every page it is on. */
export function exportIssueReport(db: Db, issueId: number, now: Date = new Date()): Csv | null {
  const issue = db.prepare("select site_id from issues where id = ?").get(issueId) as { site_id: number } | undefined;
  if (!issue) return null;
  return csv(db, issue.site_id, `issue-${issueId}`, REPORT_HEADER, reportRows(db, issue.site_id, { state: "all", scored: "all", hiddenToo: true }, issueId), now);
}

/** The same report for one page of this site: every element still open on it. */
export function exportPageReport(db: Db, siteId: number, pageId: number, now: Date = new Date()): Csv | null {
  if (!db.prepare("select 1 from pages where id = ? and site_id = ?").get(pageId, siteId)) return null;
  return csv(db, siteId, `page-${pageId}`, REPORT_HEADER, reportRows(db, siteId, { state: "open", scored: "all" }, undefined, pageId), now);
}

/** Every scan of a site, the newest first. */
export function exportScans(db: Db, siteId: number, now: Date = new Date()): Csv {
  function* rows() {
    for (let offset = 0; ; offset += 200) {
      const part = scanList(db, siteId, { limit: 200, offset }).rows;
      for (const s of part) yield [s.id, s.startedAt, s.finishedAt ?? "", s.type, s.state, s.pagesFound, s.pagesDone, s.pagesRead, s.state === "completed" ? (s.score ?? "") : "", s.trigger === "schedule" ? "the schedule" : s.requestedBy, s.engines, s.ruleMap, s.formula, s.notes];
      if (part.length < 200) return;
    }
  }
  return csv(db, siteId, "scans", ["scan", "started (UTC)", "finished (UTC)", "kind", "state", "pages found", "pages tried", "pages read and tested", "score after", "asked for by", "engines", "rule map", "score formula", "notes"], rows(), now);
}

/** One scan of this site: the pages it tried, those it could not read first. */
export function exportScan(db: Db, siteId: number, scanId: number, status?: string, now: Date = new Date()): Csv | null {
  if (!db.prepare("select 1 from scans where id = ? and site_id = ?").get(scanId, siteId)) return null;
  function* rows() {
    for (let offset = 0; ; offset += PART) {
      const part = scanDetail(db, scanId, { ...(status ? { status } : {}), limit: PART, offset })!.pages;
      for (const p of part) yield [p.url, p.status, p.reason ?? "", p.httpStatus ?? "", p.at, p.failed ?? "", p.needsReview ?? ""];
      if (part.length < PART) return;
    }
  }
  return csv(db, siteId, `scan-${scanId}`, ["page URL", "status", "why it was not read", "what its server answered", "tried at (UTC)", "failed checks", "questions for a person"], rows(), now);
}

/** The same report for several sites in one file (`null`: every site). Open issues, scored or not. */
export function exportReportAll(db: Db, siteIds: number[] | null, now: Date = new Date()): Csv {
  const ids = (db.prepare("select id from sites where deleting_at is null order by name collate nocase, id").all() as { id: number }[]).map((r) => r.id).filter((id) => siteIds === null || siteIds.includes(id));
  function* rows() {
    for (const id of ids) yield* reportRows(db, id, { state: "open", scored: "all" });
  }
  return csvFile("all-sites", "report", REPORT_HEADER, rows(), now);
}

const WHY_UNCERTAIN: Record<string, string> = {
  "needs-review": "An engine could not tell; none reported a failure",
  "alfa-failed-axe-unsure": "Alfa failed it; axe-core could not tell",
  "axe-failed-alfa-unsure": "axe-core failed it; Alfa could not tell",
  "low-trust-review": "A rule not trusted to decide alone",
  "own-review": "No engine can see this; a11yblick asks",
  "ibm-only": "Only the third engine, a cross-check, reports it",
};
const FOCUS_SEEN: Record<string, string> = { none: "No visible change", faint: "A faint change", clear: "A clear change" };

/** Needs review with every page separately, for a file. */
function reviewItems(db: Db, siteId: number, filter: ReviewFilter): Generator<ReviewRow> {
  const { where, args } = reviewWhere(db, siteId, filter);
  const byNumber = reviewWhere(db, siteId, filter, true);
  return inParts(
    reviewRows(db, where, [...args, PART], "limit ?"),
    () => db.prepare(`select r.id from review_items r join pages p on p.id = r.page_id where ${where} order by ${REVIEW_ORDER}`).all(...args) as { id: number }[],
    (ids) => reviewRows(db, `${byNumber.where} and r.id in (select value from json_each(?))`, [...byNumber.args, ids]),
  );
}

/** What waits for a person, as the screen lists it: each element once, or (`once` false) every page separately. */
export function exportReview(db: Db, siteId: number, filter: ReviewFilter = {}, once = true, now: Date = new Date()): Csv {
  const m = map();
  const site = db.prepare("select name from sites where id = ?").get(siteId) as { name: string } | undefined;
  function* rows() {
    for (const batch of once ? reviewGroupParts(db, siteId, filter) : [reviewItems(db, siteId, filter)]) {
      for (const r of batch as Iterable<ReviewRow & Partial<ReviewGroup>>) {
        const help = checkHelp(r.check, m.checks[r.check]?.title ?? r.title);
        yield [site?.name ?? "", r.url, r.pagesTotal ?? 1, (r.pages ?? []).map((p) => p.url).filter((url) => url !== r.url), r.criteria, r.check, r.title, WHY_UNCERTAIN[r.agreement] ?? r.agreement, help.wrong, help.fix, placeOf(r.nodePath, r.notes), r.snippet ?? "", r.measured ? `${r.measured.ratio}:1, ${r.measured.required}:1 needed${typeof r.measured.written === "string" ? `; drawn as ${r.measured.text}, where its color alone would be ${r.measured.written}` : ""}` : "", r.focus ? (FOCUS_SEEN[r.focus.seen] ?? "") : "", saidOf(r.notes), r.verdict === "unreviewed" ? "not judged" : r.verdict, r.reviewer ?? "", r.note ?? "", help.url];
      }
    }
  }
  return csv(db, siteId, "needs-review", ["site", "page URL", "pages it is on", "other pages (the first few)", "WCAG success criteria", "check", "issue", "why it is uncertain", "what's wrong if it fails", "how to fix", "element path", "HTML (redacted)", "measured contrast", "keyboard focus", "what the engines said", "verdict", "reviewer", "note", "help URL"], rows(), now);
}

export function exportPages(db: Db, siteId: number, filter: PageFilter = {}, now: Date = new Date()): Csv {
  const { all } = pageList(db, siteId, filter);
  function* rows() {
    for (const row of all) yield [row.url, row.status ?? "not scanned", row.lastScanned ?? "", row.pageScore ?? "", row.failedCriteria, row.openIssues, row.needsReview, row.included ? "yes" : "no"];
  }
  return csv(db, siteId, "pages", ["URL", "latest status", "last scanned", "page score", "failed criteria", "open issues", "needs review", "counted in the site score"], rows(), now);
}

export function exportCriteria(db: Db, siteId: number, now: Date = new Date()): Csv {
  const table = criteriaTable(db, siteId);
  function* rows() {
    for (const row of table) yield [row.id, row.title, row.level, row.status, row.pagesFailing, row.issues, row.pagesPassing, row.pagesWaiting, row.pagesSettled, row.understanding];
  }
  return csv(db, siteId, "success-criteria", ["criterion", "name", "level", "status", "pages failing", "issues", "pages passing", "pages waiting for a person", "pages settled by a person", "W3C explanation"], rows(), now);
}

export interface ScoreThen {
  id: number;
  name: string;
  /** when this score was settled */
  at: string;
  score: number | null;
  failed: number;
  /** null: from before the number that waits was kept */
  waiting: number | null;
  review: number;
  pages: number;
  /** the version of the rule it was made by */
  formula: string | null;
}

/** The score of each of these sites as it stood at a moment, from the score history; a site without one by then is left out. */
export function scoresAt(db: Db, siteIds: number[], at: string): ScoreThen[] {
  return db
    .prepare(
      `select s.id, s.name, h.at, h.score, h.failed, h.waiting, h.needs_review as review, h.pages_included as pages, h.formula_version as formula
       from sites s join score_history h on h.id = (select id from score_history where site_id = s.id and at <= ? order by at desc, id desc limit 1)
       where s.id in (select value from json_each(?)) order by s.name collate nocase, s.id`,
    )
    .all(at, JSON.stringify(siteIds))
    .map((row) => ({ ...row })) as unknown as ScoreThen[];
}

export interface PassCounts {
  /** answers of "pass" that a person gave and that stand now */
  total: number;
  people: number;
  /** contrast a11yblick measured itself: how many meet the limit, and how many do not */
  measured: number;
  measuredBelow: number;
  /** of those that meet it, how many still rest on a measurement from before 1.0.112 (design §5.9) */
  measuredEarlier: number;
  /** keyboard focus: a clear change was measured, or only a faint one or none */
  focusClear: number;
  focusFaint: number;
  /** nothing was measured: the person's own judgment */
  judged: number;
}

/** What the passes people gave rest on, for the score verification (design §15.6). */
export function passCounts(db: Db, siteIds: number[]): PassCounts {
  return {
    ...(db
      .prepare(
        `select count(*) as total, count(distinct reviewer) as people,
                count(case when measured_meets = 1 then 1 end) as measured, count(case when measured_meets = 0 then 1 end) as measuredBelow,
                count(case when measured_meets = 1 and json_extract(case when json_valid(measured) then measured end, '$.pixels') is null then 1 end) as measuredEarlier,
                count(case when measured_meets is null and focus_seen = 'clear' then 1 end) as focusClear,
                count(case when measured_meets is null and focus_seen in ('faint', 'none') then 1 end) as focusFaint,
                count(case when measured_meets is null and coalesce(focus_seen, '') not in ('clear', 'faint', 'none') then 1 end) as judged
           from review_items where present = 1 and verdict = 'pass' and site_id in (select value from json_each(?))`,
      )
      .get(JSON.stringify(siteIds)) as unknown as PassCounts),
  };
}
