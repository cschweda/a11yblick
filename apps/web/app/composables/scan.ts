export interface Scanning {
  state: "running" | "waiting";
  scanId: number | null;
  /** a few pages being scanned again, perhaps beside a long scan of the site */
  rescan: { scanId: number | null; running: string[]; waiting: string[] } | null;
}

/** Did a scan end between these two looks: the site's, or a rescan beside it? */
export function scanEnded(before: Scanning | null | undefined, now: Scanning | null | undefined): boolean {
  if (!before) return false;
  if (!now) return true;
  return before.rescan !== null && (now.rescan === null || (before.rescan.scanId !== null && before.rescan.scanId !== now.rescan.scanId));
}

/**
 * While a scan of the site is waiting or under way, look again every few
 * seconds, so the page shows the new result when the scan ends without a
 * reload. `ended` runs each time one has ended.
 */
export function useScanWatch(scanning: () => Scanning | null | undefined, refresh: () => Promise<unknown>, ended?: () => void) {
  let timer: ReturnType<typeof setInterval> | undefined;
  onMounted(() => {
    timer = setInterval(() => {
      const before = scanning();
      if (!before || document.visibilityState !== "visible") return;
      refresh()
        .then(() => {
          if (scanEnded(before, scanning())) ended?.();
        })
        .catch(() => {});
    }, 5000);
  });
  onBeforeUnmount(() => clearInterval(timer));
}
