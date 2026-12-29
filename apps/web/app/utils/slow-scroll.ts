/** How long the way back to the top takes: slow enough to follow, however long the page is. */
export const SCROLL_MS = 1200;

/** How far along it is, from 0 to 1: it starts and ends gently. */
export const eased = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Scrolls slowly to the top. At once for a person who asked their device for
 * less motion; and it lets go when the person scrolls or presses a key.
 */
export function scrollToTop(done: () => void): void {
  const from = window.scrollY;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || from <= 0) {
    window.scrollTo({ top: 0, behavior: "instant" });
    return done();
  }
  const stop = new AbortController();
  for (const event of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(event, () => stop.abort(), { passive: true, signal: stop.signal });
  const began = performance.now();
  const step = (now: number) => {
    if (stop.signal.aborted) return;
    const t = (now - began) / SCROLL_MS;
    window.scrollTo({ top: from * (1 - eased(t)), behavior: "instant" });
    if (t < 1) return void requestAnimationFrame(step);
    stop.abort();
    done();
  };
  requestAnimationFrame(step);
}
