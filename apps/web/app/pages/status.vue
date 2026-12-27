<script setup lang="ts">
// Whether the instance is working. Public when the public pages are on: the
// three parts, up or down. Signed in, the same page goes on to what each part
// last did, the queue, the last day's scans, the ledger and the disk.
useHead({ title: "Status · a11yblick" });
type Level = "ok" | "degraded" | "down";
interface Status { ok: boolean; level: Level; at: string; version: string; scanning: boolean; parts: { web: string; database: string; worker: string; backup: "working" | "late" | "failing" | "unknown" | "none"; offsite?: "working" | "late" | "failing" | "unknown" | "none"; disk: "working" | "low" | "unknown" } }
interface Ended { completed: number; failed: number; cancelled: number; pages: number }
interface SiteChange { name: string; baseUrl: string; at: string; siteId: number | null }
interface Full {
  level: Level; at: string; admin: boolean; sites: number;
  queue: { running: number; queued: number; paused: number; stalled: number };
  day: Ended & { kinds: (Ended & { type: string })[] };
  last: { finishedAt: string | null; state: string } | null;
  waiting: { siteId: number; site: string; type: string; since: string }[];
  scans: { id: number; siteId: number; site: string; state: string; type: string; pagesRead: number; startedAt: string | null; finishedAt: string | null }[];
  scansTotal: number;
  // The server's own details are an admin's.
  version?: string;
  web?: { state: string; startedAt: string; node: string; memoryMb: number };
  database?: { state: string; scanDataBytes: number | null; diskFreeBytes: number | null; diskTotalBytes: number | null };
  worker?: { state: string; heartbeatAt: string | null; startedAt: string | null; silentAfterSeconds: number };
  ledger?: { entries: number; newestAt: string | null; checkpointAt: string | null; checkpointsBehind: number };
  memory?: { totalBytes: number; availableBytes: number; swapTotalBytes: number; swapFreeBytes: number; level: "ok" | "low" | "very-low"; lowest: { at: string; availableBytes: number } | null; lowBelowBytes: number; since: string } | null;
  backup?: Backup | null;
  offsite?: Offsite | null;
  siteChanges?: { added: SiteChange[]; deleted: SiteChange[] };
}
interface Offsite {
  state: "ok" | "failing" | "late" | "none"; sending: boolean;
  last: { finishedAt: string; bytes: number; kept: number; oldestAt: string } | null;
  failure: { at: string; reason: string } | null;
  nextAt: string;
  schedule: { weekday: number; weeks: number; months: number; staleDays: number; retryMinutes: number };
}
interface Backup {
  state: "ok" | "failing" | "late" | "none";
  last: { finishedAt: string; bytes: number; holds: { sites: number; scans: number; pages: number; ledgerEntries: number; accounts: number }; damaged: string[] } | null;
  failure: { at: string; reason: string } | null;
  kept: number; oldestAt: string | null; nextAt: string;
  schedule: { hour: number; minute: number; keep: number; staleHours: number; retryMinutes: number };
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
const headline = computed(() => ({ ok: "All systems operational", degraded: "Degraded performance", down: "Service outage" })[level.value]);
// What makes it degraded, each in a sentence.
const wrong = computed(() => [
  s.value.parts.worker === "down" ? "The scanner is not answering: new scans wait until it does." : "",
  s.value.parts.backup === "late" ? "The nightly backup is late." : "",
  s.value.parts.backup === "failing" ? "The last try at a nightly backup failed, and there is none yet." : "",
  s.value.parts.backup === "unknown" ? "The place the nightly backups are kept in cannot be read." : "",
  s.value.parts.offsite === "late" ? "The weekly copy of the backups in a second place is late." : "",
  s.value.parts.offsite === "failing" ? "The last try at sending a copy of the backups to a second place failed, and there is none there yet." : "",
  s.value.parts.offsite === "unknown" ? "How the copy of the backups in a second place stands cannot be read." : "",
  s.value.parts.disk === "low" ? "The server’s disk is nearly full." : "",
  full.value?.queue.stalled ? "A scan stopped making progress and was set aside." : "",
].filter(Boolean));
const explain = computed(() => ({ ok: "The web app, the database and the scanner are all answering, and the backup and the disk are in order.", degraded: `Scores and reports can be read. ${wrong.value.join(" ")}`, down: "The database cannot be read. Scores and reports are unavailable until it can." })[level.value]);
const running = (state: string) => (state === "working" ? { word: "Operational", dot: "ok" } : { word: "Outage", dot: "down" });
const parts = computed(() => [
  { name: "Web app", what: "The pages you are reading, sign-in and downloads.", ...running(s.value.parts.web) },
  { name: "Database", what: "Where scores, findings and the scan ledger are kept.", ...running(s.value.parts.database) },
  { name: "Scanner", what: "The worker that reads pages and runs both engines. It reports every few seconds.", ...running(s.value.parts.worker) },
  { name: "Nightly backup", what: "A copy of both databases, taken and checked every night.", ...{ working: { word: "Up to date", dot: "ok" }, late: { word: "Late", dot: "degraded" }, failing: { word: "Failing", dot: "degraded" }, unknown: { word: "Cannot be read", dot: "degraded" }, none: { word: "None yet", dot: "unknown" } }[s.value.parts.backup] },
  ...(s.value.parts.offsite ? [{ name: "Off-site copy", what: "The backups again, encrypted, in a second place. Sent every week and read back from there.", ...{ working: { word: "Up to date", dot: "ok" }, late: { word: "Late", dot: "degraded" }, failing: { word: "Failing", dot: "degraded" }, unknown: { word: "Cannot be read", dot: "degraded" }, none: { word: "None yet", dot: "unknown" } }[s.value.parts.offsite] }] : []),
  { name: "Disk space", what: "Room on the server for scans, pictures and backups.", ...{ working: { word: "Enough", dot: "ok" }, low: { word: "Low", dot: "degraded" }, unknown: { word: "Not known", dot: "unknown" } }[s.value.parts.disk] },
]);
const changes = computed(() => full.value?.siteChanges && [...full.value.siteChanges.added.map((c) => ({ ...c, what: "Added" })), ...full.value.siteChanges.deleted.map((c) => ({ ...c, what: "Deleted" }))].sort((a, b) => b.at.localeCompare(a.at)));
const endedIn = (d: Ended) => d.completed + d.failed + d.cancelled;
const mb = (bytes: number | null) => (bytes === null ? "—" : bytes >= 1073741824 ? `${(bytes / 1073741824).toFixed(1)} GB` : `${(bytes / 1048576).toFixed(1)} MB`);
const diskUsed = computed(() => { const d = full.value?.database; return d?.diskTotalBytes && d.diskFreeBytes !== null ? Math.round((1 - d.diskFreeBytes / d.diskTotalBytes) * 100) : null; });
const memory = computed(() => full.value?.memory ?? null);
const backup = computed(() => full.value?.backup ?? null);
const BACKUP = { ok: { word: "Up to date", dot: "ok" }, failing: { word: "Last try failed", dot: "degraded" }, late: { word: "Late", dot: "degraded" }, none: { word: "None yet", dot: "unknown" } } as const;
const offsite = computed(() => full.value?.offsite ?? null);
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const sendProblem = ref("");
const asking = ref(false);
async function sendNow() {
  asking.value = true;
  sendProblem.value = "";
  try {
    await api("/api/admin/backup-copy", { method: "POST", body: {} });
  } catch (error) {
    sendProblem.value = (error as Error).message;
  }
  await more();
  asking.value = false;
}
// While one is on its way the page looks again sooner than its thirty seconds.
watch(() => offsite.value?.sending, (sending, _was, stop) => {
  if (!sending) return;
  const soon = setInterval(() => void more(), 3000);
  stop(() => clearInterval(soon));
});
const nightlyAt = computed(() => { const t = backup.value?.schedule; return t ? `${t.hour % 12 || 12}:${String(t.minute).padStart(2, "0")} ${t.hour < 12 ? "AM" : "PM"}` : ""; });
const part = (some: number, all: number) => (all ? Math.round((some / all) * 100) : 0);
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
        <thead><tr><th scope="col" class="count">No.</th><th scope="col">Part</th><th scope="col">What it does</th><th scope="col">Now</th></tr></thead>
        <tbody>
          <tr v-for="(p, nth) in parts" :key="p.name">
            <td class="count num">{{ fmtInt(nth + 1) }}</td>
            <th scope="row"><a v-if="full?.admin" :href="p.name === 'Nightly backup' && backup ? '#st-backup' : p.name === 'Off-site copy' && offsite ? '#st-offsite' : '#st-parts'">{{ p.name }}</a><NuxtLink v-else to="/technical#t-arch">{{ p.name }}</NuxtLink></th>
            <td>{{ p.what }}</td>
            <td class="nowrap"><span class="statusdot" :class="`statusdot-${p.dot}`"><span class="dot" aria-hidden="true" />{{ p.word }}</span></td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="memory && memory.level !== 'ok'" class="notice" role="alert" style="margin-top: 1.5rem">
      <strong>The server is {{ memory.level === "low" ? "low" : "very low" }} on memory:</strong> {{ mb(memory.availableBytes) }} of {{ mb(memory.totalBytes) }} is available. {{ s.scanning ? "A scan is running, which takes most of it; if this lasts, scan fewer pages at once or wait for the scan to end." : "No scan is running, so something else on the server is using it." }} <NuxtLink v-if="seesAll(me?.user.role)" to="/admin/system">Alerts</NuxtLink>
    </div>

