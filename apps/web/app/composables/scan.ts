import type { Ref } from "vue";

export interface Scanning {
  state: "running" | "waiting";
  scanId: number | null;
  /** a few pages being scanned again, perhaps beside a long scan of the site */
  rescan: { scanId: number | null; running: string[]; waiting: string[] } | null;
  /** the scan of this site that ended last, of either kind: another one here means that one has ended since */
  lastEnded: number | null;
}

/** Did a scan end between these two looks: the site's, or a rescan beside it? */
export function scanEnded(before: Scanning | null | undefined, now: Scanning | null | undefined): boolean {
  if (!before) return false;
  return !now || now.lastEnded !== before.lastEnded;
}

/**
 * While a scan of the site is waiting or under way, ask every few seconds how
 * it stands, and nothing else: a screen's own data can be a megabyte. When a
 * scan has ended the data is read again, so the page shows the new result
 * without a reload, and then `ended` runs. If that reading fails, what is
 * there stays, and it is tried again a few seconds later.
 *
 * `scanning` is how the scan stands, for the page to show. `asked` is for the
 * moment after a scan was asked for: it looks at once.
 */
export function useScanning<T extends { site: { id: number }; scanning: Scanning | null }>(data: Ref<T>, reread: () => Promise<boolean>, ended?: () => void) {
  // The newest look, and the data that was on the page then: newer data brings a newer word of its own.
  const seen = shallowRef<{ on: T; scanning: Scanning | null } | null>(null);
  const scanning = computed(() => (seen.value && seen.value.on === data.value ? seen.value.scanning : data.value.scanning));
  let due = false;
  let sent = 0;
  let newest = 0;
  async function look() {
    const mine = ++sent;
    const on = data.value;
    const now = (await api<{ scanning: Scanning | null }>(`/api/sites/${on.site.id}/scanning`)).scanning;
    // On a slow line an older answer can come last, or after newer data.
    if (mine < newest || data.value !== on) return;
    newest = mine;
    // One was asked for, was never seen, and is there no longer: it is over.
    const missed = due && !scanning.value && !now;
    if (!scanEnded(scanning.value, now) && !missed) {
      due = false;
      // The same answer as before is not passed on: a long list would be drawn again for nothing.
      if (JSON.stringify(now) !== JSON.stringify(scanning.value)) seen.value = { on, scanning: now };
    } else if (await reread()) {
      due = false;
      ended?.();
    }
  }
  const asked = () => {
    due = true;
    return look().catch(() => {});
  };
  let timer: ReturnType<typeof setInterval> | undefined;
  onMounted(() => {
    timer = setInterval(() => {
      if ((scanning.value || due) && document.visibilityState === "visible") look().catch(() => {});
    }, 5000);
  });
  onBeforeUnmount(() => clearInterval(timer));
  return { scanning, asked };
}
