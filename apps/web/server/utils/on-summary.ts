import type { Core } from "./core";

/** Is this site on the public summary, and the summary on? */
export function onSummary({ db, lib, accounts, auth }: Core, siteId: number): boolean {
  const settings = auth.publicSettings(accounts);
  return settings.enabled && lib.liveSiteIds(db).includes(siteId) && (settings.allSites || settings.siteIds.includes(siteId));
}
