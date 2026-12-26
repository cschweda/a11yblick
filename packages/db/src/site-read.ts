import type { StatementSync } from "node:sqlite";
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
  readonly #changes: StatementSync;
  readonly #before: number;
  #closed = false;

  /** `withComparisons`: read what the engines made of each page along with the pages. They are asked for otherwise only when needed. */
  constructor(db: Db, siteId: number, withComparisons = false) {
    this.db = db;
    this.siteId = siteId;
    this.#withComparisons = withComparisons;
    this.#changes = db.prepare("select total_changes() as n");
    this.#before = this.#written();
  }

  #written(): number {
    return (this.#changes.get() as { n: number }).n;
  }

  /** Every part is asked for through this. What was read is not to be used once the call is over, or once this connection has written something: it could be out of date. */
  #current(): this {
    if (this.#closed) throw new Error("This reading of the site is over: read the site again.");
    if (this.#written() !== this.#before) throw new Error("The database was written to since this reading of the site began: read the site again.");
    return this;
  }

  /** The call it was made for is over; from here on every part throws. */
  close(): void {
    this.#closed = true;
  }

  /** every page with its latest result, by address */
  get pages(): Latest[] {
    return (this.#current().#pages ??= latestPages(this.db, this.siteId, undefined, this.#withComparisons));
  }
  get counts(): Counting {
    return (this.#current().#counts ??= counting(this.db, this.siteId));
  }
  /** worked out by siteScore() and nowhere else */
  get score(): SiteScore {
    return (this.#current().#score ??= siteScore(this.db, this.siteId, this));
  }
  get gains(): Gains {
    return (this.#current().#gains ??= pointsGained(this.db, this.siteId, this));
  }
  get left(): Left[] {
    return (this.#current().#left ??= this.db.prepare(leftByPage()).all(this.siteId) as unknown as Left[]);
  }
  /** every page as the table of pages has it, by address */
  get rows(): PageRow[] {
    return (this.#current().#rows ??= pageRows(this.db, this.siteId, this));
  }
  /** what the two engines made of each page in the score, by the page's id, in the order of the addresses */
  get comparisons(): Map<number, Kept[]> {
    if (this.#current().#comparisons) return this.#comparisons!;
    const later = this.#withComparisons ? null : this.ofResults("comparison");
    return (this.#comparisons = new Map(this.pages.filter((p) => p.included).map((p) => [p.pageId, storedComparison<Kept>(later ? later.get(p.pageId) : p.comparison)])));
  }
  get figures(): EngineFigures {
    return (this.#current().#figures ??= enginesTally(this.comparisons.values()));
  }
  get asked(): QuestionsAsked {
    return (this.#current().#asked ??= questionsAsked(this.db, this.siteId));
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
 * needs them all. `work` must be done when it returns: one that gives back a
 * promise is refused, and what it was given throws if it is used later.
 */
export function readSite<T>(db: Db, siteId: number, work: (read: SiteRead) => T): T {
  using _ = oneState(db);
  const read = new SiteRead(db, siteId, true);
  try {
    const made = work(read);
    if (typeof (made as { then?: unknown } | null | undefined)?.then === "function") {
      // What it does after this is of no use to anybody, its failure included.
      (made as unknown as Promise<unknown>).then(undefined, () => {});
      throw new Error("readSite() was given work that waits for something: read the site in one go.");
    }
    return made;
  } finally {
    read.close();
  }
}
