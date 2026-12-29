// What runs now, over the sites a person may see: the bar at the top of the
// Sites screen. A paused scan holds no place and a stalled one does (design §6.3).
import type { SiteStatus, WaitingScan } from "@a11yblick/db";

interface Named { siteId: number; name: string }
export interface ScanNow extends Named { scanId: number; type: string; state: string; startedAt: string; pagesFound: number; pagesDone: number; /** null while the pages are still being looked for */ percent: number | null; secondsLeft: number | null }
export interface ScanWaiting extends Named { type: string }
export interface RebuildNow extends Named { startedAt: string; seen: boolean }
export interface Activity { scans: ScanNow[]; paused: Named[]; scansWaiting: ScanWaiting[]; rebuilds: RebuildNow[]; rebuildsWaiting: Named[] }

/** `order`: what waits, the next one first, as the scanner will take it. */
export function activityOf(sites: readonly { id: number; name: string; status: SiteStatus }[], order: readonly WaitingScan[] = []): Activity {
  const now: Activity = { scans: [], paused: [], scansWaiting: [], rebuilds: [], rebuildsWaiting: [] };
  for (const { id: siteId, name, status } of sites) {
    for (const scan of [status.current, status.beside]) {
      if (!scan) continue;
      const { scanId, type, state, startedAt, pagesFound, pagesDone, secondsLeft } = scan;
      if (state === "paused") now.paused.push({ siteId, name });
      else if (state === "queued") now.scansWaiting.push({ siteId, name, type });
      else now.scans.push({ siteId, name, scanId, type, state, startedAt, pagesFound, pagesDone, secondsLeft, percent: state === "discovering" || pagesFound === 0 ? null : Math.min(100, Math.round((pagesDone / pagesFound) * 100)) });
    }
    if (status.queued) now.scansWaiting.push({ siteId, name, type: status.queued.type });
    if (status.queuedPages) now.scansWaiting.push({ siteId, name, type: "urls" });
    if (status.rebuild?.waiting) now.rebuildsWaiting.push({ siteId, name });
    else if (status.rebuild) now.rebuilds.push({ siteId, name, startedAt: status.rebuild.startedAt, seen: status.rebuild.seen });
  }
  const earliest = (a: { startedAt: string }, b: { startedAt: string }) => Date.parse(a.startedAt) - Date.parse(b.startedAt);
  // One that is not in the order yet began to wait a moment ago: it goes last.
  const turn = (s: ScanWaiting) => { const at = order.findIndex((o) => o.siteId === s.siteId && o.type === s.type); return at < 0 ? order.length : at; };
  now.scansWaiting.sort((a, b) => turn(a) - turn(b));
  now.scans.sort(earliest);
  now.rebuilds.sort(earliest);
  return now;
}
