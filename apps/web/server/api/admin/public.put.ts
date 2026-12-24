import { core } from "../../utils/core";
import { superOf, attempt, fail, record, text } from "../../utils/http";

// Turning the public summary on or off, who it names as the contact, and
// which sites are on it. An admin's decision, kept in the accounts database
// (the worker cannot reach it) and written to the audit log.
export default defineEventHandler(async (event) => {
  superOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { db, lib, accounts, auth } = await core();
  const input: Parameters<typeof auth.setPublicSettings>[1] = {};
  if (typeof body.enabled === "boolean") input.enabled = body.enabled;
  if (typeof body.allSites === "boolean") input.allSites = body.allSites;
  if (typeof body.contactName === "string") input.contactName = text(body.contactName, 120);
  if (typeof body.contactEmail === "string") input.contactEmail = text(body.contactEmail, 200);
  if (typeof body.owner === "string") input.owner = text(body.owner, 120);
  if (Array.isArray(body.sites)) {
    const real = new Set(lib.liveSiteIds(db));
    input.siteIds = body.sites.filter((id): id is number => Number.isInteger(id) && real.has(id as number));
  }
  if (Array.isArray(body.proofPages)) {
    const find = db.prepare("select p.site_id as siteId, p.url from pages p join sites s on s.id = p.site_id and s.deleting_at is null where p.url in (?, ?) and p.latest_scanned_result_id is not null order by p.url = ? desc limit 1");
    input.proofPages = [...new Set(body.proofPages.map((url) => text(url, 2000)).filter(Boolean))].map((url) => {
      const other = url.endsWith("/") ? url.slice(0, -1) : `${url}/`;
      const page = find.get(url, other, url) as { siteId: number; url: string } | undefined;
      return page ? { ...page } : fail(400, `No scan here has read this page: ${url}`);
    });
  }
  const changed = await attempt(() => auth.setPublicSettings(accounts, input));
  if (changed.length) await record(event, "public-summary.changed", null, { changed, enabled: auth.publicSettings(accounts).enabled });
  return { ok: true, changed };
});
