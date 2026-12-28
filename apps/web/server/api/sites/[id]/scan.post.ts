import { mayAsk } from "../../../utils/decisions";
import { core } from "../../../utils/core";
import { attempt, fail, list, oneOf, record, siteOf } from "../../../utils/http";

// Request a scan. The queue rules decide what happens to it (design §6.3):
// it starts, or it waits its turn and merges with what is already waiting.
export default defineEventHandler(async (event) => {
  const { siteId, session, site, isAdmin } = await siteOf(event, "edit");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const type = oneOf(body.type, ["full", "incremental", "urls"] as const);
  if (!type) return fail(400, "Choose a full scan, an incremental scan, or a list of pages.");
  // Every page of a site is hours of work for the scanner and the site: an admin starts that (design §10.2).
  if (type === "full" && !isAdmin) return fail(403, "Only an admin can start a full scan.");
  mayAsk(event);
  const { db, lib } = await core();
  if (type === "incremental" && !isAdmin && !db.prepare("select 1 from scans where site_id = ? and type = 'full' and state = 'completed'").get(siteId)) return fail(403, "The whole site has not been scanned yet, so this scan would read every page. Only an admin can start it.");
  const urls = type === "urls" ? list(body.urls, 500).map((u) => u.trim()).filter(Boolean) : [];
  if (type === "urls") {
    if (urls.length === 0) return fail(400, "List at least one page address.");
    const outside = urls.find((url) => {
      try {
        const address = new URL(url, site.base_url);
        return !["http:", "https:"].includes(address.protocol) || address.host !== new URL(site.base_url).host;
      } catch {
        return true;
      }
    });
    if (outside) return fail(400, `Not a page of this site: ${outside}`);
  }
  const result = await attempt(() => lib.requestScan(db, siteId, { type, trigger: "user", by: session.user.email, ...(type === "urls" ? { urls: urls.map((u) => new URL(u, site.base_url).href) } : {}) }));
  if (result.news) await record(event, "scan.requested", `site:${siteId}`, { type, pages: urls.length || undefined });
  return { ok: true, request: result.request.id, merged: result.request.merged };
});
