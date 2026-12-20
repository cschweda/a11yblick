// The instance's health, asked once a minute by whichever page is open and
// shared by everything that shows it (the dot in the header, the footer).
export type StatusLevel = "ok" | "degraded" | "down" | "unknown";
export const STATUS_WORDS: Record<StatusLevel, string> = { ok: "Operational", degraded: "Degraded", down: "Outage", unknown: "Checking" };

export function useStatus() {
  const level = useState<StatusLevel>("status-level", () => "unknown");
  const started = useState<boolean>("status-started", () => false);
  async function check() {
    try {
      level.value = (await $fetch<{ level: StatusLevel }>("/api/public/status")).level;
    } catch {
      // No answer at all: the web app or the way to it is down.
      level.value = "down";
    }
  }
  onMounted(() => {
    if (started.value) return;
    started.value = true;
    void check();
    setInterval(() => document.visibilityState === "visible" && void check(), 60_000);
  });
  return { level, check };
}
