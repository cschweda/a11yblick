import type { Db } from "./open.ts";
import { isLeftToDo } from "./standard.ts";
import { stored, storedTexts } from "./stored.ts";
import type { Pair } from "./store.ts";

export type Counted = "passed" | "failed" | "needsReview" | "other";

export interface Counting {
  /** what a check (a criterion on a page) counts as in the score, now */
  of(pageId: number, criterion: string, pair: Pair): Counted;
  /** whether a question about it is open: nobody has judged it, or a person judged it a failure */
  open(pageId: number, criterion: string, pair: Pair): boolean;
  /**
   * Whether it waits for a person, and so counts in the score as not yet
   * passed (§7.2): it did not fail, and a question about it is open. A check
   * no engine passed, whose every question a person judged a pass and whose
   * every failure was marked a false positive, is
   * settled: it does not wait, and is in no figure.
   */
  waits(pageId: number, criterion: string, pair: Pair): boolean;
}

/**
 * What each check of a site counts as (design §7.1), in one place for the
 * score and every screen. A failure whose every issue a reviewer marked a
 * false positive is no failure: the check is what the tests are left with,
 * passed where one passed it elsewhere on the page, and otherwise settled, in
 * no figure (since 1.0.100; it counted as passed until then). A check that did not fail and has a question
 * no person has judged a pass is not failed, and not passed yet. A
 * verdict never makes a check failed, nor passed where no test passed it.
 */
export function counting(db: Db, siteId: number): Counting {
  const ids = (sql: string) => new Set((db.prepare(sql).all(siteId) as { id: number }[]).map((r) => r.id));
  const falsePositive = ids("select id from issues where site_id = ? and state = 'false-positive'");
  const judgedPass = ids("select id from review_items where site_id = ? and verdict = 'pass'");
  // A result from before formula 5 does not say which questions are about which check: the items as they stand do.
  let standing: Set<string> | null = null;
  const stands = (key: string) => {
    standing ??= new Set((db.prepare(`select page_id, criteria from review_items where site_id = ? and ${isLeftToDo()}`).all(siteId) as { page_id: number; criteria: string }[]).flatMap((r) => storedTexts(stored(r.criteria)).map((criterion) => `${r.page_id}:${criterion}`)));
    return standing.has(key);
  };
  const open = (pageId: number, criterion: string, pair: Pair) => (pair.asks ? pair.asks.some((id) => !judgedPass.has(id)) : stands(`${pageId}:${criterion}`));
  const of = (pageId: number, criterion: string, pair: Pair): Counted => {
    if (pair.outcome === "notApplicable") return "other";
    if (pair.outcome === "needsReview") return "needsReview";
    if (pair.outcome === "failed" && !(pair.issues.length > 0 && pair.issues.every((id) => falsePositive.has(id)))) return "failed";
    return open(pageId, criterion, pair) || (pair.outcome === "failed" && !pair.alsoPassed) ? "needsReview" : "passed";
  };
  return { open, of, waits: (pageId, criterion, pair) => of(pageId, criterion, pair) === "needsReview" && open(pageId, criterion, pair) };
}
