<script setup lang="ts">
import config from "../../../../../a11yblick.config.ts";
import type { EngineDetailRow, PageDetail, PageReading } from "@a11yblick/db";
import type { Progress, Scanning } from "../../composables/scan";

const id = Number(useRoute().params.id);
interface Shot {
  at: string;
  scanId: number;
  width: number;
  height: number;
  cut: boolean;
  unmarked: number;
  marks: { n: number; path: string }[];
}
const { data, refresh, reread } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; canEdit: boolean; isAdmin: boolean; page: PageDetail; shot: Shot | null; scanning: Scanning | null; progress: Progress; reading: (Omit<PageReading, "reportUrl"> & { reportUrl: string | null }) | null }>(`/api/pages/${id}`);
const numberOf = (path: string | null) => (path ? (data.value.shot?.marks.find((m) => m.path === path)?.n ?? null) : null);
const page = computed(() => data.value.page);
const open = computed(() => page.value.findings.filter((f) => f.state === "open"));
const groups = computed(() => {
  const byIssue = new Map<number, { first: (typeof open.value)[number]; all: typeof open.value }>();
  for (const f of open.value) {
    const g = byIssue.get(f.issueId);
    if (g) g.all.push(f);
    else byIssue.set(f.issueId, { first: f, all: [f] });
  }
  // What counts toward the score comes first.
  return [...byIssue.values()].sort((a, b) => Number(b.first.scored) - Number(a.first.scored));
});
const parts = computed(() =>
  [
    { name: "Counts toward the score", groups: groups.value.filter((g) => g.first.scored) },
    { name: "Not required for WCAG 2.1 AA, and not scored", groups: groups.value.filter((g) => !g.first.scored) },
  ].filter((part) => part.groups.length),
);
// The page's results, sorted by what came of each success criterion.
const failing = computed(() => page.value.criteria.filter((c) => c.outcome === "failed"));
const passing = computed(() => page.value.criteria.filter((c) => c.outcome.startsWith("passed")));
const questionsOn = (criterion: string) => page.value.comparison.map((c) => c as unknown as EngineDetailRow).find((c) => c.criterion === criterion)?.questions;
const unsure = computed(() => page.value.criteria.filter((c) => c.outcome === "needsReview"));
const settled = computed(() => failing.value.length + passing.value.length);
const share = computed(() => (settled.value ? (passing.value.length / settled.value) * 100 : 0));
const wasRead = computed(() => page.value.criteria.length > 0);
const issuesOf = (ids: number[]) => groups.value.filter((g) => ids.includes(g.first.issueId));

// Everything found on this page, as JSON on the clipboard: made to be handed
// to an AI assistant or pasted into a ticket, and complete enough to act on
// without this screen.
interface View { outcome: string; failed: number; cantTell: number; passed: number }
interface Compared { criterion: string; alfa: View; axe: View; reconciled: string }
const copied = ref("");
function forClipboard() {
  const compared = new Map((page.value.comparison as Compared[]).map((row) => [row.criterion, row]));
  const criterion = (cid: string) => {
    const c = page.value.criteria.find((x) => x.id === cid);
    const engines = compared.get(cid);
    return { id: cid, title: c?.title ?? "", level: c?.level ?? "", outcomeOnThisPage: c?.outcome ?? null, alfa: engines?.alfa ?? null, axeCore: engines?.axe ?? null };
  };
  return {
    about: "Automated accessibility findings for one web page, from a11yblick (Alfa and axe-core, reconciled). Standard: WCAG 2.1, levels A and AA. Automated checks find some problems, not all.",
    page: page.value.url,
    site: data.value.site.name,
    copiedAt: new Date().toISOString(),
    lastScanned: page.value.row.lastScanned,
    pageStatus: page.value.row.status,
    summary: { criteriaFailed: failing.value.length, criteriaPassed: passing.value.length, needsReview: page.value.row.needsReview, notApplicable: page.value.notApplicable },
    failures: groups.value.map((g) => ({
      issue: g.first.title,
      check: g.first.check,
      countsTowardScore: g.first.scored,
      whatIsWrong: g.first.help.wrong,
      howToFix: g.first.help.fix,
      readMore: g.first.help.url,
      wcag: g.first.criteria.map(criterion),
      foundBy: g.first.foundBy.length ? g.first.foundBy : ["a11yblick"],
      enginesAgreement: agreementWord(g.first.agreement),
      alfaRules: g.first.engineRules.alfa,
      axeCoreRules: g.first.engineRules.axe,
      likelyOwner: g.first.owner,
      firstSeen: g.first.firstSeen,
      elements: g.all.map((f) => ({ path: f.nodePath ?? "the page as a whole", html: f.snippet, foundBy: f.foundBy.length ? f.foundBy : ["a11yblick"] })),
    })),
    needsReview: page.value.review.map((item) => ({ check: item.title, element: item.nodePath ?? "the page as a whole", why: agreementWord(item.agreement), verdict: item.verdict })),
    passed: passing.value.map((c) => ({ id: c.id, title: c.title, level: c.level })),
  };
}
async function copyFindings() {
  try {
    await navigator.clipboard.writeText(JSON.stringify(forClipboard(), null, 2));
    copied.value = `Copied: ${groups.value.length === 1 ? "1 issue" : `${groups.value.length} issues`} on this page, as JSON.`;
  } catch {
    copied.value = "The browser did not allow copying. Select the table and copy it by hand, or download the CSV from Issues.";
  }
}