    <div v-if="backup && (backup.state === 'late' || backup.state === 'failing')" class="notice" role="alert" style="margin-top: 1.5rem">
      <strong>{{ backup.state === "late" ? "The nightly backup is late:" : "The last try at a nightly backup failed:" }}</strong>
      <template v-if="backup.last"> the newest is from <AppTime :at="backup.last.finishedAt" />.</template><template v-else> there is none yet.</template>
      <template v-if="backup.failure"> At <AppTime :at="backup.failure.at" /> it said: {{ backup.failure.reason }}. It is tried again every {{ backup.schedule.retryMinutes }} minutes.</template>
      Scans and scores are not affected. <a href="#st-backup">Details</a>
    </div>

    <div v-if="offsite && (offsite.state === 'late' || offsite.state === 'failing')" class="notice" role="alert" style="margin-top: 1.5rem">
      <strong>{{ offsite.state === "late" ? "The off-site copy is late:" : "The last try at an off-site copy failed:" }}</strong>
      <template v-if="offsite.last"> the newest is from <AppTime :at="offsite.last.finishedAt" />.</template><template v-else> there is none yet.</template>
      <template v-if="offsite.failure"> At <AppTime :at="offsite.failure.at" /> it said: {{ offsite.failure.reason }}. It is tried again every {{ offsite.schedule.retryMinutes }} minutes.</template>
      Scans, scores and the nightly backup are not affected. <a href="#st-offsite">Details</a>
    </div>

