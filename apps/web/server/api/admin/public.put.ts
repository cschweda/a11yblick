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
    const find = db.prepare("select p.site_id as siteId, p.url, p.latest_status as status from pages p join sites s on s.id = p.site_id and s.deleting_at is null where p.url in (?, ?) and p.latest_scanned_result_id is not null order by p.url = ? desc, p.site_id");
    const nameOf = new Map(lib.publicSites(db, []).map((s) => [s.id, s.name]));
    input.proofPages = [...new Set(body.proofPages.map((url) => text(url, 2000)).filter(Boolean))].map((url) => {
      // "7:https://…" says which site's page is meant.
      const [, named, address] = /^(?:(\d{1,9})\s*:\s*)?(.*)$/.exec(url)!;
      const other = address!.endsWith("/") ? address!.slice(0, -1) : `${address}/`;
      const all = (find.all(address!, other, address!) as { siteId: number; url: string; status: string }[])
        // A site that no longer scans the page, such as one whose settings leave it out, still has an old copy. That one is not meant.
        .filter((p) => !lib.PAGE_GONE.has(p.status as never) && (named === undefined || p.siteId === Number(named)));
      const pages = all.filter((p) => p.url === all[0]?.url);
      if (!pages.length) return fail(400, `No site here scans this page: ${url}`);
      // The page's site is named in public: never one that was not chosen.
      if (pages.length > 1) return fail(400, `This page is in more than one site: ${address}. Say which, by starting the line with ${pages.map((p) => `“${p.siteId}:” for ${nameOf.get(p.siteId)}`).join(" or ")}. For example: ${pages[0]!.siteId}:${address}`);
      return { siteId: pages[0]!.siteId, url: pages[0]!.url };
    });
  }
  const changed = await attempt(() => auth.setPublicSettings(accounts, input));
  if (input.proofPages) lib.markProofPages(db, input.proofPages);
  if (changed.length) await record(event, "public-summary.changed", null, { changed, enabled: auth.publicSettings(accounts).enabled });
  return { ok: true, changed };
});
