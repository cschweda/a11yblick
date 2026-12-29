<script setup lang="ts">
const mayDownload = useMayDownload();
import type { IssueGroup, IssueRow } from "@a11yblick/db";
import type { Progress, Scanning } from "../../../../composables/scan";

const id = Number(useRoute().params.id);
const route = useRoute();
const { data, reread } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; canEdit: boolean; alsoShow: string[]; scanning: Scanning | null; progress: Progress; where: Record<number, { id: number; url: string }[]>; total: number; rows: IssueRow[]; groups: IssueGroup[] | null; pageSize: number; criteria: { id: string; title: string }[] }>(`/api/sites/${id}/issues`, () => ({ ...route.query }));
const start = useListStart(() => data.value.pageSize);
// Fixed it? Each open issue has a button that scans its pages again; asked
// for several, they become one scan. The list is read again when it ends.
const rescanned = ref(false);
const { scanning, scans, asked: look } = useScanning(data, reread, () => (rescanned.value = true));
const asked = () => {
  rescanned.value = false;
  return look();
};
const mayRescan = (i: IssueRow) => data.value.canEdit && (i.state === "open" || i.state === "acknowledged") && i.openOccurrences > 0;
const sort = computed(() => (typeof route.query.sort === "string" ? route.query.sort : "points"));
const dir = computed<"asc" | "desc">(() => (route.query.dir === "asc" || route.query.dir === "desc" ? route.query.dir : ["points", "pages", "occurrences"].includes(sort.value) ? "desc" : "asc"));
const csv = (name: string) => {
  const query = new URLSearchParams(Object.entries(route.query).filter((e): e is [string, string] => typeof e[1] === "string" && e[0] !== "page" && e[0] !== "group"));
  return `/api/sites/${id}/export/${name}.csv${query.size ? `?${query}` : ""}`;
};
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Issues" />
    <div class="filters">
      <FilterSelect name="group" label="Show" fallback="criterion" :options="[{ value: 'criterion', label: 'Grouped by success criterion' }, { value: 'none', label: 'One sortable table' }]" />
      <FilterSelect name="state" label="State" fallback="open" :options="[{ value: 'open', label: 'Open' }, { value: 'fixed', label: 'Fixed' }, { value: 'not-reported', label: 'No longer reported' }, { value: 'acknowledged', label: 'Acknowledged' }, { value: 'false-positive', label: 'False positive' }, { value: 'page-gone', label: 'Page gone' }, { value: 'all', label: 'All' }]" />
      <FilterSelect v-if="data.alsoShow.length" name="scored" label="Counts toward the score" fallback="yes" :options="[{ value: 'yes', label: 'Yes: WCAG 2.1 A or AA' }, { value: 'no', label: 'No: reported only' }, { value: 'all', label: 'Either' }]" />
      <FilterSelect name="owner" label="Whose" fallback="own" :options="[{ value: 'own', label: 'The site’s own' }, { value: 'content', label: 'Likely content' }, { value: 'code', label: 'Likely code' }, { value: 'other', label: 'Not sorted' }, { value: 'third-party', label: 'Third-party content only' }, { value: 'all', label: 'All, third-party content included' }]" />
      <FilterSelect name="level" label="Level" all="Any" :options="[{ value: 'A', label: 'A' }, { value: 'AA', label: 'AA' }, ...(data.alsoShow.length ? [{ value: 'other', label: 'Not A or AA' }] : [])]" />
      <FilterSelect name="criterion" label="Success criterion" all="Any" :options="data.criteria.map((c) => ({ value: c.id, label: `${c.id} ${c.title}` }))" />
      <FilterSelect name="engine" label="Found by" all="Either engine" :options="[{ value: 'both', label: 'Alfa and axe-core' }, { value: 'alfa', label: 'Alfa only' }, { value: 'axe', label: 'axe-core only' }, { value: 'own', label: 'a11yblick’s own check' }]" />
      <FilterSelect name="label" label="Label" all="Any" :options="[{ value: 'new', label: 'New' }, { value: 'regressed', label: 'Came back' }, { value: 'engine-update', label: 'From an engine update' }]" />
      <FilterSearch label="Search issues" />
    </div>
    <div style="display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem; justify-content: space-between; align-items: center; padding-bottom: 0.75rem" class="small">
      <span class="muted" role="status">{{ plural(data.total, "issue") }} match.</span>
      <span v-if="mayDownload" style="display: flex; flex-wrap: wrap; gap: 0.5rem"><UButton :to="csv('report')" external download color="neutral" variant="outline">Download the full CSV</UButton><UButton :to="csv('issues')" external download color="neutral" variant="outline">One row per issue (CSV)</UButton></span>
    </div>
    <p v-if="!route.query.owner || route.query.owner === 'own'" style="max-width: 70ch; margin: 0 0 0.75rem">This list has only what can be fixed in the site’s own content and code. What fails inside a map, a chart, a video or a form from another address is listed under <NuxtLink :to="`/sites/${id}/others`">Third-party content</NuxtLink>.</p>
    <p class="small muted" style="max-width: 70ch; margin: 0 0 0.75rem">Each issue below is a group: elements with the same problem, written the same way in the page’s code. One problem can therefore be listed more than once, and one group can be on many pages. The pages and elements say how much there is to fix. Under them is what a scan has already found fixed.</p>
    <p v-if="mayDownload" class="small muted" style="max-width: 70ch; margin: 0 0 0.75rem">The full CSV has a row for every element: its page, its HTML, the success criterion, what is wrong, what the engines said and how to fix it. Each row makes sense by itself, so the file can be given to a developer or an AI assistant as it is. Both files follow the filters above.</p>

    <p v-if="data.canEdit" class="small muted" style="max-width: 70ch; margin: 0 0 0.75rem">Fixed something? <strong>Scan again</strong> beside an issue reads the pages it is on now, without waiting for the schedule. What is fixed is marked fixed, and the score moves with it and is kept in the site’s record. Ask for several and they run as one scan.</p>
    <ScanNote :scanning="scanning" :done="rescanned" what="This list" />

    <template v-if="data.groups">
      <p v-if="data.groups.length === 0" style="padding: 1.5rem 0">No issue matches these filters.</p>
      <nav v-if="data.groups.length > 3" aria-label="Success criteria with issues" class="small" style="padding-bottom: 1.25rem">
        <ul class="jump">
          <li v-for="g in data.groups" :key="g.criterion ?? 'other'"><a :href="`#c-${g.criterion ?? 'other'}`">{{ g.criterion ?? "Not scored" }}</a> <span class="muted num">{{ fmtInt(g.issues.length) }}</span></li>
        </ul>
      </nav>
      <section v-for="g in data.groups" :id="`c-${g.criterion ?? 'other'}`" :key="g.criterion ?? 'other'" class="group panel" :aria-labelledby="`h-${g.criterion ?? 'other'}`">
        <div class="group-head">
          <h2 :id="`h-${g.criterion ?? 'other'}`">
            <span v-if="g.criterion" class="num">{{ g.criterion }}&nbsp;</span>{{ g.title }}<span v-if="g.level" class="muted" style="font-weight: 400"> · Level {{ g.level }}</span>
          </h2>
          <p class="small muted">
            <strong>{{ plural(g.pages, "page") }}, {{ plural(g.elements, "element") }}</strong><template v-if="g.issues.length > 1">, in {{ fmtInt(g.issues.length) }} groups</template>.
            <a v-if="g.understanding" :href="g.understanding" rel="noopener">What the W3C says this criterion requires</a>
            <span v-else>Not required for WCAG 2.1 AA: AAA, WCAG 2.2 and best practices. Never scored.</span>
          </p>
        </div>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t t-issues">
            <caption class="sr-only">Issues failing {{ g.criterion ?? "no WCAG 2.1 A or AA criterion" }} {{ g.title }}</caption>
            <thead>
              <tr>
                <th scope="col" class="count">No.</th>
                <th scope="col">Issue</th>
                <th scope="col">Whose</th>
                <th scope="col">Found by</th>
                <th scope="col">State</th>
                <th scope="col" class="r">Pages</th>
                <th scope="col" class="r">Elements</th>
                <th scope="col" class="r">Points if fixed</th>
                <th v-if="data.canEdit" scope="col">Fixed it?</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(i, nth) in g.issues" :key="i.id">
                <td class="count num">{{ fmtInt(nth + 1) }}</td>
                <th scope="row" class="wide">
                  <NuxtLink :to="`/issues/${i.id}`">{{ i.title }}</NuxtLink>
                  <div class="mono muted" style="font-weight: 400">{{ i.check }}</div>
                  <IssueWhere :issue-id="i.id" :pages="i.pages" :where="data.where[i.id]" :can-scan="data.canEdit" :scanning="scanning" :scans="scans" @asked="asked" />
                  <div v-if="i.label || !i.scored || i.criteria.length > 1" class="small" style="font-weight: 400; margin-top: 0.2rem">
                    <span v-if="i.label" class="tag tag-strong">{{ i.label === "regressed" ? "Came back" : i.label === "engine-update" ? "From an engine update" : "New" }}</span>
                    <span v-if="!i.scored" class="tag" style="margin-left: 0.3rem">Not required for AA</span>
                    <span v-if="i.criteria.length > 1" class="muted" style="margin-left: 0.3rem">Also under {{ i.criteria.filter((c) => c !== g.criterion).join(", ") }}</span>
                  </div>
                </th>
                <td><template v-if="i.embedded.length"><strong class="tone-third">Third party: {{ i.embedded.map((e) => e.name ?? e.host).join(", ") }}</strong><div class="small muted">Embedded content</div></template><template v-else>{{ ownerWord(i.owner) }}</template></td>
                <td>{{ foundByWord(i.foundBy) }}</td>
                <td><StateWord :value="i.state" /></td>
                <td class="r" :class="countTone(i.pages, 'bad')"><NuxtLink :to="`/issues/${i.id}`" :aria-label="`${fmtInt(i.pages)} pages with: ${i.title}`">{{ fmtInt(i.pages) }}</NuxtLink><div v-if="i.fixedPages" class="small muted">{{ fmtInt(i.fixedPages) }} cleared</div></td>
                <td class="r" :class="countTone(i.openOccurrences, 'bad')"><NuxtLink :to="`/issues/${i.id}`" :aria-label="`${fmtInt(i.openOccurrences)} elements with: ${i.title}`">{{ fmtInt(i.openOccurrences) }}</NuxtLink><div v-if="i.fixedOccurrences" class="small muted">{{ fmtInt(i.fixedOccurrences) }} fixed</div></td>
                <td class="r">{{ i.scored && i.state === "open" ? fmtPoints(i.pointsAlone) : "—" }}</td>
                <td v-if="data.canEdit"><RescanButton v-if="mayRescan(i)" small :path="`/api/issues/${i.id}/rescan`" label="Scan again" :name="`Scan again: the ${plural(i.pages, 'page')} with ${i.title}`" @asked="asked" /><span v-else class="muted">—</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>

    <template v-else>
    <Pager above :total="data.total" :page-size="data.pageSize" what="issues" />
    <div class="tablewrap">
      <table class="t">
        <caption class="sr-only">Issues. Column headers sort the table.</caption>
        <thead>
          <tr>
            <th scope="col" class="count">No.</th>
            <SortTh field="title" :current="sort" :dir="dir">Issue</SortTh>
            <SortTh field="criteria" :current="sort" :dir="dir">Success criteria</SortTh>
            <SortTh field="owner" :current="sort" :dir="dir">Whose</SortTh>
            <th scope="col">Found by</th>
            <SortTh field="state" :current="sort" :dir="dir">State</SortTh>
            <SortTh field="pages" numeric :current="sort" :dir="dir">Pages</SortTh>
            <SortTh field="occurrences" numeric :current="sort" :dir="dir">Elements</SortTh>
            <SortTh field="points" numeric :current="sort" :dir="dir">Points if fixed</SortTh>
            <SortTh field="first" :current="sort" :dir="dir">First seen</SortTh>
            <th v-if="data.canEdit" scope="col">Fixed it?</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(i, nth) in data.rows" :key="i.id">
            <td class="count num">{{ fmtInt(start + nth + 1) }}</td>
            <th scope="row" class="wide">
              <NuxtLink :to="`/issues/${i.id}`">{{ i.title }}</NuxtLink>
              <div class="mono muted" style="font-weight: 400">{{ i.check }}</div>
              <IssueWhere :issue-id="i.id" :pages="i.pages" :where="data.where[i.id]" :can-scan="data.canEdit" :scanning="scanning" :scans="scans" @asked="asked" />
              <div v-if="i.label || !i.scored" class="small" style="font-weight: 400; margin-top: 0.2rem">
                <span v-if="i.label" class="tag tag-strong">{{ i.label === "regressed" ? "Came back" : i.label === "engine-update" ? "From an engine update" : "New" }}</span>
                <span v-if="!i.scored" class="tag" style="margin-left: 0.3rem">Not required for AA</span>
              </div>
            </th>
            <td class="num">{{ i.criteria.join(", ") || "—" }}<span v-if="i.level" class="muted"> ({{ i.level }})</span></td>
            <td><template v-if="i.embedded.length"><strong class="tone-third">Third party: {{ i.embedded.map((e) => e.name ?? e.host).join(", ") }}</strong><div class="small muted">Embedded content</div></template><template v-else>{{ ownerWord(i.owner) }}</template></td>
            <td>{{ foundByWord(i.foundBy) }}</td>
            <td><StateWord :value="i.state" /></td>
            <td class="r" :class="countTone(i.pages, 'bad')"><NuxtLink :to="`/issues/${i.id}`" :aria-label="`${fmtInt(i.pages)} pages with: ${i.title}`">{{ fmtInt(i.pages) }}</NuxtLink><div v-if="i.fixedPages" class="small muted">{{ fmtInt(i.fixedPages) }} cleared</div></td>
            <td class="r" :class="countTone(i.openOccurrences, 'bad')"><NuxtLink :to="`/issues/${i.id}`" :aria-label="`${fmtInt(i.openOccurrences)} elements with: ${i.title}`">{{ fmtInt(i.openOccurrences) }}</NuxtLink><div v-if="i.fixedOccurrences" class="small muted">{{ fmtInt(i.fixedOccurrences) }} fixed</div></td>
            <td class="r">{{ i.scored && i.state === "open" ? fmtPoints(i.pointsAlone) : "—" }}</td>
            <td><AppTime :at="i.firstSeen" format="date" /></td>
            <td v-if="data.canEdit"><RescanButton v-if="mayRescan(i)" small :path="`/api/issues/${i.id}/rescan`" label="Scan again" :name="`Scan again: the ${plural(i.pages, 'page')} with ${i.title}`" @asked="asked" /><span v-else class="muted">—</span></td>
          </tr>
          <tr v-if="data.rows.length === 0"><td :colspan="data.canEdit ? 11 : 10">No issue matches these filters.</td></tr>
        </tbody>
      </table>
    </div>
    </template>
    <Pager v-if="!data.groups" :total="data.total" :page-size="data.pageSize" what="issues" />
  </div>
</template>
