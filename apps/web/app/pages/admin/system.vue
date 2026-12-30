<script setup lang="ts">
interface Sys {
  worker: { heartbeatAt: string; startedAt: string; info: Record<string, unknown> } | null;
  alerts: { id: number; site_id: number | null; kind: string; message: string; created_at: string }[];
  unmapped: unknown[]; autoNamed: unknown[]; conflicts: unknown[]; criteriaDisagreements: unknown[];
  files: { scanData: number | null; accounts: number | null }; timeZone: string; node: string; emailed: boolean; ownFileServers: string[]; archiveServers: string[];
}
const { data, refresh } = await usePageData<Sys>("/api/admin/system");
// The servers that hold the organization's own files: one on a line.
const me = useMe();
const isSuper = computed(() => me.value?.user.role === "superadmin");
const servers = ref(data.value.ownFileServers.join("\n"));
const said = ref("");
const error = ref("");
async function saveServers() {
  said.value = "";
  error.value = "";
  try {
    const kept = await api<{ servers: string[] }>("/api/admin/file-servers", { method: "PUT", body: { servers: servers.value.split(/[\n,]+/) } });
    servers.value = kept.servers.join("\n");
    said.value = kept.servers.length ? "Saved. Files on any other server are now marked external." : "Saved. No file is marked external.";
    await refresh();
  } catch (e) {
    error.value = (e as Error).message;
  }
}
// The servers that hold its archive, the same way.
const archives = ref(data.value.archiveServers.join("\n"));
const archiveSaid = ref("");
const archiveError = ref("");
async function saveArchives() {
  archiveSaid.value = "";
  archiveError.value = "";
  try {
    const kept = await api<{ servers: string[] }>("/api/admin/file-servers", { method: "PUT", body: { archives: archives.value.split(/[\n,]+/) } });
    archives.value = kept.servers.join("\n");
    archiveSaid.value = kept.servers.length ? "Saved. Files on these servers are now marked archived." : "Saved. No file is marked archived.";
    await refresh();
  } catch (e) {
    archiveError.value = (e as Error).message;
  }
}
const alive = computed(() => !!data.value.worker && Date.now() - new Date(data.value.worker.heartbeatAt).getTime() < 90_000);
const mb = (n: number | null) => (n === null ? "—" : `${(n / 1048576).toFixed(1)} MB`);
const line = (x: unknown) => (typeof x === "string" ? x : JSON.stringify(x));
</script>

