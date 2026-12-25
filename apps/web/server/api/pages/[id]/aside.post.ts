import { core } from "../../../utils/core";
import { mayDecide } from "../../../utils/decisions";
import { heavyHandler } from "../../../utils/heavy";
import { attempt, fail, idParam, record, sessionOf, siteOf, text } from "../../../utils/http";

// Set a page aside, or put it back (design §7.3). A page no scan has managed
// to read is taken out of the count of the site's pages, with a reason, by
// an admin; scans leave it alone until it is put back. The score says how
// many pages are set aside wherever it appears, and the step is in its
// history and in the audit log.
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { db, lib } = await core();
  const pageId = idParam(event);
  const page = db.prepare("select site_id, url from pages where id = ?").get(pageId) as { site_id: number; url: string } | undefined;
  if (!page) return fail(404, "Not found.");
  const { isAdmin } = await siteOf(event, "edit", page.site_id);
  if (!isAdmin) return fail(403, "Only an admin can do this.");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  if (typeof body.aside !== "boolean") return fail(400, "Say whether the page is set aside or put back.");
  const reason = text(body.reason, 1000).trim();
  if (body.aside && reason.length < 10) return fail(400, "Give a reason, in a sentence, that someone reading the audit log later will understand.");
  const aside = body.aside;
  mayDecide(event);
  await attempt(() => lib.setPageAside(db, pageId, aside, reason, session.user.email));
  await record(event, aside ? "page.set-aside" : "page.put-back", `page:${pageId}`, { site: page.site_id, url: page.url, reason: reason || undefined });
  return { ok: true };
});
