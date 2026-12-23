<script setup lang="ts">
import type { ReviewRow } from "@a11yblick/db";

const id = Number(useRoute().params.id);
const route = useRoute();
const { data, refresh } = await usePageData<{ site: { id: number; name: string }; canEdit: boolean; total: number; rows: ReviewRow[]; pageSize: number }>(`/api/sites/${id}/review`, () => ({ ...route.query }));
const error = ref("");
const said = ref("");
const busy = ref(0);
async function judge(row: ReviewRow, verdict: "pass" | "fail" | "unreviewed") {
  busy.value = row.id;
  error.value = "";
  try {
    await api(`/api/review/${row.id}`, { method: "POST", body: { verdict } });
    said.value = verdict === "unreviewed" ? "Verdict withdrawn." : `Recorded: ${verdict === "pass" ? "a pass" : "a failure"}.`;
    await refresh();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = 0;
  }
}
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Needs review" />
    <p class="lede" style="padding-top: 1.75rem">What the engines could not settle. A person can. Your verdicts are recorded and counted beside the score; they never change the automated score.</p>
    <div class="filters">
      <FilterSelect name="verdict" label="Verdict" fallback="unreviewed" :options="[{ value: 'unreviewed', label: 'Not judged yet' }, { value: 'fail', label: 'Judged a failure' }, { value: 'pass', label: 'Judged a pass' }, { value: 'all', label: 'All' }]" />
      <FilterSelect name="why" label="Why it is uncertain" all="Any reason" :options="[{ value: 'needs-review', label: 'Neither engine could tell' }, { value: 'alfa-failed-axe-unsure', label: 'Alfa failed it; axe-core could not tell' }, { value: 'axe-failed-alfa-unsure', label: 'axe-core failed it; Alfa could not tell' }, { value: 'low-trust-review', label: 'A rule not trusted to decide alone' }]" />
      <FilterSelect name="measured" label="Measured contrast" all="Any" :options="[{ value: 'fails', label: 'Measured: falls short' }, { value: 'meets', label: 'Measured: meets the ratio' }, { value: 'none', label: 'Not measured' }]" />
    </div>
    <p class="small muted" style="padding-bottom: 0.75rem"><span role="status">{{ plural(data.total, "item") }}. {{ said }}</span></p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Items to review</caption>
        <thead><tr><th scope="col">Check</th><th scope="col">Page and element</th><th scope="col">Why it is uncertain</th><th scope="col">Verdict</th></tr></thead>
        <tbody>
          <tr v-for="r in data.rows" :key="r.id">
            <th scope="row">{{ r.title }}<div class="small muted num" style="font-weight: 400">{{ r.criteria.join(", ") }}</div></th>
            <td class="wide">
              <NuxtLink :to="`/pages/${r.pageId}`" style="overflow-wrap: anywhere">{{ r.url }}</NuxtLink>
              <div class="mono muted" style="overflow-wrap: anywhere">{{ r.nodePath ?? "The page as a whole" }}</div>
              <pre v-if="r.snippet" class="snippet">{{ r.snippet }}</pre>
              <p v-if="r.measured" class="measured">
                <span class="swatch" :style="{ background: r.measured.background }" aria-hidden="true"><span :style="{ background: r.measured.text }"></span></span>
                <span>
                  <strong class="num">Measured {{ r.measured.ratio.toFixed(2) }}:1.</strong>
                  WCAG asks {{ r.measured.required }}:1 for {{ r.measured.large ? "large" : "this size of" }} text: <strong>{{ r.measured.meets ? "it meets that" : "it falls short" }}</strong>.
                  Text <span class="mono">{{ r.measured.text }}</span> on <span class="mono">{{ r.measured.background }}</span><template v-if="!r.measured.uniform">, the least favorable point of a picture or gradient</template>.
                  <template v-if="r.measured.suggestion"> <span class="mono">{{ r.measured.suggestion }}</span> would meet it.</template>
                  <span class="muted"> A measurement from the page as drawn, for your judgment; it is not a result.</span>
                </span>
              </p>
            </td>
            <td><EngineWhy :agreement="r.agreement" :notes="r.notes" :about="`${agreementWord(r.agreement)}, for ${r.title} on ${r.url}`" /></td>
            <td style="min-width: 11rem">
              <StateWord :value="r.verdict" />
              <div v-if="r.reviewer" class="small muted">{{ r.reviewer }}, <AppTime :at="r.reviewedAt" format="date" /></div>
              <div v-if="data.canEdit" style="display: flex; flex-wrap: wrap; gap: 0.4rem; margin-top: 0.4rem">
                <template v-if="r.verdict === 'unreviewed'">
                  <UButton size="xs" color="neutral" variant="outline" :disabled="busy === r.id" @click="judge(r, 'pass')">Pass<span class="sr-only">: {{ r.title }} on {{ r.url }}</span></UButton>
                  <UButton size="xs" color="neutral" variant="outline" :disabled="busy === r.id" @click="judge(r, 'fail')">Fail<span class="sr-only">: {{ r.title }} on {{ r.url }}</span></UButton>
                </template>
                <UButton v-else size="xs" color="neutral" variant="ghost" :disabled="busy === r.id" @click="judge(r, 'unreviewed')">Withdraw<span class="sr-only"> the verdict: {{ r.title }} on {{ r.url }}</span></UButton>
              </div>
            </td>
          </tr>
          <tr v-if="data.rows.length === 0"><td colspan="4">Nothing here.</td></tr>
        </tbody>
      </table>
    </div>
    <Pager :total="data.total" :page-size="data.pageSize" what="items" />
  </div>
</template>
