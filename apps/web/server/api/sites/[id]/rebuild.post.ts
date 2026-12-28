import { mayAsk } from "../../../utils/decisions";
import { core } from "../../../utils/core";
import { adminOf, attempt, fail, record, siteOf } from "../../../utils/http";
import { askRebuild } from "../../../utils/rebuild";

// Rebuild the site on Netlify; the scan is asked for when the new version is live (design §17.3).
export default defineEventHandler(async (event) => {
  adminOf(event);
  const { siteId, session } = await siteOf(event, "edit");
  const { scan = "incremental", cancel } = ((await readBody(event)) ?? {}) as { scan?: unknown; cancel?: unknown };
  mayAsk(event);
  if (cancel === true) {
    const { accounts, auth } = await core();
    if (!auth.cancelRebuild(accounts, siteId)) throw fail(400, "No rebuild of this site is waiting. One that has started can be stopped only on Netlify.");
    await record(event, "site.rebuild-cancelled", `site:${siteId}`);
    return { ok: true };
  }
  if (scan !== "full" && scan !== "incremental") throw fail(400, "Choose a full or an incremental scan.");
  const { db, lib, accounts, auth } = await core();
  const state = await attempt(() => askRebuild({ accounts, db, lib, auth, siteId, by: session.user, scan }));
  await record(event, "site.rebuild-asked", `site:${siteId}`, { scan, state });
  return { ok: true, state };
});
