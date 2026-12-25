import type { SiteSettings } from "@a11yblick/db";
import { core } from "../../../utils/core";
import { attempt, fail, list, num, record, siteOf, text } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const { siteId, isAdmin, site } = await siteOf(event, "edit");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { db, lib } = await core();
  const whole = (value: unknown): number | null | undefined => (value === null || value === "" ? null : value === undefined ? undefined : (num(value) ?? Number.NaN));
  const settings: SiteSettings = {};
  if (typeof body.name === "string") settings.name = text(body.name, 200);
  if (Array.isArray(body.sitemapUrls)) settings.sitemapUrls = list(body.sitemapUrls);
  if (Array.isArray(body.include)) settings.include = list(body.include);
  if (Array.isArray(body.exclude)) settings.exclude = list(body.exclude);
  if ("pageCap" in body) settings.pageCap = whole(body.pageCap);
  if ("depthCap" in body) settings.depthCap = whole(body.depthCap);
  if ("contentSelector" in body) settings.contentSelector = text(body.contentSelector, 400) || null;
  if ("pressFirst" in body) settings.pressFirst = text(body.pressFirst, 400) || null;
  if ("crawlDelayMs" in body) settings.crawlDelayMs = num(body.crawlDelayMs) ?? Number.NaN;
  if ("staleDays" in body) settings.staleDays = num(body.staleDays) ?? Number.NaN;
  if (Array.isArray(body.alsoShow)) settings.alsoShow = list(body.alsoShow) as NonNullable<SiteSettings["alsoShow"]>;
  if (typeof body.hashRouting === "boolean") settings.hashRouting = body.hashRouting;
  if (body.schedules && typeof body.schedules === "object") settings.schedules = body.schedules as SiteSettings["schedules"];
  if (typeof body.robotsOverride === "boolean") {
    // Setting robots.txt aside is for sites the organization owns; an admin does it, and says why.
    const was = site.robots_override === 1;
    const reason = text(body.robotsReason, 500);
    if ((body.robotsOverride !== was || (body.robotsOverride && reason !== (site.robots_reason ?? ""))) && !isAdmin) return fail(403, "Only an admin can set robots.txt aside.");
    settings.robotsOverride = body.robotsOverride ? { reason } : null;
  }
  const { changed } = await attempt(() => lib.updateSite(db, siteId, settings));
  if (changed.length) await record(event, "site.settings-changed", `site:${siteId}`, { changed });
  return { ok: true, changed };
});
