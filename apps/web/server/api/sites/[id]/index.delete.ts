import { core } from "../../../utils/core";
import { needsConfirmed } from "../../../utils/confirm";
import { superOf, fail, record, siteOf, text } from "../../../utils/http";

// Delete a site, with its pages, results and history. The site's name must
// be typed, so that it is not done by a slip.
export default defineEventHandler(async (event) => {
  superOf(event);
  const { site, siteId } = await siteOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  if (text(body.confirm, 200).trim() !== site.name) return fail(400, "Type the site's name exactly to delete it.");
  // It cannot be undone: a session that somebody else got hold of is not enough.
  needsConfirmed(event);
  const { db, lib, accounts, auth } = await core();
  // Access first, then the site: see forgetSite.
  auth.forgetSite(accounts, siteId);
  const result = lib.deleteSite(db, siteId);
  await record(event, "site.deleted", `site:${siteId}`, { name: site.name, baseUrl: site.base_url });
  return { ok: true, purged: result.purged };
});
