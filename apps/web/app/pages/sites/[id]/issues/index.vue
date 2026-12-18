<script setup lang="ts">
import type { IssueRow } from "@a11yblick/db";

const id = Number(useRoute().params.id);
const route = useRoute();
const { data } = await usePageData<{ site: { id: number; name: string }; canEdit: boolean; total: number; rows: IssueRow[]; pageSize: number; criteria: { id: string; title: string }[] }>(`/api/sites/${id}/issues`, () => ({ ...route.query }));
const sort = computed(() => (typeof route.query.sort === "string" ? route.query.sort : "points"));
const dir = computed<"asc" | "desc">(() => (route.query.dir === "asc" || route.query.dir === "desc" ? route.query.dir : ["points", "pages", "occurrences"].includes(sort.value) ? "desc" : "asc"));
const csv = (name: string) => {
  const query = new URLSearchParams(Object.entries(route.query).filter((e): e is [string, string] => typeof e[1] === "string" && e[0] !== "page"));
  return `/api/sites/${id}/export/${name}.csv${query.size ? `?${query}` : ""}`;
};
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Issues" />
    <div class="filters">
      <FilterSelect name="state" label="State" fallback="open" :options="[{ value: 'open', label: 'Open' }, { value: 'fixed', label: 'Fixed' }, { value: 'acknowledged', label: 'Acknowledged' }, { value: 'false-positive', label: 'False positive' }, { value: 'page-gone', label: 'Page gone' }, { value: 'all', label: 'All' }]" />
      <FilterSelect name="scored" label="Counts toward the score" fallback="yes" :options="[{ value: 'yes', label: 'Yes: WCAG 2.1 A or AA' }, { value: 'no', label: 'No: reported only' }, { value: 'all', label: 'Either' }]" />
      <FilterSelect name="owner" label="Whose" all="Anyone's" :options="[{ value: 'content', label: 'Likely content' }, { value: 'code', label: 'Likely code' }]" />
      <FilterSelect name="level" label="Level" all="Any" :options="[{ value: 'A', label: 'A' }, { value: 'AA', label: 'AA' }, { value: 'other', label: 'Not A or AA' }]" />
      <FilterSelect name="criterion" label="Success criterion" all="Any" :options="data.criteria.map((c) => ({ value: c.id, label: `${c.id} ${c.title}` }))" />
      <FilterSelect name="engine" label="Found by" all="Either engine" :options="[{ value: 'both', label: 'Alfa and axe-core' }, { value: 'alfa', label: 'Alfa only' }, { value: 'axe', label: 'axe-core only' }]" />
      <FilterSelect name="label" label="Label" all="Any" :options="[{ value: 'new', label: 'New' }, { value: 'regressed', label: 'Came back' }, { value: 'engine-update', label: 'From an engine update' }]" />
      <FilterSearch label="Search issues" />
    </div>
    <div style="display: flex; flex-wrap: wrap; gap: 0.5rem 1.5rem; justify-content: space-between; padding-bottom: 0.75rem" class="small">
      <span class="muted" role="status">{{ plural(data.total, "issue") }} match.</span>
      <span>Download CSV: <a :href="csv('issues')">issues</a>, <a :href="csv('occurrences')">every occurrence</a></span>
    </div>
    <div class="tablewrap">
      <table class="t">
        <caption class="sr-only">Issues. Column headers sort the table.</caption>
        <thead>
          <tr>
            <SortTh field="title" :current="sort" :dir="dir">Issue</SortTh>
            <SortTh field="criteria" :current="sort" :dir="dir">Success criteria</SortTh>
            <SortTh field="owner" :current="sort" :dir="dir">Whose</SortTh>
            <th scope="col">Found by</th>
            <SortTh field="state" :current="sort" :dir="dir">State</SortTh>
            <SortTh field="pages" numeric :current="sort" :dir="dir">Pages</SortTh>
            <SortTh field="occurrences" numeric :current="sort" :dir="dir">Elements</SortTh>
            <SortTh field="points" numeric :current="sort" :dir="dir">Points if fixed</SortTh>
            <SortTh field="first" :current="sort" :dir="dir">First seen</SortTh>
          </tr>
        </thead>
        <tbody>
          <tr v-for="i in data.rows" :key="i.id">
            <th scope="row" class="wide">
              <NuxtLink :to="`/issues/${i.id}`">{{ i.title }}</NuxtLink>
              <div class="mono muted" style="font-weight: 400">{{ i.check }}</div>
              <div v-if="i.label || !i.scored" class="small" style="font-weight: 400; margin-top: 0.2rem">
                <span v-if="i.label" class="tag tag-strong">{{ i.label === "regressed" ? "Came back" : i.label === "engine-update" ? "From an engine update" : "New" }}</span>
                <span v-if="!i.scored" class="tag" style="margin-left: 0.3rem">Not scored</span>
              </div>
            </th>
            <td class="num">{{ i.criteria.join(", ") || "—" }}<span v-if="i.level" class="muted"> ({{ i.level }})</span></td>
            <td>{{ ownerWord(i.owner) }}</td>
            <td>{{ foundByWord(i.foundBy) }}</td>
            <td><StateWord :value="i.state" /></td>
            <td class="r">{{ fmtInt(i.pages) }}</td>
            <td class="r">{{ fmtInt(i.openOccurrences) }}</td>
            <td class="r">{{ i.scored && i.state === "open" ? fmtPoints(i.pointsAlone) : "—" }}</td>
            <td><AppTime :at="i.firstSeen" format="date" /></td>
          </tr>
          <tr v-if="data.rows.length === 0"><td colspan="9">No issue matches these filters.</td></tr>
        </tbody>
      </table>
    </div>
    <Pager :total="data.total" :page-size="data.pageSize" what="issues" />
  </div>
</template>
