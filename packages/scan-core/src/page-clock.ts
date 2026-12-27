/**
 * The time one page has (`scanning.limits.pageMs`). Work with a limit of its
 * own, reading images (design §5.12), is done `apart`: its time is not taken
 * from the page's, but for what it takes beyond its limit. A page that
 * answers nothing is therefore still given up.
 */
export function pageClock(ms: number | undefined, over: () => void): { apart<T>(limitMs: number, work: () => Promise<T>): Promise<T>; stop(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let left = ms ?? 0;
  let from = 0;
  const start = (time: number) => {
    if (ms === undefined) return;
    clearTimeout(timer);
    from = performance.now();
    timer = setTimeout(over, Math.max(0, time));
  };
  let stopped = false;
  start(left);
  return {
    async apart(limitMs, work) {
      left -= performance.now() - from;
      start(left + limitMs);
      const began = performance.now();
      try {
        return await work();
      } finally {
        left -= Math.max(0, performance.now() - began - limitMs);
        if (!stopped) start(left);
      }
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
