<script setup lang="ts">
// Whether the instance is working. Public when the public pages are on: the
// three parts, up or down. Signed in, the same page goes on to what each part
// last did, the queue, the last day's scans, the ledger and the disk.
useHead({ title: "Status · a11yblick" });
type Level = "ok" | "degraded" | "down";
interface Status { ok: boolean; level: Level; at: string; version: string; scanning: boolean; parts: { web: string; database: string; worker: string } }
interface Full {
  level: Level; at: string; admin: boolean; sites: number;
  queue: { running: number; queued: number; paused: number; stalled: number };
  day: { completed: number; failed: number; cancelled: number; pages: number };
  last: { finishedAt: string | null; state: string } | null;
  // The server's own details are an admin's.
  version?: string;
  web?: { state: string; startedAt: string; node: string; memoryMb: number };
  database?: { state: string; scanDataBytes: number | null; diskFreeBytes: number | null; diskTotalBytes: number | null };
  worker?: { state: string; heartbeatAt: string | null; startedAt: string | null; silentAfterSeconds: number };
  ledger?: { entries: number; newestAt: string | null; checkpointAt: string | null; checkpointsBehind: number };
}
const me = useMe();
const { data, refresh } = await usePageData<Status>("/api/public/status");
const s = computed(() => data.value);
const full = ref<Full | null>(null);
async function more() {
  if (!me.value) return;
  try {
    full.value = await $fetch<Full>("/api/status");
  } catch {
    full.value = null;
  }
}
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  void more();
  timer = setInterval(() => {
    if (document.visibilityState !== "visible") return;
    refresh().catch(() => {});
    void more();
  }, 30_000);
});
onBeforeUnmount(() => clearInterval(timer));
const level = computed<Level>(() => full.value?.level ?? s.value.level);
const headline = computed(() => ({ ok: "Everything is working.", degraded: "Running, with a problem.", down: "Something is down." })[level.value]);
const explain = computed(() => ({ ok: "The web app, the database and the scanner are all answering.", degraded: "Scores and reports can be read. New scans will wait until the scanner answers again.", down: "The database cannot be read. Scores and reports are unavailable until it can." })[level.value]);
const parts = computed(() => [
  { name: "Web app", what: "The pages you are reading, sign-in and downloads.", state: s.value.parts.web },
  { name: "Database", what: "Where scores, findings and the scan ledger are kept.", state: s.value.parts.database },
  { name: "Scanner", what: "The worker that reads pages and runs both engines. It reports every few seconds.", state: s.value.parts.worker },
]);
const mb = (bytes: number | null) => (bytes === null ? "—" : bytes >= 1073741824 ? `${(bytes / 1073741824).toFixed(1)} GB` : `${(bytes / 1048576).toFixed(1)} MB`);
const diskUsed = computed(() => { const d = full.value?.database; return d?.diskTotalBytes && d.diskFreeBytes !== null ? Math.round((1 - d.diskFreeBytes / d.diskTotalBytes) * 100) : null; });
</script>

