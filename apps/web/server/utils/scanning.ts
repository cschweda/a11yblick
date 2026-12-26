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
}

/**
 * How far the site's scans have come, as counts over all of them: when one is
 * different, something has happened since. They hold whatever the clock says,
 * and pruning leaves them alone: it empties old scans and deletes none.
 */
export interface Progress {
  /** scans of either kind that ended, however they ended */
  ended: number;
  /** those of them that completed, and so brought a new result */
  completed: number;
  /** pages read and stored */
  pagesRead: number;
}

/**
 * A scan waiting or under way for this site: a page that shows it looks again
 * until it ends. Ask this before reading what the page shows. A scan that
 * ends in between is then noticed at the next look, and not missed.
 */
export function standingOf(db: Core["db"], lib: Core["lib"], siteId: number): { scanning: Scanning | null; progress: Progress } {
  const progress = db
    .prepare("select coalesce(sum(state in ('completed', 'failed', 'cancelled')), 0) as ended, coalesce(sum(state = 'completed'), 0) as completed, coalesce(sum(pages_done), 0) as pagesRead from scans where site_id = ?")
    .get(siteId) as unknown as Progress;
  return { scanning: scanningOf(db, lib, siteId), progress: { ...progress } };
}

function scanningOf(db: Core["db"], lib: Core["lib"], siteId: number): Scanning | null {
  const list = (urls: string) => lib.storedTexts(lib.stored(urls)).slice(0, config.crawl.issuePagesListed);
  const reading = lib.activeRescan(db, siteId);
  const next = lib.queuedRescan(db, siteId);
  const rescan = reading || next ? { scanId: reading?.id ?? null, running: reading ? list(reading.urls) : [], waiting: next ? list(next.urls) : [] } : null;
  const active = lib.activeScan(db, siteId);
  if (!active && !lib.queuedRequest(db, siteId)) return null;
  return { state: active ? "running" : "waiting", scanId: active?.id ?? null, rescan };
}
