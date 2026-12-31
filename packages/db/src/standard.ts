import { loadRuleMap, scoredCriteria } from "@a11yblick/scan-core/light";

/** A column holding a list, as SQL that does not fail when it holds something else. */
export const listed = (column: string) => `case when json_valid(${column}) then ${column} else '[]' end`;

let scoredIds = "";
/**
 * SQL: whether a review item's criteria include one that can score, a WCAG
 * 2.1 A or AA criterion. Everything else an engine is unsure of (AAA, WCAG
 * 2.2, best practices) is kept, and is never in a count a reader takes for
 * the A/AA work left to do (§8.5). The ids come from the rule map.
 */
export const isAA = (column: string): string => {
  scoredIds ||= scoredCriteria(loadRuleMap()).map((c) => `'${c.id}'`).join(", ");
  return `exists (select 1 from json_each(${listed(column)}) where value in (${scoredIds}))`;
};

let scored: Set<string> | null = null;
/** Whether it is a WCAG 2.1 A or AA criterion that can score. */
export const isScoredCriterion = (id: string): boolean => (scored ??= new Set(scoredCriteria(loadRuleMap()).map((c) => c.id))).has(id);

/**
 * SQL: a review item that is work left to do. Nobody has judged it, or
 * someone has and says it is a failure. While a page has one, neither it nor
 * its site shows 100 (§7.2).
 */
export const isLeftToDo = (): string => `present = 1 and verdict <> 'pass' and ${isAA("criteria")}`;

/**
 * SQL: the pages of a site (one parameter) with work left to do, each with
 * whether that is a person's (`review`) or the scanner's, because a check did
 * not finish (`tests`), or a box that stood in front of the page (`covered`). Read from each page's result in the last completed
 * scan: one that is running, or was cancelled, moves nothing. A result kept
 * before migration 26 has no list of its own, and is judged by the items.
 */
export const leftByPage = (): string => `
  select * from (
    select p.id as page_id,
      case when r.left_open is null then exists (select 1 from review_items where page_id = p.id and ${isLeftToDo()})
        else exists (select 1 from json_each(case when json_valid(r.left_open) then r.left_open else '[0]' end) j left join review_items i on i.id = j.value and i.page_id = p.id where i.id is null or i.verdict <> 'pass') end as review,
      coalesce(r.images_unread, 0) > 0 or coalesce(r.frames_unread, 0) > 0 or coalesce(case when json_valid(r.cross_check) then json_extract(r.cross_check, '$.ran') end, 1) = 0
        -- What cannot be read is not known to have finished.
        or json_valid(r.cross_check) = 0 or json_valid(r.pop_up) = 0 or json_valid(r.third_party) = 0 as tests,
      coalesce(case when json_valid(r.pop_up) then json_extract(r.pop_up, '$.behind') end, 0) > 0 as covered
    from pages p join page_results r on r.id = (select r2.id from page_results r2 join scans s on s.id = r2.scan_id where r2.page_id = p.id and s.state = 'completed' order by r2.scan_id desc limit 1)
    where p.site_id = ?
  ) where (review or tests or covered)`;
