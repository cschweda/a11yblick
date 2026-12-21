<script setup lang="ts">
const mayDownload = useMayDownload();
import type { SiteStatus, SiteSummary } from "@a11yblick/db";

useHead({ title: "Sites · a11yblick" });
const { data, refresh } = await usePageData<{ sites: (SiteSummary & { status: SiteStatus })[]; canAdd: boolean; workerHeartbeat: string | null }>("/api/sites");
const { statuses } = useLive();
const names = useState<Record<number, string>>("site-names", () => ({}));
names.value = Object.fromEntries(data.value.sites.map((s) => [s.id, s.name]));
const statusOf = (site: { id: number; status: SiteStatus }) => statuses.value[site.id] ?? site.status;

// A scan ending changes scores: fetch the list again when any site goes quiet.
const running = computed(() => data.value.sites.filter((s) => statusOf(s).current).length);
watch(running, (now, before) => {
  if (now < before) void refresh();
});

const adding = ref(false);
const form = reactive({ name: "", baseUrl: "" });
const error = ref("");
const busy = ref(false);
async function add() {
  busy.value = true;
  error.value = "";
  try {
    const { id } = await api<{ id: number }>("/api/sites", { method: "POST", body: { ...form } });
    await navigateTo(`/sites/${id}/settings?new=1`);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div>
    <div style="padding: 2.25rem 0 2rem; display: flex; flex-wrap: wrap; gap: 1rem 2rem; align-items: end; justify-content: space-between">
      <div>
        <p class="label">{{ plural(data.sites.length, "site") }}</p>
        <h1>Sites</h1>
      </div>
      <UButton v-if="data.canAdd && !adding" size="lg" @click="adding = true">Add a site</UButton>
    </div>

    <section v-if="adding" class="section" aria-labelledby="add-h" style="border-top: 2px solid var(--rule-strong)">
      <h2 id="add-h">Add a site</h2>
      <form class="form" @submit.prevent="add">
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div class="field">
          <label for="site-name">Name</label>
          <input id="site-name" v-model="form.name" class="inp full" required maxlength="200" />
        </div>
        <div class="field">
          <label for="site-url">Address</label>
          <input id="site-url" v-model="form.baseUrl" class="inp full" type="url" required placeholder="https://www.example.gov/" aria-describedby="site-url-hint" />
          <p id="site-url-hint" class="hint">The page the crawl starts from. Pages on the same host, at or under this address, are in scope. You can change the scope, the schedule and the limits next.</p>
        </div>
        <div style="display: flex; gap: 0.75rem">
          <UButton type="submit" :disabled="busy">Add the site</UButton>
          <UButton type="button" color="neutral" variant="outline" @click="adding = false">Cancel</UButton>
        </div>
      </form>
    </section>

    <p v-if="data.sites.length === 0 && !adding" class="lede" style="padding: 2rem 0">
      {{ data.canAdd ? "No sites yet. Add one to start scanning." : "You have not been given access to any site yet. Ask an admin." }}
    </p>

    <div v-if="data.sites.length" class="tablewrap">
      <table class="t">
        <caption class="sr-only">Sites, with each one's Automated WCAG 2.1 AA score, open issues and scan status</caption>
        <thead>
          <tr>
            <th scope="col">Site</th>
            <th scope="col" class="r">Automated WCAG 2.1 AA score</th>
            <th scope="col" style="width: 11rem">Trend</th>
            <th scope="col" class="r">Open issues<br />content / code</th>
            <th scope="col" class="r">Pages</th>
            <th scope="col" class="wide">Scans</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="site in data.sites" :key="site.id">
            <th scope="row">
              <NuxtLink :to="`/sites/${site.id}`" style="font-size: 1.125rem; font-weight: 650">{{ site.name }}</NuxtLink>
              <div class="small muted" style="font-weight: 400; overflow-wrap: anywhere">{{ site.baseUrl }}</div>
            </th>
            <td class="r">
              <NuxtLink :to="`/sites/${site.id}/record`" class="score-s plain" :data-kind="scoreKind(site)">{{ fmtScore(site.score) }}<span class="sr-only">{{ site.provisional ? " (provisional)" : "" }}: the record of {{ site.name }}</span></NuxtLink>
              <div v-if="site.provisional" class="small"><span class="tag tag-provisional">Provisional</span> <NuxtLink :to="{ path: `/sites/${site.id}/pages`, query: { status: 'unread' } }">{{ plural(site.pagesNotRead, "page") }} not read<span class="sr-only">: {{ site.name }}</span></NuxtLink></div>
              <div v-else-if="site.score === null && site.why" class="small muted">{{ site.why }}</div>
              <div v-if="site.pagesSetAside" class="small"><NuxtLink :to="{ path: `/sites/${site.id}/pages`, query: { status: 'set-aside' } }">{{ plural(site.pagesSetAside, "page") }} set aside<span class="sr-only">: {{ site.name }}</span></NuxtLink></div>
            </td>
            <td><TrendLine :points="site.trend" :height="36" :label="`${site.name}: score`" /></td>
            <td class="r" :class="countTone(site.openIssues.content + site.openIssues.code, 'bad')">
              <NuxtLink :to="`/sites/${site.id}/issues?owner=content`">{{ fmtInt(site.openIssues.content) }}<span class="sr-only"> content issues, {{ site.name }}</span></NuxtLink> / <NuxtLink :to="`/sites/${site.id}/issues?owner=code`">{{ fmtInt(site.openIssues.code) }}<span class="sr-only"> code issues, {{ site.name }}</span></NuxtLink>
              <div v-if="site.openIssues.other" class="small"><NuxtLink :to="`/sites/${site.id}/issues?scored=no`">{{ fmtInt(site.openIssues.other) }} not scored<span class="sr-only">, {{ site.name }}</span></NuxtLink></div>
            </td>
            <td class="r"><NuxtLink :to="`/sites/${site.id}/pages`">{{ fmtInt(site.pagesIncluded) }}<span class="sr-only"> pages, {{ site.name }}</span></NuxtLink></td>
            <td><ScanStatus :status="statusOf(site)" /></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="data.sites.length && mayDownload" class="small" style="padding-top: 1rem"><a href="/api/export/report.csv">Download the report for every site (CSV)</a>: each open issue on each page, with its success criterion, what is wrong and how to fix it.</p>
  </div>
</template>
