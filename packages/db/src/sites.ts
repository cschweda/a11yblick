import config from "../../../a11yblick.config.ts";
import { normalizeUrl } from "@a11yblick/scan-core/light";
import { transaction } from "./open.ts";
import type { Db } from "./open.ts";
import { ACTIVE_STATES } from "./queue.ts";
import { setSchedules, validSchedule } from "./schedule.ts";
import type { Schedules } from "./schedule.ts";
import { slugFor } from "./site-names.ts";
import { stored, storedTexts } from "./stored.ts";
import { upsertSite } from "./store.ts";
import type { SiteRow } from "./store.ts";

// Adding, changing and deleting sites, from the app (design §11.2). An admin
// does all three with no outside party involved.

const iso = () => new Date().toISOString();

export function getSite(db: Db, siteId: number): SiteRow | null {
  return (db.prepare("select * from sites where id = ? and deleting_at is null").get(siteId) as SiteRow | undefined) ?? null;
}

export function siteIds(db: Db): number[] {
  return (db.prepare("select id from sites").all() as { id: number }[]).map((r) => r.id);
}

/** Sites that exist and are not being deleted: the only ones access can be given to. */
export function liveSiteIds(db: Db): number[] {
  return (db.prepare("select id from sites where deleting_at is null").all() as { id: number }[]).map((r) => r.id);
}

function cleanBase(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    throw new Error("The address is not a URL. It should look like https://www.example.gov/");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("The address must start with https:// or http://");
  if (parsed.username || parsed.password) throw new Error("The address must not contain a user name or password.");
  parsed.hash = "";
  parsed.search = "";
  // A file's name is dropped ("/library/index.html" is the site "/library/");
  // anything else is a folder typed without its slash, and part of the site.
  if (!parsed.pathname.endsWith("/")) parsed.pathname = /\.(?:html?|php|aspx?|jsp|cfm)$/i.test(parsed.pathname) ? parsed.pathname.replace(/[^/]*$/, "") : `${parsed.pathname}/`;
  return parsed.href;
}

/** A new site: a name and a base address. Everything else has a default and is changed in its settings. */
export function createSite(db: Db, input: { name: string; baseUrl: string }): SiteRow {
  const name = input.name.trim();
  if (!name) throw new Error("The site needs a name.");
  if (name.length > 120) throw new Error("The name is too long (120 characters at most).");
  const baseUrl = cleanBase(input.baseUrl);
  const existing = db.prepare("select id, deleting_at from sites where base_url = ?").get(baseUrl) as { id: number; deleting_at: string | null } | undefined;
  if (existing) throw new Error(existing.deleting_at ? "A site with this address is still being deleted. Try again in a minute." : "There is already a site with this address.");
  return upsertSite(db, { name, baseUrl });
}

export interface SiteSettings {
  name?: string;
  /** the short name in the address of its screens */
  slug?: string;
  sitemapUrls?: string[];
  include?: string[];
  exclude?: string[];
  pageCap?: number | null;
  depthCap?: number | null;
  contentSelector?: string | null;
  /** the name of the button to press first in a box in front of a page (design §5.15) */
  pressFirst?: string | null;
  crawlDelayMs?: number;
  hashRouting?: boolean;
  staleDays?: number;
  robotsOverride?: { reason: string } | null;
  schedules?: Schedules;
  /** results outside WCAG 2.1 A and AA to show; they are recorded either way and never scored */
  alsoShow?: Beyond[];
  /** what kind of thing the site is, from `instance.siteTags` in the config file; no score or scan depends on it */
  tags?: string[];
}

/** What lies outside WCAG 2.1 A and AA: AAA criteria, and the rest (WCAG 2.2, best practices). */
export type Beyond = "aaa" | "other";
export const BEYOND: readonly Beyond[] = ["aaa", "other"];

