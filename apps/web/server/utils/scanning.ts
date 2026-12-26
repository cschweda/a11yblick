import config from "../../../../a11yblick.config.ts";
import type { core } from "./core";

type Core = Awaited<ReturnType<typeof core>>;

/** The rescan of a few pages, running or waiting: it can be under way beside a long scan of the site (design §6.3). */
export interface Rescan {
  /** null while it waits */
  scanId: number | null;
  /** addresses being read, and addresses waiting for the next rescan; at most `issuePagesListed` of each */
  running: string[];
  waiting: string[];
}

export interface Scanning {
  state: "running" | "waiting";
  scanId: number | null;
  rescan: Rescan | null;
  /** the scan of this site that ended last, of either kind and however it ended: when this changes, one has ended */
  lastEnded: number | null;
}

/**
 * A scan waiting or under way for this site: a page that shows it looks again
 * until it ends. Ask this before reading what the page shows. A scan that
 * ends in between is then noticed at the next look, and not missed.
 */
export function scanningOf(db: Core["db"], lib: Core["lib"], siteId: number): Scanning | null {
  const list = (urls: string) => lib.storedTexts(lib.stored(urls)).slice(0, config.crawl.issuePagesListed);
  const reading = lib.activeRescan(db, siteId);
  const next = lib.queuedRescan(db, siteId);
  const rescan = reading || next ? { scanId: reading?.id ?? null, running: reading ? list(reading.urls) : [], waiting: next ? list(next.urls) : [] } : null;
  const active = lib.activeScan(db, siteId);
  if (!active && !lib.queuedRequest(db, siteId)) return null;
  const last = db.prepare("select id from scans where site_id = ? and finished_at is not null order by finished_at desc, id desc limit 1").get(siteId) as { id: number } | undefined;
  return { state: active ? "running" : "waiting", scanId: active?.id ?? null, rescan, lastEnded: last?.id ?? null };
}
