import type { SiteSettings } from "@a11yblick/db";
import { core } from "../../../utils/core";
import { adminOf, attempt, fail, list, num, record, siteOf, text } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  // Which pages are scanned, and when, can move a score: an admin's (design §10.2).
  adminOf(event);
  const { siteId, site } = await siteOf(event, "edit");
  const given: unknown = await readBody(event);
  const body = (given && typeof given === "object" ? given : {}) as Record<string, unknown>;
  const { db, lib, accounts, auth } = await core();
  const whole = (value: unknown): number | null | undefined => (value === null || value === "" ? null : value === undefined ? undefined : (num(value) ?? Number.NaN));
  const settings: SiteSettings = {};
  if (typeof body.name === "string") settings.name = text(body.name, 200);
  if (typeof body.slug === "string" && body.slug !== (site.slug ?? "")) settings.slug = text(body.slug, 100);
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
  if (Array.isArray(body.tags)) settings.tags = list(body.tags);
  if (typeof body.hashRouting === "boolean") settings.hashRouting = body.hashRouting;
  if (body.schedules && typeof body.schedules === "object") settings.schedules = body.schedules as SiteSettings["schedules"];
  if (typeof body.robotsOverride === "boolean") {
    // Setting robots.txt aside is for sites the organization owns; whoever does it says why.
    const reason = text(body.robotsReason, 500);
    settings.robotsOverride = body.robotsOverride ? { reason } : null;
  }
  const { changed } = await attempt(() => lib.updateSite(db, siteId, settings));
  // What the public summary may say about its files is kept where the worker cannot write (design §10.5).
  if (typeof body.fileNames === "boolean") {
    const { filesUnnamed } = auth.publicSettings(accounts);
    if (filesUnnamed.includes(siteId) === body.fileNames) {
      auth.setPublicSettings(accounts, { filesUnnamed: body.fileNames ? filesUnnamed.filter((id) => id !== siteId) : [...filesUnnamed, siteId] });
      changed.push(body.fileNames ? "file names public" : "file names not public");
    }
  }
  if (changed.length) await record(event, "site.settings-changed", `site:${siteId}`, { changed });
  return { ok: true, changed };
});
