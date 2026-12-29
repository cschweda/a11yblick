<script setup lang="ts">
// What checking one page just now found: of a site's own page, against what
// its last scan left open, or of a page that belongs to no site.
import type { EngineNote, PageDetail } from "@a11yblick/db";

interface Finding { check: string; title: string; nodePath: string | null; snippet: string | null; outcome: string; label: string; foundBy: string[]; criteria: string[]; scored: boolean; owner: string | null; notes?: EngineNote[] }
interface Ref3 { issueId?: number; check: string; title: string; nodePath: string | null; scored: boolean }
interface Result {
  url: string; finalUrl: string | null; status: string; statusReason: string | null; title: string | null;
  score: { passed: number; failed: number; needsReview: number; value?: number | null } | null; popUp?: PageDetail["popUp"]; findings: Finding[]; comparison: unknown[];
  against: null | { lastScanned: string | null; gone: Ref3[]; still: Ref3[]; added: Ref3[] };
}
const props = defineProps<{ result: Result; siteId: number | null }>();
const heading = ref<HTMLElement | null>(null);
defineExpose({ focus: () => heading.value?.focus() });
const failed = computed(() => props.result.findings.filter((f) => f.outcome === "failed"));
const unsure = computed(() => props.result.findings.filter((f) => f.outcome !== "failed"));
const score = computed(() => {
  const s = props.result.score;
  // The page's own figure, held below 100 while something is left; a check kept from before has none.
  if (s && s.value !== undefined) return s.value;
  return s && s.passed + s.failed > 0 ? (100 * s.passed) / (s.passed + s.failed) : null;
});
</script>

