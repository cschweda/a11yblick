import { mayAsk } from "../../../utils/decisions";
import { core } from "../../../utils/core";
import { attempt, fail, record, siteOfRow } from "../../../utils/http";

// Scan again every page this issue is still open on, for the record: one
// scan of those addresses through the queue (design §6.2, §6.3), so that an
// element that has been fixed is marked fixed, and the site's score moves
// with it and goes into its history. Asked for while another request waits,
// the two lists become one scan.
export default defineEventHandler(async (event) => {
  const { id, siteId, session } = await siteOfRow(event, "issues", "edit");
  const { db, lib } = await core();
  const pages = lib.issueRescanPages(db, id);
  if (!pages) return fail(404, "Not found.");
  if (pages.urls.length === 0) return fail(400, "This issue is not open on any page a scan can read, so there is nothing to scan again.");
  mayAsk(event);
  const result = await attempt(() => lib.requestScan(db, siteId, { type: "urls", trigger: "user", by: session.user.email, urls: pages.urls }));
  if (result.news) await record(event, "scan.requested", `site:${siteId}`, { type: "urls", pages: pages.urls.length, issue: id });
  return { ok: true, request: result.request.id, merged: result.merged, waitingFor: result.waitingFor, pages: pages.urls.length };
});
