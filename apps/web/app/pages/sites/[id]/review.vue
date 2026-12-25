<script setup lang="ts">
import type { MeasuredEnough, ReviewGroup, ReviewRow } from "@a11yblick/db";

const id = Number(useRoute().params.id);
const route = useRoute();
const { data, refresh } = await usePageData<{ site: { id: number; name: string }; canEdit: boolean; alsoShow: string[]; grouped: boolean; total: number; items: number; standard: "aa" | "other" | "all"; elsewhere: number; enough: MeasuredEnough | null; rows: (ReviewRow & Partial<ReviewGroup> & { shot: { at: string; width: number; height: number } | null })[]; pageSize: number }>(`/api/sites/${id}/review`, () => ({ ...route.query }));
const mayDownload = useMayDownload();
const csv = computed(() => {
  const query = new URLSearchParams(Object.entries(route.query).flatMap(([k, v]) => (typeof v === "string" && k !== "page" ? [[k, v]] : [])));
  return `/api/sites/${id}/export/needs-review.csv${query.size ? `?${query}` : ""}`;
});
const error = ref("");
const said = ref("");
const busy = ref(0);
// A failure an engine reported is set aside as a false positive only with a reason, kept with the name and the time.
const reported = (r: ReviewRow) => r.agreement === "low-trust-review" || r.agreement.includes("-failed-");
const noting = ref(0);
const reason = ref("");
async function askReason(row: ReviewRow) {
  noting.value = row.id;
  reason.value = "";
  await nextTick();
  document.getElementById(`why-${row.id}`)?.focus();
}
async function judge(row: ReviewRow, verdict: "pass" | "fail" | "unreviewed", note = "") {
  busy.value = row.id;
  error.value = "";
  try {
    const { items } = await api<{ items: number }>(`/api/review/${row.id}`, { method: "POST", body: { verdict, everywhere: data.value.grouped, ...(note ? { note } : {}) } });
    const where = items > 1 ? `, for ${plural(items, "item")}` : "";
    said.value = verdict === "unreviewed" ? `Verdict withdrawn${where}.` : `Recorded: ${verdict === "pass" ? "a pass" : "a failure"}${where}.`;
    noting.value = 0;
    await refresh();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = 0;
  }
}
// Every contrast item that measured well enough, in one verdict: asked twice, because it is many.
const asking = ref(false);
const bulk = ref(false);
async function setAsking(on: boolean) {
  asking.value = on;
  await nextTick();
  document.getElementById(on ? "yes-measured" : "ask-measured")?.focus();
}
async function judgeMeasured(verdict: "pass" | "unreviewed") {
  bulk.value = true;
  error.value = "";
  try {
    const { items } = await api<{ items: number }>(`/api/sites/${id}/review-measured`, { method: "POST", body: { verdict } });
    said.value = verdict === "pass" ? `Recorded: a pass, for ${plural(items, "item")}.` : `Verdicts withdrawn, for ${plural(items, "item")}.`;
    asking.value = false;
    await refresh();
    // The button that was pressed is gone: the keyboard stays in this panel.
    await nextTick();
    document.getElementById("enough-h")?.focus();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    bulk.value = false;
  }
}
const focusWord = { none: "No visible change when it got focus.", faint: "Something changed when it got focus, but only faintly or in a small part.", clear: "It changed clearly when it got focus." };
// "on all 42 pages", or nothing for an element on one page.
const onAll = (r: Partial<ReviewGroup>) => ((r.pagesTotal ?? 1) > 1 ? ` on all ${fmtInt(r.pagesTotal!)} pages` : "");
const about = (r: ReviewRow & Partial<ReviewGroup>) => `${r.title}, ${r.nodePath ?? "the page as a whole"}${onAll(r) || ` on ${r.url}`}`;
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Needs review" />
    <p class="lede" style="padding-top: 1.75rem">What the automated tests leave to a person: an engine could not tell, or a failure was reported only by a rule or engine that is not trusted to decide alone. Your verdicts are recorded under your name. They never turn a failed check into a passed one. While a question about WCAG 2.1 A or AA waits here, or was judged a failure, its check is counted neither as passed nor as failed, and the site cannot score 100. When every question about a check that an engine passed is judged a pass, the check is counted as passed.</p>
    <p v-if="data.grouped" class="muted" style="max-width: 60rem">An element that is the same on several pages is listed once, and one verdict covers every page it is on. It is the same only if its place, its HTML and what was measured of it are.</p>
    <div class="filters">
      <FilterSelect v-if="data.alsoShow.length" name="standard" label="Standard" fallback="aa" :options="[{ value: 'aa', label: 'WCAG 2.1 A and AA' }, { value: 'other', label: 'AAA, WCAG 2.2, best practices' }, { value: 'all', label: 'Everything' }]" />
      <FilterSelect name="list" label="List" all="Each element once" :options="[{ value: 'every', label: 'Every page separately' }]" />
      <FilterSelect name="verdict" label="Verdict" fallback="unreviewed" :options="[{ value: 'unreviewed', label: 'Not judged yet' }, { value: 'fail', label: 'Judged a failure' }, { value: 'pass', label: 'Judged a pass' }, { value: 'all', label: 'All' }]" />
      <FilterSelect name="why" label="Why it is uncertain" all="Any reason" :options="[{ value: 'needs-review', label: 'An engine could not tell; none reported a failure' }, { value: 'own-review', label: 'An image full of text' }, { value: 'ibm-only', label: 'Only the third engine reports it' }, { value: 'alfa-failed-axe-unsure', label: 'Alfa failed it; axe-core could not tell' }, { value: 'axe-failed-alfa-unsure', label: 'axe-core failed it; Alfa could not tell' }, { value: 'low-trust-review', label: 'A rule not trusted to decide alone' }]" />
      <FilterSelect name="measured" label="Measured contrast" all="Any" :options="[{ value: 'fails', label: 'Measured: falls short' }, { value: 'meets', label: 'Measured: meets the ratio' }, { value: 'none', label: 'Not measured' }]" />
      <FilterSelect name="focus" label="Keyboard focus" all="Any" :options="[{ value: 'none', label: 'No visible change' }, { value: 'faint', label: 'A faint change' }, { value: 'clear', label: 'A clear change' }]" />
    </div>
    <section v-if="data.enough && (data.enough.waiting.items || data.enough.passed.items)" class="section panel noprint" aria-labelledby="enough-h">
      <h2 id="enough-h" tabindex="-1">Contrast that measured well enough</h2>
      <template v-if="data.enough.waiting.items">
        <p>{{ plural(data.enough.waiting.elements, "element") }}, standing for {{ plural(data.enough.waiting.items, "item") }}: the engines could not tell, the text is on one plain color, and the measured ratio meets WCAG 1.4.3. <NuxtLink :to="{ query: { measured: 'meets' } }">Look through the measurements</NuxtLink></p>
        <UButton v-if="!asking" id="ask-measured" type="button" color="neutral" variant="outline" @click="setAsking(true)">Pass all {{ plural(data.enough.waiting.elements, "element") }}</UButton>
        <div v-else>
          <p><strong>Record a pass for all of them, under your name?</strong> No engine’s result changes. A check that an engine passed is counted as passed once every question about it is judged a pass. If these are the last things waiting, and nothing failed, the site reaches 100. If a later scan no longer measures one as enough, it comes back here. You can take them all back.</p>
          <div style="display: flex; flex-wrap: wrap; gap: 0.6rem">
            <UButton id="yes-measured" type="button" :disabled="bulk" @click="judgeMeasured('pass')">Yes, record the pass</UButton>
            <UButton type="button" color="neutral" variant="outline" :disabled="bulk" @click="setAsking(false)">Cancel</UButton>
          </div>
        </div>
      </template>
      <p v-if="data.enough.passed.items" class="small muted">Passed this way so far: {{ plural(data.enough.passed.elements, "element") }}, {{ plural(data.enough.passed.items, "item") }}. <UButton size="xs" type="button" color="neutral" variant="outline" :disabled="bulk" @click="judgeMeasured('unreviewed')">Take them all back</UButton></p>
    </section>
    <p v-if="mayDownload && data.total" style="margin: 0 0 0.75rem"><UButton :to="csv" external download color="neutral" variant="outline">Download this list (CSV)</UButton></p>
    <p class="small muted" style="padding-bottom: 0.75rem"><span role="status"><template v-if="data.total === 0">Nothing here.</template><template v-else-if="data.grouped">{{ plural(data.total, "element") }} to look at, standing for {{ plural(data.items, "item") }}.</template><template v-else>{{ plural(data.total, "item") }}.</template> {{ said }}</span>
      <template v-if="data.elsewhere"> Not listed: {{ plural(data.elsewhere, "item") }} outside WCAG 2.1 A and AA. <NuxtLink :to="{ query: { ...route.query, standard: 'other', page: undefined } }">Show those instead</NuxtLink></template>
    </p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Items to review</caption>
        <thead><tr><th scope="col">Check</th><th scope="col">Page and element</th><th scope="col">Why it is uncertain</th><th scope="col">Verdict</th></tr></thead>
        <tbody>
          <tr v-for="r in data.rows" :key="r.id">
            <th scope="row">{{ r.title }}<div class="small muted num" style="font-weight: 400">{{ r.criteria.join(", ") }}</div></th>
            <td class="wide">
              <details v-if="(r.pagesTotal ?? 1) > 1">
                <summary>On {{ fmtInt(r.pagesTotal!) }} pages<span class="sr-only">: {{ r.title }}, {{ r.nodePath }}</span></summary>
                <ul class="plainlist small" style="margin: 0.4rem 0 0.6rem">
                  <li v-for="p in r.pages" :key="p.id"><PageLink :id="p.id" :url="p.url" /></li>
                  <li v-if="r.pagesTotal! > r.pages!.length" class="muted">and {{ plural(r.pagesTotal! - r.pages!.length, "more page") }}</li>
                </ul>
              </details>
              <PageLink v-else :id="r.pageId" :url="r.url" />
              <div class="mono muted" style="overflow-wrap: anywhere">{{ whereOf(r.nodePath, r.notes) }}</div>
              <pre v-if="r.snippet" class="snippet">{{ r.snippet }}</pre>
              <div v-if="r.imageText" class="measured">
                <p>
                  <strong>This image has a lot of text, and most of it is not on the page.</strong> {{ fmtInt(r.imageText.missing) }} of the {{ fmtInt(r.imageText.words) }} different words read in it are not in the page's text. Type the details on the page as text, or delete the image.
                  <template v-if="r.imageText.pdf"> This page links to a PDF. If it holds the same text and is accessible, this may be fine.</template>
                  <span class="muted"> Read by a program that can misread, for your judgment; it is not a result.</span>
                </p>
              </div>
              <div v-if="r.measured" class="measured">
                <EnlargeView :measured="r.measured" :about="`${r.title}, ${r.nodePath ?? r.url}`" :page-id="r.pageId" :place="r.place" :shot="r.shot" />
                <span>
                  <strong class="num">Measured {{ r.measured.ratio.toFixed(2) }}:1.</strong>
                  WCAG asks {{ r.measured.required }}:1 for {{ r.measured.large ? "large" : "this size of" }} text: <strong>{{ r.measured.meets ? "it meets that" : "it falls short" }}</strong>.
                  Text <span class="mono">{{ r.measured.text }}</span> on <span class="mono">{{ r.measured.background }}</span><template v-if="!r.measured.uniform">, the least favorable point of a picture or gradient</template>.
                  <template v-if="r.measured.phoneWidth"> Measured in the phone layout ({{ r.measured.phoneWidth }} pixels wide): it is not on the page on a wide screen.</template>
                  <template v-if="r.measured.suggestion"> <span class="mono">{{ r.measured.suggestion }}</span> would meet it.</template>
                  <span class="muted"> A measurement from the page as drawn, for your judgment; it is not a result.</span>
                </span>
              </div>
              <div v-if="r.focus" class="focusseen">
                <div class="focuspair">
                  <figure v-for="view in ['before', 'after'] as const" :key="view">
                    <figcaption>{{ view === "before" ? "Without focus" : "With keyboard focus" }}</figcaption>
                    <img :src="`/api/review/${r.id}/focus?view=${view}`" :width="r.focus.width" :height="r.focus.height" loading="lazy" :alt="`${r.nodePath}, ${view === 'before' ? 'without focus' : 'with keyboard focus'}`" />
                  </figure>
                </div>
                <p>
                  <strong>{{ focusWord[r.focus.seen] }}</strong>
                  <template v-if="r.focus.seen === 'none' && r.focus.cursor"> It is a text field, whose blinking cursor is left out of the pictures. WCAG accepts a visible cursor as the sign of focus.</template>
                  <template v-if="r.focus.hidden"> The change is in a part that is blocked out here, so look at the page itself.</template>
                  <span class="muted"> Form contents, email addresses and phone numbers are blocked out. Pictures for your judgment; they are not a result.</span>
                </p>
              </div>
            </td>
            <td><EngineWhy :agreement="r.agreement" :notes="r.notes" :about="`${agreementWord(r.agreement)}, for ${r.title} on ${r.url}`" /><details class="small" style="margin-top: 0.4rem"><summary>How to fix it, if it is a failure<span class="sr-only">: {{ about(r) }}</span></summary><p style="margin: 0.3rem 0 0">{{ r.help.wrong }}</p><p style="margin: 0.3rem 0 0">{{ r.help.fix }}</p></details></td>
            <td style="min-width: 11rem">
              <StateWord :value="r.verdict" />
              <div v-if="r.reviewer" class="small muted">{{ r.reviewer }}, <AppTime :at="r.reviewedAt" /><template v-if="r.basis === 'measured'">, on its measured contrast</template><template v-if="r.note">. Reason: “{{ r.note }}”</template></div>
              <div v-if="data.canEdit" style="display: flex; flex-wrap: wrap; gap: 0.4rem; margin-top: 0.4rem">
                <template v-if="r.verdict === 'unreviewed'">
                  <form v-if="noting === r.id" class="form" @submit.prevent="judge(r, 'pass', reason)">
                    <div class="field">
                      <label :for="`why-${r.id}`">Why the engine is wrong</label>
                      <textarea :id="`why-${r.id}`" v-model="reason" class="inp" maxlength="1000" required :aria-describedby="`whyhint-${r.id}`" />
                      <p :id="`whyhint-${r.id}`" class="hint">Kept with your name, the date and the time.</p>
                    </div>
                    <div style="display: flex; flex-wrap: wrap; gap: 0.4rem"><UButton type="submit" size="xs" :disabled="busy === r.id || !reason.trim()">Record{{ onAll(r) }}</UButton><UButton size="xs" color="neutral" variant="ghost" @click="noting = 0">Cancel</UButton></div>
                  </form>
                  <UButton v-else-if="reported(r)" size="xs" color="neutral" variant="outline" :disabled="busy === r.id" @click="askReason(r)">False positive{{ onAll(r) }}<span class="sr-only">: {{ about(r) }}</span></UButton>
                  <UButton v-else size="xs" color="neutral" variant="outline" :disabled="busy === r.id" @click="judge(r, 'pass')">Pass{{ onAll(r) }}<span class="sr-only">: {{ about(r) }}</span></UButton>
                  <UButton size="xs" color="neutral" variant="outline" :disabled="busy === r.id" @click="judge(r, 'fail')">Fail{{ onAll(r) }}<span class="sr-only">: {{ about(r) }}</span></UButton>
                </template>
                <UButton v-else size="xs" color="neutral" variant="ghost" :disabled="busy === r.id" @click="judge(r, 'unreviewed')">Withdraw{{ onAll(r) }}<span class="sr-only"> the verdict: {{ about(r) }}</span></UButton>
              </div>
            </td>
          </tr>
          <tr v-if="data.rows.length === 0"><td colspan="4">Nothing here.</td></tr>
        </tbody>
      </table>
    </div>
    <Pager :total="data.total" :page-size="data.pageSize" :what="data.grouped ? 'elements' : 'items'" />
  </div>
</template>
