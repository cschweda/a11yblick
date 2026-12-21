export interface Scanning {
  state: "running" | "waiting";
  scanId: number | null;
}

/**
 * While a scan of the site is waiting or under way, look again every few
 * seconds, so the page shows the new result when the scan ends without a
 * reload. `ended` runs once, when a scan that was there is there no longer.
 */
export function useScanWatch(scanning: () => Scanning | null | undefined, refresh: () => Promise<unknown>, ended?: () => void) {
  let timer: ReturnType<typeof setInterval> | undefined;
  onMounted(() => {
    timer = setInterval(() => {
      if (!scanning() || document.visibilityState !== "visible") return;
      refresh()
        .then(() => {
          if (!scanning()) ended?.();
        })
        .catch(() => {});
    }, 5000);
  });
  onBeforeUnmount(() => clearInterval(timer));
}
