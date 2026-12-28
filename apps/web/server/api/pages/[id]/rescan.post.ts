import { mayAsk } from "../../../utils/decisions";
import { core } from "../../../utils/core";
import { attempt, fail, idParam, record, sessionOf, siteOf } from "../../../utils/http";

// Scan this one page again, for the record: a scan of one address through
// the queue (design §6.2, §6.3), so that the page's result, its issues and
// the site's score all move with it. A spot check, by contrast, changes
// nothing.
export default defineEventHandler(async (event) => {
  sessionOf(event);
  const { db, lib } = await core();
  const page = db.prepare("select id, site_id, url from pages where id = ?").get(idParam(event)) as { id: number; site_id: number; url: string } | undefined;
  if (!page) return fail(404, "Not found.");
  const { siteId, session } = await siteOf(event, "edit", page.site_id);
  if (db.prepare("select 1 from pages where id = ? and set_aside_at is not null").get(page.id)) return fail(400, "This page is set aside, so scans leave it alone. Put it back among the site's pages first.");
  mayAsk(event);
  const result = await attempt(() => lib.requestScan(db, siteId, { type: "urls", trigger: "user", by: session.user.email, urls: [page.url] }));
  if (result.news) await record(event, "scan.requested", `site:${siteId}`, { type: "urls", pages: 1, page: page.id });
  return { ok: true, request: result.request.id, merged: result.merged, waitingFor: result.waitingFor };
});
