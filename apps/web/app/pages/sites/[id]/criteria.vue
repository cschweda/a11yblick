<script setup lang="ts">
const mayDownload = useMayDownload();
import type { CriterionRow } from "@a11yblick/db";

const id = Number(useRoute().params.id);
const route = useRoute();
const { data } = await usePageData<{ site: { id: number; name: string }; rows: CriterionRow[] }>(`/api/sites/${id}/criteria`);
const STATUSES = ["failing", "needs review", "passing", "not applicable", "not testable automatically"] as const;
const status = computed(() => (typeof route.query.status === "string" ? route.query.status : ""));
const level = computed(() => (typeof route.query.level === "string" ? route.query.level : ""));
const rows = computed(() => data.value.rows.filter((r) => (!status.value || r.status === status.value) && (!level.value || r.level === level.value)));
const counts = computed(() => Object.fromEntries(STATUSES.map((s) => [s, data.value.rows.filter((r) => r.status === s).length])));
const set = (key: string, event: Event) => navigateTo({ query: { ...route.query, [key]: (event.target as HTMLSelectElement).value || undefined } });
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Success criteria" />
    <p class="lede" style="padding-top: 1.75rem">
      Every WCAG 2.1 level A and AA success criterion, and where this site stands on it:
      {{ counts.failing }} failing, {{ counts["needs review"] }} need review, {{ counts.passing }} passing, {{ counts["not applicable"] }} not applicable, {{ counts["not testable automatically"] }} that no automated check covers.
    </p>
    <div class="filters">
      <div>
        <label for="f-status">Status</label>
        <select id="f-status" class="sel" :value="status" @change="set('status', $event)">
          <option value="">All</option>
          <option v-for="s in STATUSES" :key="s" :value="s">{{ stateOf(s).word }}</option>
        </select>
      </div>
      <div>
        <label for="f-level">Level</label>
        <select id="f-level" class="sel" :value="level" @change="set('level', $event)">
          <option value="">A and AA</option>
          <option value="A">A</option>
          <option value="AA">AA</option>
        </select>
      </div>
      <a v-if="mayDownload" :href="`/api/sites/${id}/export/success-criteria.csv`" style="margin-left: auto">Download CSV</a>
    </div>
    <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Success criteria: {{ rows.length }} shown</caption>
        <thead>
          <tr>
            <th scope="col">Criterion</th>
            <th scope="col">Level</th>
            <th scope="col">Status</th>
            <th scope="col" class="r">Pages failing</th>
            <th scope="col" class="r">Pages passing</th>
            <th scope="col" class="r">Pages to review</th>
            <th scope="col" class="r">Open issues</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in rows" :key="c.id" :id="`sc-${c.id}`">
            <th scope="row" class="wide">
              <span class="num">{{ c.id }}</span> {{ c.title }}
              <div class="small" style="font-weight: 400"><a :href="c.understanding" rel="noreferrer">Understanding {{ c.id }}<span class="sr-only"> {{ c.title }}</span> (W3C)</a></div>
            </th>
            <td>{{ c.level }}</td>
            <td><StateWord :value="c.status" /></td>
            <td class="r" :class="c.pagesFailing > 0 ? 'tone-bad' : ''"><NuxtLink :to="`/sites/${id}/issues?criterion=${c.id}`">{{ fmtInt(c.pagesFailing) }}<span class="sr-only"> pages failing {{ c.id }}: the issues</span></NuxtLink></td>
            <td class="r"><NuxtLink :to="{ path: `/sites/${id}/engines`, query: { engine: 'axe', outcome: 'passed', criterion: c.id } }">{{ fmtInt(c.pagesPassing) }}<span class="sr-only"> pages passing {{ c.id }}: the checks</span></NuxtLink></td>
            <td class="r" :class="countTone(c.pagesReview, 'caution')">
              <NuxtLink v-if="c.pagesReview" :to="`/sites/${id}/review?criterion=${c.id}`">{{ fmtInt(c.pagesReview) }}</NuxtLink><template v-else>0</template>
            </td>
            <td class="r">
              <NuxtLink v-if="c.issues" :to="`/sites/${id}/issues?criterion=${c.id}`">{{ fmtInt(c.issues) }}</NuxtLink><template v-else>0</template>
            </td>
          </tr>
          <tr v-if="rows.length === 0"><td colspan="7">No criterion matches.</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