    <template v-if="full">
      <section class="section panel" aria-labelledby="st-now">
        <h2 id="st-now">Right now</h2>
        <p v-if="!full.admin" class="small muted">Counted over the sites you have access to.</p>
        <dl class="facts">
          <div><dt>Scans running</dt><dd class="figure"><a href="#st-scans">{{ fmtInt(full.queue.running) }}</a></dd></div>
          <div><dt>Waiting to start</dt><dd class="figure"><a href="#st-scans">{{ fmtInt(full.queue.queued) }}</a></dd></div>
          <div><dt>Paused</dt><dd class="figure" :class="countTone(full.queue.paused, 'caution')"><a href="#st-scans">{{ fmtInt(full.queue.paused) }}</a></dd></div>
          <div><dt>Stalled</dt><dd class="figure" :class="full.queue.stalled > 0 ? 'tone-bad' : ''"><a href="#st-scans">{{ fmtInt(full.queue.stalled) }}</a></dd></div>
          <div><dt>{{ full.admin ? "Sites" : "Your sites" }}</dt><dd class="figure"><NuxtLink to="/">{{ fmtInt(full.sites) }}</NuxtLink></dd></div>
        </dl>
        <p v-if="full.queue.stalled" class="small" style="margin-top: 1rem">A stalled scan stopped making progress and was set aside. Its site’s Scans page says where it stopped and can resume it.</p>
      </section>

