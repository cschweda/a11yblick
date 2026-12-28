import { core } from "../../../utils/core";
import { adminOf, siteOf } from "../../../utils/http";
import { badgeNow, publishedNow } from "../../../utils/rebuild";

// The last rebuild asked for, whether one can be, what Netlify says of the newest build, and when the live version was published. Never the hook itself.
export default defineEventHandler(async (event) => {
  adminOf(event);
  const { siteId } = await siteOf(event, "edit");
  const { accounts, auth } = await core();
  const kept = auth.rebuildHook(accounts, siteId);
  const netlify = kept && (await badgeNow(kept.project));
  const published = kept && (await publishedNow(kept.project, netlify));
  return { on: kept !== null, last: auth.rebuildOf(accounts, siteId), netlify, published };
});
