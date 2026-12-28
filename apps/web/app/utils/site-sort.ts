// The order of the Sites screen, chosen by the person and kept in the address (?sort=).

export const SITE_SORTS = [
  { value: "name", label: "Name, A to Z" },
  { value: "name-desc", label: "Name, Z to A" },
  { value: "recent", label: "Most recently scanned" },
  { value: "oldest", label: "Longest since a scan" },
  { value: "highest", label: "Highest score" },
  { value: "lowest", label: "Lowest score" },
] as const;
export type SiteSort = (typeof SITE_SORTS)[number]["value"];

export const siteSortOf = (value: unknown): SiteSort => SITE_SORTS.find((s) => s.value === value)?.value ?? "name";

const byName = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** A new list in the order asked for. Sites without a score, or never scanned, come last in the orders by score or by scan; equal ones stand by name. */
export function sortSites<T extends { name: string; score: number | null; scannedAt: string | null }>(sites: readonly T[], sort: SiteSort): T[] {
  const names = (a: T, b: T) => byName.compare(a.name, b.name);
  const by = (value: (site: T) => number | null, up: boolean) => (a: T, b: T) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return x === y ? names(a, b) : x === null ? 1 : -1;
    return (up ? x - y : y - x) || names(a, b);
  };
  const scanned = (site: T) => (site.scannedAt === null ? null : Date.parse(site.scannedAt));
  const orders: Record<SiteSort, (a: T, b: T) => number> = {
    name: names,
    "name-desc": (a, b) => names(b, a),
    recent: by(scanned, false),
    oldest: by(scanned, true),
    highest: by((site) => site.score, false),
    lowest: by((site) => site.score, true),
  };
  return [...sites].sort(orders[sort]);
}
