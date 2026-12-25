import { core } from "../../utils/core";
import { superOf } from "../../utils/http";

export default defineEventHandler(async (event) => {
  superOf(event);
  const { db, lib, accounts, auth } = await core();
  const { siteIds, ...settings } = auth.publicSettings(accounts);
  const sites = lib.publicSites(db, siteIds);
  const nameOf = new Map(sites.map((s) => [s.id, s.name]));
  return { settings: { ...settings, proofPages: settings.proofPages.map((p) => ({ ...p, site: nameOf.get(p.siteId) ?? "" })) }, sites };
});