      <section class="section panel" aria-labelledby="st-day">
        <h2 id="st-day">The last 24 hours</h2>
        <dl class="facts">
          <div><dt>Scans completed</dt><dd class="figure"><a href="#st-scans">{{ fmtInt(full.day.completed) }}</a></dd></div>
          <div><dt>Scans failed</dt><dd class="figure" :class="full.day.failed > 0 ? 'tone-bad' : ''"><a href="#st-scans">{{ fmtInt(full.day.failed) }}</a></dd></div>
          <div><dt>Scans cancelled</dt><dd class="figure" :class="countTone(full.day.cancelled, 'caution')"><a href="#st-scans">{{ fmtInt(full.day.cancelled) }}</a></dd></div>
          <div><dt>Pages read</dt><dd class="figure"><a href="#st-scans">{{ fmtInt(full.day.pages) }}</a></dd></div>
          <div><dt>Last scan ended</dt><dd style="font-weight: 700"><AppTime v-if="full.last?.finishedAt" :at="full.last.finishedAt" /><span v-else>Never</span><span v-if="full.last" class="muted" style="font-weight: 400"> · {{ full.last.state }}</span></dd></div>
          <div v-if="full.siteChanges"><dt>Sites added</dt><dd class="figure"><a href="#st-sites">{{ fmtInt(full.siteChanges.added.length) }}</a></dd></div>
          <div v-if="full.siteChanges"><dt>Sites deleted</dt><dd class="figure"><a href="#st-sites">{{ fmtInt(full.siteChanges.deleted.length) }}</a></dd></div>
        </dl>
        <h3 style="margin-top: 1.5rem">Scans by kind</h3>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Scans by kind table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">Scans that ended in the last 24 hours, by kind</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Kind</th><th scope="col" class="r">Ended</th><th scope="col" class="r">Completed</th><th scope="col" class="r">Failed</th><th scope="col" class="r">Cancelled</th><th scope="col" class="r">Pages read</th></tr></thead>
            <tbody>
              <tr v-for="(k, nth) in full.day.kinds" :key="k.type">
                <td class="count num">{{ fmtInt(nth + 1) }}</td>
                <th scope="row">{{ scanKind(k.type) }}</th>
                <td class="r">{{ fmtInt(endedIn(k)) }}</td><td class="r">{{ fmtInt(k.completed) }}</td><td class="r">{{ fmtInt(k.failed) }}</td><td class="r">{{ fmtInt(k.cancelled) }}</td><td class="r">{{ fmtInt(k.pages) }}</td>
              </tr>
            </tbody>
            <tfoot><tr><th scope="row" colspan="2">All kinds</th><td class="r">{{ fmtInt(endedIn(full.day)) }}</td><td class="r">{{ fmtInt(full.day.completed) }}</td><td class="r">{{ fmtInt(full.day.failed) }}</td><td class="r">{{ fmtInt(full.day.cancelled) }}</td><td class="r">{{ fmtInt(full.day.pages) }}</td></tr></tfoot>
          </table>
        </div>
        <p class="small muted" style="margin-top: 0.75rem">Counted by when a scan ended. The scans of a site that has since been deleted are deleted with it and are not counted. A page counts as read when both engines tested it.</p>
        <template v-if="changes">
          <h3 id="st-sites" tabindex="-1" style="margin-top: 1.5rem">Sites added and deleted</h3>
          <p v-if="!changes.length" class="muted">No site was added or deleted here in the last 24 hours.</p>
          <div v-else class="tablewrap" tabindex="0" role="group" aria-label="Sites added and deleted table: scrolls sideways on a narrow screen">
            <table class="t">
              <caption class="sr-only">Sites added and deleted in the last 24 hours, newest first</caption>
              <thead><tr><th scope="col" class="count">No.</th><th scope="col">Site</th><th scope="col">Address</th><th scope="col">What was done</th><th scope="col">When</th></tr></thead>
              <tbody>
                <tr v-for="(c, nth) in changes" :key="`${c.what}-${c.at}-${c.baseUrl}`">
                  <td class="count num">{{ fmtInt(nth + 1) }}</td>
                  <th scope="row"><NuxtLink v-if="c.siteId" :to="`/sites/${c.siteId}`">{{ c.name }}</NuxtLink><template v-else>{{ c.name }}</template></th>
                  <td>{{ c.baseUrl }}</td>
                  <td>{{ c.what }}</td>
                  <td><AppTime :at="c.at" /></td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="small muted" style="margin-top: 0.75rem">From the audit log, which records what is done in this app. A site added with the command-line tool on the server is not in it.</p>
        </template>
      </section>

