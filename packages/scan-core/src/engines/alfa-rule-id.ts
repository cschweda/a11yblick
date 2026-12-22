/** "https://alfa.siteimprove.com/rules/sia-r2" -> "sia-r2" */
export function ruleIdOf(uri: string): string {
  return uri.slice(uri.lastIndexOf("/") + 1);
}
