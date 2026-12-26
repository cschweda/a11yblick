import { core } from "../../../../utils/core";
import { heavyHandler } from "../../../../utils/heavy";
import { siteOf } from "../../../../utils/http";
import { noteAbout, noteSite } from "../../../../utils/notes";

// The notes about one thing on a site (design §10.7), for those who may see the site.
export default heavyHandler(async (event) => {
  const { site, siteId, canEdit } = await siteOf(event);
  const { accounts, auth } = await core();
  const about = await noteAbout(siteId, getQuery(event).about);
  return { address: site.base_url, canEdit, max: auth.NOTE_MAX, notes: auth.notesOn(accounts, noteSite(site), about) };
});
