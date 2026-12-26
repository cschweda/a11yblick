import { counting } from "./count.ts";
import type { Counting } from "./count.ts";
import { enginesTally, latestPages, pageRows, pointsGained, questionsAsked } from "./views.ts";
import type { EngineFigures, Gains, Kept, Latest, PageRow, QuestionsAsked } from "./views.ts";
import { oneState } from "./open.ts";
import type { Db } from "./open.ts";
import { leftByPage } from "./standard.ts";
import { siteScore } from "./store.ts";
import type { SiteScore } from "./store.ts";
import { storedComparison } from "./stored.ts";

/** A page with something left to do on it, and whose it is (`leftByPage`, standard.ts). */
interface Left {
  page_id: number;
  review: number;
  tests: number;
  covered: number;
}

/**
 * One reading of a site, for a screen that shows several things worked out
 * from the same pages. Each part is read the first time it is asked for, and
 * once. It lives as long as the call that made it and is never kept after
 * that: the next call reads the database again, so no figure can go stale.
 *
 * Whoever makes one holds `oneState` (open.ts) for as long as it is used, so
 * that every part is of the same moment, whatever the worker writes meanwhile.
 */
export class SiteRead {
  readonly db: Db;
  readonly siteId: number;
  readonly #withComparisons: boolean;
  #pages: Latest[] | undefined;
  #counts: Counting | undefined;
  #score: SiteScore | undefined;
  #gains: Gains | undefined;
  #left: Left[] | undefined;
  #rows: PageRow[] | undefined;
  #comparisons: Map<number, Kept[]> | undefined;
  #figures: EngineFigures | undefined;
  #asked: QuestionsAsked | undefined;

  /** `withComparisons`: read what the engines made of each page along with the pages. They are asked for otherwise only when needed. */
  constructor(db: Db, siteId: number, withComparisons = false) {
    this.db = db;
    this.siteId = siteId;
    this.#withComparisons = withComparisons;
  }

  /** every page with its latest result, by address */
  get pages(): Latest[] {
    return (this.#pages ??= latestPages(this.db, this.siteId, undefined, this.#withComparisons));
  }
  get counts(): Counting {
    return (this.#counts ??= counting(this.db, this.siteId));
  }
  /** worked out by siteScore() and nowhere else */
  get score(): SiteScore {
    return (this.#score ??= siteScore(this.db, this.siteId, this));
  }
  get gains(): Gains {
    return (this.#gains ??= pointsGained(this.db, this.siteId, this));
  }
  get left(): Left[] {
    return (this.#left ??= this.db.prepare(leftByPage()).all(this.siteId) as unknown as Left[]);
  }
  /** every page as the table of pages has it, by address */
  get rows(): PageRow[] {
    return (this.#rows ??= pageRows(this.db, this.siteId, this));
  }
  /** what the two engines made of each page in the score, by the page's id, in the order of the addresses */
  get comparisons(): Map<number, Kept[]> {
    if (this.#comparisons) return this.#comparisons;
    const later = this.#withComparisons ? null : this.ofResults("comparison");
    return (this.#comparisons = new Map(this.pages.filter((p) => p.included).map((p) => [p.pageId, storedComparison<Kept>(later ? later.get(p.pageId) : p.comparison)])));
  }
  get figures(): EngineFigures {
    return (this.#figures ??= enginesTally(this.comparisons.values()));
  }
  get asked(): QuestionsAsked {
    return (this.#asked ??= questionsAsked(this.db, this.siteId));
  }

  /** One more column of the very results the pages came with, by the page's id. */
  ofResults(column: "comparison" | "cross_check"): Map<number, string | null> {
    const ids = this.pages.filter((p) => p.included).map((p) => p.resultId);
    const rows = this.db.prepare(`select page_id, ${column} as text from page_results where id in (select value from json_each(?))`).all(JSON.stringify(ids)) as { page_id: number; text: string | null }[];
    return new Map(rows.map((r) => [r.page_id, r.text]));
  }
}

/**
 * Several reads of one site that share one reading of it, for a screen that
 * needs them all. `work` must be done when it returns: it is not to wait for
 * anything, nor to keep what it was given.
 */
export function readSite<T>(db: Db, siteId: number, work: (read: SiteRead) => T): T {
  using _ = oneState(db);
  return work(new SiteRead(db, siteId, true));
}
