<script setup lang="ts">
import type { EngineDetailRow, EngineFigures } from "@a11yblick/db";

// One engine's own figure, opened up: every check behind it, what the other
// engine said about the same check, and what the score counts it as.
const id = Number(useRoute().params.id);
const route = useRoute();
const { data } = await usePageData<{ site: { id: number; name: string }; engine: "alfa" | "axe" | "score"; outcome: "failed" | "passed" | "cantTell"; criterion: string | null; total: number; rows: EngineDetailRow[]; countedAs: Record<string, number>; figures: EngineFigures; pageSize: number }>(`/api/sites/${id}/engines`, () => ({ ...route.query }));
const NAME = { alfa: "Alfa", axe: "axe-core", score: "the score" } as const;
const COUNTS = { failed: "failed", passed: "passed", cantTell: "waiting for a person" } as const;
const WORD = { failed: "failed", passed: "passed", cantTell: "could not decide" } as const;
type View = EngineDetailRow["alfa"];
const view = (v: View) => {
  if (v.outcome === "noRule") return "Has no rule for this";
  if (v.outcome === "notApplicable") return "Not applicable";
  const parts = [v.failed ? `${plural(v.failed, "element")} failed` : "", v.cantTell ? `${v.cantTell} could not tell` : "", v.passed ? `${v.passed} passed` : ""].filter(Boolean);
  return `${outcomeWord(v.outcome)}${parts.length ? ` (${parts.join(", ")})` : ""}`;
};
const counted = (key: string) => data.value.countedAs[key] ?? 0;
const link = (engine: string, outcome: string) => ({ path: `/sites/${id}/engines`, query: { engine, outcome } });
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Each engine’s own results" />
    <p class="lede" style="padding-top: 1.75rem">What one engine reported by itself, check by check, beside what the other said and what the score counts. A check is one success criterion on one page.</p>

    <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Each engine’s own counts. Each number opens the checks behind it.</caption>
        <thead><tr><th scope="col">Engine</th><th scope="col" class="r">Its own figure</th><th scope="col" class="r">Failed</th><th scope="col" class="r">Passed</th><th scope="col" class="r">Could not decide</th></tr></thead>
        <tbody>
          <tr v-for="e in (['alfa', 'axe'] as const)" :key="e">
            <th scope="row">{{ NAME[e] }} alone</th>
            <td class="r figure">{{ fmtScore(data.figures[e].score) }}</td>
            <td class="r"><NuxtLink :to="link(e, 'failed')" :aria-current="data.engine === e && data.outcome === 'failed' ? 'true' : undefined">{{ fmtInt(data.figures[e].failed) }}<span class="sr-only"> checks {{ NAME[e] }} failed</span></NuxtLink></td>
            <td class="r"><NuxtLink :to="link(e, 'passed')" :aria-current="data.engine === e && data.outcome === 'passed' ? 'true' : undefined">{{ fmtInt(data.figures[e].passed) }}<span class="sr-only"> checks {{ NAME[e] }} passed</span></NuxtLink></td>
            <td class="r"><NuxtLink :to="link(e, 'cantTell')" :aria-current="data.engine === e && data.outcome === 'cantTell' ? 'true' : undefined">{{ fmtInt(data.figures[e].couldNotTell) }}<span class="sr-only"> checks {{ NAME[e] }} could not decide</span></NuxtLink></td>
          </tr>
        </tbody>
      </table>
    </div>

    <section class="section panel" aria-labelledby="eng-h">
      <h2 id="eng-h">{{ plural(data.total, "check") }} that {{ NAME[data.engine] }} {{ data.engine === "score" ? `counts as ${COUNTS[data.outcome]}` : WORD[data.outcome] }}<template v-if="data.criterion"> under {{ data.criterion }}</template></h2>
      <p v-if="data.criterion" class="small"><NuxtLink :to="link(data.engine, data.outcome)">Show every success criterion</NuxtLink></p>
      <p v-if="data.engine !== 'score' && data.outcome === 'failed' && data.total" role="status">
        Of these, the score counts <strong>{{ fmtInt(counted("failed")) }}</strong> as failed<template v-if="counted('needsReview')">, and <strong>{{ fmtInt(counted("needsReview")) }}</strong> are in <NuxtLink :to="`/sites/${id}/review`">Needs review</NuxtLink> instead</template><template v-if="counted('passed')">, and <strong>{{ fmtInt(counted("passed")) }}</strong> as passed</template>.
        <template v-if="counted('needsReview')"> A failure reaches the score only from a rule that has earned it on the W3C’s test pages; a failure from a rule that has not is put before a person, with the reason in the last column. That is why this engine’s own figure can be lower than the site’s score.</template>
      </p>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">The checks, with what each engine said</caption>
          <thead><tr><th scope="col">Success criterion</th><th scope="col">Page</th><th scope="col"><span class="eng" data-engine="alfa">Alfa</span></th><th scope="col"><span class="eng" data-engine="axe">axe-core</span></th><th scope="col">Counted in the score as</th><th scope="col">Why they differ, and what to do</th></tr></thead>
          <tbody>
            <tr v-for="r in data.rows" :key="`${r.pageId}-${r.criterion}`">
              <th scope="row"><span class="num">{{ r.criterion }}</span> {{ r.title }}</th>
              <td class="url"><NuxtLink :to="`/pages/${r.pageId}`" style="overflow-wrap: anywhere">{{ r.url }}</NuxtLink><div class="small"><NuxtLink :to="{ path: `/sites/${id}/review`, query: { criterion: r.criterion, verdict: 'all' } }">Items to review for {{ r.criterion }}</NuxtLink></div></td>
              <td>{{ view(r.alfa) }}</td>
              <td>{{ view(r.axe) }}</td>
              <td><StateWord :value="r.reconciled === 'failed' ? 'failing' : r.reconciled" /></td>
              <td class="wide">
                <span v-if="r.differences.length === 0" class="muted">The two agree.</span>
                <div v-for="(d, i) in r.differences" :key="i" :style="{ marginTop: i ? '0.75rem' : 0 }">
                  <p style="margin: 0">{{ d.explanation }}</p>
                  <p class="small muted" style="margin: 0.2rem 0 0">{{ d.suggestion }}</p>
                  <p v-if="d.rules.length" class="small muted mono" style="margin: 0.2rem 0 0; overflow-wrap: anywhere">{{ d.rules.join(", ") }}</p>
                </div>
              </td>
            </tr>
            <tr v-if="data.rows.length === 0"><td colspan="6">None.</td></tr>
          </tbody>
        </table>
      </div>
      <Pager :total="data.total" :page-size="data.pageSize" what="checks" />
    </section>
  </div>
</template>
