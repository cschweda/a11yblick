<script setup lang="ts">
import type { CrossGroup, CrossGroups, FocusGroup, FocusSeenAll, MeasuredEnough, SymbolsOnly, UnreadImages, ReviewGroup, ReviewQuestion, ReviewRow } from "@a11yblick/db";
import type { Progress, Scanning } from "../../../composables/scan";

const id = useSiteId();
const route = useRoute();
const { data, refresh, reread } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; canEdit: boolean; isAdmin: boolean; scanning: Scanning | null; progress: Progress; alsoShow: string[]; grouped: boolean; total: number; items: number; standard: "aa" | "other" | "all"; elsewhere: number; enough: MeasuredEnough | null; unread: UnreadImages | null; symbols: SymbolsOnly | null; cross: CrossGroups | null; seen: FocusSeenAll | null; questions: ReviewQuestion[]; rows: (ReviewRow & Partial<ReviewGroup> & { notesOn: number; shot: { at: string; width: number; height: number } | null })[]; pageSize: number; start: number }>(`/api/sites/${id}/review`, () => ({ ...route.query }));
const me = useMe();
const csv = computed(() => {
  const query = new URLSearchParams(Object.entries(route.query).flatMap(([k, v]) => (typeof v === "string" && k !== "page" && k !== "skip" ? [[k, v]] : [])));
  return `/api/sites/${id}/export/needs-review.csv${query.size ? `?${query}` : ""}`;
});
const error = ref("");
const said = ref("");
const busy = ref(0);
// A failure an engine reported is set aside as a false positive only with a reason, kept with the name and the time.
const reported = (r: ReviewRow) => r.agreement === "low-trust-review" || r.agreement.includes("-failed-");
// The same for a contrast measured below what WCAG asks.
const short = (r: ReviewRow) => r.measured?.meets === false;
// Inside third-party content a pass always carries a note (design §10.9).
const third = (r: ReviewRow) => r.thirdParty !== null;
// A judged item stays in its place until the list is asked for again. If it
// went at once, the next one would move up under the pointer, and a second
// click would judge that one unseen (December 26, 2026: eight in four seconds).
type Row = (typeof data.value.rows)[number];
interface Judged { verdict: "pass" | "fail"; items: number; at: number }
const held = ref<Row[] | null>(null);
const judgedHere = ref<Record<number, Judged>>({});
const rows = computed(() => held.value ?? data.value.rows);
const judgedCount = computed(() => Object.keys(judgedHere.value).length);
// The number beside each row counts what is left to do, and moves up as verdicts are given.
const leaves = computed(() => (route.query.verdict ?? "unreviewed") === "unreviewed");
const numbers = computed(() => countLeft(rows.value, judgedHere.value, data.value.start, leaves.value));
const pager = computed(() => ({ start: data.value.start, shown: numbers.value.size, total: data.value.total, size: data.value.pageSize, what: `${data.value.grouped ? "elements" : "items"}${leaves.value ? " left to judge" : ""}` }));
// Each page has a button that scans it again. When that scan ends the rows stay where they are, for the
// same reason, and a line above the list says that there is a new result and offers it.
const newer = ref(false);
const { scanning, scans, asked: look } = useScanning(
  data,
  () => {
    held.value ??= data.value.rows;
    return reread();
  },
  () => (newer.value = true),
);
function letGo() {
  held.value = null;
  judgedHere.value = {};
  newer.value = false;
}
watch(() => route.fullPath, letGo);
async function updateList() {
  await refresh();
  letGo();
  said.value = "The list is up to date.";
  await nextTick();
  document.getElementById("review-list")?.focus();
}
const noting = ref(0);
const reason = ref("");
async function askReason(row: ReviewRow) {
  noting.value = row.id;
  reason.value = "";
  await nextTick();
  document.getElementById(`why-${row.id}`)?.focus();
}
async function judge(row: ReviewRow, verdict: "pass" | "fail" | "unreviewed", note = "") {
  if (busy.value) return;
  // The second half of a double click is not a change of mind.
  const before = judgedHere.value[row.id];
  if (before && Date.now() - before.at < 1000) return;
  busy.value = row.id;
  error.value = "";
  try {
    const { items } = await api<{ items: number }>(`/api/review/${row.id}`, { method: "POST", body: { verdict, everywhere: data.value.grouped, ...(verdict === "pass" ? { shown: row.shown } : {}), ...(note ? { note } : {}) } });
    const on = items > 1 ? `, on ${plural(items, "page")}` : "";
    said.value = verdict === "unreviewed" ? `Taken back: the verdict on “${row.title}”, ${row.nodePath ?? "the page as a whole"}${on}.` : `Recorded: a ${verdict === "pass" ? "pass" : "failure"} for “${row.title}”, ${row.nodePath ?? "the page as a whole"}${on}.`;
    noting.value = 0;
    held.value ??= data.value.rows;
    if (verdict === "unreviewed") delete judgedHere.value[row.id];
    else judgedHere.value[row.id] = { verdict, items, at: Date.now() };
    // Judged before this list was made and now taken back: the list says so when it is read again.
    if (verdict === "unreviewed" && !before) letGo();
    await refresh();
    // The button that was pressed is gone: the keyboard stays in this row.
    await nextTick();
    document.getElementById(verdict === "unreviewed" ? `verdict-${row.id}` : `done-${row.id}`)?.focus();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = 0;
  }
}
// Every contrast item that measured well enough, in one verdict: asked twice, because it is many.
const asking = ref(false);
// The same for those an engine called a failure, with one written reason.
const askingReported = ref(false);
const reportedReason = ref("");
async function setAskingReported(on: boolean) {
  askingReported.value = on;
  await nextTick();
  document.getElementById(on ? "why-reported" : "ask-reported")?.focus();
}
const left = computed(() => {
  const l = data.value.enough?.left;
  if (!l) return [];
  return [
    { n: l.short.elements, says: "measured below what WCAG asks for", to: { query: { measured: "fails" } } },
    { n: l.picture.elements, says: "over a picture or gradient, where how well the words read is for a person to say", to: null },
    { n: l.earlier.elements, says: "measured the earlier way, before version 1.0.112, which could miss faded text; the next scan that tests their page measures them again", to: { query: { measured: "meets" } } },
    { n: l.unmeasured.elements, says: "not measured", to: { query: { measured: "none" } } },
  ].filter((x) => x.n > 0);
});
const bulk = ref(false);
async function setAsking(on: boolean) {
  asking.value = on;
  await nextTick();
  document.getElementById(on ? "yes-measured" : "ask-measured")?.focus();
}
async function judgeMeasured(verdict: "pass" | "unreviewed", why?: string) {
  bulk.value = true;
  error.value = "";
  try {
    const { items } = await api<{ items: number }>(`/api/sites/${id}/review-measured`, { method: "POST", body: { verdict, ...(verdict === "pass" ? { shown: data.value.enough?.[why ? "reported" : "waiting"].shown } : {}), ...(why ? { reported: true, reason: why } : {}) } });
    said.value = verdict === "pass" ? `Recorded: a pass, for ${plural(items, "item")}.` : `Verdicts withdrawn, for ${plural(items, "item")}.`;
    asking.value = false;
    askingReported.value = false;
    reportedReason.value = "";
    await refresh();
    letGo();
    // The button that was pressed is gone: the keyboard stays in this panel.
    await nextTick();
    document.getElementById("enough-h")?.focus();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    bulk.value = false;
  }
}
// The large images the scanner could not read, seen side by side: a failure for one, or a pass for all that are shown.
const askingImages = ref(false);
async function setAskingImages(on: boolean) {
  askingImages.value = on;
  await nextTick();
  document.getElementById(on ? "yes-images" : "ask-images")?.focus();
}
async function judgeImages(verdict: "pass" | "unreviewed") {
  bulk.value = true;
  error.value = "";
  try {
    const { items } = await api<{ items: number }>(`/api/sites/${id}/review-images`, { method: "POST", body: { verdict, ...(verdict === "pass" ? { shown: data.value.unread?.shown } : {}) } });
    said.value = verdict === "pass" ? `Recorded: a pass, for ${plural(items, "image")}.` : `Verdicts withdrawn, for ${plural(items, "image")}.`;
    await afterImages();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    bulk.value = false;
  }
}
async function failImage(image: number, n: number) {
  bulk.value = true;
  error.value = "";
  try {
    await api(`/api/review/${image}`, { method: "POST", body: { verdict: "fail", everywhere: false } });
    said.value = `Recorded: a failure, for image ${n}.`;
    await afterImages();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    bulk.value = false;
  }
}
async function afterImages() {
  askingImages.value = false;
  await refresh();
  letGo();
  // The button that was pressed is gone: the keyboard stays in this panel.
  await nextTick();
  document.getElementById("images-h")?.focus();
}
// Every link and button that shows a symbol and no words, in one verdict.
const askingSymbols = ref(false);
async function setAskingSymbols(on: boolean) {
  askingSymbols.value = on;
  await nextTick();
  document.getElementById(on ? "yes-symbols" : "ask-symbols")?.focus();
}
async function judgeSymbols(verdict: "pass" | "unreviewed") {
  bulk.value = true;
  error.value = "";
  try {
    const { items } = await api<{ items: number }>(`/api/sites/${id}/review-symbols`, { method: "POST", body: { verdict, ...(verdict === "pass" ? { shown: data.value.symbols?.waiting.shown } : {}) } });
    said.value = verdict === "pass" ? `Recorded: a pass, for ${plural(items, "item")}.` : `Verdicts withdrawn, for ${plural(items, "item")}.`;
    askingSymbols.value = false;
    await refresh();
    letGo();
    await nextTick();
    document.getElementById("symbols-h")?.focus();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    bulk.value = false;
  }
}
// Every element seen to change clearly with keyboard focus, or one group built the same way.
const askingFocus = ref("");
async function setAskingFocus(key: string) {
  const before = askingFocus.value;
  askingFocus.value = key;
  await nextTick();
  document.getElementById(key ? `yes-focus-${key}` : `ask-focus-${before}`)?.focus();
}
async function judgeFocus(verdict: "pass" | "unreviewed", group?: FocusGroup) {
  bulk.value = true;
  error.value = "";
  try {
    const { items } = await api<{ items: number }>(`/api/sites/${id}/review-focus`, { method: "POST", body: { verdict, ...(verdict === "pass" ? { shown: (group ?? data.value.seen?.waiting)?.shown } : {}), ...(group ? { group: group.key } : {}) } });
    said.value = verdict === "pass" ? `Recorded: a pass, for ${plural(items, "item")}.` : `Verdicts withdrawn, for ${plural(items, "item")}.`;
    askingFocus.value = "";
    await refresh();
    letGo();
    await nextTick();
    document.getElementById("focus-h")?.focus();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    bulk.value = false;
  }
}
// A group only the third engine asks about: the same question about elements built the same way.
const askingCross = ref("");
async function setAskingCross(key: string) {
  const before = askingCross.value;
  askingCross.value = key;
  await nextTick();
  document.getElementById(key ? `yes-cross-${key}` : `ask-cross-${before}`)?.focus();
}
async function judgeCross(verdict: "pass" | "unreviewed", group?: CrossGroup) {
  bulk.value = true;
  error.value = "";
  try {
    const { items } = await api<{ items: number }>(`/api/sites/${id}/review-cross`, { method: "POST", body: { verdict, ...(group ? { group: group.key, shown: group.shown } : {}) } });
    said.value = verdict === "pass" ? `Recorded: a pass, for ${plural(items, "item")}.` : `Verdicts withdrawn, for ${plural(items, "item")}.`;
    askingCross.value = "";
    await refresh();
    letGo();
    await nextTick();
    document.getElementById("cross-h")?.focus();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    bulk.value = false;
  }
}
const questionOf = (check: string) => data.value.questions.find((q) => q.check === check)?.title ?? check;
const seenLeft = computed(() => {
  const l = data.value.seen?.left;
  if (!l) return [];
  return [
    { n: l.none.elements, says: "with no visible change", to: { query: { focus: "none" } } },
    { n: l.faint.elements, says: "with only a faint change", to: { query: { focus: "faint" } } },
    { n: l.covered.elements, says: "whose change is in a part that is blocked out in the pictures", to: null },
  ].filter((x) => x.n > 0);
});
// Where many can be passed at once, for the questions that have such a panel.
const manyAt = computed<Record<string, string>>(() => ({
  ...(data.value.enough && (data.value.enough.waiting.items || data.value.enough.reported.items) ? { "color-contrast": "#enough-h" } : {}),
  ...(data.value.symbols?.waiting.items ? { "label-in-name": "#symbols-h" } : {}),
  ...Object.fromEntries((data.value.cross?.groups ?? []).map((g) => [g.check, "#cross-h"])),
  ...(data.value.seen && (data.value.seen.waiting.items || data.value.seen.groups.length) ? { "focus-visible": "#focus-h" } : {}),
}));
// One question or one group was asked for: its list comes first, without the panels.
const narrowed = computed(() => Boolean(route.query.check || route.query.alike));
const oneQuestion = computed(() => (typeof route.query.check === "string" ? (data.value.questions.find((q) => q.check === route.query.check)?.title ?? route.query.check) : ""));
const focusWord = { none: "No visible change when it got focus.", faint: "Something changed when it got focus, but only faintly or in a small part.", clear: "It changed clearly when it got focus." };
// "on all 42 pages", or nothing for an element on one page.
const onAll = (r: Partial<ReviewGroup>) => ((r.pagesTotal ?? 1) > 1 ? ` on all ${fmtInt(r.pagesTotal!)} pages` : "");
const about = (r: ReviewRow & Partial<ReviewGroup>) => `${r.title}, ${r.nodePath ?? "the page as a whole"}${onAll(r) || ` on ${r.url}`}`;
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Needs review" :files="[{ to: csv, label: 'Download this list' }]" />
    <p class="lede" style="padding-top: 1.75rem">What the automated tests leave to a person: an engine could not tell, or a failure was reported only by a rule or engine that is not trusted to decide alone. Your verdicts are recorded under your name. They never turn a failed check into a passed one. While a question about WCAG 2.1 A or AA waits here, or was judged a failure, its check is not counted as failed. It counts as not yet passed, so the site’s score rises as the questions are settled as passed. When every question about a check that an engine passed is judged a pass, the check is counted as passed.</p>
    <NeedsLevel v-if="!data.canEdit" class="noprint" can="Passing or failing what is listed here" level="Editor" />
    <p v-if="data.grouped" class="muted" style="max-width: 60rem">An element that is the same on several pages is listed once, and one verdict covers every page it is on. It is the same only if its place, its HTML and what was measured of it are.</p>
    <div class="filters">
      <FilterSelect v-if="data.alsoShow.length" name="standard" label="Standard" fallback="aa" :options="[{ value: 'aa', label: 'WCAG 2.1 A and AA' }, { value: 'other', label: 'AAA, WCAG 2.2, best practices' }, { value: 'all', label: 'Everything' }]" />
      <FilterSelect name="list" label="List" all="Each element once" :options="[{ value: 'every', label: 'Every page separately' }]" />
      <FilterSelect name="verdict" label="Verdict" fallback="unreviewed" :options="[{ value: 'unreviewed', label: 'Not judged yet' }, { value: 'fail', label: 'Judged a failure' }, { value: 'pass', label: 'Judged a pass' }, { value: 'all', label: 'All' }]" />
      <FilterSelect name="why" label="Why it is uncertain" all="Any reason" :options="[{ value: 'needs-review', label: 'An engine could not tell; none reported a failure' }, { value: 'own-review', label: 'No engine can test it: an image of text, a closed part, or a page too wide for a narrow window' }, { value: 'ibm-only', label: 'Only the third engine reports it' }, { value: 'alfa-failed-axe-unsure', label: 'Alfa failed it; axe-core could not tell' }, { value: 'axe-failed-alfa-unsure', label: 'axe-core failed it; Alfa could not tell' }, { value: 'low-trust-review', label: 'A rule not trusted to decide alone' }]" />
      <FilterSelect name="measured" label="Measured contrast" all="Any" :options="[{ value: 'fails', label: 'Measured: falls short' }, { value: 'meets', label: 'Measured: meets the ratio' }, { value: 'none', label: 'Not measured' }]" />
      <FilterSelect name="focus" label="Keyboard focus" all="Any" :options="[{ value: 'none', label: 'No visible change' }, { value: 'faint', label: 'A faint change' }, { value: 'clear', label: 'A clear change' }]" />
    </div>
    <section v-if="!narrowed && data.questions.length" class="section panel noprint" aria-labelledby="questions-h">
      <h2 id="questions-h">What is waiting, by question</h2>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Questions that wait for a person</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Question</th><th scope="col" class="num">Elements</th><th scope="col" class="num">Pages</th><th scope="col">Judge them</th></tr></thead>
          <tbody>
            <tr v-for="(q, i) in data.questions" :key="q.check">
              <td class="count num">{{ i + 1 }}</td>
              <th scope="row">{{ q.title }}<div v-if="q.criteria.length" class="small muted num" style="font-weight: 400">{{ q.criteria.join(", ") }}</div></th>
              <td class="num">{{ fmtInt(q.elements) }}</td>
              <td class="num">{{ fmtInt(q.pages) }}</td>
              <td><a v-if="manyAt[q.check]" :href="manyAt[q.check]">Many at once<span class="sr-only">: {{ q.title }}</span></a><template v-if="manyAt[q.check]"> or </template><NuxtLink :to="{ query: { standard: route.query.standard, check: q.check } }">{{ manyAt[q.check] ? "one by one" : "One by one" }}<span class="sr-only">: {{ q.title }}</span></NuxtLink></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <section v-if="!narrowed && data.enough && (data.enough.waiting.items || data.enough.reported.items || data.enough.passed.items)" class="section panel noprint" aria-labelledby="enough-h">
      <h2 id="enough-h" tabindex="-1">Pass all contrast that measured well enough</h2>
      <template v-if="data.enough.waiting.items">
        <p>{{ plural(data.enough.waiting.elements, "element") }}, standing for {{ plural(data.enough.waiting.items, "item") }}: the engines could not tell, the text is on one plain color, and the lowest ratio at any pixel behind the words meets WCAG 1.4.3. <NuxtLink :to="{ query: { measured: 'meets' } }">Look through the measurements</NuxtLink></p>
        <UButton v-if="!asking" id="ask-measured" type="button" size="lg" @click="setAsking(true)">{{ data.enough.waiting.elements === 1 ? "Pass this 1 element" : `Pass all ${plural(data.enough.waiting.elements, "element")}` }}</UButton>
        <div v-else>
          <p><strong>Record a pass for all of them, under your name?</strong> No engine’s result changes. A check that an engine passed is counted as passed once every question about it is judged a pass. If these are the last things waiting, and nothing failed, the site reaches 100. If a later scan no longer measures one as enough, it comes back here. You can take them all back.</p>
          <div style="display: flex; flex-wrap: wrap; gap: 0.6rem">
            <UButton id="yes-measured" type="button" :disabled="bulk" @click="judgeMeasured('pass')">Yes, record the pass</UButton>
            <UButton type="button" color="neutral" variant="outline" :disabled="bulk" @click="setAsking(false)">Cancel</UButton>
          </div>
        </div>
      </template>
      <template v-if="data.enough.reported.items">
        <h3 style="margin-top: 1.25rem">An engine called these a failure, and they measured well enough</h3>
        <p>{{ plural(data.enough.reported.elements, "element") }}, standing for {{ plural(data.enough.reported.items, "item") }}, with text on one plain color. The engine and the measurement disagree, so look at a few before you pass them. Each keeps the reason you give.</p>
        <UButton v-if="!askingReported" id="ask-reported" type="button" color="neutral" variant="outline" @click="setAskingReported(true)">Pass {{ data.enough.reported.elements === 1 ? "it" : `all ${fmtInt(data.enough.reported.elements)}` }} with one reason</UButton>
        <form v-else class="form" @submit.prevent="judgeMeasured('pass', reportedReason)">
          <div class="field">
            <label for="why-reported">Why the engine is wrong about {{ data.enough.reported.elements === 1 ? "it" : "all of them" }}</label>
            <textarea id="why-reported" v-model="reportedReason" class="inp" maxlength="1000" required aria-describedby="why-reported-h" />
            <p id="why-reported-h" class="hint">Kept on each one with your name, the date and the time. You can take them all back.</p>
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 0.6rem">
            <UButton type="submit" :disabled="bulk || !reportedReason.trim()">Record the pass</UButton>
            <UButton type="button" color="neutral" variant="outline" :disabled="bulk" @click="setAskingReported(false)">Cancel</UButton>
          </div>
        </form>
      </template>
      <div v-if="left.length" class="small" style="margin-top: 1rem">
        <p style="margin: 0"><strong>Never passed this way.</strong> Look at these one at a time:</p>
        <ul class="plainlist"><li v-for="l in left" :key="l.says">{{ plural(l.n, "element") }} {{ l.says }}<template v-if="l.to">. <NuxtLink :to="l.to">Show {{ l.n === 1 ? "it" : "them" }}<span class="sr-only">: {{ l.says }}</span></NuxtLink></template></li></ul>
      </div>
      <p v-if="data.enough.passed.items" class="small muted">Passed this way so far: {{ plural(data.enough.passed.elements, "element") }}, {{ plural(data.enough.passed.items, "item") }}. <UButton v-if="data.isAdmin" size="xs" type="button" color="neutral" variant="outline" :disabled="bulk" @click="judgeMeasured('unreviewed')">Take them all back</UButton></p>
    </section>
    <section v-if="!narrowed && data.unread && (data.unread.waiting || data.unread.passed)" class="section panel noprint" aria-labelledby="images-h">
      <h2 id="images-h" tabindex="-1">Pass images the scanner could not read</h2>
      <template v-if="data.unread.images.length">
        <p>{{ plural(data.unread.waiting, "large image") }}, each as it looked on its page. The scanner did not read {{ data.unread.waiting === 1 ? "it" : "them" }}, so it cannot say whether {{ data.unread.waiting === 1 ? "it holds" : "they hold" }} words. Look for an image with details that are not on its page: a date, a place, a phone number. Record a failure for that one, then pass the rest together.</p>
        <p v-if="data.unread.waiting > data.unread.images.length" class="small">The first {{ fmtInt(data.unread.images.length) }} are shown. The next ones follow when these are judged.</p>
        <ol class="unreadgrid">
          <li v-for="(i, at) in data.unread.images" :key="i.id">
            <a :href="`/api/review/${i.id}/picture`" target="_blank" rel="noopener"><img :src="`/api/review/${i.id}/picture?scan=${i.scan}`" :width="i.width" :height="i.height" loading="lazy" decoding="async" :alt="`Image ${at + 1} as it looked on the page. Open it full size, in a new tab.`" /></a>
            <div class="small"><strong class="num">{{ at + 1 }}.</strong> <PageLink :id="i.pageId" :url="i.url" /></div>
            <UButton type="button" size="xs" color="neutral" variant="outline" :disabled="bulk" @click="failImage(i.id, at + 1)">Fail<span class="sr-only">: image {{ at + 1 }}</span></UButton>
          </li>
        </ol>
        <UButton v-if="!askingImages" id="ask-images" type="button" size="lg" @click="setAskingImages(true)">{{ data.unread.images.length === 1 ? "Pass this 1 image" : `Pass all ${fmtInt(data.unread.images.length)} images shown` }}</UButton>
        <div v-else>
          <p><strong>Record a pass for {{ data.unread.images.length === 1 ? "it" : "all of them" }}, under your name?</strong> A pass says that no words that matter are missing from the page. If a later scan finds another image in one of these places, it comes back here. You can take them all back.</p>
          <div style="display: flex; flex-wrap: wrap; gap: 0.6rem">
            <UButton id="yes-images" type="button" :disabled="bulk" @click="judgeImages('pass')">Yes, record the pass</UButton>
            <UButton type="button" color="neutral" variant="outline" :disabled="bulk" @click="setAskingImages(false)">Cancel</UButton>
          </div>
        </div>
        <p v-if="data.unread.unseen" class="small" style="margin-top: 1rem"><strong>Never passed this way:</strong> {{ plural(data.unread.unseen, "image") }} without a picture. <NuxtLink :to="{ query: { check: 'image-not-read' } }">Look at {{ data.unread.unseen === 1 ? "it" : "these" }} one at a time</NuxtLink></p>
      </template>
      <p v-if="data.unread.passed" class="small muted">Passed this way so far: {{ plural(data.unread.passed, "image") }}. <UButton v-if="data.isAdmin" size="xs" type="button" color="neutral" variant="outline" :disabled="bulk" @click="judgeImages('unreviewed')">Take them all back<span class="sr-only">: images the scanner could not read</span></UButton></p>
    </section>
    <section v-if="!narrowed && data.symbols && (data.symbols.waiting.items || data.symbols.passed.items)" class="section panel noprint" aria-labelledby="symbols-h">
      <h2 id="symbols-h" tabindex="-1">Pass all links and buttons that show only a symbol</h2>
      <template v-if="data.symbols.waiting.items">
        <p>{{ plural(data.symbols.waiting.elements, "element") }}, standing for {{ plural(data.symbols.waiting.items, "item") }}. WCAG 2.5.3 asks that the words a control shows are part of the name a screen reader announces. These show a symbol and no words, and each has a name in words. The engine could not tell the symbol from a text.</p>
        <ul class="plainlist"><li v-for="s in data.symbols.shows" :key="s.symbol"><span class="mono">{{ s.symbol }}</span> on {{ plural(s.elements, "element") }}, named for example “{{ s.name }}”</li></ul>
        <UButton v-if="!askingSymbols" id="ask-symbols" type="button" size="lg" @click="setAskingSymbols(true)">{{ data.symbols.waiting.elements === 1 ? "Pass this 1 element" : `Pass all ${plural(data.symbols.waiting.elements, "element")}` }}</UButton>
        <div v-else>
          <p><strong>Record a pass for {{ data.symbols.waiting.elements === 1 ? "it" : "all of them" }}, under your name?</strong> If a later scan finds words in one of them, it comes back here. You can take them all back.</p>
          <div style="display: flex; flex-wrap: wrap; gap: 0.6rem">
            <UButton id="yes-symbols" type="button" :disabled="bulk" @click="judgeSymbols('pass')">Yes, record the pass</UButton>
            <UButton type="button" color="neutral" variant="outline" :disabled="bulk" @click="setAskingSymbols(false)">Cancel</UButton>
          </div>
        </div>
      </template>
      <p v-if="data.symbols.passed.items" class="small muted">Passed this way so far: {{ plural(data.symbols.passed.elements, "element") }}, {{ plural(data.symbols.passed.items, "item") }}. <UButton v-if="data.isAdmin" size="xs" type="button" color="neutral" variant="outline" :disabled="bulk" @click="judgeSymbols('unreviewed')">Take them all back<span class="sr-only">: what shows only a symbol</span></UButton></p>
    </section>
    <section v-if="!narrowed && data.seen && (data.seen.waiting.items || data.seen.groups.length || data.seen.passed.items)" class="section panel noprint" aria-labelledby="focus-h">
      <h2 id="focus-h" tabindex="-1">Pass keyboard focus, many at once</h2>
      <p>WCAG 2.4.7 asks that a person using the keyboard can see which link, button or field they are on. No engine can tell, so each one is asked about. The scanner gave focus to elements on each page and took a picture of each without and with it.</p>
      <template v-if="data.seen.waiting.items">
        <h3>Seen to change clearly</h3>
        <p>{{ plural(data.seen.waiting.elements, "element") }}, standing for {{ plural(data.seen.waiting.items, "item") }}. <NuxtLink :to="{ query: { focus: 'clear' } }">Look through the pictures</NuxtLink></p>
        <UButton v-if="askingFocus !== 'clear'" id="ask-focus-clear" type="button" size="lg" @click="setAskingFocus('clear')">{{ data.seen.waiting.elements === 1 ? "Pass this 1 element" : `Pass all ${plural(data.seen.waiting.elements, "element")}` }}</UButton>
        <div v-else>
          <p><strong>Record a pass for {{ data.seen.waiting.elements === 1 ? "it" : "all of them" }}, under your name?</strong> If a later scan sees one of them change less, it comes back here. You can take them all back.</p>
          <div style="display: flex; flex-wrap: wrap; gap: 0.6rem">
            <UButton id="yes-focus-clear" type="button" :disabled="bulk" @click="judgeFocus('pass')">Yes, record the pass</UButton>
            <UButton type="button" color="neutral" variant="outline" :disabled="bulk" @click="setAskingFocus('')">Cancel</UButton>
          </div>
        </div>
      </template>
      <template v-if="data.seen.groups.length">
        <h3 style="margin-top: 1.25rem">Not in a picture, grouped by how they are built</h3>
        <p>A scan takes a limited number of these pictures on each page. The elements in a group have the same tag, the same styling and the same kind of place on the page. Open one of the pages, press Tab until you reach the element, and see whether it shows. Then judge the group. If a later scan sees one built the same way change less, the group comes back here.</p>
        <p v-if="data.seen.groupsTotal > data.seen.groups.length" class="small">The {{ fmtInt(data.seen.groups.length) }} largest of {{ fmtInt(data.seen.groupsTotal) }} groups are listed. The next ones follow as these are judged.</p>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">Groups of elements built the same way</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">The first of them</th><th scope="col">Others built the same way</th><th scope="col">Verdict</th></tr></thead>
            <tbody>
              <tr v-for="(g, i) in data.seen.groups" :key="g.key">
                <td class="count num">{{ i + 1 }}</td>
                <th scope="row" class="wide" style="font-weight: 400"><strong>{{ plural(g.elements, "element") }}, on {{ plural(g.pages, "page") }}</strong><div>For example on <PageLink :id="g.example.pageId" :url="g.example.url" /></div><pre v-if="g.html" class="snippet">{{ g.html }}</pre></th>
                <td>
                  <template v-if="g.alike.clear + g.alike.less">{{ plural(g.alike.clear + g.alike.less, "other") }} in pictures: {{ g.alike.less === 0 ? "all changed clearly" : `${fmtInt(g.alike.clear)} changed clearly, ${fmtInt(g.alike.less)} did not` }}.</template>
                  <template v-else>None in a picture.</template>
                  <details v-if="g.seenId" class="small" style="margin-top: 0.4rem">
                    <summary>See one<span class="sr-only"> built like group {{ i + 1 }}</span></summary>
                    <div class="focuspair" style="margin-top: 0.4rem">
                      <figure v-for="view in ['before', 'after'] as const" :key="view"><figcaption>{{ view === "before" ? "Without focus" : "With keyboard focus" }}</figcaption><img :src="`/api/review/${g.seenId}/focus?view=${view}`" loading="lazy" :alt="`An element built like group ${i + 1}, ${view === 'before' ? 'without focus' : 'with keyboard focus'}`" /></figure>
                    </div>
                  </details>
                </td>
                <td style="min-width: 11rem">
                  <div v-if="askingFocus === g.key">
                    <p style="margin-top: 0"><strong>Record a pass for {{ g.elements === 1 ? "it" : `all ${fmtInt(g.elements)}` }}, under your name?</strong></p>
                    <div style="display: flex; flex-wrap: wrap; gap: 0.4rem">
                      <UButton :id="`yes-focus-${g.key}`" type="button" size="xs" :disabled="bulk" @click="judgeFocus('pass', g)">Yes, record the pass<span class="sr-only"> for group {{ i + 1 }}</span></UButton>
                      <UButton type="button" size="xs" color="neutral" variant="outline" :disabled="bulk" @click="setAskingFocus('')">Cancel</UButton>
                    </div>
                  </div>
                  <div v-else style="display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center">
                    <UButton :id="`ask-focus-${g.key}`" type="button" size="xs" color="neutral" variant="outline" @click="setAskingFocus(g.key)">{{ g.elements === 1 ? "Pass it" : `Pass all ${fmtInt(g.elements)}` }}<span class="sr-only">: group {{ i + 1 }}</span></UButton>
                    <NuxtLink :to="{ query: { alike: g.key } }">{{ g.elements === 1 ? "Look at it" : "One by one" }}<span class="sr-only">: group {{ i + 1 }}</span></NuxtLink>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <div v-if="seenLeft.length" class="small" style="margin-top: 1rem">
        <p style="margin: 0"><strong>Never passed this way.</strong> Look at these one at a time:</p>
        <ul class="plainlist"><li v-for="l in seenLeft" :key="l.says">{{ plural(l.n, "element") }} {{ l.says }}<template v-if="l.to">. <NuxtLink :to="l.to">Show {{ l.n === 1 ? "it" : "them" }}<span class="sr-only">: {{ l.says }}</span></NuxtLink></template></li></ul>
      </div>
      <p v-if="data.seen.passed.items" class="small muted">Passed this way so far: {{ plural(data.seen.passed.elements, "element") }}, {{ plural(data.seen.passed.items, "item") }}. <UButton v-if="data.isAdmin" size="xs" type="button" color="neutral" variant="outline" :disabled="bulk" @click="judgeFocus('unreviewed')">Take them all back<span class="sr-only">: keyboard focus</span></UButton></p>
    </section>
    <section v-if="!narrowed && data.cross && (data.cross.groups.length || data.cross.passed.items)" class="section panel noprint" aria-labelledby="cross-h">
      <h2 id="cross-h" tabindex="-1">Pass a group that only the third engine asks about</h2>
      <template v-if="data.cross.groups.length">
        <p>IBM’s checker asks the same question about each of these, and neither Alfa nor axe-core reports a failure. The elements in a group have the same tag, the same styling and the same kind of place on the page. Look at the first, and at others if you wish, then judge the group. Your name, the date and the time are kept on each, and shown under <NuxtLink :to="`${sitePath(id)}/approvals`">Manual approvals</NuxtLink>. If a later scan finds one of them built differently, it comes back here.</p>
        <p v-if="data.cross.total > data.cross.groups.length" class="small">The {{ fmtInt(data.cross.groups.length) }} largest of {{ fmtInt(data.cross.total) }} groups are listed. The next ones follow as these are judged.</p>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">Groups that only the third engine asks about</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Question</th><th scope="col">The first of them</th><th scope="col">Verdict</th></tr></thead>
            <tbody>
              <tr v-for="(g, i) in data.cross.groups" :key="g.key">
                <td class="count num">{{ i + 1 }}</td>
                <th scope="row">{{ questionOf(g.check) }}</th>
                <td class="wide"><strong>{{ plural(g.elements, "element") }}, on {{ plural(g.pages, "page") }}</strong><div>For example on <PageLink :id="g.example.pageId" :url="g.example.url" /></div><pre v-if="g.html" class="snippet">{{ g.html }}</pre></td>
                <td style="min-width: 11rem">
                  <div v-if="askingCross === g.key">
                    <p style="margin-top: 0"><strong>Record a pass for all {{ fmtInt(g.elements) }}, under your name?</strong></p>
                    <div style="display: flex; flex-wrap: wrap; gap: 0.4rem">
                      <UButton :id="`yes-cross-${g.key}`" type="button" size="xs" :disabled="bulk" @click="judgeCross('pass', g)">Yes, record the pass<span class="sr-only"> for group {{ i + 1 }}</span></UButton>
                      <UButton type="button" size="xs" color="neutral" variant="outline" :disabled="bulk" @click="setAskingCross('')">Cancel</UButton>
                    </div>
                  </div>
                  <div v-else style="display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center">
                    <UButton :id="`ask-cross-${g.key}`" type="button" size="xs" color="neutral" variant="outline" @click="setAskingCross(g.key)">Pass all {{ fmtInt(g.elements) }}<span class="sr-only">: group {{ i + 1 }}</span></UButton>
                    <NuxtLink :to="{ query: { alike: g.key } }">One by one<span class="sr-only">: group {{ i + 1 }}</span></NuxtLink>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <p v-if="data.cross.passed.items" class="small muted">Passed this way so far: {{ plural(data.cross.passed.elements, "element") }}, {{ plural(data.cross.passed.items, "item") }}. <UButton v-if="data.isAdmin" size="xs" type="button" color="neutral" variant="outline" :disabled="bulk" @click="judgeCross('unreviewed')">Take them all back<span class="sr-only">: what only the third engine asks about</span></UButton></p>
    </section>
    <p v-if="oneQuestion || route.query.alike" id="only">Showing only {{ oneQuestion ? `“${oneQuestion}”` : "one group of elements built the same way" }}. <NuxtLink :to="{ query: { standard: route.query.standard } }">Show every question</NuxtLink></p>
    <p class="small muted" style="padding-bottom: 0.75rem"><span role="status"><template v-if="data.total === 0">Nothing here.</template><template v-else-if="data.grouped">{{ plural(data.total, "element") }} to look at, standing for {{ plural(data.items, "item") }}.</template><template v-else>{{ plural(data.total, "item") }}.</template> {{ said }}</span>
      <template v-if="data.elsewhere"> Not listed: {{ plural(data.elsewhere, "item") }} outside WCAG 2.1 A and AA. <NuxtLink :to="{ query: { ...route.query, standard: 'other', page: undefined, skip: undefined } }">Show those instead</NuxtLink></template>
    </p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <ScanNote v-if="scanning" :scanning="scanning" what="This list" />
    <p v-else-if="newer" role="status" class="small scan-note">A scan has ended. The list below is from before it. <UButton size="xs" type="button" color="neutral" variant="outline" @click="updateList">Show the new result</UButton></p>
    <p v-if="judgedCount && !newer" class="small">{{ plural(judgedCount, "element") }} you judged just now {{ judgedCount === 1 ? "is" : "are" }} still shown below. <UButton size="xs" type="button" color="neutral" variant="outline" @click="updateList">Update the list</UButton></p>
    <ReviewPager v-if="data.total || rows.length" v-bind="pager" place="above" @again="updateList" />
    <div id="review-list" class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Items to review</caption>
        <thead><tr><th scope="col" class="count">No.</th><th scope="col">Check</th><th scope="col">Page and element</th><th scope="col">Why it is uncertain</th><th scope="col">Verdict</th></tr></thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id">
            <td class="count num"><template v-if="numbers.has(r.id)">{{ fmtInt(numbers.get(r.id)!) }}</template><template v-else><span aria-hidden="true">✓</span><span class="sr-only">Judged</span></template></td>
            <th scope="row">{{ r.title }}<div class="small muted num" style="font-weight: 400">{{ r.criteria.join(", ") }}</div></th>
            <td class="wide">
              <details v-if="(r.pagesTotal ?? 1) > 1">
                <summary>On {{ fmtInt(r.pagesTotal!) }} pages<span class="sr-only">: {{ r.title }}, {{ r.nodePath }}</span></summary>
                <ul class="plainlist small" style="margin: 0.4rem 0 0.6rem">
                  <li v-for="p in r.pages" :key="p.id"><PageCell :id="p.id" :url="p.url" :can-scan="data.canEdit" :scanning="scanning" :scans="scans" words :older="newer" @asked="look" /></li>
                  <li v-if="r.pagesTotal! > r.pages!.length" class="muted">and {{ plural(r.pagesTotal! - r.pages!.length, "more page") }}</li>
                </ul>
              </details>
              <PageCell v-else :id="r.pageId" :url="r.url" :can-scan="data.canEdit" :scanning="scanning" :scans="scans" words :older="newer" @asked="look" />
              <div class="mono muted" style="overflow-wrap: anywhere">{{ whereOf(r.nodePath, r.notes) }}</div>
              <pre v-if="r.snippet" class="snippet">{{ r.snippet }}</pre>
              <figure v-if="r.picture" class="unreadone"><img :src="`/api/review/${r.id}/picture?scan=${r.lastSeenScan}`" :width="r.picture.width" :height="r.picture.height" loading="lazy" decoding="async" :alt="r.tooWide ? `How it looks in a window 320 pixels wide, on ${r.url}` : `The image as it looked on ${r.url}`" /><figcaption v-if="r.tooWide" class="small muted">In a window 320 pixels wide. Form contents, email addresses and phone numbers are blocked out.</figcaption></figure>
              <SeeIt v-else-if="r.nodePath" :page-id="r.pageId" :place="r.place" :shot="r.shot" :about="about(r)" />
              <div v-if="r.check === 'image-not-read'" class="measured">
                <p style="margin: 0"><strong>The scanner could not read the text in this image.</strong> Look at the image. Pass it if it holds no text that matters, or if the page says the same in text. If details are missing, type them on the page and scan again.</p>
              </div>
              <div v-if="r.tooWide" class="measured">
                <p style="margin: 0"><strong>In a window 320 pixels wide, this reaches {{ fmtInt(r.tooWide.right) }} pixels from the left edge.</strong> {{ r.tooWide.cut ? "The page cannot be scrolled sideways, so the part past the edge cannot be read." : "The page has to be scrolled sideways to read all of it." }} WCAG allows this for a data table, a map or a diagram, and not for text, menus or forms.</p>
              </div>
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
                  <template v-if="r.measured.written"> The color set for the text would be <span class="mono">{{ r.measured.written }}</span> there. Something else changes it: opacity, a filter, blending, or a layer over it. Look for that first; another text color would be changed too.</template>
                  <template v-if="r.measured.phoneWidth"> Measured in the phone layout ({{ r.measured.phoneWidth }} pixels wide): it is not on the page on a wide screen.</template>
                  <template v-if="r.measured.suggestion"> <span class="mono">{{ r.measured.suggestion }}</span> would meet it.</template>
                  <span class="muted"><template v-if="r.measured.pixels"> The lowest of {{ fmtInt(r.measured.pixels) }} pixels behind the words, with both colors as drawn.</template><template v-else> Measured the earlier way: at fifteen points, with the text color taken from the style sheet.</template> For your judgment; it is not a result.</span>
                </span>
              </div>
              <NotesFold :site-id="id" :about="`review:${r.id}`" :what="about(r)" :count="r.notesOn" />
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
            <td><EngineWhy :agreement="r.agreement" :check="r.check" :notes="r.notes" :about="`${agreementWord(r.agreement)}, for ${r.title} on ${r.url}`" /><details class="small" style="margin-top: 0.4rem"><summary>How to fix it, if it is a failure<span class="sr-only">: {{ about(r) }}</span></summary><p style="margin: 0.3rem 0 0">{{ r.help.wrong }}</p><p style="margin: 0.3rem 0 0">{{ r.help.fix }}</p></details></td>
            <td v-if="judgedHere[r.id]" style="min-width: 11rem">
              <div :id="`done-${r.id}`" tabindex="-1">
                <StateWord :value="judgedHere[r.id]!.verdict" />
                <p class="small" style="margin: 0.3rem 0 0"><strong>Recorded</strong>{{ judgedHere[r.id]!.items > 1 ? `, on ${plural(judgedHere[r.id]!.items, "page")}` : "" }}.</p>
              </div>
              <UButton style="margin-top: 1.25rem" size="xs" color="neutral" variant="ghost" :disabled="busy === r.id" @click="judge(r, 'unreviewed')">Undo<span class="sr-only"> the verdict: {{ about(r) }}</span></UButton>
            </td>
            <td v-else :id="`verdict-${r.id}`" tabindex="-1" style="min-width: 11rem">
              <StateWord :value="r.verdict" />
              <div v-if="r.reviewer" class="small muted">{{ r.reviewer }}, <AppTime :at="r.reviewedAt" /><template v-if="r.basis === 'measured'">, on its measured contrast</template><template v-else-if="r.basis === 'symbol'">, because it shows only a symbol</template><template v-else-if="r.basis === 'focus'">, with all that changed clearly with keyboard focus</template><template v-else-if="r.basis === 'alike' || r.basis === 'cross'">, together with elements built the same way</template><template v-else-if="r.basis === 'picture'">, seen beside other images the scanner could not read</template><template v-if="r.note">. Reason: “{{ r.note }}”</template></div>
              <p v-if="r.reopened && r.verdict === 'unreviewed'" class="small" style="margin: 0.3rem 0 0"><strong>Asked again.</strong> {{ r.reopened.by }} had passed it<template v-if="r.check !== 'closed-part' && r.check !== 'too-wide'"> together with others</template>, <AppTime :at="r.reopened.at" />. <NuxtLink :to="`/scans/${r.reopened.scan}`">The scan that ended <AppTime :at="r.reopened.on" /></NuxtLink> found something that differs from what that pass rested on.</p>
              <div v-if="data.canEdit" style="display: flex; flex-wrap: wrap; gap: 0.4rem; margin-top: 0.4rem">
                <template v-if="r.verdict === 'unreviewed'">
                  <form v-if="noting === r.id" class="form" @submit.prevent="judge(r, 'pass', reason)">
                    <div class="field">
                      <label :for="`why-${r.id}`">{{ reported(r) ? "Why the engine is wrong" : third(r) ? `Why this passes: it is content from ${r.thirdParty}` : "Why it passes, though it measured too low" }}</label>
                      <textarea :id="`why-${r.id}`" v-model="reason" class="inp" maxlength="1000" required :aria-describedby="`whyhint-${r.id}`" />
                      <p :id="`whyhint-${r.id}`" class="hint"><template v-if="third(r)">Paste the e-mail that says it may pass, or give your own reason. </template>Kept with your name, the date and the time.</p>
                    </div>
                    <div style="display: flex; flex-wrap: wrap; gap: 0.4rem"><UButton type="submit" size="xs" :disabled="busy === r.id || !reason.trim()">Record{{ onAll(r) }}</UButton><UButton size="xs" color="neutral" variant="ghost" @click="noting = 0">Cancel</UButton></div>
                  </form>
                  <UButton v-else-if="reported(r)" size="xs" color="neutral" variant="outline" :disabled="busy === r.id" @click="askReason(r)">False positive{{ onAll(r) }}<span class="sr-only">: {{ about(r) }}</span></UButton>
                  <UButton v-else size="xs" color="neutral" variant="outline" :disabled="busy === r.id" @click="short(r) || third(r) ? askReason(r) : judge(r, 'pass')">{{ busy === r.id ? "Recording…" : third(r) ? "Pass with a note" : short(r) ? "Pass with a reason" : "Pass" }}{{ onAll(r) }}<span class="sr-only">: {{ about(r) }}</span></UButton>
                  <UButton size="xs" color="neutral" variant="outline" :disabled="busy === r.id" @click="judge(r, 'fail')">Fail{{ onAll(r) }}<span class="sr-only">: {{ about(r) }}</span></UButton>
                </template>
                <UButton v-else-if="data.isAdmin || r.reviewer === me?.user.email" size="xs" color="neutral" variant="ghost" :disabled="busy === r.id" @click="judge(r, 'unreviewed')">Withdraw{{ onAll(r) }}<span class="sr-only"> the verdict: {{ about(r) }}</span></UButton>
              </div>
            </td>
          </tr>
          <tr v-if="rows.length === 0"><td colspan="5">Nothing here.</td></tr>
        </tbody>
      </table>
    </div>
    <ReviewPager v-if="data.total || rows.length" v-bind="pager" place="below" @again="updateList" />
  </div>
</template>
