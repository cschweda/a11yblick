// A site's screens stand under its short name (/sites/library/issues), so that
// the address says which site one is on. The server works by the site's number,
// which never changes; what name belongs to which number comes with the page
// (plugins/me.ts), for the sites this person may see.

/** The short names by site number. Set before anything is drawn. */
export const useSiteNames = () => useState<Record<number, string> | undefined>("site-slugs");

/** Where a site's screens are: under its name, or its number when it has none. */
export const sitePath = (id: number | string): string => `/sites/${useSiteNames().value?.[Number(id)] ?? id}`;

/** The number of the site a screen's address names; 0, which no site has, when it names none. */
export function useSiteId(): number {
  return siteIn(useSiteNames().value ?? {}, String(useRoute().params.id));
}

/** Read the names again: a site was added, or a name was changed. */
export async function readSiteNames(): Promise<void> {
  useSiteNames().value = await api<Record<number, string>>("/api/sites/names");
}