const TAGS: string[] = config.instance.siteTags.map((tag) => tag.id);
/** A site's tags, in the order of the config file; one that is no longer there is left out. */
export const tagsOf = (tags: string): string[] => {
  const kept = storedTexts(stored(tags));
  return TAGS.filter((tag) => kept.includes(tag));
};

const lines = (values: string[] | undefined, what: string, max = 50): string[] | undefined => {
  if (values === undefined) return undefined;
  const out = [...new Set(values.map((v) => v.trim()).filter(Boolean))];
  if (out.length > max) throw new Error(`Too many ${what} (${max} at most).`);
  if (out.some((v) => v.length > 500)) throw new Error(`One of the ${what} is too long.`);
  return out;
};

const whole = (value: number | null | undefined, what: string, min: number, max: number): number | null | undefined => {
  if (value === undefined || value === null) return value;
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${what} must be a whole number from ${min} to ${max}.`);
  return value;
};

/** Save a site's settings. Each is checked; what is not given is left as it was. Returns what changed, for the audit log. */
export function updateSite(db: Db, siteId: number, settings: SiteSettings): { site: SiteRow; changed: string[] } {
  return transaction(db, () => {
    const before = getSite(db, siteId);
    if (!before) throw new Error("No such site.");
    const sitemaps = lines(settings.sitemapUrls, "sitemaps", 20)?.map((url) => {
      const normal = normalizeUrl(url, { base: before.base_url });
      if (!normal || !/^https?:/.test(normal)) throw new Error(`Not a sitemap address: ${url}`);
      return normal;
    });
    const include = lines(settings.include, "include patterns");
    const exclude = lines(settings.exclude, "exclude patterns");
    const pageCap = whole(settings.pageCap, "The page cap", 1, 100_000);
    const depthCap = whole(settings.depthCap, "The depth cap", 0, 50);
    const delay = whole(settings.crawlDelayMs, "The delay between pages", 0, 60_000);
    const stale = whole(settings.staleDays, "The stale limit", 1, 365);
    if (settings.contentSelector && settings.contentSelector.length > 300) throw new Error("The content-area selector is too long.");
    const press = settings.pressFirst === undefined ? undefined : settings.pressFirst?.replace(/\s+/g, " ").trim() || null;
    if (press && press.length > 200) throw new Error("The button's name is too long (200 characters at most).");
    if (settings.schedules) for (const [kind, schedule] of Object.entries(settings.schedules)) if (schedule && !validSchedule(schedule)) throw new Error(`The ${kind} schedule is not valid.`);

    if (settings.alsoShow?.some((kind) => !BEYOND.includes(kind))) throw new Error("There is no such kind of result to show.");
    if (settings.tags?.some((tag) => !TAGS.includes(tag))) throw new Error("There is no such tag.");

    if (settings.name !== undefined) {
      const name = settings.name.trim();
      if (!name) throw new Error("The site needs a name.");
      if (name.length > 120) throw new Error("The name is too long (120 characters at most).");
      db.prepare("update sites set name = ? where id = ?").run(name, siteId);
    }
    if (settings.slug !== undefined) db.prepare("update sites set slug = ? where id = ?").run(slugFor(db, siteId, settings.slug), siteId);
    upsertSite(db, {
      name: before.name,
      baseUrl: before.base_url,
      ...(sitemaps ? { sitemapUrls: sitemaps } : {}),
      ...(include || exclude ? { scope: { include: include ?? (JSON.parse(before.scope) as { include?: string[] }).include ?? [], exclude: exclude ?? (JSON.parse(before.scope) as { exclude?: string[] }).exclude ?? [] } } : {}),
      ...(pageCap !== undefined ? { pageCap } : {}),
      ...(depthCap !== undefined ? { depthCap } : {}),
      ...(settings.contentSelector !== undefined ? { contentSelector: settings.contentSelector?.trim() || null } : {}),
      ...(press !== undefined ? { pressFirst: press } : {}),
      ...(delay !== undefined && delay !== null ? { crawlDelayMs: delay } : {}),
      ...(settings.hashRouting !== undefined ? { hashRouting: settings.hashRouting } : {}),
      ...(settings.robotsOverride !== undefined ? { robotsOverride: settings.robotsOverride } : {}),
    });
    if (stale !== undefined && stale !== null) db.prepare("update sites set stale_days = ? where id = ?").run(stale, siteId);
    if (settings.schedules) setSchedules(db, siteId, settings.schedules);
    if (settings.alsoShow) db.prepare("update sites set also_show = ? where id = ?").run(JSON.stringify(BEYOND.filter((kind) => settings.alsoShow!.includes(kind))), siteId);
    if (settings.tags) db.prepare("update sites set tags = ? where id = ?").run(JSON.stringify(TAGS.filter((tag) => settings.tags!.includes(tag))), siteId);
    const site = getSite(db, siteId)!;
    const changed = (Object.keys(site) as (keyof SiteRow)[]).filter((key) => key !== "created_at" && JSON.stringify(site[key]) !== JSON.stringify(before[key]) && (key as string) !== "scheduled_through");
    return { site, changed };
  });
}

/**
 * Delete a site, with its pages, results and history. It disappears from
 * the app at once; a scan of it that is running is asked to stop, and the
 * rows are removed as soon as none is (purgeDeletedSites).
 */
export function deleteSite(db: Db, siteId: number): { name: string; purged: boolean } {
  const site = getSite(db, siteId);
  if (!site) throw new Error("No such site.");
  transaction(db, () => {
    db.prepare("update sites set deleting_at = ? where id = ?").run(iso(), siteId);
    db.prepare("update scan_requests set state = 'cancelled', updated_at = ? where site_id = ? and state = 'queued'").run(iso(), siteId);
    db.prepare("delete from spot_checks where site_id = ? and state != 'running'").run(siteId);
    // Nothing is running a paused scan: it ends here. A scan in progress is told to stop.
    db.prepare("update scans set state = 'cancelled', cancel_requested = 1, finished_at = ?, current_url = null where site_id = ? and state in ('paused', 'queued')").run(iso(), siteId);
    db.prepare("update scans set cancel_requested = 1 where site_id = ? and state in ('discovering', 'scanning', 'finalizing', 'stalled')").run(siteId);
  });
  return { name: site.name, purged: purgeDeletedSites(db).includes(siteId) };
}

/**
 * Remove the sites marked for deletion that no scan is still working on.
 * Called by the worker on every pass, and by the web app. If no worker has
 * been heard from for a minute, nothing is working on anything: the scans
 * are ended here and the sites removed.
 */
export function purgeDeletedSites(db: Db, now: Date = new Date()): number[] {
  const marked = (db.prepare("select id from sites where deleting_at is not null").all() as { id: number }[]).map((r) => r.id);
  if (marked.length === 0) return [];
  const heartbeat = (db.prepare("select heartbeat_at from worker_state where id = 1").get() as { heartbeat_at: string } | undefined)?.heartbeat_at;
  const workerAlive = Boolean(heartbeat && now.getTime() - new Date(heartbeat).getTime() < 60_000);
  const active = ACTIVE_STATES.map((s) => `'${s}'`).join(", ");
  const purged: number[] = [];
  for (const id of marked) {
    // A scan, or a spot check, that a live worker is in the middle of.
    const running =
      (db.prepare(`select count(*) as n from scans where site_id = ? and state in (${active})`).get(id) as { n: number }).n + (db.prepare("select count(*) as n from spot_checks where site_id = ? and state = 'running'").get(id) as { n: number }).n;
    if (running > 0 && workerAlive) continue;
    transaction(db, () => {
      // Rows that point at scans go first; the rest follows the site.
      db.prepare("delete from occurrences where issue_id in (select id from issues where site_id = ?)").run(id);
      db.prepare("delete from review_items where site_id = ?").run(id);
      db.prepare("delete from issues where site_id = ?").run(id);
      db.prepare("delete from sites where id = ?").run(id);
    });
    purged.push(id);
  }
  return purged;
}
