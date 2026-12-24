import type { SpotCheck } from "@a11yblick/db";

/** Ask for one page to be checked now, and wait for the answer. `done` is called when it is there. */
export function usePageCheck(path: string, done: () => void) {
  const error = ref("");
  const check = ref<SpotCheck | null>(null);
  const busy = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function poll(id: number) {
    try {
      const { check: now } = await api<{ check: SpotCheck }>(`/api/checks/${id}`);
      check.value = now;
      if (now.state === "queued" || now.state === "running") timer = setTimeout(() => void poll(id), 1500);
      else {
        busy.value = false;
        await nextTick();
        done();
      }
    } catch (e) {
      error.value = (e as Error).message;
      busy.value = false;
    }
  }
  /** Open one that was asked for before. */
  async function open(id: number) {
    clearTimeout(timer);
    busy.value = true;
    error.value = "";
    await poll(id);
  }
  async function ask(url: string) {
    clearTimeout(timer);
    busy.value = true;
    error.value = "";
    check.value = null;
    try {
      const { id } = await api<{ id: number }>(path, { method: "POST", body: { url } });
      await poll(id);
    } catch (e) {
      error.value = (e as Error).message;
      busy.value = false;
    }
  }
  onBeforeUnmount(() => clearTimeout(timer));
  const progress = computed(() => (!busy.value ? "" : check.value?.state === "running" ? "Reading the page with both engines…" : "Waiting for the scanner…"));
  return { error, check, busy, ask, open, progress };
}
