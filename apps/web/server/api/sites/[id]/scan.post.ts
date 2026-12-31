import { mayAsk } from "../../../utils/decisions";
import { core } from "../../../utils/core";
import { attempt, fail, list, oneOf, record, siteOf } from "../../../utils/http";

// Request a scan. The queue rules decide what happens to it (design §6.3):
// it starts, or it waits its turn and merges with what is already waiting.
export default defineEventHandler(async (event) => {
  const { siteId, session, site } = await siteOf(event, "edit");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const type = oneOf(body.type, ["full", "incremental", "urls"] as const);
  if (!type) return fail(400, "Choose a full scan, an incremental scan, or a list of pages.");
  // Any scan is an editor's to start on the sites they are given, a full one too; never an auditor's (design §10.2).
  mayAsk(event);
  const { db, lib } = await core();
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
