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
}

/**
 * What each check of a site counts as (design §7.1), in one place for the
 * score and every screen. A failure whose every issue a reviewer marked a
 * false positive is no failure. A check that did not fail and has a question
 * no person has judged a pass counts neither as passed nor as failed. A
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
  return {
    open,
    of(pageId, criterion, pair) {
      if (pair.outcome === "notApplicable") return "other";
      if (pair.outcome === "needsReview") return "needsReview";
      if (pair.outcome === "failed" && !(pair.issues.length > 0 && pair.issues.every((id) => falsePositive.has(id)))) return "failed";
      return open(pageId, criterion, pair) ? "needsReview" : "passed";
    },
  };
}