      <section class="section panel" aria-labelledby="st-scans">
        <h2 id="st-scans" tabindex="-1">The scans behind these figures</h2>
        <p v-if="!full.scans.length && !full.waiting.length" class="muted">No scan is running or waiting, and none ended in the last 24 hours.</p>
        <p v-if="full.scansTotal > full.scans.length" class="small">The newest {{ fmtInt(full.scans.length) }} of {{ fmtInt(full.scansTotal) }} are listed, those still running first.</p>
        <div v-if="full.scans.length || full.waiting.length" class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">Scans running, waiting, or ended in the last 24 hours</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Scan</th><th scope="col">Site</th><th scope="col">Kind</th><th scope="col">State</th><th scope="col" class="r">Pages read</th><th scope="col">Started</th><th scope="col">Ended</th></tr></thead>
            <tbody>
              <tr v-for="(w, nth) in full.waiting" :key="`w-${w.siteId}`">
                <td class="count num">{{ fmtInt(nth + 1) }}</td>
                <th scope="row"><NuxtLink :to="`/sites/${w.siteId}/scans`">Next scan<span class="sr-only">: {{ w.site }}</span></NuxtLink></th>
                <td><NuxtLink :to="`/sites/${w.siteId}`">{{ w.site }}</NuxtLink></td>
                <td>{{ scanTypeWord(w.type) }}</td>
                <td><StateWord value="queued" /></td>
                <td class="r">—</td>
                <td>Not yet; asked for <AppTime :at="w.since" /></td>
                <td>—</td>
              </tr>
              <tr v-for="(scan, nth) in full.scans" :key="scan.id">
                <td class="count num">{{ fmtInt(full.waiting.length + nth + 1) }}</td>
                <th scope="row"><NuxtLink :to="`/scans/${scan.id}`">Scan {{ scan.id }}</NuxtLink></th>
                <td><NuxtLink :to="`/sites/${scan.siteId}`">{{ scan.site }}</NuxtLink></td>
                <td>{{ scanTypeWord(scan.type) }}</td>
                <td><StateWord :value="scan.state" /></td>
                <td class="r">{{ fmtInt(scan.pagesRead) }}</td>
                <td><AppTime v-if="scan.startedAt" :at="scan.startedAt" /><span v-else>Not yet</span></td>
                <td><AppTime v-if="scan.finishedAt" :at="scan.finishedAt" /><span v-else>—</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-if="memory" class="section panel" aria-labelledby="st-mem">
        <h2 id="st-mem">The server’s memory</h2>
        <dl class="facts">
          <div><dt>Available now</dt><dd class="figure" :class="{ 'tone-caution': memory.level === 'low', 'tone-bad': memory.level === 'very-low' }">{{ mb(memory.availableBytes) }}</dd><dd class="small muted">of {{ mb(memory.totalBytes) }} ({{ part(memory.availableBytes, memory.totalBytes) }}%)</dd></div>
          <div v-if="memory.lowest"><dt>Lowest seen</dt><dd class="figure">{{ mb(memory.lowest.availableBytes) }}</dd><dd class="small muted"><AppTime :at="memory.lowest.at" /></dd></div>
          <div><dt>Swap used</dt><dd class="figure">{{ memory.swapTotalBytes ? `${part(memory.swapTotalBytes - memory.swapFreeBytes, memory.swapTotalBytes)}%` : "None" }}</dd><dd v-if="memory.swapTotalBytes" class="small muted">{{ mb(memory.swapTotalBytes - memory.swapFreeBytes) }} of {{ mb(memory.swapTotalBytes) }}</dd></div>
        </dl>
        <p class="small muted" style="margin-top: 1rem; max-width: 60rem">Available memory is the figure to watch: under {{ mb(memory.lowBelowBytes) }} this page warns, and an alert is kept under Admin, System. Swap is disk space that holds memory nothing has used for a while. It stays full until those programs restart, and that is harmless while memory is available. “Lowest seen” covers the last 24 hours, or since <AppTime :at="memory.since" /> if that is later.</p>
      </section>

