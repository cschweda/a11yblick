<script setup lang="ts">
// Whether the instance is working. Public when the public pages are on.
useHead({ title: "Status · a11yblick" });
interface Status { ok: boolean; at: string; version: string; scanning: boolean; parts: { web: string; database: string; worker: string } }
const { data, refresh } = await usePageData<Status>("/api/public/status");
const s = computed(() => data.value);
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => (timer = setInterval(() => document.visibilityState === "visible" && refresh().catch(() => {}), 30_000)));
onBeforeUnmount(() => clearInterval(timer));
const parts = computed(() => [
  { name: "Web app", what: "The pages you are reading, sign-in and downloads.", state: s.value.parts.web },
  { name: "Database", what: "Where scores, findings and the scan ledger are kept.", state: s.value.parts.database },
  { name: "Scanner", what: "The worker that reads pages and runs both engines. It reports every few seconds.", state: s.value.parts.worker },
]);
const me = useMe();
</script>

<template>
  <div>
    <div class="trust-top">
      <p class="label">Status</p>
      <h1 class="display" style="max-width: 16ch"><span aria-hidden="true">{{ s.ok ? "●" : "▲" }}</span> {{ s.ok ? "Everything is working." : "Something is not working." }}</h1>
      <p class="lede" role="status">Checked <AppTime :at="s.at" />. This page checks again every thirty seconds.<template v-if="s.scanning"> A scan is running now.</template></p>
    </div>
    <div class="tablewrap" tabindex="0" role="group" aria-label="Parts of the system table">
      <table class="t">
        <caption class="sr-only">Each part of the system and whether it is working</caption>
        <thead><tr><th scope="col">Part</th><th scope="col">What it does</th><th scope="col">Now</th></tr></thead>
        <tbody>
          <tr v-for="p in parts" :key="p.name">
            <th scope="row">{{ p.name }}</th>
            <td>{{ p.what }}</td>
            <td style="font-weight: 700" class="nowrap"><span aria-hidden="true">{{ p.state === "working" ? "●" : "▲" }}</span> {{ p.state === "working" ? "Working" : "Down" }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="small muted" style="margin-top: 1rem">a11yblick {{ s.version }}.<template v-if="me?.user.role === 'admin'"> <NuxtLink to="/admin/system">More for admins: alerts, the worker’s report, the data files</NuxtLink></template></p>
  </div>
</template>
