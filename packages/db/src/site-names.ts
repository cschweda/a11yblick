import type { Db } from "./open.ts";

// The short name of a site, as it stands in the address of its screens
// (design §11.2). Never a number, so that an address with the site's number
// can always be told from one with its name.

const LONGEST = 40;
export const isSlug = (text: string): boolean => text.length <= LONGEST && /[a-z]/.test(text) && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(text);

const cut = (text: string, length: number) => text.slice(0, length).replace(/-+$/, "");

/**
 * A short name from a site's address: the last folder of its path
 * (example.gov/library/ is "library"), or else the first part of its host
 * without "www" (parks.example.gov is "parks").
 */
export function slugFrom(baseUrl: string): string {
  const { hostname, pathname } = new URL(baseUrl);
  const clean = (text: string) => cut(text.toLowerCase().replace(/%[0-9a-f]{2}|[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-"), LONGEST);
  const folder = clean(pathname.split("/").filter(Boolean).at(-1) ?? "");
  if (isSlug(folder)) return folder;
  const host = clean(hostname.replace(/^www\./, "").split(".")[0] ?? "");
  return isSlug(host) ? host : cut(`site-${clean(hostname)}`, LONGEST);
}

/** The one from its address, with a number after it when another site has that name. */
export function freeSlug(db: Db, baseUrl: string): string {
  const wanted = slugFrom(baseUrl);
  const taken = db.prepare("select 1 from sites where slug = ?");
  let slug = wanted;
  for (let n = 2; taken.get(slug); n++) slug = `${cut(wanted, LONGEST - String(n).length - 1)}-${n}`;
  return slug;
}

/** Name the sites that have no name yet, the oldest first. */
export function nameSites(db: Db): void {
  for (const site of db.prepare("select id, base_url from sites where slug is null order by id").all() as { id: number; base_url: string }[]) {
    db.prepare("update sites set slug = ? where id = ? and slug is null").run(freeSlug(db, site.base_url), site.id);
  }
}

/** What a person entered, or why it cannot be a site's name. */
export function slugFor(db: Db, siteId: number, input: string): string {
  const slug = input.trim().toLowerCase();
  if (!isSlug(slug)) throw new Error(`The short name can have small letters, digits and single dashes between them, at least one letter, and ${LONGEST} characters at most.`);
  if (db.prepare("select 1 from sites where slug = ? and id != ?").get(slug, siteId)) throw new Error("Another site already has this short name.");
  return slug;
}

/**
 * Each site's short name by its number: of the sites given, or of all with
 * null. One that is not a short name is left out, whoever wrote it there: it
 * becomes part of links.
 */
export function siteNames(db: Db, siteIds: number[] | null): Record<number, string> {
  const rows = db.prepare("select id, slug from sites where deleting_at is null and slug is not null").all() as { id: number; slug: string }[];
  return Object.fromEntries(rows.filter((r) => isSlug(r.slug) && (!siteIds || siteIds.includes(r.id))).map((r) => [r.id, r.slug]));
}
