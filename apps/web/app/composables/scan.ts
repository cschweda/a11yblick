import type { Ref } from "vue";
import { openScreen } from "../../../../a11yblick.config.ts";

export interface Scanning {
  state: "running" | "waiting";
  scanId: number | null;
  /** a few pages being scanned again, perhaps beside a long scan of the site */
  rescan: { scanId: number | null; running: string[]; waiting: string[] } | null;
}

/** How far the site's scans have come, as counts: another number means that something has happened since. */
export interface Progress {
  /** scans of the site, or of a few of its pages, that ended, however they ended */
  ended: number;
  /** those that completed: each brought a new result */
  completed: number;
  /** pages stored; left out where the data does not follow a scan page by page */
  pagesRead?: number;
}

export interface Standing {
  scanning: Scanning | null;
  progress: Progress;
}

/**
 * While a scan of the site is waiting or under way, ask every few seconds how
 * it stands, and nothing else: a screen's own data can be a megabyte. That
 * data is read again when a scan has ended, so the page shows the new result
 * without a reload, and now and then while pages are being stored: not more
 * often than `openScreen` in a11yblick.config.ts allows. If a reading fails,
 * what is there stays, and it is tried again.
 *
 * `scanning` is how the scan stands and `scans` how many have completed, for
 * the page to show. `asked` is for the moment after a scan was asked for: it
 * looks at once. `done` runs when the page shows the result of a scan that
 * completed.
 */
export function useScanning<T extends { site: { id: number } } & Standing>(data: Ref<T>, reread: () => Promise<boolean>, done?: () => void) {
  // The newest look, and the data that was on the page then: newer data brings a newer word of its own.
  const seen = shallowRef<{ on: T; scanning: Scanning | null } | null>(null);
  const scanning = computed(() => (seen.value && seen.value.on === data.value ? seen.value.scanning : data.value.scanning));
  const scans = computed(() => data.value.progress.completed);
  let due = false;
  let sent = 0;
  let newest = 0;
  let reading = false;
  // Before this moment, pages stored are no reason to read again. By a clock that is never set back.
  let rest = performance.now() + openScreen.rereadSeconds * 1000;
  async function read() {
    const began = performance.now();
    const before = data.value.progress.completed;
    reading = true;
    try {
      if ((await reread()) && data.value.progress.completed !== before) done?.();
    } finally {
      reading = false;
      const now = performance.now();
      rest = now + Math.max(openScreen.rereadSeconds * 1000, (now - began) * openScreen.rereadRest);
    }
  }
  async function look() {
    const mine = ++sent;
    const on = data.value;
    const now = await api<Standing>(`/api/sites/${on.site.id}/scanning`);
    // On a slow line an older answer can come last, or after newer data.
    if (mine < newest || data.value !== on) return;
    newest = mine;
    const ended = now.progress.ended !== on.progress.ended;
    due = ended; // Until it has been read, look again, also when nothing waits or runs.
    // Until the new result is here the page goes on saying that the scan is under way.
    // The same answer as before is not passed on: a long list would be drawn again for nothing.
    if (!ended && JSON.stringify(now.scanning) !== JSON.stringify(scanning.value)) seen.value = { on, scanning: now.scanning };
    const stored = on.progress.pagesRead !== undefined && now.progress.pagesRead !== on.progress.pagesRead && performance.now() >= rest;
    if (!reading && (ended || stored)) {
      await read();
      due = false;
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
    }, openScreen.lookSeconds * 1000);
  });
  onBeforeUnmount(() => clearInterval(timer));
  return { scanning, scans, asked };
}

/**
 * What became of asking for one page to be scanned again. `there`: is the page
 * in a rescan waiting or running? `scans`: how many of the site's scans have
 * completed. It is "scanned" only when one has completed since. Otherwise
 * nothing came of it: the request was withdrawn, or the scan did not complete.
 */
export function useAsked(there: () => boolean, scans: () => number) {
  const state = ref<"asked" | "scanned" | null>(null);
  let then = 0;
  watch([there, scans], ([now]) => {
    if (state.value === "asked" && !now) state.value = scans() === then ? null : "scanned";
  });
  const ask = () => {
    then = scans();
    state.value = "asked";
  };
  return { state, ask };
}