// Scan this page again, for the record. While a scan is waiting or under
// way the page asks every few seconds how it stands, and shows the new
// result when the scan ends.
const asked = ref("");
const error = ref("");
const busy = ref(false);
async function rescan() {
  busy.value = true;
  error.value = "";
  became.value = null;
  try {
    const answer = await api<{ merged: boolean; waitingFor: number | null }>(`/api/pages/${id}/rescan`, { method: "POST" });
    asked.value = answer.waitingFor ? "Asked for. It is scanned when the pages being scanned again now are done." : `Asked for. The page is scanned as soon as there is room: at most ${config.crawl.scansAtOnce} scans run at once.`;
    noted();
    await look();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

// Set this page aside, or put it back (design §7.3): an admin's decision
// about a page no scan has managed to read, with a reason.
const setAside = computed(() => page.value.row.setAside);
const asideReason = ref("");
const asideError = ref("");
const asideSaid = ref("");
async function aside(to: boolean) {
  busy.value = true;
  asideError.value = "";
  asideSaid.value = "";
  try {
    await api(`/api/pages/${id}/aside`, { method: "POST", body: { aside: to, reason: asideReason.value } });
    asideReason.value = "";
    await refresh();
    asideSaid.value = to ? "Set aside. The page is no longer counted among the site’s pages, and scans leave it alone." : "Put back. The page is one of the site’s pages again, and the next scan visits it.";
  } catch (e) {
    asideError.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
const { scanning, scans, asked: look } = useScanning(data, reread);
// This page is itself waiting to be read again, or being read.
const inRescan = computed(() => {
  const rescan = scanning.value?.rescan;
  return !!rescan && [...rescan.running, ...rescan.waiting].includes(page.value.row.url);
});
const { state: became, ask: noted } = useAsked(() => inRescan.value, () => scans.value);
const said = computed(() => (became.value === "scanned" ? "Scanned again. What is below is the new result." : became.value ? asked.value : ""));
const titleOf = (url: string) => {
  try {
    const u = new URL(url);
    return u.pathname + u.search || "/";
  } catch {
    return url;
  }
};
</script>

<template>
  <div>
    <SiteHead :site="data.site" :title="titleOf(page.url)" :files="[{ to: `/api/sites/${data.site.id}/export/page.csv?page=${page.id}`, label: 'Download this page’s open issues' }]" />
    <section class="section panel" aria-labelledby="res-h">
      <p class="mono" style="overflow-wrap: anywhere"><OpenPage :url="page.url" whole /></p>
      <h2 id="res-h" class="label" style="font-size: 0.8125rem; margin-top: 1.5rem">This page, against WCAG 2.1 A and AA</h2>

      <div v-if="!wasRead && setAside" class="standing" data-kind="aside">
        <p class="standing-h"><span aria-hidden="true">– </span>Set aside</p>
        <p><strong>An admin set this page aside<template v-if="setAside.by"> ({{ setAside.by }}, </template><template v-else> (</template><AppTime :at="setAside.at" format="short" />).</strong> It is not counted among the site’s pages, it is in no figure, and scans leave it alone until it is put back.</p>
        <p v-if="setAside.reason">The reason given: {{ setAside.reason }}</p>
        <p class="small muted">Before that: {{ whyNotRead(page.row.status, page.row.reason, page.row.httpStatus) }}</p>
      </div>
      <div v-else-if="!wasRead" class="standing" data-kind="provisional">
        <p class="standing-h"><span aria-hidden="true">◔ </span>Not read</p>
        <p><strong>No scan has managed to read this page, so there is no result for it.</strong> {{ whyNotRead(page.row.status, page.row.reason, page.row.httpStatus) }}</p>
        <p v-if="page.row.reason" class="small mono" style="overflow-wrap: anywhere">{{ page.row.reason }}</p>
        <p>While a page of the site has no result, the site’s score is provisional. Scan this page again to try once more.</p>
      </div>

      <template v-else>
        <dl class="facts verdicts" style="margin-top: 0.75rem">
          <div data-kind="fail"><dt><span aria-hidden="true">✕ </span>Failed</dt><dd class="figure">{{ fmtInt(failing.length) }}</dd><dd class="small"><a v-if="failing.length" href="#failed-h">See what failed</a><span v-else class="muted">None by the automated tests</span></dd></div>
          <div data-kind="pass"><dt><span aria-hidden="true">✓ </span>Passed</dt><dd class="figure">{{ fmtInt(passing.length) }}</dd><dd class="small"><a v-if="passing.length" href="#passed-h">See what passed</a><span v-else class="muted">Nothing passed</span></dd></div>
          <div><dt>Needs review</dt><dd class="figure" :class="page.row.needsReview > 0 ? 'tone-caution' : ''">{{ fmtInt(page.row.needsReview) }}</dd><dd class="small muted">A person has to judge</dd></div>
          <div><dt>Not applicable</dt><dd class="figure">{{ fmtInt(page.notApplicable) }}</dd><dd class="small muted">Nothing here to test</dd></div>
          <div><dt>Status</dt><dd style="font-weight: 600"><StateWord :value="page.row.status" /></dd><dd class="small muted">{{ page.row.included ? (page.row.status === "scanned" ? "In the score" : "In the score, from its last good scan") : "Not in the score" }}</dd></div>
          <div><dt>Last scanned</dt><dd class="small"><AppTime :at="page.row.lastScanned" /></dd></div>
        </dl>
        <div v-if="settled" class="passbar" role="img" :aria-label="`${passing.length} of ${settled} success criteria passed, ${failing.length} failed`">
          <span class="passbar-pass" :style="{ width: `${share}%` }"></span><span class="passbar-fail" :style="{ width: `${100 - share}%` }"></span>
        </div>
        <CoveredNote :pop-up="page.popUp" :site-id="data.isAdmin ? data.site.id : null" />
        <HumanReview brief />
        <p v-if="settled" class="small muted" style="margin-top: 0.5rem">Of the success criteria tested on this page, {{ fmtInt(passing.length) }} passed, {{ fmtInt(failing.length) }} failed and {{ fmtInt(page.row.waitingCriteria) }} {{ page.row.waitingCriteria === 1 ? "waits" : "wait" }} for a person, which counts as not yet passed. This is the page’s part of the site’s score, not a score of its own.</p>
        <p v-if="page.row.status !== 'scanned'" class="standing" data-kind="provisional" style="margin-top: 1rem"><strong>The latest scan could not read this page.</strong> {{ whyNotRead(page.row.status, page.row.reason, page.row.httpStatus) }} What is shown is its last good result.</p>
        <p v-if="page.unfinished.images || page.unfinished.crossCheck || page.unfinished.frames" class="standing" data-kind="held" style="margin-top: 1rem"><strong>A test did not finish on this page.</strong> <template v-if="page.unfinished.images">{{ plural(page.unfinished.images, "large image was", "large images were") }} not read for text, and the scan did not record which. The next scan names each one in Needs review, where a person can answer for it. </template><template v-if="page.unfinished.crossCheck">The third engine, a cross-check that is never in the score, gave no answer. </template><template v-if="page.unfinished.frames">{{ plural(page.unfinished.frames, "website whose content is", "websites whose content is") }} shown in a frame on this page gave none this time. What was found in it before still stands. </template>The page and its site stay below 100 until a scan completes every test.</p>
      </template>

      <div v-if="data.isAdmin && setAside" class="rescan">
        <UButton :disabled="busy" @click="aside(false)">Put this page back</UButton>
        <p class="small muted">Do this once the page is fixed. It becomes one of the site’s pages again and the next scan visits it; until a scan reads it, the site’s score is provisional. <NuxtLink :to="{ path: `${sitePath(data.site.id)}/check`, query: { url: page.url } }">Check first whether it can be read now</NuxtLink>, without changing the record.</p>
      </div>
      <p v-if="asideSaid" role="status" class="small">{{ asideSaid }}</p>
      <p v-if="asideError && setAside" role="alert" class="error">{{ asideError }}</p>

      <div v-if="data.canEdit && !setAside && !wasRead" class="rescan">
        <UButton :disabled="busy || inRescan" @click="rescan">Scan this page again</UButton>
        <p class="small muted">Reads this one page again and updates its result, its issues and the site’s score. <NuxtLink :to="{ path: `${sitePath(data.site.id)}/check`, query: { url: page.url } }">Or check it without changing the record</NuxtLink>.</p>
        <ScanNote :scanning="scanning" what="This page" />
        <p v-if="said" role="status" class="small">{{ said }}</p>
        <p v-if="error" role="alert" class="error">{{ error }}</p>
      </div>

      <form v-if="data.isAdmin && !wasRead && !setAside && page.row.status" class="rescan" aria-labelledby="aside-h" @submit.prevent="aside(true)">
        <h3 id="aside-h" class="label" style="font-size: 0.8125rem">Set this page aside</h3>
        <p class="small muted">For a page that cannot be read and will not be for some time. It is no longer counted among the site’s pages, so the score stops waiting for it, and scans leave it alone. The score says, wherever it appears, how many pages are set aside. Put the page back when it is fixed.</p>
        <div class="field"><label for="aside-reason">Why it is set aside</label><textarea id="aside-reason" v-model="asideReason" class="inp" rows="2" required minlength="10" maxlength="1000" :aria-describedby="asideError ? 'aside-error' : undefined" /></div>
        <UButton type="submit" color="neutral" variant="outline" :disabled="busy">Set this page aside</UButton>
        <p v-if="asideError" id="aside-error" role="alert" class="error">{{ asideError }}</p>
      </form>
    </section>

    <section v-if="wasRead" class="section panel noprint" aria-labelledby="self-h">
      <h2 id="self-h">Check this score yourself</h2>
      <p>No score is typed in. This page’s results can be tested again in two ways, and the results compared. <NuxtLink to="/verification">How the scores are verified</NuxtLink></p>
      <div class="actions" style="align-items: center">
        <UButton v-if="data.canEdit && !setAside" :disabled="busy || inRescan" @click="rescan">Scan this page again</UButton>
        <WaveLink :url="page.url" :about="page.url" />
      </div>
      <template v-if="data.canEdit && !setAside">
        <ScanNote :scanning="scanning" what="This page" />
        <p v-if="said" role="status" class="small">{{ said }}</p>
        <p v-if="error" role="alert" class="error">{{ error }}</p>
      </template>
      <NeedsLevel v-if="!data.canEdit" can="Scanning this page again" level="Editor" style="margin-top: 0.75rem" />
      <p class="small muted" style="margin-top: 0.75rem"><template v-if="data.canEdit && !setAside">A new scan opens the page as it is now and updates its result, its issues and the site’s score. <NuxtLink :to="{ path: `${sitePath(data.site.id)}/check`, query: { url: page.url } }">Or check it without changing the record</NuxtLink>. </template><template v-else>An editor or an admin can have this page scanned again. </template>WAVE is a free checker by WebAIM with an engine of its own. Opening it tells WebAIM this address, and it can only see a page that is public. Compare its “Errors” and “Contrast Errors” with what fails here.</p>
    </section>

    <section v-if="wasRead" class="section panel verdict" data-kind="fail" aria-labelledby="failed-h">
      <h2 id="failed-h"><span aria-hidden="true">✕ </span>Failed <span class="num">({{ fmtInt(failing.length) }})</span></h2>
      <p v-if="failing.length === 0" class="muted">No success criterion fails on this page.</p>
      <div v-else class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Success criterion</th><th scope="col">Level</th><th scope="col">What breaks it here</th></tr></thead>
          <tbody>
            <tr v-for="(c, nth) in failing" :key="c.id">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row"><NuxtLink :to="`${sitePath(data.site.id)}/criteria#sc-${c.id}`"><span class="num">{{ c.id }}</span> {{ c.title }}</NuxtLink></th>
              <td>{{ c.level }}</td>
              <td class="wide">
                <ul class="plainlist">
                  <li v-for="g in issuesOf(c.issues)" :key="g.first.issueId"><NuxtLink :to="`/issues/${g.first.issueId}`">{{ g.first.title }}</NuxtLink> <span class="muted">({{ plural(g.all.length, "element") }})</span></li>
                  <li v-if="issuesOf(c.issues).length === 0" class="muted">See the elements below.</li>
                </ul>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-if="wasRead" class="section panel" aria-labelledby="found-h">
      <h2 id="found-h">What to fix on this page</h2>
      <p v-if="open.length === 0" class="muted">The automated tests have no open failure on this page.<template v-if="page.row.needsReview">{{ " " }}{{ plural(page.row.needsReview, "question") }} about A or AA {{ page.row.needsReview === 1 ? "waits" : "wait" }} for a person: see Needs review, below.</template></p>
      <div v-if="open.length" class="rescan" style="margin: 0 0 1.25rem">
        <UButton color="neutral" variant="outline" @click="copyFindings">Copy this page’s findings</UButton>
        <p class="small muted">Puts everything below on the clipboard as JSON, ready to paste into an AI assistant or a ticket: the address and when it was scanned, each failure with its elements, what Alfa and axe-core each reported and by which rule, and the WCAG success criteria.</p>
        <p v-if="copied" role="status" class="small">{{ copied }}</p>
      </div>
      <div v-if="open.length" class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <thead>
            <tr><th scope="col" class="count">No.</th><th scope="col">Issue</th><th scope="col">Elements</th><th scope="col">Success criteria</th><th scope="col">Engines</th><th scope="col">Whose</th></tr>
          </thead>
          <tbody v-for="part in parts" :key="part.name">
            <tr class="break"><th scope="rowgroup" colspan="6">{{ part.name }} <span class="muted">{{ plural(part.groups.length, "issue") }}</span></th></tr>
            <tr v-for="(g, nth) in part.groups" :key="g.first.issueId">
              <td class="count num">{{ fmtInt((part === parts[0] ? 0 : parts[0]!.groups.length) + nth + 1) }}</td>
              <th scope="row"><NuxtLink :to="`/issues/${g.first.issueId}`">{{ g.first.title }}</NuxtLink><div v-if="!g.first.scored" class="small" style="font-weight: 400"><span class="tag">Not required for AA</span></div><details class="small" style="font-weight: 400; margin-top: 0.4rem"><summary>How to fix it<span class="sr-only">: {{ g.first.title }}</span></summary><p style="margin: 0.3rem 0 0">{{ g.first.help.fix }}</p></details></th>
              <td class="wide">
                <span class="mono" style="overflow-wrap: anywhere">{{ whereOf(g.first.nodePath, g.first.notes) }}</span> <span v-if="numberOf(g.first.nodePath)" class="tag">Number {{ numberOf(g.first.nodePath) }} in the picture</span><pre v-if="g.first.snippet" class="snippet">{{ g.first.snippet }}</pre>
                <details v-if="g.all.length > 1" style="margin-top: 0.5rem">
                  <summary>{{ g.all.length - 1 }} more {{ g.all.length === 2 ? "element" : "elements" }}<span class="sr-only"> with “{{ g.first.title }}”</span></summary>
                  <div v-for="f in g.all.slice(1)" :key="f.id" style="margin-top: 0.6rem"><span class="mono" style="overflow-wrap: anywhere">{{ whereOf(f.nodePath, f.notes) }}</span><pre v-if="f.snippet" class="snippet">{{ f.snippet }}</pre></div>
                </details>
              </td>
              <td class="num">{{ g.first.criteria.join(", ") || "—" }}</td>
              <td><EngineWhy :agreement="g.first.agreement" :check="g.first.check" :notes="g.first.notes" :about="`${agreementWord(g.first.agreement)}, for ${g.first.title}`" /></td>
              <td>{{ ownerWord(g.first.owner) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-if="wasRead" class="section panel verdict" data-kind="pass" aria-labelledby="passed-h">
      <h2 id="passed-h"><span aria-hidden="true">✓ </span>Passed <span class="num">({{ fmtInt(passing.length) }})</span></h2>
      <p v-if="passing.length === 0" class="muted">No success criterion was settled as passed on this page.</p>
      <template v-else>
        <p class="muted" style="max-width: 60rem">At least one engine tested these on this page, and no failure is counted in the score. A pass here is a pass of what a machine can test, not of everything the criterion asks.</p>
        <ul class="passlist">
          <li v-for="c in passing" :key="c.id"><span aria-hidden="true">✓ </span><NuxtLink :to="`${sitePath(data.site.id)}/criteria#sc-${c.id}`"><span class="num">{{ c.id }}</span> {{ c.title }}</NuxtLink> <span class="muted small">{{ c.level }}</span><span v-if="c.outcome !== 'passed'" class="small muted"> · a reported failure was set aside as a false positive</span></li>
        </ul>
      </template>
    </section>

    <section v-if="data.shot" class="section panel" aria-labelledby="shot-h">
      <h2 id="shot-h">The page as it was scanned</h2>
      <p class="muted" style="max-width: 60rem">
        Taken <AppTime :at="data.shot.at" />, during <NuxtLink :to="`/scans/${data.shot.scanId}`">that scan</NuxtLink>.
        {{ data.shot.marks.length === 0 ? "Nothing is outlined." : data.shot.marks.length === 1 ? "One failing element is outlined and numbered." : `${data.shot.marks.length} failing elements are outlined and numbered.` }}
        <template v-if="data.shot.unmarked > 0">{{ data.shot.unmarked }} more could not be shown: {{ data.shot.cut ? "they are further down the page than the picture goes, " : "" }}hidden, or inside a frame.</template>
        Form fields, email addresses and phone numbers were blocked out in grey before the picture was taken.
      </p>
      <ShotView :page-id="page.id" :width="data.shot.width" :height="data.shot.height" :version="data.shot.at" :alt="`The page as it was scanned${data.shot.marks.length ? `, with ${data.shot.marks.length === 1 ? 'one failing element' : `${data.shot.marks.length} failing elements`} outlined and numbered` : ''}. Each element is described in the table above.`" />
    </section>

    <section v-if="data.reading" class="section panel" aria-labelledby="said-h">
      <h2 id="said-h">What {{ data.reading.screenReader }} said</h2>
      <p v-if="data.reading.complete">{{ data.reading.screenReader }}, a screen reader blind people use, read this page on <strong>{{ fmtDay(data.reading.readOn) }}</strong>. It spoke {{ plural(data.reading.lines.read, "line") }} reading the page through, {{ fmtInt(data.reading.lines.headings) }} moving by heading and {{ fmtInt(data.reading.lines.tab) }} moving with the Tab key. {{ data.reading.problems ? `${plural(data.reading.problems, "problem")} ${data.reading.problems === 1 ? "was" : "were"} flagged in what it said.` : "No problem was flagged in what it said." }}</p>
      <p v-else>{{ data.reading.screenReader }}, a screen reader blind people use, did not read this page to the end on <strong>{{ fmtDay(data.reading.readOn) }}</strong>.<template v-if="data.reading.result"> {{ data.reading.result }}</template></p>
      <template v-if="data.reading.firstLines.length">
        <h3>The first lines it spoke</h3>
        <ul class="small">
          <li v-for="(line, i) in data.reading.firstLines" :key="i">“{{ line }}”</li>
        </ul>
      </template>
      <p v-if="data.reading.review"><strong>A person has reviewed what was said here</strong>, as recorded in Voicecap: {{ data.reading.review === "issue" ? "an issue was found." : data.reading.review === "fixed" ? "an issue was found, and is recorded as fixed." : "no issues." }}</p>
      <p v-if="webAddress(data.reading.reportUrl)"><a :href="webAddress(data.reading.reportUrl)!" target="_blank" rel="noopener noreferrer">Everything it said, in the Voicecap report<span class="sr-only"> (opens in a new tab)</span></a></p>
      <p class="small muted">A program, Voicecap, had {{ data.reading.screenReader }} read the page and kept every word. {{ data.reading.review ? "It is not in the score." : "That is not a person having listened to it, and it is not in the score." }} The page may have changed since that day.<template v-if="data.reading.copyNote"> {{ data.reading.copyNote }}</template></p>
    </section>

    <section class="section panel" aria-labelledby="cmp-h">
      <h2 id="cmp-h">Alfa and axe-core, side by side</h2>
      <EngineComparison :rows="page.comparison" :site-id="data.site.id" :page-id="page.id" />
    </section>

    <section v-if="page.review.length" class="section panel" aria-labelledby="rev-h">
      <h2 id="rev-h">Needs review</h2>
      <p class="muted">Results about WCAG 2.1 A and AA on this page that are left to a person. An engine could not tell, or a failure was reported only by a rule or engine that is not trusted to decide alone. <NuxtLink :to="{ path: `${sitePath(data.site.id)}/review`, query: { onpage: page.id, verdict: 'all' } }">Judge them, or see how to fix each</NuxtLink></p>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Check</th><th scope="col">Element</th><th scope="col">Why it is uncertain</th><th scope="col">Verdict</th></tr></thead>
          <tbody>
            <tr v-for="(r, nth) in page.review" :key="r.id">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row"><NuxtLink :to="{ path: `${sitePath(data.site.id)}/review`, query: { onpage: page.id } }">{{ r.title }}</NuxtLink></th>
              <td class="wide"><span class="mono" style="overflow-wrap: anywhere">{{ whereOf(r.nodePath, r.notes) }}</span></td>
              <td><EngineWhy :agreement="r.agreement" :check="r.check" :notes="r.notes" :about="`${agreementWord(r.agreement)}, for ${r.title}`" /></td>
              <td><StateWord :value="r.verdict" /><div v-if="r.reviewer" class="small muted">{{ r.reviewer }}, <AppTime :at="r.reviewedAt" /><template v-if="r.note">. Reason: “{{ r.note }}”</template></div></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <p v-if="page.reviewOther.length" class="small muted">Also uncertain on this page, and outside WCAG 2.1 A and AA: {{ plural(page.reviewOther.length, "item") }} about AAA, WCAG 2.2 or best practices. <NuxtLink :to="{ path: `${sitePath(data.site.id)}/review`, query: { onpage: page.id, standard: 'other' } }">See them</NuxtLink></p>

    <section v-if="unsure.length" class="section panel" aria-labelledby="crit-h">
      <h2 id="crit-h">Not yet passed <span class="num">({{ fmtInt(unsure.length) }})</span></h2>
      <p class="muted">None of these is counted as failed. While a question about one is not answered, or a person judged it a failure, it counts as not yet passed. One that no engine passed is in no figure once every question about it is judged a pass and any failure is marked a false positive. How to settle each is under Needs review, above.</p>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Criterion</th><th scope="col">Level</th><th scope="col">Outcome</th></tr></thead>
          <tbody>
            <tr v-for="(c, nth) in unsure" :key="c.id">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row"><NuxtLink :to="`${sitePath(data.site.id)}/criteria#sc-${c.id}`"><span class="num">{{ c.id }}</span> {{ c.title }}</NuxtLink></th>
              <td>{{ c.level }}</td>
              <td><CountedAs :value="c.outcome" :questions="questionsOn(c.id)" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <NotesPanel :site-id="data.site.id" :about="`page:${id}`" what="this page" />

    <section class="section panel" aria-labelledby="hist-h">
      <h2 id="hist-h"><span id="history"></span>Scan history</h2>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">When</th><th scope="col">Scan</th><th scope="col">Page status</th><th scope="col">Note</th></tr></thead>
          <tbody>
            <tr v-for="(h, nth) in page.history" :key="h.scanId">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row"><AppTime :at="h.at" /></th>
              <td><NuxtLink :to="`/scans/${h.scanId}`">{{ scanTypeWord(h.scanType) }}, {{ scanStateWord(h.scanState) }}</NuxtLink></td>
              <td><StateWord :value="h.status" /></td>
              <td><template v-if="h.status !== 'scanned'">{{ whyNotRead(h.status, h.reason, h.httpStatus) }}<span v-if="h.reason" class="small muted mono" style="display: block; overflow-wrap: anywhere">{{ h.reason }}</span></template><span v-if="h.httpStatus" class="muted"> HTTP {{ h.httpStatus }}</span></td>
            </tr>
            <tr v-if="page.history.length === 0"><td colspan="5">Not scanned yet.</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