      <section v-if="backup" class="section panel" aria-labelledby="st-backup">
        <h2 id="st-backup" tabindex="-1">Nightly backup</h2>
        <dl class="facts">
          <div><dt>Last backup</dt><dd style="font-weight: 700"><AppTime v-if="backup.last" :at="backup.last.finishedAt" /><span v-else>None yet</span></dd><dd class="small"><span class="statusdot" :class="`statusdot-${BACKUP[backup.state].dot}`"><span class="dot" aria-hidden="true" />{{ BACKUP[backup.state].word }}</span></dd></div>
          <div v-if="backup.last"><dt>Size</dt><dd class="figure">{{ mb(backup.last.bytes) }}</dd><dd class="small muted">compressed</dd></div>
          <div><dt>Kept</dt><dd class="figure">{{ fmtInt(backup.kept) }}</dd><dd class="small muted">of {{ backup.schedule.keep }} at most<template v-if="backup.oldestAt">; oldest <AppTime :at="backup.oldestAt" /></template></dd></div>
          <div><dt>Next backup</dt><dd style="font-weight: 700"><AppTime :at="backup.nextAt" /></dd></div>
        </dl>
        <p v-if="backup.last" style="margin-top: 1rem; max-width: 60rem">The last one holds {{ plural(backup.last.holds.sites, "site") }}, {{ plural(backup.last.holds.scans, "scan") }}, {{ plural(backup.last.holds.pages, "page") }}, {{ plural(backup.last.holds.ledgerEntries, "scan ledger entry", "scan ledger entries") }} and {{ plural(backup.last.holds.accounts, "account") }}, counted in the copy after it was read back from the disk.</p>
        <p v-if="backup.last?.damaged.length" class="tone-caution" style="max-width: 60rem">{{ plural(backup.last.damaged.length, "older copy", "older copies") }} can no longer be opened and {{ backup.last.damaged.length === 1 ? "is" : "are" }} not counted: {{ backup.last.damaged.join(", ") }}</p>
        <p class="small muted" style="max-width: 60rem">Taken every night at {{ nightlyAt }}, server time, and called late after {{ backup.schedule.staleHours }} hours; a failure raises an alert under Admin, System. These copies are on this server: they undo a mistake or a damaged file. <template v-if="offsite">For the loss of the server itself, there is the <a href="#st-offsite">off-site copy</a>.</template><template v-else>For the loss of the server itself, rely on the hosting provider’s backups, or set up an off-site copy (docs/operations.md, section 2).</template> Pictures of pages are not included.</p>
      </section>

      <section v-if="offsite" class="section panel" aria-labelledby="st-offsite">
        <h2 id="st-offsite" tabindex="-1">Off-site copy</h2>
        <dl class="facts">
          <div><dt>Last copy</dt><dd style="font-weight: 700"><AppTime v-if="offsite.last" :at="offsite.last.finishedAt" /><span v-else>None yet</span></dd><dd class="small"><span class="statusdot" :class="`statusdot-${BACKUP[offsite.state].dot}`"><span class="dot" aria-hidden="true" />{{ BACKUP[offsite.state].word }}</span></dd></div>
          <div v-if="offsite.last"><dt>Size</dt><dd class="figure">{{ mb(offsite.last.bytes) }}</dd><dd class="small muted">compressed and encrypted</dd></div>
          <div v-if="offsite.last"><dt>Kept there</dt><dd class="figure">{{ fmtInt(offsite.last.kept) }}</dd><dd class="small muted">oldest <AppTime :at="offsite.last.oldestAt" /></dd></div>
          <div><dt>Next copy</dt><dd style="font-weight: 700"><AppTime :at="offsite.nextAt" /></dd></div>
        </dl>
        <p class="small muted" style="margin-top: 1rem; max-width: 60rem">Every {{ DAYS[offsite.schedule.weekday] }}, after that night’s backup, the backup is encrypted on this server, sent to storage elsewhere, read back from there and compared with what was sent. The newest of each of the last {{ offsite.schedule.weeks }} weeks and the first of each of the last {{ offsite.schedule.months }} months are kept. It is called late after {{ offsite.schedule.staleDays }} days, and a failure raises an alert under Admin, System. The copies can be opened only with the encryption key, which has to be kept somewhere other than this server.</p>
        <template v-if="me?.user.role === 'superadmin'">
          <p class="small muted" style="max-width: 60rem">What was written since the last copy, such as notes and decisions on what waits, is not in it. After a day with many of them, send one now.</p>
          <UButton type="button" :loading="asking || offsite.sending" @click="sendNow">{{ offsite.sending ? "Sending a copy…" : "Send a copy now" }}</UButton>
        </template>
        <p role="status" class="small" style="margin-top: 0.6rem">{{ offsite.sending ? "A backup is being taken and sent. This page says when it has arrived." : "" }}</p>
        <p v-if="sendProblem" class="error" role="alert">{{ sendProblem }}</p>
      </section>

