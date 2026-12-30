<script setup lang="ts">
import type { ScanListRow, SiteStatus } from "@a11yblick/db";

const id = useSiteId();
const route = useRoute();
const { data, refresh } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; canEdit: boolean; isAdmin: boolean; total: number; rows: ScanListRow[]; pageSize: number; status: SiteStatus }>(`/api/sites/${id}/scans`, () => ({ page: route.query.page }));
const start = useListStart(() => data.value.pageSize);
const { statuses } = useLive();
const status = computed(() => statuses.value[id] ?? data.value.status);
watch(() => `${status.value.current?.scanId}:${status.value.current?.state}`, () => void refresh());
const problems = (row: ScanListRow) => Object.entries(row.byStatus).filter(([s, n]) => s !== "scanned" && n > 0);
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Scans" :files="[{ to: `/api/sites/${data.site.id}/export/scans.csv`, label: 'Download this list' }]" />
    <section class="section panel"><ScanStatus :status="status" detailed /></section>
    <Pager above :total="data.total" :page-size="data.pageSize" what="scans" />
    <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Every scan of this site, newest first</caption>
        <thead>
          <tr><th scope="col" class="count">No.</th><th scope="col">Started</th><th scope="col">Kind</th><th scope="col">State</th><th scope="col" class="r">Pages</th><th scope="col">Pages not scanned</th><th scope="col" class="r">Score after</th><th scope="col">Asked for by</th></tr>
        </thead>
        <tbody>
          <tr v-for="(s, nth) in data.rows" :key="s.id">
            <td class="count num">{{ fmtInt(start + nth + 1) }}</td>
            <th scope="row"><NuxtLink :to="`/scans/${s.id}`"><AppTime :at="s.startedAt" /></NuxtLink></th>
            <td>{{ scanTypeWord(s.type) }}</td>
            <td>
              <StateWord :value="s.state" />
              <div v-if="s.state === 'cancelled' || s.state === 'failed'" class="small muted">Did not change the score</div>
              <div v-for="n in s.notes" :key="n" class="small muted">{{ n }}</div>
            </td>
            <td class="r"><NuxtLink :to="`/scans/${s.id}`">{{ fmtInt(s.pagesDone) }}<span class="sr-only"> pages in this scan</span></NuxtLink><span v-if="s.pagesFound !== s.pagesDone" class="muted"> of {{ fmtInt(s.pagesFound) }}</span></td>
            <td><span v-for="([st, n], i) in problems(s)" :key="st">{{ i ? ", " : "" }}<NuxtLink :to="`/scans/${s.id}?status=${st}`">{{ fmtInt(n) }} {{ stateOf(st).word.toLowerCase() }}</NuxtLink></span><span v-if="problems(s).length === 0" class="muted">None</span></td>
            <td class="r"><NuxtLink v-if="s.state === 'completed'" :to="`/scans/${s.id}`" :data-band="scoreBand(s.score)">{{ fmtScore(s.score) }}<span class="sr-only">: this scan</span></NuxtLink><span v-else>—</span></td>
            <td class="small">{{ s.trigger === "schedule" ? "The schedule" : s.requestedBy.join(", ") || s.trigger }}</td>
          </tr>
          <tr v-if="data.rows.length === 0"><td colspan="8">No scan yet.</td></tr>
        </tbody>
      </table>
    </div>
    <Pager :total="data.total" :page-size="data.pageSize" what="scans" />
  </div>
</template>
