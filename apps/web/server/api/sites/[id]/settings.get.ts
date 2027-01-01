import { core } from "../../../utils/core";
import { siteOf } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const { site, siteId, canEdit, isAdmin, isSuper } = await siteOf(event);
  const { db, lib, accounts, auth } = await core();
  const scope = lib.storedRecord(site.scope);
  const texts = (text: string | null) => lib.storedTexts(lib.stored(text));
  return {
    canEdit,
    isAdmin,
    isSuper,
    // Whether a webhook is kept, and for which project; never the webhook, which is a secret.
    rebuildProject: isSuper ? auth.rebuildProject(accounts, siteId) : null,
    rebuildHooked: isSuper && auth.rebuildHook(accounts, siteId) !== null,
    // Whether the public summary may name its files.
    // When an admin supplied a picture in place of the scan's, and whether there is any picture.
    ownPictureAt: auth.ownPictureAt(accounts, siteId),
    fileNames: !auth.publicSettings(accounts).filesUnnamed.includes(siteId),
    // Whether a password is kept for a site that stands behind one; never the password.
    passworded: auth.sitePassword(accounts, siteId) !== null,
    // Until its first scan is asked for, the screen puts that first.
    neverScanned: !db.prepare("select 1 from scans where site_id = ? union all select 1 from scan_requests where site_id = ? limit 1").get(siteId, siteId),
    settings: {
      name: site.name,
      slug: site.slug ?? "",
      baseUrl: site.base_url,
      sitemapUrls: texts(site.sitemap_urls),
      include: lib.storedTexts(scope.include),
      exclude: lib.storedTexts(scope.exclude),
      pageCap: site.page_cap,
      depthCap: site.depth_cap,
      contentSelector: site.content_selector,
      pressFirst: site.press_first,
      crawlDelayMs: site.crawl_delay_ms,
      hashRouting: site.hash_routing === 1,
      staleDays: site.stale_days,
      alsoShow: texts(site.also_show),
      tags: lib.tagsOf(site.tags),
      robotsOverride: site.robots_override === 1,
      robotsReason: site.robots_reason ?? "",
      schedules: lib.storedRecord(site.schedules),
    },
    timeZone: process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
});
