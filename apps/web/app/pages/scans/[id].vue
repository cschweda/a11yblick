<script setup lang="ts">
import type { ScanListRow, ScanPageRow } from "@a11yblick/db";

const id = Number(useRoute().params.id);
const route = useRoute();
const { data } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; scan: ScanListRow; total: number; pages: ScanPageRow[]; pageSize: number }>(`/api/scans/${id}`, () => ({ page: route.query.page, status: route.query.status }));
const start = useListStart(() => data.value.pageSize);
const scan = computed(() => data.value.scan);
const tz = useTimeZone();
const statuses = computed(() => Object.entries(scan.value.byStatus).filter(([, n]) => n > 0));
</script>

<template>
  <div>
    <SiteHead :site="data.site" :title="`Scan of ${fmtDate(scan.startedAt, tz)}`" :files="[{ to: `/api/sites/${data.site.id}/export/scan.csv?scan=${scan.id}${route.query.status ? `&status=${route.query.status}` : ''}`, label: 'Download the pages of this scan' }]" />
    <section class="section panel">
      <dl class="facts">
        <div><dt>State</dt><dd style="font-weight: 600"><StateWord :value="scan.state" /></dd><dd v-if="scan.pauseReason" class="small">{{ scan.pauseReason }}</dd></div>
        <div><dt>Kind</dt><dd>{{ scanTypeWord(scan.type) }}</dd><dd class="small muted">{{ scan.trigger === "schedule" ? "Scheduled" : `Asked for by ${scan.requestedBy.join(", ") || scan.trigger}` }}</dd></div>
        <div><dt>Pages tried</dt><dd class="figure">{{ fmtInt(scan.pagesDone) }}</dd><dd class="small muted">of {{ fmtInt(scan.pagesFound) }} found</dd></div>
        <div><dt>Score after</dt><dd class="figure" :data-band="scan.state === 'completed' ? scoreBand(scan.score) : undefined">{{ scan.state === "completed" ? fmtScore(scan.score) : "—" }}</dd><dd v-if="scan.state !== 'completed'" class="small muted">Only a completed scan changes the score.</dd></div>
        <div><dt>Finished</dt><dd class="small"><AppTime :at="scan.finishedAt" /></dd></div>
      </dl>
      <p v-for="n in scan.notes" :key="n" class="notice-quiet small" style="margin-top: 1rem">{{ n }}</p>
      <p class="small muted" style="margin-top: 1.25rem">Engines <span class="mono">{{ scan.engines }}</span> · rule map <span class="mono">{{ scan.ruleMap }}</span> · formula <span class="mono"><FormulaLink :formula="scan.formula" bare /></span></p>
    </section>
    <div class="filters">
      <FilterSelect name="status" label="Page status" all="All" :options="statuses.map(([s, n]) => ({ value: s, label: `${stateOf(s).word} (${fmtInt(n)})` }))" />
    </div>
    <Pager above :total="data.total" :page-size="data.pageSize" what="pages" />
    <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Pages this scan visited</caption>
        <thead><tr><th scope="col" class="count">No.</th><th scope="col">Page</th><th scope="col">Status</th><th scope="col">Why</th><th scope="col" class="r">Criteria failing</th><th scope="col" class="r">Needs review</th><th scope="col">At</th></tr></thead>
        <tbody>
          <tr v-for="(p, nth) in data.pages" :key="p.pageId">
            <td class="count num">{{ fmtInt(start + nth + 1) }}</td>
            <th scope="row" class="url"><PageLink :id="p.pageId" :url="p.url" /></th>
            <td><StateWord :value="p.status" /></td>
            <td><template v-if="p.status !== 'scanned'">{{ whyNotRead(p.status, p.reason, p.httpStatus) }}<span v-if="p.reason" class="small muted mono" style="display: block; overflow-wrap: anywhere">{{ p.reason }}</span></template><span v-if="p.httpStatus && p.status !== 'scanned'" class="muted"> HTTP {{ p.httpStatus }}</span></td>
            <td class="r" :class="countTone(p.failed, 'bad')"><NuxtLink :to="`/pages/${p.pageId}`">{{ fmtInt(p.failed) }}<span class="sr-only"> criteria failing: {{ p.url }}</span></NuxtLink></td>
            <td class="r" :class="countTone(p.needsReview, 'caution')"><NuxtLink :to="`/pages/${p.pageId}`">{{ fmtInt(p.needsReview) }}<span class="sr-only"> to review: {{ p.url }}</span></NuxtLink></td>
            <td><AppTime :at="p.at" format="short" /></td>
          </tr>
          <tr v-if="data.pages.length === 0"><td colspan="7">{{ scan.pruned ? "The page-by-page record of this scan is no longer kept. Its counts and its score, above, are." : "No page." }}</td></tr>
        </tbody>
      </table>
    </div>
    <Pager :total="data.total" :page-size="data.pageSize" what="pages" />
  </div>
</template>
