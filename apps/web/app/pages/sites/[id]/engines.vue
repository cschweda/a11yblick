<script setup lang="ts">
import type { EngineDetailRow, EngineFigures, Standing } from "@a11yblick/db";

// One engine's own figure, opened up: every check behind it, what the other
// engine said about the same check, and what the score counts it as.
const id = useSiteId();
const route = useRoute();
const { data } = await usePageData<{ score: number | null; waiting: number; held: "unread" | "part" | "limits" | "aside" | "covered" | "review" | "tests" | "third" | null; site: { id: number; name: string; baseUrl: string }; engine: "alfa" | "axe" | "score"; outcome: "failed" | "passed" | "cantTell" | "settled"; criterion: string | null; total: number; rows: EngineDetailRow[]; countedAs: Record<string, number>; standing: Standing; figures: EngineFigures; pageSize: number }>(`/api/sites/${id}/engines`, () => ({ ...route.query }));
const start = useListStart(() => data.value.pageSize);
const NAME = { alfa: "Alfa", axe: "axe-core", score: "the score" } as const;
const COUNTS = { failed: "failed", passed: "passed", cantTell: "not failed, and not yet passed", settled: "neither passed nor failed, because no engine passed it, and a person judged every question a pass or marked the failure a false positive" } as const;
const WORD = { failed: "reported as failed", passed: "reported as passed", cantTell: "could not decide", settled: "could not decide" } as const;
type View = EngineDetailRow["alfa"];
const view = (v: View) => {
  if (v.outcome === "noRule") return "Has no rule for this";
  if (v.outcome === "notApplicable") return "Not applicable";
  const parts = [v.failed ? `${plural(v.failed, "element")} failed` : "", v.cantTell ? `${v.cantTell} could not tell` : "", v.passed ? `${v.passed} passed` : ""].filter(Boolean);
  return `${outcomeWord(v.outcome)}${parts.length ? ` (${parts.join(", ")})` : ""}`;
};
const counted = (key: string) => data.value.countedAs[key] ?? 0;
// Nothing an engine reported here is a failure in the score, or still waits for a person.
const settled = computed(() => !counted("failed") && !data.value.standing.waiting && !data.value.standing.judgedFail);
const link = (engine: string, outcome: string) => ({ path: `${sitePath(id)}/engines`, query: { engine, outcome } });
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Each engine’s own results" :files="[{ to: `/api/sites/${data.site.id}/export/report.csv`, label: 'Download every open issue' }]" />
    <p class="lede" style="padding-top: 1.75rem">What one engine reported by itself, check by check, beside what the other said and what the score counts. A check is one success criterion on one page.</p>

    <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t" data-uncounted="figures">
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
      <div v-if="data.engine !== 'score' && data.outcome === 'failed' && data.total" role="status">
        <p><strong>{{ counted("failed") ? `${fmtInt(counted("failed"))} of these ${counted("failed") === 1 ? "is" : "are"} counted as failed in the site’s score.` : "None of these is counted as failed in the site’s score." }}</strong> This list is what {{ NAME[data.engine] }} reported by itself. A failure is counted when it comes from a rule that has earned trust on the W3C’s test pages. One from any other rule is put to a person first.</p>
        <template v-if="settled && data.score !== null && !data.criterion">
          <p><strong>{{ data.total === 1 ? "This one does not lower the site’s score, and does" : `These ${fmtInt(data.total)} do not lower the site’s score, and do` }} not keep it from 100.</strong> {{ NAME[data.engine] }}’s own figure still counts {{ data.total === 1 ? "it" : "them" }}, because it shows what {{ NAME[data.engine] }} reports by itself.<template v-if="!data.held"> The site’s score is {{ fmtScore(data.score) }}.</template></p>
          <WhyNot100 :held="data.held" :waiting="data.waiting" :site-id="id" />
        </template>
      </div>
      <ul v-if="data.total && (data.standing.waiting || data.standing.judgedPass || data.standing.judgedFail || data.standing.falsePositive)" class="plainlist" style="margin-bottom: 1rem">
        <li v-if="data.standing.waiting"><strong>{{ plural(data.standing.waiting, "check") }}</strong> {{ data.standing.waiting === 1 ? "has" : "have" }} a question no person has answered yet.</li>
        <li v-if="data.standing.judgedPass"><strong>{{ plural(data.standing.judgedPass, "check") }}</strong> had questions, and a person judged every one a pass.</li>
        <li v-if="data.standing.judgedFail"><strong>{{ plural(data.standing.judgedFail, "check") }}</strong> {{ data.standing.judgedFail === 1 ? "has" : "have" }} something a person judged a failure.</li>
        <li v-if="data.standing.falsePositive"><strong>{{ plural(data.standing.falsePositive, "check") }}</strong> had {{ data.standing.falsePositive === 1 ? "its" : "their" }} failure marked a false positive by a reviewer. Such a check counts as passed only where an engine passed it elsewhere on the page. Otherwise it is in no figure.</li>
      </ul>
      <Pager above :total="data.total" :page-size="data.pageSize" what="checks" />
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">The checks, with what each engine said</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Success criterion</th><th scope="col">Page</th><th scope="col"><span class="eng" data-engine="alfa">Alfa</span></th><th scope="col"><span class="eng" data-engine="axe">axe-core</span></th><th scope="col">Counted in the score as</th><th scope="col">Why they differ, and what became of it</th></tr></thead>
          <tbody>
            <tr v-for="(r, nth) in data.rows" :key="`${r.pageId}-${r.criterion}`">
              <td class="count num">{{ fmtInt(start + nth + 1) }}</td>
              <th scope="row"><span class="num">{{ r.criterion }}</span> {{ r.title }}</th>
              <td class="url"><PageLink :id="r.pageId" :url="r.url" /></td>
              <td>{{ view(r.alfa) }}</td>
              <td>{{ view(r.axe) }}</td>
              <td><CountedAs :value="r.reconciled" :questions="r.questions" :false-positive="r.reconciled !== 'failed' && r.issues.some((i) => i.state === 'false-positive')" /></td>
              <td class="wide"><CheckStory :site-id="id" :page-id="r.pageId" :criterion="r.criterion" :differences="r.differences" :questions="r.questions" :issues="r.issues" /></td>
            </tr>
            <tr v-if="data.rows.length === 0"><td colspan="7">None.</td></tr>
          </tbody>
        </table>
      </div>
      <Pager :total="data.total" :page-size="data.pageSize" what="checks" />
    </section>
  </div>
</template>
