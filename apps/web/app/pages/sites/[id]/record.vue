<script setup lang="ts">
import type { ElsewhereItem, SiteRecord } from "@a11yblick/db";
import type { Progress, Scanning } from "../../../composables/scan";

// A site's record: one page to print, save as a PDF or read aloud in a
// meeting. Everything on it is the site as it stands when the page is opened.
const id = useSiteId();
const { data, reread } = await usePageData<SiteRecord & { content: (ElsewhereItem & { called: string })[]; where: Record<number, { id: number; url: string }[]>; canEdit: boolean; scanning: Scanning | null; progress: Progress }>(`/api/sites/${id}/record`);
// A page can be scanned again from the list below. The record is long, so
// while a scan runs only that is asked, and the record is read when it ends.
const rescanned = ref(false);
const { scanning, scans, asked: look } = useScanning(data, reread, () => (rescanned.value = true));
const asked = () => {
  rescanned.value = false;
  return look();
};
const r = computed(() => data.value);
const print = () => window.print();
const mayDownload = useMayDownload();
// What the site's score does with the failures an engine reports by itself.
const ofIts = (engine: "alfa" | "axe") => {
  const failed = r.value.engines[engine].failed;
  if (!failed) return "";
  const { counted, waiting } = r.value.engineFailures[engine];
  return ` Of the ${plural(failed, "check")} it reports as failed, the site’s score counts ${counted === failed ? (failed === 1 ? "it" : "all") : counted === 0 ? "none" : fmtInt(counted)} as failed.${waiting ? ` ${plural(waiting, "check")} ${waiting === 1 ? "has" : "have"} a question no person has answered yet.` : ""} Open the number to see each one.`;
};
const rows = computed(() => [
  { name: "Combined: the Automated WCAG 2.1 AA score", note: "Both engines, reconciled. A failure counts when it comes from a rule that has earned trust on the W3C’s test pages, from either engine; any other is put to a person in Needs review. This is the site’s score.", score: r.value.score.score, passed: r.value.score.passed, failed: r.value.score.failed, waiting: r.value.score.waiting, strong: true, engine: "" },
  { name: "Alfa alone", note: "What Siteimprove’s open-source engine reports by itself." + ofIts("alfa"), score: r.value.engines.alfa.score, passed: r.value.engines.alfa.passed, failed: r.value.engines.alfa.failed, waiting: null, strong: false, engine: "alfa" },
  { name: "axe-core alone", note: "What Deque’s open-source engine reports by itself." + ofIts("axe"), score: r.value.engines.axe.score, passed: r.value.engines.axe.passed, failed: r.value.engines.axe.failed, waiting: null, strong: false, engine: "axe" },
]);
const notRead = computed(() => r.value.pages.filter((p) => p.status !== "scanned").length);
// The engine with more failures of its own, when the two figures are not the same.
const differ = computed(() => (r.value.engines.alfa.score === r.value.engines.axe.score ? "" : r.value.engines.alfa.failed >= r.value.engines.axe.failed ? "alfa" : "axe"));
const statusLine = (by: Record<string, number>) => Object.entries(by).map(([status, n]) => `${fmtInt(n)} ${status}`).join(", ") || "—";
</script>

