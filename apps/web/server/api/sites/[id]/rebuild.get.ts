import { core } from "../../../utils/core";
import { adminOf, siteOf } from "../../../utils/http";
import { badgeNow } from "../../../utils/rebuild";

// The last rebuild asked for, whether one can be, and what Netlify says of the newest build. Never the hook itself.
export default defineEventHandler(async (event) => {
  adminOf(event);
  const { siteId } = await siteOf(event, "edit");
  const { accounts, auth } = await core();
  const kept = auth.rebuildHook(accounts, siteId);
  const netlify = kept && (await badgeNow(kept.project));
  return { on: kept !== null, last: auth.rebuildOf(accounts, siteId), netlify };
});