<template>
  <div>
    <div class="trust-top" style="padding-bottom: 1.5rem">
      <p class="label">Status</p>
      <h1 class="sr-only">Status</h1>
    </div>
    <div class="status-banner statusdot" :class="`statusdot-${level}`" role="status">
      <span class="dot" aria-hidden="true" />
      <div>
        <p class="status-word">{{ headline }}</p>
        <p class="muted" style="font-weight: 400; white-space: normal; margin-top: 0.4rem">{{ explain }} Checked <AppTime :at="s.at" />; this page checks again every thirty seconds.<template v-if="s.scanning"> A scan is running now.</template></p>
      </div>
    </div>

    <div class="tablewrap" tabindex="0" role="group" aria-label="Parts of the system table">
      <table class="t">
        <caption class="sr-only">Each part of the system and whether it is working</caption>
        <thead><tr><th scope="col">Part</th><th scope="col">What it does</th><th scope="col">Now</th></tr></thead>
        <tbody>
          <tr v-for="p in parts" :key="p.name">
            <th scope="row">{{ p.name }}</th>
            <td>{{ p.what }}</td>
            <td class="nowrap"><span class="statusdot" :class="p.state === 'working' ? 'statusdot-ok' : 'statusdot-down'"><span class="dot" aria-hidden="true" />{{ p.state === "working" ? "Working" : "Down" }}</span></td>
          </tr>
        </tbody>
      </table>
    </div>

    <template v-if="full">
      <section class="section" aria-labelledby="st-now">
        <h2 id="st-now">Right now</h2>
        <p v-if="!full.admin" class="small muted">Counted over the sites you have access to.</p>
        <dl class="facts">
          <div><dt>Scans running</dt><dd class="figure">{{ fmtInt(full.queue.running) }}</dd></div>
          <div><dt>Waiting to start</dt><dd class="figure">{{ fmtInt(full.queue.queued) }}</dd></div>
          <div><dt>Paused</dt><dd class="figure">{{ fmtInt(full.queue.paused) }}</dd></div>
          <div><dt>Stalled</dt><dd class="figure">{{ fmtInt(full.queue.stalled) }}</dd></div>
          <div><dt>{{ full.admin ? "Sites" : "Your sites" }}</dt><dd class="figure">{{ fmtInt(full.sites) }}</dd></div>
        </dl>
        <p v-if="full.queue.stalled" class="small" style="margin-top: 1rem">A stalled scan stopped making progress and was set aside. Its site’s Scans page says where it stopped and can resume it.</p>
      </section>

      <section class="section" aria-labelledby="st-day">
        <h2 id="st-day">The last 24 hours</h2>
        <dl class="facts">
          <div><dt>Scans completed</dt><dd class="figure">{{ fmtInt(full.day.completed) }}</dd></div>
          <div><dt>Scans failed</dt><dd class="figure">{{ fmtInt(full.day.failed) }}</dd></div>
          <div><dt>Scans cancelled</dt><dd class="figure">{{ fmtInt(full.day.cancelled) }}</dd></div>
          <div><dt>Pages read</dt><dd class="figure">{{ fmtInt(full.day.pages) }}</dd></div>
          <div><dt>Last scan ended</dt><dd style="font-weight: 700"><AppTime v-if="full.last?.finishedAt" :at="full.last.finishedAt" /><span v-else>Never</span><span v-if="full.last" class="muted" style="font-weight: 400"> · {{ full.last.state }}</span></dd></div>
        </dl>
      </section>

      <section v-if="full.web && full.database && full.worker && full.ledger" class="section" aria-labelledby="st-parts">
        <h2 id="st-parts">Each part, in detail</h2>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Details table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">What each part last reported</caption>
            <thead><tr><th scope="col">Part</th><th scope="col">Measure</th><th scope="col">Value</th></tr></thead>
            <tbody>
              <tr><th scope="row">Web app</th><td>Running since</td><td><AppTime :at="full.web.startedAt" /></td></tr>
              <tr><th scope="row">Web app</th><td>Memory in use</td><td>{{ fmtInt(full.web.memoryMb) }} MB</td></tr>
              <tr><th scope="row">Web app</th><td>Version</td><td>a11yblick {{ full.version }}, Node {{ full.web.node }}</td></tr>
              <tr><th scope="row">Scanner</th><td>Last reported</td><td><AppTime v-if="full.worker.heartbeatAt" :at="full.worker.heartbeatAt" /><span v-else>Never</span> <span class="muted">(counted as down after {{ full.worker.silentAfterSeconds }} seconds of silence)</span></td></tr>
              <tr><th scope="row">Scanner</th><td>Running since</td><td><AppTime v-if="full.worker.startedAt" :at="full.worker.startedAt" /><span v-else>—</span></td></tr>
              <tr><th scope="row">Database</th><td>Scan data</td><td>{{ mb(full.database.scanDataBytes) }}</td></tr>
              <tr><th scope="row">Database</th><td>Disk</td><td>{{ mb(full.database.diskFreeBytes) }} free of {{ mb(full.database.diskTotalBytes) }}<span v-if="diskUsed !== null"> ({{ diskUsed }}% used)</span></td></tr>
              <tr><th scope="row">Scan ledger</th><td>Entries</td><td>{{ fmtInt(full.ledger.entries) }}</td></tr>
              <tr><th scope="row">Scan ledger</th><td>Newest entry</td><td><AppTime v-if="full.ledger.newestAt" :at="full.ledger.newestAt" /><span v-else>None yet: the ledger begins with the next scan</span></td></tr>
              <tr><th scope="row">Scan ledger</th><td>Last checkpoint</td><td><AppTime v-if="full.ledger.checkpointAt" :at="full.ledger.checkpointAt" /><span v-else>None yet</span><span v-if="full.ledger.checkpointsBehind" class="muted"> · {{ plural(full.ledger.checkpointsBehind, "entry", "entries") }} since</span></td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>

    <p class="small muted" style="margin-top: 1.5rem">a11yblick {{ s.version }}.<template v-if="!me"> Staff who sign in see more here: the queue, the last day’s scans, the ledger and the disk.</template><template v-if="me?.user.role === 'admin'"> <NuxtLink to="/admin/system">More for admins: alerts, the worker’s report, the data files</NuxtLink></template></p>
  </div>
</template>
