import { loadRuleMap, scoredCriteria } from "@a11yblick/scan-core";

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

/**
 * SQL: a review item that is work left to do. Nobody has judged it, or
 * someone has and says it is a failure. While a page has one, neither it nor
 * its site shows 100 (§7.2).
 */
export const isLeftToDo = (): string => `present = 1 and verdict <> 'pass' and ${isAA("criteria")}`;
