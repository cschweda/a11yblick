import { core } from "../../utils/core";
import { fail } from "../../utils/http";
import { helpDesk } from "../../utils/help";
import { keptAnswer } from "../../utils/kept";

// The one address that answers without a session (when an admin has turned
// the public summary on): each chosen site's score (every site's, when the
// admin chose "all sites", so one added later appears by itself), when it was last scanned
// and the score each time it was settled. publicSummary() decides what that
// is; nothing is added here.
//
// Counted at most once every thirty seconds, so the page cannot be used to
// keep the database busy. The copy is kept under the settings it was made
// from and the sites that existed: a change to either, or turning the summary
// off, is seen at once.
const summary = keptAnswer<unknown>();

export default defineEventHandler(async () => {
  const { db, lib, accounts, auth, shots } = await core();
  const saved = auth.publicSettings(accounts);
  // With a help desk to send people to, the person named before is not given out, in the data either.
  const settings = helpDesk() ? { ...saved, contactName: "", contactEmail: "" } : saved;
  if (!settings.enabled) return fail(404, "Not found.");
  const live = lib.liveSiteIds(db);
  const key = JSON.stringify([settings, live]);
  return summary(key, () => lib.oneRead(db, () => lib.publicSummary(db, settings.allSites ? { ...settings, siteIds: live } : settings, (id) => lib.homePictureAt(shots, id))));
});
