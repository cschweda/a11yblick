import type { SiteStatus, WaitingScan } from "@a11yblick/db";

// Live scan status (design §6.4), over one server-sent-event connection for
// the whole app. Screens read `statuses`; a polite live region in the layout
// reads `announcement`, which changes at most twice a minute, and when a
// scan starts or ends.

const statuses = ref<Record<number, SiteStatus>>({});
/** what waits to be scanned, the next one first; null until the stream has said */
const order = ref<WaitingScan[] | null>(null);
const announcement = ref("");
let source: EventSource | null = null;
let lastSaid = 0;
const lastState = new Map<number, string>();

export function useLive() {
  const start = (names: () => Record<number, string>) => {
    if (!import.meta.client || source) return;
    source = new EventSource("/api/status/stream");
    source.addEventListener("status", (event) => {
      const status = JSON.parse((event as MessageEvent<string>).data) as SiteStatus;
      statuses.value = { ...statuses.value, [status.siteId]: status };
      const name = names()[status.siteId] ?? "A site";
      const state = status.current?.state ?? (status.rebuild?.waiting ? "rebuild-waiting" : status.rebuild ? "rebuilding" : status.queued ? "queued" : "idle");
      const before = lastState.get(status.siteId);
      lastState.set(status.siteId, state);
      const now = Date.now();
      if (before !== undefined && before !== state) {
        announcement.value = state === "idle" ? before === "rebuild-waiting" ? `${name}: the rebuild no longer waits.` : before === "rebuilding" ? `${name}: the rebuild has ended.` : `${name}: the scan has ended.` : state === "rebuild-waiting" ? `${name}: a rebuild is waiting to start.` : state === "rebuilding" ? `${name}: rebuilding on Netlify.` : `${name}: scan ${scanStateWord(state)}.`;
        lastSaid = now;
      } else if (status.current && now - lastSaid > 30_000) {
        announcement.value = `${name}: ${fmtInt(status.current.pagesDone)} of ${fmtInt(status.current.pagesFound)} pages scanned.`;
        lastSaid = now;
      }
    });
    // The server closes the stream when the session ends, and then refuses a new one. What is on the screen is
    // for people who are signed in, so an open tab does not go on showing it (security audit of December 29, 2026).
    source.addEventListener("error", () => {
      if (source?.readyState !== EventSource.CLOSED) return; // it tries again by itself
      void $fetch("/api/auth/me").catch((error: { statusCode?: number }) => {
        if (error.statusCode === 401) window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      });
    });
    source.addEventListener("order", (event) => (order.value = JSON.parse((event as MessageEvent<string>).data) as WaitingScan[]));
    source.addEventListener("gone", (event) => {
      const { siteId } = JSON.parse((event as MessageEvent<string>).data) as { siteId: number };
      const rest = { ...statuses.value };
      delete rest[siteId];
      statuses.value = rest;
    });
  };
  return { statuses, order, announcement, start };
}
