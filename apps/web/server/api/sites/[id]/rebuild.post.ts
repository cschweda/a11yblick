import { core } from "../../../utils/core";
import { adminOf, attempt, record, siteOf } from "../../../utils/http";
import { askRebuild } from "../../../utils/rebuild";

// Rebuild the site on Netlify; the scan is asked for when the new version is live (design §17.3).
export default defineEventHandler(async (event) => {
  adminOf(event);
  const { siteId, session } = await siteOf(event, "edit");
  const { db, lib, accounts, auth } = await core();
  await attempt(() => askRebuild({ accounts, db, lib, auth, siteId, by: session.user }));
  await record(event, "site.rebuild-asked", `site:${siteId}`);
  return { ok: true };
});
