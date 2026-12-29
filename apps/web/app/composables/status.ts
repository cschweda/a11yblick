// The instance's health and version, asked once a minute by whichever page is
// open and shared by everything that shows them (the header, the bar at the
// foot). From /health, which answers everyone: the public status does not
// exist for a visitor while the public pages are off.
export function useStatus() {
  const level = useState<StatusLevel>("status-level", () => "unknown");
  const running = useState<string>("status-version", () => "");
  const started = useState<boolean>("status-started", () => false);
  async function check() {
    try {
      const now = await $fetch<{ status: StatusLevel; version: string }>("/health", { ignoreResponseError: true });
      level.value = now?.status in STATUS_WORDS ? now.status : "down";
      if (now?.version) running.value = now.version;
    } catch {
      // No answer at all: the web app or the way to it is down.
      level.value = "down";
    }
  }
  onMounted(() => {
    if (started.value) return;
    started.value = true;
    void check();
    const again = () => document.visibilityState === "visible" && void check();
    setInterval(again, BAR_EVERY_MS);
    // A window looked at again is brought up to date at once.
    document.addEventListener("visibilitychange", again);
  });
  return { level, running, check };
}
