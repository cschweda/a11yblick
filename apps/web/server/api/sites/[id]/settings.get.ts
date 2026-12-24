import { siteOf } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const { site, canEdit, isAdmin } = await siteOf(event);
  const scope = JSON.parse(site.scope || "{}") as { include?: string[]; exclude?: string[] };
  return {
    canEdit,
    isAdmin,
    settings: {
      name: site.name,
      baseUrl: site.base_url,
      sitemapUrls: JSON.parse(site.sitemap_urls || "[]") as string[],
      include: scope.include ?? [],
      exclude: scope.exclude ?? [],
      pageCap: site.page_cap,
      depthCap: site.depth_cap,
      contentSelector: site.content_selector,
      crawlDelayMs: site.crawl_delay_ms,
      hashRouting: site.hash_routing === 1,
      staleDays: site.stale_days,
      alsoShow: JSON.parse(site.also_show || "[]") as string[],
      robotsOverride: site.robots_override === 1,
      robotsReason: site.robots_reason ?? "",
      schedules: JSON.parse(site.schedules || "{}") as Record<string, unknown>,
    },
    timeZone: process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
});
