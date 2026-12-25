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

/** A scan waiting or under way for this site: a page that shows it looks again until it ends. */
export function scanningOf(db: Core["db"], lib: Core["lib"], siteId: number): { state: "running" | "waiting"; scanId: number | null; rescan: Rescan | null } | null {
  const list = (urls: string) => lib.storedTexts(lib.stored(urls)).slice(0, config.crawl.issuePagesListed);
  const reading = lib.activeRescan(db, siteId);
  const next = lib.queuedRescan(db, siteId);
  const rescan = reading || next ? { scanId: reading?.id ?? null, running: reading ? list(reading.urls) : [], waiting: next ? list(next.urls) : [] } : null;
  const active = lib.activeScan(db, siteId);
  if (active) return { state: "running", scanId: active.id, rescan };
  return lib.queuedRequest(db, siteId) ? { state: "waiting", scanId: null, rescan } : null;
}
