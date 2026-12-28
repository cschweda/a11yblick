import { core } from "../../../utils/core";
import { adminOf, siteOf } from "../../../utils/http";

// The last rebuild asked for, and whether one can be. Never the hook itself.
export default defineEventHandler(async (event) => {
  adminOf(event);
  const { siteId } = await siteOf(event, "edit");
  const { accounts, auth } = await core();
  return { on: auth.rebuildHook(accounts, siteId) !== null, last: auth.rebuildOf(accounts, siteId) };
});