<template>
  <div>
    <AdminNav title="System" />
    <section class="section panel">
      <dl class="facts">
        <div><dt>Worker</dt><dd style="font-weight: 600"><span class="statusdot" :class="alive ? 'statusdot-ok' : 'statusdot-down'"><span class="dot" aria-hidden="true" />{{ alive ? "Running" : "Not answering" }}</span></dd><dd class="small muted">{{ alive ? "Reporting" : data.worker ? "Has not reported for over a minute" : "Has never reported" }}<template v-if="data.worker">; last heard <AppTime :at="data.worker.heartbeatAt" format="short" /></template></dd></div>
        <div><dt>Scan data</dt><dd class="figure">{{ mb(data.files.scanData) }}</dd></div>
        <div><dt>Accounts data</dt><dd class="figure">{{ mb(data.files.accounts) }}</dd></div>
        <div><dt>Time zone</dt><dd>{{ data.timeZone }}</dd><dd class="small muted">Node {{ data.node }}</dd></div>
      </dl>
      <details v-if="data.worker" style="margin-top: 1.25rem"><summary>What the worker reported at start</summary><pre class="snippet" tabindex="0">{{ JSON.stringify(data.worker.info, null, 2) }}</pre></details>
    </section>
    <section class="section panel grid12" aria-labelledby="fs-h">
      <div class="col-4">
        <h2 id="fs-h">Local file servers</h2>
        <p class="small muted">A site’s files are often on another server than its pages. Name the servers that hold this organization’s own files, and every file on them is marked “Local”, every other file “External”. It changes nothing about scans, grades or scores.</p>
      </div>
      <form class="col-8 form" :class="{ locked: !isSuper }" @submit.prevent="saveServers">
        <div class="field"><label for="fs-list">Servers, one on each line</label>
          <textarea id="fs-list" v-model="servers" :disabled="!isSuper" rows="4" class="inp mono" spellcheck="false" autocapitalize="off" aria-describedby="fs-hint" />
          <p id="fs-hint" class="hint">For example files.example.org. A name also covers every server under it: example.org covers files.example.org. The addresses of the monitored sites count without being named. While the list is empty, no file is marked.</p>
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <p role="status">{{ said }}</p>
        <div v-if="isSuper"><UButton type="submit">Save</UButton></div>
        <NeedsLevel v-else can="Changing this" level="Superadmin" />
      </form>
    </section>
    <section class="section panel grid12" aria-labelledby="as-h">
      <div class="col-4">
        <h2 id="as-h">Archive servers</h2>
        <p class="small muted">Name the servers that hold this organization’s archive, and every file on them is marked “Archived”. The mark says where a file is, not whether it is accessible. The mark is also on the public summary’s list of files. It changes nothing about scans, grades or scores.</p>
      </div>
      <form class="col-8 form" :class="{ locked: !isSuper }" @submit.prevent="saveArchives">
        <div class="field"><label for="as-list">Archive servers, one on each line</label>
          <textarea id="as-list" v-model="archives" :disabled="!isSuper" rows="3" class="inp mono" spellcheck="false" autocapitalize="off" aria-describedby="as-hint" />
          <p id="as-hint" class="hint">For example archive.example.org. A name also covers every server under it. While the list is empty, no file is marked.</p>
        </div>
        <p v-if="archiveError" class="error" role="alert">{{ archiveError }}</p>
        <p role="status">{{ archiveSaid }}</p>
        <div v-if="isSuper"><UButton type="submit">Save</UButton></div>
        <NeedsLevel v-else can="Changing this" level="Superadmin" />
      </form>
    </section>
    <section class="section panel" aria-labelledby="al-h">
      <h2 id="al-h">Alerts</h2>
      <p class="muted">{{ data.emailed ? "New alerts are also emailed to every superadmin." : "Email is not set up on this instance, so alerts are shown only here." }}</p>
      <p v-if="data.alerts.length === 0" class="muted">None.</p>
      <ul v-else style="list-style: none; padding: 0">
        <li v-for="a in data.alerts" :key="a.id" style="padding: 0.6rem 0; border-bottom: 1px solid var(--rule)">
          {{ a.message }}<div class="small muted"><AppTime :at="a.created_at" /> · <span class="mono">{{ a.kind }}</span><template v-if="a.site_id"> · <NuxtLink :to="`${sitePath(a.site_id)}/scans`">the site's scans</NuxtLink></template></div>
        </li>
      </ul>
    </section>
    <section class="section panel" aria-labelledby="um-h">
      <h2 id="um-h">Rules the map does not know</h2>
      <p class="muted">A rule an engine reports that the rule map has no entry for is shown, never scored, and never guessed at. It needs a mapping in the next release.</p>
      <p v-if="data.unmapped.length === 0">None: every rule either engine can report is mapped.</p>
      <ul v-else class="mono small"><li v-for="(u, i) in data.unmapped" :key="i">{{ line(u) }}</li></ul>
      <template v-if="data.conflicts.length">
        <h3 style="margin-top: 1.25rem">Conflicts found when the map was built</h3>
        <ul class="mono small"><li v-for="(u, i) in data.conflicts" :key="i">{{ line(u) }}</li></ul>
      </template>
      <template v-if="data.criteriaDisagreements.length">
        <h3 style="margin-top: 1.25rem">Where the engines' own criteria differ from the map</h3>
        <ul class="mono small"><li v-for="(u, i) in data.criteriaDisagreements" :key="i">{{ line(u) }}</li></ul>
      </template>
    </section>
  </div>
</template>
