import { core } from "../../utils/core";
import { sessionOf } from "../../utils/http";

// The short name of each site this person may see, by its number: what stands in the address of its screens.
export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const { db, lib, accounts, auth } = await core();
  return lib.siteNames(db, auth.visibleSites(accounts, session.user));
});