<template>
  <div class="record">
    <SiteHead :site="{ id: r.site.id, name: r.site.name, baseUrl: r.site.address }" title="Record" own-print :files="[{ to: `/api/sites/${r.site.id}/export/report.csv`, label: 'Download every open issue' }]" />

    <div class="noprint" style="display: flex; flex-wrap: wrap; gap: 0.75rem 1.5rem; align-items: center; padding: 1.25rem 0">
      <UButton type="button" @click="print">Print, or save as PDF</UButton>
      <NuxtLink v-if="mayDownload" :to="`${sitePath(r.site.id)}/report`">Audit report, to print and sign</NuxtLink>
      <span class="small muted">A record of this site’s automated accessibility checks, for auditors, counsel and managers. It lists findings: share it deliberately.</span>
    </div>

    <HumanReview brief />
    <section class="section panel" aria-labelledby="rec-h">
      <p class="label">Record of automated accessibility checks</p>
      <h2 id="rec-h" class="rec-title">{{ r.site.name }}</h2>
      <p class="mono">{{ r.site.address }}</p>
      <p class="small muted">As it stood on <AppTime :at="r.madeAt" />. Standard tested: WCAG 2.1, levels A and AA.</p>

      <div class="grid12" style="margin-top: 2rem">
        <div class="col-5 scorebox">
          <p class="label">Automated WCAG 2.1 AA score</p>
          <p class="score" :data-band="scoreBand(r.score.score)">{{ fmtScore(r.score.score) }}</p>
          <ScoreStanding :held="r.score.held" :waiting="r.score.waiting" :score="r.score.score" :provisional="r.score.provisional" :pages-not-read="r.score.pagesNotRead" :pages-set-aside="r.score.pagesSetAside" :parts-left-out="r.score.partsLeftOut" :only-parts="r.score.onlyParts" :whole-site="r.score.wholeSite" :pages-beyond="r.score.pagesBeyond" :robots-left-out="r.score.robotsLeftOut" :pages-covered="r.score.pagesCovered" :pages-included="r.score.pagesIncluded" :site-id="r.site.id" />
          <p v-if="r.score.score === null && r.score.why" class="lede"><strong>{{ r.score.why }}</strong></p>
          <p class="muted">Out of 100. <NuxtLink :to="`${sitePath(r.site.id)}/criteria`">{{ fmtInt(r.score.passed + r.score.failed + r.score.waiting) }} checks</NuxtLink> of a success criterion on a page: {{ fmtInt(r.score.passed) }} passed, <NuxtLink :to="`${sitePath(r.site.id)}/issues?owner=all`">{{ fmtInt(r.score.failed) }} failed</NuxtLink>, <NuxtLink :to="{ path: `${sitePath(r.site.id)}/engines`, query: { engine: 'score', outcome: 'cantTell' } }">{{ fmtInt(r.score.waiting) }} waiting for a person</NuxtLink>, on <NuxtLink :to="{ path: `${sitePath(r.site.id)}/pages`, query: { status: 'scanned' } }">{{ plural(r.score.pagesIncluded, "page") }}</NuxtLink><template v-if="notRead"> of {{ fmtInt(r.pages.length) }}. <NuxtLink to="#pages-h"><strong>{{ plural(notRead, "page was", "pages were") }} not read</strong></NuxtLink> and {{ notRead === 1 ? "is" : "are" }} in no figure here: see why, below</template>.<template v-if="settledWords(r.score)">{{ " " }}{{ settledWords(r.score) }}</template></p>
          <p v-if="differ" class="differ"><strong>The engines differ.</strong> axe-core alone: {{ fmtScore(r.engines.axe.score) }}. Alfa alone: {{ fmtScore(r.engines.alfa.score) }}. <NuxtLink :to="{ path: `${sitePath(r.site.id)}/engines`, query: { engine: differ, outcome: 'failed' } }">See each check {{ differ === "alfa" ? "Alfa" : "axe-core" }} failed, what the other engine said, and what the score counts it as</NuxtLink>.</p>
        </div>
        <div class="col-7">
          <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
            <table class="t" data-uncounted="figures">
              <caption class="sr-only">The combined score, and what each engine reports alone</caption>
              <thead><tr><th scope="col">Measured by</th><th scope="col" class="r">Score</th><th scope="col" class="r">Checks</th><th scope="col" class="r">Passed</th><th scope="col" class="r">Failed</th><th scope="col" class="r">Waiting for a person</th></tr></thead>
              <tbody>
                <tr v-for="row in rows" :key="row.name">
                  <th scope="row" class="wide"><span :style="{ fontWeight: row.strong ? 800 : 600 }">{{ row.name }}</span><div class="small muted" style="font-weight: 400">{{ row.note }}</div></th>
                  <td class="r"><span :class="row.strong ? 'score-s' : 'figure'" :data-band="row.strong ? scoreBand(row.score) : undefined">{{ fmtScore(row.score) }}</span></td>
                  <td class="r"><NuxtLink :to="row.engine ? { path: `${sitePath(r.site.id)}/engines`, query: { engine: row.engine, outcome: 'failed' } } : `${sitePath(r.site.id)}/criteria`">{{ fmtInt(row.passed + row.failed + (row.waiting ?? 0)) }}<span class="sr-only"> checks: open them</span></NuxtLink></td>
                  <td class="r"><NuxtLink v-if="row.engine" :to="{ path: `${sitePath(r.site.id)}/engines`, query: { engine: row.engine, outcome: 'passed' } }">{{ fmtInt(row.passed) }}<span class="sr-only"> passed: see them</span></NuxtLink><NuxtLink v-else :to="`${sitePath(r.site.id)}/criteria`">{{ fmtInt(row.passed) }}<span class="sr-only"> passed: by success criterion</span></NuxtLink></td>
                  <td class="r"><NuxtLink v-if="row.engine" :to="{ path: `${sitePath(r.site.id)}/engines`, query: { engine: row.engine, outcome: 'failed' } }">{{ fmtInt(row.failed) }}<span class="sr-only"> failed: see them and why</span></NuxtLink><NuxtLink v-else :to="`${sitePath(r.site.id)}/issues?owner=all`">{{ fmtInt(row.failed) }}<span class="sr-only"> failed: the issues</span></NuxtLink></td>
                  <td class="r"><NuxtLink v-if="row.waiting !== null" :to="{ path: `${sitePath(r.site.id)}/engines`, query: { engine: 'score', outcome: 'cantTell' } }">{{ fmtInt(row.waiting) }}<span class="sr-only"> waiting for a person: see them</span></NuxtLink><template v-else><span aria-hidden="true">—</span><span class="sr-only">Not part of an engine’s own figure</span></template></td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="r.score.score !== null" class="small" style="margin-top: 0.75rem"><strong>Not an average.</strong> {{ notAverage(r.score, r.engines) }}</p>
          <p class="small muted" style="margin-top: 0.75rem">The two engines test different sets of rules, so they settle different numbers of checks, and their own figures are not a contest. The combined score counts every failure either engine finds with a rule that has earned trust on the W3C’s test pages, over every check counted as passed, as failed or as waiting for a person; a failure from any other rule goes to Needs review, which is how one engine’s own figure can sit below the score. Each number opens the checks behind it; because it pools more checks, it can be higher or lower than either engine’s own figure. {{ plural(r.needsReview, "result is", "results are") }} waiting for a person, and the combined score counts none of them as a failure: the checks they are about count as not yet passed<span v-if="r.falsePositives">; a reviewer has marked {{ plural(r.falsePositives, "issue") }} as a false positive, which the combined score leaves out and the engines’ own figures do not</span>.</p>
        </div>
      </div>
    </section>

    <section class="section panel" aria-labelledby="scans-h">
      <h2 id="scans-h">Every check, newest first</h2>
      <p class="muted">{{ plural(r.scansTotal, "scan") }} on record<span v-if="r.scansTotal > r.scans.length">; the latest {{ r.scans.length }} are listed</span>. The score is the site’s score as it was settled when that scan completed.</p>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Scans of this site, newest first</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Started</th><th scope="col">Kind</th><th scope="col">Result</th><th scope="col" class="r">Pages read</th><th scope="col">Pages by outcome</th><th scope="col" class="r">Score after</th><th scope="col">Engines</th></tr></thead>
          <tbody>
            <tr v-for="(scan, nth) in r.scans" :key="scan.id">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row"><AppTime :at="scan.startedAt" /></th>
              <td>{{ scanTypeWord(scan.type) }}</td>
              <td>{{ scanStateWord(scan.state) }}</td>
              <td class="r"><NuxtLink :to="`/scans/${scan.id}`">{{ fmtInt(scan.pagesRead) }}<span class="sr-only"> pages read in this scan</span></NuxtLink></td>
              <td>{{ statusLine(scan.byStatus) }}</td>
              <td class="r">{{ fmtScore(scan.score) }}</td>
              <td class="small">{{ scan.engines }}</td>
            </tr>
            <tr v-if="r.scans.length === 0"><td colspan="8">No scan yet.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="section panel" aria-labelledby="pages-h">
      <h2 id="pages-h">Pages</h2>
      <p class="muted">{{ plural(r.pages.length, "page") }}, each at its latest result. A page that could not be read is listed and not scored.<span v-if="r.canEdit" class="noprint"> Changed a page? The round arrow before its address scans it again now. The icon after it opens the page itself.</span></p>
      <ScanNote class="noprint" :scanning="scanning" :done="rescanned" what="This record" />
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Every page of the site with its address and latest result</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Address</th><th scope="col">Latest status</th><th scope="col">Last read</th><th scope="col" class="r">Criteria failing</th><th scope="col" class="r">Open issues</th><th scope="col" class="r">Needs review</th></tr></thead>
          <tbody>
            <tr v-for="(page, nth) in r.pages" :key="page.id">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row" class="wide" style="font-weight: 400; overflow-wrap: anywhere"><PageCell :id="page.id" :url="page.url" mono :can-scan="r.canEdit && !page.setAside" :scanning="scanning" :scans="scans" @asked="asked" /></th>
              <td>
                <NuxtLink :to="`/pages/${page.id}#history`">{{ page.status ?? "not scanned" }}</NuxtLink><span v-if="page.status && !page.included" class="muted"> (not in the score)</span>
                <div v-if="page.status !== 'scanned'" class="small why">{{ whyNotRead(page.status, page.reason, page.httpStatus) }}<span v-if="page.reason" class="muted mono" style="display: block; overflow-wrap: anywhere">{{ page.reason }}</span><span v-if="page.triedAt" class="muted" style="display: block">Tried <AppTime :at="page.triedAt" format="short" /></span></div>
              </td>
              <td><AppTime :at="page.lastScanned" format="date" /></td>
              <td class="r" :class="countTone(page.failedCriteria, 'bad')"><NuxtLink :to="`/pages/${page.id}`">{{ fmtInt(page.failedCriteria) }}<span class="sr-only"> criteria failing on this page</span></NuxtLink></td>
              <td class="r" :class="countTone(page.openIssues, 'bad')"><NuxtLink :to="`/pages/${page.id}`">{{ fmtInt(page.openIssues) }}<span class="sr-only"> open issues on this page</span></NuxtLink></td>
              <td class="r" :class="countTone(page.needsReview, 'caution')"><NuxtLink :to="{ path: `${sitePath(r.site.id)}/review`, query: { onpage: page.id } }">{{ fmtInt(page.needsReview) }}<span class="sr-only"> to review on this page</span></NuxtLink></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="section panel" aria-labelledby="find-h">
      <h2 id="find-h">Open findings, by success criterion</h2>
      <p v-if="r.findingsTotal === 0" class="lede">No open finding.</p>
      <p v-else class="muted">{{ plural(r.findingsTotal, "open issue") }}. Findings outside WCAG 2.1 A and AA are listed last and do not count toward the score. Under each is the page it is on; where there are several, the list opens in place. Every element is in the CSV report.</p>
      <div v-for="g in r.findings" :key="g.criterion ?? 'other'" class="group">
        <div class="group-head">
          <h3 style="font-size: 1.125rem; margin: 0"><span v-if="g.criterion" class="num">{{ g.criterion }}&nbsp;</span>{{ g.title }}<span v-if="g.level" class="muted" style="font-weight: 400"> · Level {{ g.level }}</span></h3>
          <p class="small muted">{{ plural(g.issues.length, "issue") }} on {{ plural(g.pages, "page") }}{{ g.criterion ? "" : " · not scored" }}</p>
        </div>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">Open issues under {{ g.criterion ?? "no WCAG 2.1 A or AA criterion" }} {{ g.title }}</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Finding</th><th scope="col">Found by</th><th scope="col">Whose</th><th scope="col" class="r">Pages</th><th scope="col" class="r">Elements</th><th scope="col">First seen</th></tr></thead>
            <tbody>
              <tr v-for="(i, nth) in g.issues" :key="i.id">
                <td class="count num">{{ fmtInt(nth + 1) }}</td>
                <th scope="row" class="wide"><NuxtLink :to="`/issues/${i.id}`">{{ i.title }}</NuxtLink><IssueWhere :issue-id="i.id" :pages="i.pages" :where="r.where[i.id]" :can-scan="r.canEdit" :scanning="scanning" :scans="scans" @asked="asked" /></th>
                <td>{{ foundByWord(i.foundBy) }}</td>
                <td>{{ ownerWord(i.owner) }}</td>
                <td class="r">{{ fmtInt(i.pages) }}</td>
                <td class="r">{{ fmtInt(i.openOccurrences) }}</td>
                <td><AppTime :at="i.firstSeen" format="date" /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <ContentRecord :site-id="id" :items="r.content" />

    <section class="section panel grid12" aria-labelledby="method-h">
      <div class="col-4"><h2 id="method-h">How this was measured</h2></div>
      <div class="col-8">
        <p>Each page was loaded in a real browser and tested by two open-source engines: <strong>Alfa</strong>, the engine Siteimprove built and publishes, which in Siteimprove’s words “powers the Siteimprove Accessibility product” (alfa.siteimprove.com/code-checker/faq), and <strong>axe-core</strong>, by Deque, a separate product and the engine behind the accessibility audit in Google’s Lighthouse (github.com/dequelabs/axe-core). Both were used unmodified<span v-if="r.versions"> ({{ r.versions.engines }}; rule map {{ r.versions.ruleMap }}; score formula {{ r.versions.formula }})</span>.</p>
        <p>A check is one WCAG 2.1 level A or AA success criterion on one page. The score is the checks that passed, as a share of those that passed, failed or wait for a person. A check with a question that no person has judged a pass waits, unless something else makes it fail: it is not a failure, and counts as not yet passed. Only WCAG 2.1 A and AA can move the score.</p>
        <p><strong>What this record does not show.</strong> It is not a statement that the site conforms to WCAG. {{ r.notTestable.length }} of the A and AA success criteria have no automated rule that decides them here, and most others only in part: keyboard use, captions, reading order and whether alternative text is meaningful need a person.</p>
        <p class="small muted">An issue is recorded as fixed only when a completed scan read its page and no longer found it.</p>
      </div>
    </section>
  </div>
</template>
