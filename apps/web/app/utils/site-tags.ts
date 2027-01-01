// The tags of the sites: what kind of thing each is (`instance.siteTags` in the
// config file). One chosen is kept in the address (?tag=), and only its sites are listed.
import config from "../../../../a11yblick.config.ts";

export const SITE_TAGS: readonly { id: string; label: string; what: string }[] = config.instance.siteTags;
/** In the address, for the sites that have no tag. No tag may have this name. */
export const NO_TAG = "none";

export const tagLabel = (id: string): string => SITE_TAGS.find((t) => t.id === id)?.label ?? id;

interface Tagged { tags: string[] }
const has = (site: Tagged, tag: string) => (tag === NO_TAG ? site.tags.length === 0 : site.tags.includes(tag));

/** The tag in the address. Null, and so every site, when none is there or it is not a tag. */
export const tagOf = (value: unknown): string | null => (typeof value === "string" && (value === NO_TAG || SITE_TAGS.some((t) => t.id === value)) ? value : null);

export const withTag = <T extends Tagged>(sites: readonly T[], tag: string | null): T[] => (tag === null ? [...sites] : sites.filter((site) => has(site, tag)));

/** The tags that some site has, with how many have each; last, how many have none, when some have one. */
export function tagCounts(sites: readonly Tagged[]): { id: string; label: string; n: number }[] {
  const counted = [...SITE_TAGS.map(({ id, label }) => ({ id, label })), { id: NO_TAG, label: "No tag" }].map((t) => ({ ...t, n: withTag(sites, t.id).length })).filter((t) => t.n > 0);
  return counted.every((t) => t.id === NO_TAG) ? [] : counted;
}

/** Said above a list that does not show every site. */
export function partlyShown(shown: number, total: number, tag: string, one: string, many: string): string {
  const left = total - shown;
  const which = tag === NO_TAG ? "with no tag" : `tagged “${tagLabel(tag)}”`;
  return `Showing ${shown} of ${total} ${total === 1 ? one : many}: only those ${which}.${left > 0 ? ` ${left} more ${left === 1 ? "is" : "are"} not shown.` : " None is left out."}`;
}
