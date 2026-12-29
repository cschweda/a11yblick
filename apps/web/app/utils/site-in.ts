/** The number of the site that a part of an address stands for, by name or by number; 0 when there is none. */
export function siteIn(names: Record<number, string>, part: string): number {
  if (/^\d+$/.test(part)) return Number(part);
  return Number(Object.entries(names).find(([, name]) => name === part)?.[0] ?? 0);
}
