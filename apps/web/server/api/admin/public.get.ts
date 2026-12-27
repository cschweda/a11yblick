import { core } from "../../utils/core";
import { helpDesk } from "../../utils/help";
import { superOf } from "../../utils/http";

export default defineEventHandler(async (event) => {
  superOf(event);
  const { db, lib, accounts, auth } = await core();
  const { siteIds, ...saved } = auth.publicSettings(accounts);
  // With a help desk, a contact saved before is not handed out here either; the next save clears it.
  const settings = helpDesk() ? { ...saved, contactName: "", contactEmail: "" } : saved;
  const sites = lib.publicSites(db, siteIds);
  const nameOf = new Map(sites.map((s) => [s.id, s.name]));
  return { settings: { ...settings, proofPages: settings.proofPages.map((p) => ({ ...p, site: nameOf.get(p.siteId) ?? "" })) }, sites };
});