<template>
  <div>
      <section class="section panel">
        <h2 ref="heading" tabindex="-1">Result: {{ result.title ?? result.url }}</h2>
        <p class="mono" style="overflow-wrap: anywhere"><OpenPage :url="result.url" whole /></p>
        <p v-if="result.status !== 'scanned'" class="notice">
          This page's status is “{{ stateOf(result.status).word }}”{{ result.statusReason ? `: ${result.statusReason}` : "" }}. A page that is not “Scanned” gives no result to trust, so nothing is concluded from it.
        </p>
        <dl v-else class="facts">
          <div v-if="!siteId"><dt>Automated WCAG 2.1 AA score of this page</dt><dd class="figure" :data-band="scoreBand(score)">{{ fmtScore(score) }}</dd></div>
          <div><dt>Criteria failing</dt><dd class="figure" :class="countTone(result.score?.failed, 'bad')">{{ fmtInt(result.score?.failed ?? 0) }}</dd></div>
          <div><dt>Criteria passing</dt><dd class="figure">{{ fmtInt(result.score?.passed ?? 0) }}</dd></div>
          <div><dt>Needs review</dt><dd class="figure" :class="countTone(result.score?.needsReview, 'caution')">{{ fmtInt(result.score?.needsReview ?? 0) }}</dd></div>
          <div><dt>Elements failing</dt><dd class="figure" :class="countTone(failed.length, 'bad')">{{ fmtInt(failed.length) }}</dd></div>
        </dl>
        <CoveredNote v-if="result.status === 'scanned'" :pop-up="result.popUp" :site-id="siteId" />
        <template v-if="!siteId && result.status === 'scanned'">
          <p v-if="score !== null" class="muted" style="margin-top: 1rem">Of the success criteria tested on this page, {{ fmtInt(result.score!.passed) }} passed, {{ fmtInt(result.score!.failed) }} failed and {{ fmtInt(result.score!.needsReview) }} {{ result.score!.needsReview === 1 ? "waits" : "wait" }} for a person, which counts as not yet passed. The score is of this page alone, as it was just now. A machine cannot test everything the standard asks, so a high score is not a finding that the page meets it.</p>
          <HumanReview brief />
          <p><WaveLink :url="result.finalUrl ?? result.url" :about="result.url" /></p>
        </template>
      </section>

      <section v-if="result.against" class="section panel" aria-labelledby="vs-h">
        <h2 id="vs-h">Against the last scan</h2>
        <p class="muted">Compared with what the scan of <AppTime :at="result.against.lastScanned" /> left open on this page.</p>
        <div class="grid12">
          <div class="col-4">
            <h3><span class="figure">{{ result.against.gone.length }}</span> no longer found</h3>
            <p class="small muted">{{ result.popUp?.behind ? "They may still be there, behind the box: a scan would call them “No longer reported”, not fixed." : "They will be marked fixed when the next scan completes, not before." }}</p>
            <ul class="small" style="padding-left: 1.1rem"><li v-for="(g, i) in result.against.gone" :key="i"><NuxtLink v-if="g.issueId" :to="`/issues/${g.issueId}`">{{ g.title }}</NuxtLink><template v-else>{{ g.title }}</template> <span class="mono muted">{{ g.nodePath }}</span></li></ul>
          </div>
          <div class="col-4">
            <h3><span class="figure">{{ result.against.still.length }}</span> still there</h3>
            <ul class="small" style="padding-left: 1.1rem"><li v-for="(g, i) in result.against.still" :key="i"><NuxtLink v-if="g.issueId" :to="`/issues/${g.issueId}`">{{ g.title }}</NuxtLink><template v-else>{{ g.title }}</template> <span class="mono muted">{{ g.nodePath }}</span></li></ul>
          </div>
          <div class="col-4">
            <h3><span class="figure">{{ result.against.added.length }}</span> new</h3>
            <ul class="small" style="padding-left: 1.1rem"><li v-for="(g, i) in result.against.added" :key="i">{{ g.title }} <span class="mono muted">{{ g.nodePath }}</span></li></ul>
          </div>
        </div>
      </section>

      <section v-if="result.status === 'scanned'" class="section panel" aria-labelledby="f-h">
        <h2 id="f-h">Failing now</h2>
        <p v-if="failed.length === 0" class="muted">The automated tests count no failure of WCAG 2.1 A or AA on this page. That is not the same as nothing left to do: they cannot test everything, and what they could not decide waits for a person.</p>
        <div v-else class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">What fails on this page</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Check</th><th scope="col">Element</th><th scope="col">Success criteria</th><th scope="col">Engines</th></tr></thead>
            <tbody>
              <tr v-for="(f, i) in failed" :key="i">
                <td class="count num">{{ fmtInt(i + 1) }}</td>
                <th scope="row">{{ f.title }}<div v-if="!f.scored" class="small" style="font-weight: 400"><span class="tag">Not required for AA</span></div></th>
                <td class="wide"><span class="mono" style="overflow-wrap: anywhere">{{ f.nodePath ?? "The page as a whole" }}</span><pre v-if="f.snippet" class="snippet">{{ f.snippet }}</pre></td>
                <td class="num"><template v-if="f.criteria.length"><template v-for="(c, n) in f.criteria" :key="c">{{ n ? ", " : "" }}<NuxtLink v-if="siteId" :to="`${sitePath(siteId)}/criteria#sc-${c}`">{{ c }}</NuxtLink><template v-else>{{ c }}</template></template></template><template v-else>—</template></td>
                <td><EngineWhy :agreement="f.label" :check="f.check" :notes="f.notes" :about="`${agreementWord(f.label)}, for ${f.title}`" /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="unsure.length && siteId" class="small muted" style="margin-top: 0.75rem">{{ plural(unsure.length, "more result") }} could not be settled by either engine and would go to Needs review.</p>
      </section>

      <section v-if="!siteId && result.status === 'scanned' && unsure.length" class="section panel" aria-labelledby="u-h">
        <h2 id="u-h">For a person to look at</h2>
        <p class="muted" style="max-width: 60rem">{{ plural(unsure.length, "result") }} for a person to judge: an engine could not tell, or a failure was reported only by a rule or engine that is not trusted to decide alone. None is counted as a failure.</p>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">Results a person has to judge</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Check</th><th scope="col">Element</th><th scope="col">Success criteria</th><th scope="col">Why it is uncertain</th></tr></thead>
            <tbody>
              <tr v-for="(f, i) in unsure" :key="i">
                <td class="count num">{{ fmtInt(i + 1) }}</td>
                <th scope="row">{{ f.title }}</th>
                <td class="wide"><span class="mono" style="overflow-wrap: anywhere">{{ f.nodePath ?? "The page as a whole" }}</span><pre v-if="f.snippet" class="snippet">{{ f.snippet }}</pre></td>
                <td class="num">{{ f.criteria.join(", ") || "—" }}</td>
                <td><EngineWhy :agreement="f.label" :check="f.check" :notes="f.notes" :about="`${agreementWord(f.label)}, for ${f.title}`" /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-if="result.status === 'scanned'" class="section panel" aria-labelledby="c-h">
        <h2 id="c-h">Alfa and axe-core, side by side</h2>
        <EngineComparison :rows="result.comparison" />
      </section>
  </div>
</template>
