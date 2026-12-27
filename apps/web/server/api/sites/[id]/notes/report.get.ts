import { core } from "../../../../utils/core";
import { heavyHandler } from "../../../../utils/heavy";
import { siteOf } from "../../../../utils/http";
import { noteSite } from "../../../../utils/notes";

// Every note on a site, by what it is about: to read, or to print for an auditor or a lawyer.
export default heavyHandler(async (event) => {
  const { site, siteId, canEdit } = await siteOf(event);
  const { db, lib, accounts, auth, shots } = await core();
  const notes = auth.siteNotes(accounts, noteSite(site));
  const notShown = auth.notesNotShown(accounts, noteSite(site));
  return { site: { id: site.id, name: site.name, address: site.base_url }, at: new Date().toISOString(), canEdit, total: notes.length, notShown, check: auth.verifyNotes(accounts), last: notes.at(-1) ?? null, matters: lib.notedMatters(db, siteId, notes, shots) };
});
