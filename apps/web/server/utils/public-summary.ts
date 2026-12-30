import config from "../../../../a11yblick.config.ts";
import type { PublicSummary } from "@a11yblick/db";
import { core } from "./core";
import { fail } from "./http";
import { helpDesk } from "./help";
import { keptAnswer } from "./kept";
import { keptSites } from "./kept-sites";

// What the public summary and each site's own page of it (/summary/<slug>) answer
// with, without a session (when an admin has turned
// the public summary on): each chosen site's score (every site's, when the
// admin chose "all sites", so one added later appears by itself), when it was last scanned
// and the score each time it was settled. publicSummary() decides what that
// is; nothing is added here.
//
// Made at most once every few seconds, and a site is worked out again only
// when it may have changed (kept-sites.ts), so the page follows scans and
// decisions and still cannot be used to keep the database busy. The copy is
// kept under the settings it was made from and the sites that existed: a
// change to either, a picture an admin supplies or removes, or turning the
// summary off, is seen at once.
const summary = keptAnswer<PublicSummary>(config.publicSummary.everyMs / 1000);
const sites = keptSites();

/** The summary, or a 404 while it is off. */
export async function publicAnswer(): Promise<PublicSummary> {
  const { db, lib, accounts, auth, shots } = await core();
  const saved = auth.publicSettings(accounts);
  // With a help desk to send people to, the person named before is not given out, in the data either.
  const settings = helpDesk() ? { ...saved, contactName: "", contactEmail: "" } : saved;
  if (!settings.enabled) return fail(404, "Not found.");
  const live = lib.liveSiteIds(db);
  const servers = auth.ownFileServers(accounts);
  // The scan’s picture of a site behind a password is not public; one an admin supplied is.
  const taken = (id: number) => {
    const at = lib.homePictureAt(shots, id);
    return at !== null && auth.scanPictureIsPublic(accounts, id, at) ? at : null;
  };
  const closed = auth.sitesWithPassword(accounts);
  const archives = auth.archiveServers(accounts);
  const key = JSON.stringify([settings, live, servers, archives, closed, auth.ownPicturesAt(accounts)]);
  const record = auth.recordCheck(accounts);
  return summary(`${key}${record?.at}`, () => lib.oneRead(db, () => lib.publicSummary(db, settings.allSites ? { ...settings, siteIds: live } : settings, (id) => auth.ownPictureAt(accounts, id) ?? taken(id), { suppliedAt: (id) => auth.ownPictureAt(accounts, id), isExternal: lib.externalTo(db, servers), isArchived: lib.archivedOn(archives), namesFiles: (id) => !settings.filesUnnamed.includes(id), record, each: (id, make) => sites(db, id, key, make) })));
}