      <section v-if="full.web && full.database && full.worker && full.ledger" class="section panel" aria-labelledby="st-parts">
        <h2 id="st-parts">Each part, in detail</h2>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Details table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">What each part last reported</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Part</th><th scope="col">Measure</th><th scope="col">Value</th></tr></thead>
            <tbody>
              <tr><td class="count num">1</td><th scope="row">Web app</th><td>Running since</td><td><AppTime :at="full.web.startedAt" /></td></tr>
              <tr><td class="count num">2</td><th scope="row">Web app</th><td>Memory in use</td><td>{{ fmtInt(full.web.memoryMb) }} MB</td></tr>
              <tr><td class="count num">3</td><th scope="row">Web app</th><td>Version</td><td>a11yblick {{ full.version }}, Node {{ full.web.node }}</td></tr>
              <tr><td class="count num">4</td><th scope="row">Scanner</th><td>Last reported</td><td><AppTime v-if="full.worker.heartbeatAt" :at="full.worker.heartbeatAt" /><span v-else>Never</span> <span class="muted">(counted as down after {{ full.worker.silentAfterSeconds }} seconds of silence)</span></td></tr>
              <tr><td class="count num">5</td><th scope="row">Scanner</th><td>Running since</td><td><AppTime v-if="full.worker.startedAt" :at="full.worker.startedAt" /><span v-else>—</span></td></tr>
              <tr><td class="count num">6</td><th scope="row">Database</th><td>Scan data</td><td>{{ mb(full.database.scanDataBytes) }}</td></tr>
              <tr><td class="count num">7</td><th scope="row">Database</th><td>Disk</td><td>{{ mb(full.database.diskFreeBytes) }} free of {{ mb(full.database.diskTotalBytes) }}<span v-if="diskUsed !== null"> ({{ diskUsed }}% used)</span></td></tr>
              <tr><td class="count num">8</td><th scope="row">Scan ledger</th><td>Entries</td><td><NuxtLink to="/admin/evidence#ev-ledger">{{ fmtInt(full.ledger.entries) }}</NuxtLink></td></tr>
              <tr><td class="count num">9</td><th scope="row">Scan ledger</th><td>Newest entry</td><td><AppTime v-if="full.ledger.newestAt" :at="full.ledger.newestAt" /><span v-else>None yet: the ledger begins with the next scan</span></td></tr>
              <tr><td class="count num">10</td><th scope="row">Scan ledger</th><td>Last checkpoint</td><td><AppTime v-if="full.ledger.checkpointAt" :at="full.ledger.checkpointAt" /><span v-else>None yet</span><span v-if="full.ledger.checkpointsBehind" class="muted"> · {{ plural(full.ledger.checkpointsBehind, "entry", "entries") }} since</span></td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>

    <p class="small muted" style="margin-top: 1.5rem">a11yblick {{ s.version }}.<template v-if="!me"> Staff who sign in see more here: the queue, the last day’s scans, the ledger and the disk.</template><template v-if="seesAll(me?.user.role)">{{ " " }}<NuxtLink to="/admin/system">More for admins: alerts, the worker’s report, the data files</NuxtLink>.</template> For an uptime monitor: <a href="/health">/health</a>.</p>
  </div>
</template>
