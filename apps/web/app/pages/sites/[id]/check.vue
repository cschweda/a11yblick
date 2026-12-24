<script setup lang="ts">
import type { EngineNote, SpotCheck } from "@a11yblick/db";

interface Finding { check: string; title: string; nodePath: string | null; snippet: string | null; outcome: string; label: string; foundBy: string[]; criteria: string[]; scored: boolean; owner: string | null; notes?: EngineNote[] }
interface Ref3 { issueId?: number; check: string; title: string; nodePath: string | null; scored: boolean }
interface Result {
  url: string; finalUrl: string | null; status: string; statusReason: string | null; title: string | null;
  score: { passed: number; failed: number; needsReview: number } | null; findings: Finding[]; comparison: unknown[];
  against: null | { lastScanned: string | null; gone: Ref3[]; still: Ref3[]; added: Ref3[] };
}
const id = Number(useRoute().params.id);
const route = useRoute();
const { data } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; canEdit: boolean; spotChecks: SpotCheck[] }>(`/api/sites/${id}`);
const url = ref(typeof route.query.url === "string" ? route.query.url : "");
const error = ref("");
const check = ref<SpotCheck | null>(null);
const busy = ref(false);
const heading = ref<HTMLElement | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;
const result = computed(() => (check.value?.state === "done" ? (check.value.result as Result) : null));
const failed = computed(() => result.value?.findings.filter((f) => f.outcome === "failed") ?? []);
const unsure = computed(() => result.value?.findings.filter((f) => f.outcome !== "failed") ?? []);

async function poll(checkId: number) {
  try {
    const { check: now } = await api<{ check: SpotCheck }>(`/api/checks/${checkId}`);
    check.value = now;
    if (now.state === "queued" || now.state === "running") timer = setTimeout(() => void poll(checkId), 1500);
    else {
      busy.value = false;
      await nextTick();
      heading.value?.focus();
    }
  } catch (e) {
    error.value = (e as Error).message;
    busy.value = false;
  }
}
async function submit() {
  clearTimeout(timer);
  busy.value = true;
  error.value = "";
  check.value = null;
  try {
    const { id: checkId } = await api<{ id: number }>(`/api/sites/${id}/check`, { method: "POST", body: { url: url.value } });
    await poll(checkId);
  } catch (e) {
    error.value = (e as Error).message;
    busy.value = false;
  }
}
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Check a page" />
    <section class="section panel grid12">
      <div class="col-5">
        <p class="lede">Test one page of this site now, with both engines, and see the result in under a minute.</p>
        <p class="muted">Use it to see whether a fix worked. It is a look, not a scan: nothing it finds changes the score, the issue list or the history. Those move at the next completed scan.</p>
      </div>
      <form v-if="data.canEdit" class="col-7 form" style="max-width: none" @submit.prevent="submit">
        <div class="field">
          <label for="url">Page address</label>
          <input id="url" v-model="url" class="inp full mono" type="url" required :placeholder="data.site.baseUrl" />
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div><UButton type="submit" size="lg" :disabled="busy">Check the page</UButton></div>
        <p role="status" class="small muted">{{ busy ? (check?.state === "running" ? "Reading the page with both engines…" : "Waiting for the worker…") : "" }}</p>
      </form>
      <p v-else class="col-7 notice-quiet">Checking a page needs the editor role on this site.</p>
    </section>

    <section v-if="check && check.state === 'failed'" class="section panel">
      <h2 ref="heading" tabindex="-1">The page could not be checked</h2>
      <p class="error">{{ check.error }}</p>
    </section>

    <template v-if="result">
      <section class="section panel">
        <h2 ref="heading" tabindex="-1">Result: {{ result.title ?? result.url }}</h2>
        <p class="mono" style="overflow-wrap: anywhere"><OpenPage :url="result.url" whole /></p>
        <p v-if="result.status !== 'scanned'" class="notice">
          This page's status is “{{ stateOf(result.status).word }}”{{ result.statusReason ? `: ${result.statusReason}` : "" }}. A page that is not “Scanned” gives no result to trust, so nothing is concluded from it.
        </p>
        <dl v-else class="facts">
          <div><dt>Criteria failing</dt><dd class="figure" :class="countTone(result.score?.failed, 'bad')">{{ fmtInt(result.score?.failed ?? 0) }}</dd></div>
          <div><dt>Criteria passing</dt><dd class="figure">{{ fmtInt(result.score?.passed ?? 0) }}</dd></div>
          <div><dt>Needs review</dt><dd class="figure" :class="countTone(result.score?.needsReview, 'caution')">{{ fmtInt(result.score?.needsReview ?? 0) }}</dd></div>
          <div><dt>Elements failing</dt><dd class="figure" :class="countTone(failed.length, 'bad')">{{ fmtInt(failed.length) }}</dd></div>
        </dl>
      </section>

      <section v-if="result.against" class="section panel" aria-labelledby="vs-h">
        <h2 id="vs-h">Against the last scan</h2>
        <p class="muted">Compared with what the scan of <AppTime :at="result.against.lastScanned" /> left open on this page.</p>
        <div class="grid12">
          <div class="col-4">
            <h3><span class="figure">{{ result.against.gone.length }}</span> no longer found</h3>
            <p class="small muted">They will be marked fixed when the next scan completes, not before.</p>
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
        <p v-if="failed.length === 0" class="muted">Neither engine found a failure of WCAG 2.1 A or AA that it could settle.</p>
        <div v-else class="tablewrap">
          <table class="t">
            <thead><tr><th scope="col">Check</th><th scope="col">Element</th><th scope="col">Success criteria</th><th scope="col">Engines</th></tr></thead>
            <tbody>
              <tr v-for="(f, i) in failed" :key="i">
                <th scope="row">{{ f.title }}<div v-if="!f.scored" class="small" style="font-weight: 400"><span class="tag">Not required for AA</span></div></th>
                <td class="wide"><span class="mono" style="overflow-wrap: anywhere">{{ f.nodePath ?? "The page as a whole" }}</span><pre v-if="f.snippet" class="snippet">{{ f.snippet }}</pre></td>
                <td class="num"><template v-if="f.criteria.length"><template v-for="(c, n) in f.criteria" :key="c">{{ n ? ", " : "" }}<NuxtLink :to="`/sites/${id}/criteria#sc-${c}`">{{ c }}</NuxtLink></template></template><template v-else>—</template></td>
                <td><EngineWhy :agreement="f.label" :notes="f.notes" :about="`${agreementWord(f.label)}, for ${f.title}`" /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="unsure.length" class="small muted" style="margin-top: 0.75rem">{{ plural(unsure.length, "more result") }} could not be settled by either engine and would go to Needs review.</p>
      </section>

      <section v-if="result.status === 'scanned'" class="section panel" aria-labelledby="c-h">
        <h2 id="c-h">Alfa and axe-core, side by side</h2>
        <EngineComparison :rows="result.comparison" />
      </section>
    </template>

    <section v-if="!check && data.spotChecks.length" class="section panel" aria-labelledby="recent-h">
      <h2 id="recent-h">Recent checks</h2>
      <ul style="list-style: none; padding: 0">
        <li v-for="c in data.spotChecks" :key="c.id" class="small" style="padding: 0.5rem 0; border-bottom: 1px solid var(--rule)">
          <span class="mono" style="overflow-wrap: anywhere"><OpenPage :url="c.url" whole /></span> · <StateWord :value="c.state" /> · <AppTime :at="c.createdAt" format="short" /> · {{ c.requestedBy }}
        </li>
      </ul>
    </section>
  </div>
</template>
