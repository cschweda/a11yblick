<script setup lang="ts">
const mayDownload = useMayDownload();
import type { CriterionRow } from "@a11yblick/db";

const id = Number(useRoute().params.id);
const route = useRoute();
const { data } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; rows: CriterionRow[] }>(`/api/sites/${id}/criteria`);
const STATUSES = ["failing", "needs review", "passing", "settled by a person", "not applicable", "not testable automatically"] as const;
const status = computed(() => (typeof route.query.status === "string" ? route.query.status : ""));
const level = computed(() => (typeof route.query.level === "string" ? route.query.level : ""));
const rows = computed(() => data.value.rows.filter((r) => (!status.value || r.status === status.value) && (!level.value || r.level === level.value)));
const counts = computed(() => Object.fromEntries(STATUSES.map((s) => [s, data.value.rows.filter((r) => r.status === s).length])));
// The four principles of WCAG: the first number of a criterion.
const PRINCIPLES = { 1: "Perceivable", 2: "Operable", 3: "Understandable", 4: "Robust" } as const;
const principles = computed(() => ([1, 2, 3, 4] as const).map((n) => ({ n, name: PRINCIPLES[n], rows: rows.value.filter((r) => r.id.startsWith(`${n}.`)) })).filter((p) => p.rows.length));
const TONE: Partial<Record<(typeof STATUSES)[number], string>> = { failing: "tone-bad", "needs review": "tone-caution", passing: "tone-good" };
const set = (key: string, event: Event) => navigateTo({ query: { ...route.query, [key]: (event.target as HTMLSelectElement).value || undefined } });
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Success criteria" />
    <p class="lede" style="padding-top: 1.75rem">
      Every WCAG 2.1 level A and AA success criterion, and where this site stands on it.
    </p>
    <section class="panel" aria-label="How many criteria are in each state">
      <dl class="facts">
        <div v-for="s in STATUSES" :key="s"><dt>{{ stateOf(s).word }}</dt><dd class="figure" :class="counts[s] ? TONE[s] : ''"><NuxtLink :to="{ query: { ...route.query, status: s } }" class="plain">{{ fmtInt(counts[s]) }}<span class="sr-only"> criteria: {{ stateOf(s).word }}</span></NuxtLink></dd></div>
      </dl>
    </section>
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
            <th scope="col" class="count">No.</th>
            <th scope="col">Criterion</th>
            <th scope="col">Level</th>
            <th scope="col">Status</th>
            <th scope="col" class="r">Pages failing</th>
            <th scope="col" class="r">Pages passing</th>
            <th scope="col" class="r">Pages waiting for a person</th>
            <th scope="col" class="r">Pages settled by a person</th>
            <th scope="col" class="r">Open issues</th>
          </tr>
        </thead>
        <tbody v-for="p in principles" :key="p.n">
          <tr class="break"><th scope="rowgroup" colspan="9">{{ p.n }}. {{ p.name }} <span class="muted">{{ plural(p.rows.length, "criterion", "criteria") }}</span></th></tr>
          <tr v-for="c in p.rows" :key="c.id" :id="`sc-${c.id}`">
            <td class="count num">{{ fmtInt(rows.indexOf(c) + 1) }}</td>
            <th scope="row" class="wide">
              <span class="num">{{ c.id }}</span> {{ c.title }}
              <div class="small" style="font-weight: 400"><a :href="c.understanding" rel="noreferrer">Understanding {{ c.id }}<span class="sr-only"> {{ c.title }}</span> (W3C)</a></div>
            </th>
            <td>{{ c.level }}</td>
            <td><StateWord :value="c.status" /></td>
            <td class="r" :class="c.pagesFailing > 0 ? 'tone-bad' : ''"><NuxtLink v-if="c.pagesFailing" :to="`/sites/${id}/issues?owner=all&criterion=${c.id}`">{{ fmtInt(c.pagesFailing) }}<span class="sr-only"> pages failing {{ c.id }}: the issues</span></NuxtLink><span v-else class="muted">0</span></td>
            <td class="r"><NuxtLink v-if="c.pagesPassing" :to="{ path: `/sites/${id}/engines`, query: { engine: 'score', outcome: 'passed', criterion: c.id } }">{{ fmtInt(c.pagesPassing) }}<span class="sr-only"> pages passing {{ c.id }}: the checks</span></NuxtLink><span v-else class="muted">0</span></td>
            <td class="r" :class="countTone(c.pagesWaiting, 'caution')">
              <NuxtLink v-if="c.pagesWaiting" :to="{ path: `/sites/${id}/engines`, query: { engine: 'score', outcome: 'cantTell', criterion: c.id } }">{{ fmtInt(c.pagesWaiting) }}<span class="sr-only"> pages waiting for a person for {{ c.id }}</span></NuxtLink><span v-else class="muted">0</span>
            </td>
            <td class="r">
              <NuxtLink v-if="c.pagesSettled" :to="{ path: `/sites/${id}/engines`, query: { engine: 'score', outcome: 'settled', criterion: c.id } }">{{ fmtInt(c.pagesSettled) }}<span class="sr-only"> pages settled by a person for {{ c.id }}</span></NuxtLink><span v-else class="muted">0</span>
            </td>
            <td class="r">
              <NuxtLink v-if="c.issues" :to="`/sites/${id}/issues?owner=all&criterion=${c.id}`">{{ fmtInt(c.issues) }}</NuxtLink><span v-else class="muted">0</span>
            </td>
          </tr>
        </tbody>
        <tbody v-if="rows.length === 0"><tr><td colspan="9">No criterion matches.</td></tr></tbody>
      </table>
    </div>
  </div>
</template>
