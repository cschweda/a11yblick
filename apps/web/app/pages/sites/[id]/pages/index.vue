<script setup lang="ts">
import type { PageRow } from "@a11yblick/db";
import type { Progress, Scanning } from "../../../../composables/scan";

const id = useSiteId();
const route = useRoute();
const { data, reread } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; canEdit: boolean; scanning: Scanning | null; progress: Progress; total: number; leftOut: number; rows: PageRow[]; pageSize: number }>(`/api/sites/${id}/pages`, () => ({ ...route.query }));
const start = useListStart(() => data.value.pageSize);
const sort = computed(() => (typeof route.query.sort === "string" ? route.query.sort : "failed"));
const dir = computed<"asc" | "desc">(() => (route.query.dir === "asc" || route.query.dir === "desc" ? route.query.dir : ["url", "status", "score"].includes(sort.value) ? "asc" : "desc"));
const csv = computed(() => {
  const query = new URLSearchParams(Object.entries(route.query).filter((e): e is [string, string] => typeof e[1] === "string" && e[0] !== "page"));
  return `/api/sites/${id}/export/pages.csv${query.size ? `?${query}` : ""}`;
});
// Each page has a button that scans it again; asked for several, they become one scan.
const rescanned = ref(false);
const { scanning, scans, asked: look } = useScanning(data, reread, () => (rescanned.value = true));
const asked = () => {
  rescanned.value = false;
  return look();
};
const STATUSES = ["scanned", "unstable", "failed", "blocked", "gone", "redirected-out", "not-html", "skipped", "not-scanned"];
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Pages" :files="[{ to: csv, label: 'Download this list' }]" />
    <RescanMany v-if="data.canEdit" :site-id="data.site.id" @asked="asked" />
    <div class="filters">
      <FilterSelect name="status" label="Status" all="The site’s pages" :options="[{ value: 'left-out', label: 'Addresses left out (in no score)' }, { value: 'unread', label: 'Could not be read (in no score)' }, { value: 'covered', label: 'Not fully tested: a box was in front' }, { value: 'unfinished', label: 'A test did not finish' }, { value: 'set-aside', label: 'Set aside by an admin' }, ...STATUSES.map((s) => ({ value: s, label: stateOf(s).word }))]" />
      <FilterSearch label="Address contains" />
    </div>
    <p class="small muted" role="status" style="padding-bottom: 0.75rem">{{ plural(data.total, "page") }} match. <template v-if="route.query.status === 'unread'">These are the pages no scan has managed to read. They are in no figure, and while there are any the site’s score is provisional. Each row says why; open a page to scan it again, or, as an admin, to set it aside.</template><template v-else-if="route.query.status === 'set-aside'">An admin set these pages aside because no scan could read them. They are not counted among the site’s pages, they are in no figure, and scans leave them alone. Open a page to put it back once it is fixed.</template><template v-else-if="route.query.status === 'covered'">These pages opened with a box in front of them, such as a welcome message, that switched off the rest of the page. They are in the score, but they were not fully tested. To test them, name the button that closes the box in the site’s settings and scan again.</template><template v-else-if="route.query.status === 'left-out' || route.query.status === 'skipped'">These are not pages of their own, scans leave them out, or they lead to no web page of this site any more: each row says why. They are in no figure.</template><template v-else>Only pages whose latest result is “Scanned” are in the score.<template v-if="data.leftOut"> Not listed: <NuxtLink :to="{ query: { ...route.query, status: 'left-out', page: undefined } }">{{ plural(data.leftOut, "address", "addresses") }} left out</NuxtLink>, such as a second spelling of a page listed here. They are in no figure.</template></template><template v-if="data.canEdit"> Changed a page? “Scan this page again”, under its address, scans that one page now. The icon after the address opens the page itself.</template></p>
    <NeedsLevel v-if="!data.canEdit" class="noprint" can="Scanning a page again" level="Editor" style="margin-bottom: 0.75rem" />
    <ScanNote :scanning="scanning" :done="rescanned" what="This list" />
    <Pager above :total="data.total" :page-size="data.pageSize" what="pages" />
    <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Pages. Column headers sort the table.</caption>
        <thead>
          <tr>
            <th scope="col" class="count">No.</th>
            <SortTh field="url" :current="sort" :dir="dir">Page</SortTh>
            <SortTh field="status" :current="sort" :dir="dir">Status</SortTh>
            <SortTh field="failed" numeric :current="sort" :dir="dir">Criteria failing</SortTh>
            <SortTh field="issues" numeric :current="sort" :dir="dir">Open issues</SortTh>
            <SortTh field="review" numeric :current="sort" :dir="dir">Needs review</SortTh>
            <SortTh field="score" numeric first-dir="asc" :current="sort" :dir="dir">Criteria passing</SortTh>
            <SortTh field="scanned" :current="sort" :dir="dir" first-dir="desc">Last scanned</SortTh>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(p, nth) in data.rows" :key="p.id">
            <td class="count num">{{ fmtInt(start + nth + 1) }}</td>
            <th scope="row" class="url"><PageCell :id="p.id" :url="p.url" :can-scan="data.canEdit && !p.setAside" :scanning="scanning" :scans="scans" words @asked="asked" /></th>
            <td><StateWord :value="p.status" /><div v-if="p.setAside" class="small"><strong>Set aside</strong> <AppTime :at="p.setAside.at" format="short" /><template v-if="p.setAside.reason">: {{ p.setAside.reason }}</template></div><div v-if="p.status && p.status !== 'scanned' && p.included" class="small muted">Scored from its last good scan</div><div v-if="p.status !== 'scanned'" class="small why">{{ whyNotRead(p.status, p.reason, p.httpStatus) }} <NuxtLink :to="`/pages/${p.id}#history`">Its history<span class="sr-only">: {{ p.url }}</span></NuxtLink></div></td>
            <td class="r" :class="countTone(p.failedCriteria, 'bad')"><NuxtLink :to="`/pages/${p.id}`">{{ fmtInt(p.failedCriteria) }}<span class="sr-only"> criteria failing: {{ p.url }}</span></NuxtLink></td>
            <td class="r" :class="countTone(p.openIssues, 'bad')"><NuxtLink :to="`/pages/${p.id}`">{{ fmtInt(p.openIssues) }}<span class="sr-only"> open issues: {{ p.url }}</span></NuxtLink></td>
            <td class="r" :class="countTone(p.needsReview, 'caution')"><NuxtLink :to="{ path: `${sitePath(id)}/review`, query: { onpage: p.id } }">{{ fmtInt(p.needsReview) }}<span class="sr-only"> to review: {{ p.url }}</span></NuxtLink></td>
            <td class="r">{{ fmtScore(p.pageScore) }}</td>
            <td><AppTime :at="p.lastScanned" format="short" /></td>
          </tr>
          <tr v-if="data.rows.length === 0"><td colspan="8">No page matches.</td></tr>
        </tbody>
      </table>
    </div>
    <Pager :total="data.total" :page-size="data.pageSize" what="pages" />
  </div>
</template>
