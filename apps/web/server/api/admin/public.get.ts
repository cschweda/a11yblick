import { core } from "../../utils/core";
import { superOf } from "../../utils/http";

export default defineEventHandler(async (event) => {
  superOf(event);
  const { db, lib, accounts, auth } = await core();
  const { siteIds, ...settings } = auth.publicSettings(accounts);
  return { settings, sites: lib.publicSites(db, siteIds) };
});
