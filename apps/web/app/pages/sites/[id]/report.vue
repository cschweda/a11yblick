<script setup lang="ts">
import type { CriterionRow, SiteRecord } from "@a11yblick/db";

// The audit report: a top sheet to sign, then every test, every page and
// every figure, laid out for paper. Made for the person who hands it over.
const id = useSiteId();
type Report = SiteRecord & { criteria: CriterionRow[]; ledger: { seq: number; hash: string; at: string } | null; preparedBy: { name: string; email: string } };
const { data } = await usePageData<Report>(`/api/sites/${id}/report`);
const r = computed(() => data.value);
const print = () => window.print();
const notRead = computed(() => r.value.pages.filter((p) => p.status !== "scanned"));
const read = computed(() => r.value.pages.filter((p) => p.status === "scanned"));
const tested = computed(() => r.value.criteria.filter((c) => c.automated || c.status !== "not testable automatically"));
const untestable = computed(() => r.value.criteria.filter((c) => !c.automated));
const lastScan = computed(() => r.value.scans.find((s) => s.state === "completed") ?? null);
const statusLine = (by: Record<string, number>) => Object.entries(by).map(([status, n]) => `${fmtInt(n)} ${status}`).join(", ") || "—";
</script>

<template>
  <div class="record report">
    <div class="noprint"><SiteHead :site="{ id: r.site.id, name: r.site.name, baseUrl: r.site.address }" title="Audit report" own-print :files="[{ to: `/api/sites/${r.site.id}/export/report.csv`, label: 'Download every open issue' }]" /></div>
    <div class="noprint" style="display: flex; flex-wrap: wrap; gap: 0.75rem 1.5rem; align-items: center; padding: 1.25rem 0">
      <UButton type="button" @click="print">Print, or save as PDF</UButton>
      <span class="small muted">A top sheet to sign, then every test, every page and every figure. Each report made is noted in the audit log.</span>
    </div>

    <section class="sheet" aria-labelledby="cover-h">
      <p class="label">Automated accessibility audit report</p>
      <h2 id="cover-h" class="rec-title">{{ r.site.name }}</h2>
      <p class="mono">{{ r.site.address }}</p>
      <dl class="facts cover-facts">
        <div><dt>Report made</dt><dd><AppTime :at="r.madeAt" /></dd></div>
        <div><dt>Standard tested</dt><dd>WCAG 2.1, levels A and AA</dd></div>
        <div><dt>Last completed scan</dt><dd><template v-if="lastScan"><AppTime :at="lastScan.finishedAt" /> ({{ scanTypeWord(lastScan.type) }})</template><template v-else>None</template></dd></div>
        <div><dt>Pages</dt><dd>{{ fmtInt(r.pages.length) }} in all: {{ fmtInt(read.length) }} read, {{ fmtInt(notRead.length) }} not read</dd></div>
        <div><dt>Engines</dt><dd>{{ r.versions?.engines ?? "—" }}</dd></div>
        <div><dt>Rule map and formula</dt><dd>{{ r.versions ? `${r.versions.ruleMap}, ${r.versions.formula}` : "—" }}</dd></div>
      </dl>
      <p class="label" style="margin-top: 2rem">Automated WCAG 2.1 AA score</p>
      <p class="score" :data-band="scoreBand(r.score.score)">{{ fmtScore(r.score.score) }}</p>
      <ScoreStanding :held="r.score.held" :waiting="r.score.waiting" :score="r.score.score" :provisional="r.score.provisional" :pages-not-read="r.score.pagesNotRead" :pages-set-aside="r.score.pagesSetAside" :parts-left-out="r.score.partsLeftOut" :only-parts="r.score.onlyParts" :whole-site="r.score.wholeSite" :pages-beyond="r.score.pagesBeyond" :robots-left-out="r.score.robotsLeftOut" :pages-covered="r.score.pagesCovered" :pages-included="r.score.pagesIncluded" :site-id="r.site.id" :link="false" />
      <p v-if="r.score.score === null"><strong>{{ r.score.why ?? "There is no score yet." }}</strong></p>
      <p v-else>Out of 100. {{ fmtInt(r.score.passed + r.score.failed + r.score.waiting) }} checks of a success criterion on a page: {{ fmtInt(r.score.passed) }} passed, {{ fmtInt(r.score.failed) }} failed, {{ fmtInt(r.score.waiting) }} waiting for a person and counted as not yet passed, on {{ plural(r.score.pagesIncluded, "page") }}. {{ plural(r.needsReview, "result is", "results are") }} waiting for a person, and none is counted as a failure.<template v-if="settledWords(r.score)">{{ " " }}{{ settledWords(r.score) }}</template></p>

      <HumanReview brief :to="null" />
      <h3 style="margin-top: 1.75rem">What this report is</h3>
      <p>The results of automated tests, run by two open-source rule engines (Alfa and axe-core) on every page listed, against the WCAG 2.1 level A and AA success criteria that software can test. It lists every criterion, every page and every open finding as they stood when the report was made.</p>
      <h3>What it is not</h3>
      <p>It is not a manual audit and not a statement of conformance. Automated tests cover part of WCAG: {{ fmtInt(untestable.length) }} of the {{ fmtInt(r.criteria.length) }} level A and AA criteria are not addressed by any automated test here (section 3), and most of the rest only in part. A page that passes every automated test can still have barriers that only a person would find.</p>

      <div class="sign">
        <div><p class="label">Prepared by</p><p class="line">{{ r.preparedBy.name }}</p><p class="small">Name</p></div>
        <div><p class="label">&nbsp;</p><p class="line">&nbsp;</p><p class="small">Title</p></div>
        <div><p class="label">&nbsp;</p><p class="line">&nbsp;</p><p class="small">Signature</p></div>
        <div><p class="label">&nbsp;</p><p class="line">&nbsp;</p><p class="small">Date</p></div>
      </div>
      <div class="sign">
        <div><p class="label">Received by</p><p class="line">&nbsp;</p><p class="small">Name and organization</p></div>
        <div><p class="label">&nbsp;</p><p class="line">&nbsp;</p><p class="small">Signature</p></div>
        <div><p class="label">&nbsp;</p><p class="line">&nbsp;</p><p class="small">Date</p></div>
      </div>
      <p v-if="r.ledger" class="small" style="margin-top: 1.5rem">Record reference: scan ledger entry <span class="num">{{ fmtInt(r.ledger.seq) }}</span>, hash <span class="mono" style="overflow-wrap: anywhere">{{ r.ledger.hash }}</span>. Every result behind this report is in the instance’s scan ledger, where each entry carries the hash of the one before; this is the newest entry about this site when the report was made.</p>
    </section>

    <section class="section" aria-labelledby="r1-h">
      <h2 id="r1-h">1. The score, and each engine’s own figure</h2>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t" data-uncounted="figures">
          <caption class="sr-only">The combined score and what each engine reports alone</caption>
          <thead><tr><th scope="col">Measured by</th><th scope="col" class="r">Score</th><th scope="col" class="r">Checks</th><th scope="col" class="r">Passed</th><th scope="col" class="r">Failed</th><th scope="col" class="r">Waiting for a person</th></tr></thead>
          <tbody>
            <tr><th scope="row"><NuxtLink :to="`${sitePath(r.site.id)}/criteria`">Combined: the Automated WCAG 2.1 AA score</NuxtLink></th><td class="r">{{ fmtScore(r.score.score) }}</td><td class="r">{{ fmtInt(r.score.passed + r.score.failed + r.score.waiting) }}</td><td class="r">{{ fmtInt(r.score.passed) }}</td><td class="r">{{ fmtInt(r.score.failed) }}</td><td class="r">{{ fmtInt(r.score.waiting) }}</td></tr>
            <tr><th scope="row"><NuxtLink :to="{ path: `${sitePath(r.site.id)}/engines`, query: { engine: 'alfa', outcome: 'failed' } }">Alfa alone</NuxtLink></th><td class="r">{{ fmtScore(r.engines.alfa.score) }}</td><td class="r">{{ fmtInt(r.engines.alfa.checks) }}</td><td class="r">{{ fmtInt(r.engines.alfa.passed) }}</td><td class="r">{{ fmtInt(r.engines.alfa.failed) }}</td><td class="r"><span aria-hidden="true">—</span><span class="sr-only">Not part of an engine’s own figure</span></td></tr>
            <tr><th scope="row"><NuxtLink :to="{ path: `${sitePath(r.site.id)}/engines`, query: { engine: 'axe', outcome: 'failed' } }">axe-core alone</NuxtLink></th><td class="r">{{ fmtScore(r.engines.axe.score) }}</td><td class="r">{{ fmtInt(r.engines.axe.checks) }}</td><td class="r">{{ fmtInt(r.engines.axe.passed) }}</td><td class="r">{{ fmtInt(r.engines.axe.failed) }}</td><td class="r"><span aria-hidden="true">—</span><span class="sr-only">Not part of an engine’s own figure</span></td></tr>
          </tbody>
        </table>
      </div>
      <p v-if="r.score.score !== null" class="small"><strong>Not an average.</strong> {{ notAverage(r.score, r.engines) }}</p>
      <p class="small">A check is one success criterion on one page. The site has one score, the combined one. A failure counts in it when it comes from a rule that has earned trust on the W3C’s published test pages, from either engine; a failure from any other rule is put to a person (Needs review: {{ fmtInt(r.needsReview) }}), which is how one engine’s own figure can differ from the score. A site is given no score unless every one of its pages was read.</p>
    </section>

    <section class="section" aria-labelledby="r2-h">
      <h2 id="r2-h">2. Every success criterion tested</h2>
      <p class="small">{{ fmtInt(tested.length) }} WCAG 2.1 level A and AA success criteria have at least one automated rule. For each: how the site stands, and on how many pages.</p>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Each success criterion that is tested, with the site’s result</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col" class="wide">Success criterion</th><th scope="col">Level</th><th scope="col">Result</th><th scope="col" class="r">Pages failing</th><th scope="col" class="r">Pages passing</th><th scope="col" class="r">Pages waiting for a person</th><th scope="col" class="r">Pages settled by a person</th><th scope="col" class="r">Open issues</th></tr></thead>
          <tbody>
            <tr v-for="(c, nth) in tested" :key="c.id">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row"><NuxtLink :to="`${sitePath(r.site.id)}/criteria#sc-${c.id}`"><span class="num">{{ c.id }}</span> {{ c.title }}</NuxtLink></th><td>{{ c.level }}</td><td>{{ c.status }}</td>
              <td class="r">{{ fmtInt(c.pagesFailing) }}</td><td class="r">{{ fmtInt(c.pagesPassing) }}</td><td class="r">{{ fmtInt(c.pagesWaiting) }}</td><td class="r">{{ fmtInt(c.pagesSettled) }}</td><td class="r">{{ fmtInt(c.issues) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="section" aria-labelledby="r3-h">
      <h2 id="r3-h">3. Success criteria no software can test</h2>
      <p class="small">These {{ fmtInt(untestable.length) }} level A and AA criteria have no automated rule in either engine. They need a person. For one of them, 1.4.10 Reflow, the scanner looks for elements that are wider than a window 320 pixels wide and asks a person about each. It decides nothing itself. The others are outside this report.</p>
      <ul class="cols"><li v-for="c in untestable" :key="c.id"><a :href="c.understanding" rel="noreferrer"><span class="num">{{ c.id }}</span> {{ c.title }}</a> ({{ c.level }})</li></ul>
    </section>

    <section class="section" aria-labelledby="r4-h">
      <h2 id="r4-h">4. Every page</h2>
      <p class="small">{{ plural(r.pages.length, "page") }}, each at its latest result. “Criteria passing” is the criteria that passed on that page, as a share of those that passed, failed or wait for a person there; it is given to compare pages and is not a second score. A page that was not read is listed with the reason and is in no figure.</p>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Every page with its result</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col" class="wide">Address</th><th scope="col">Result</th><th scope="col">Last read</th><th scope="col" class="r">Criteria passing</th><th scope="col" class="r">Criteria failing</th><th scope="col" class="r">Open issues</th><th scope="col" class="r">To review</th></tr></thead>
          <tbody>
            <tr v-for="(p, nth) in r.pages" :key="p.id">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row" class="mono" style="font-weight: 400; overflow-wrap: anywhere"><PageLink :id="p.id" :url="p.url" /></th>
              <td>{{ p.status ?? "not scanned" }}<div v-if="p.status !== 'scanned'" class="small">{{ whyNotRead(p.status, p.reason, p.httpStatus) }}</div></td>
              <td><AppTime :at="p.lastScanned" format="date" /></td>
              <td class="r">{{ fmtScore(p.pageScore) }}</td>
              <td class="r">{{ fmtInt(p.failedCriteria) }}</td><td class="r">{{ fmtInt(p.openIssues) }}</td><td class="r">{{ fmtInt(p.needsReview) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="section" aria-labelledby="r5-h">
      <h2 id="r5-h">5. Open findings, by success criterion</h2>
      <p v-if="r.findingsTotal === 0">No open issue.</p>
      <p v-else class="small">{{ plural(r.findingsTotal, "open issue") }}. Findings outside WCAG 2.1 A and AA are listed last and do not count toward the score. The elements on each page are in the CSV report.</p>
      <div v-for="g in r.findings" :key="g.criterion ?? 'other'" class="group">
        <h3 class="group-head"><span v-if="g.criterion" class="num">{{ g.criterion }}</span> {{ g.title }}<span v-if="g.level"> (level {{ g.level }})</span></h3>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">Open issues under {{ g.title }}</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Issue</th><th scope="col">Found by</th><th scope="col" class="r">Pages</th><th scope="col" class="r">Elements</th><th scope="col">First seen</th></tr></thead>
            <tbody>
              <tr v-for="(i, nth) in g.issues" :key="i.id"><td class="count num">{{ fmtInt(nth + 1) }}</td><th scope="row"><NuxtLink :to="`/issues/${i.id}`">{{ i.title }}</NuxtLink></th><td>{{ foundByWord(i.foundBy) }}</td><td class="r">{{ fmtInt(i.pages) }}</td><td class="r">{{ fmtInt(i.openOccurrences) }}</td><td><AppTime :at="i.firstSeen" format="date" /></td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="r6-h">
      <h2 id="r6-h">6. Every scan on record, newest first</h2>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Scans of this site</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Started</th><th scope="col">Kind</th><th scope="col">Result</th><th scope="col" class="r">Pages read</th><th scope="col">Pages by outcome</th><th scope="col" class="r">Score after</th><th scope="col">Engines</th></tr></thead>
          <tbody>
            <tr v-for="(s, nth) in r.scans" :key="s.id"><td class="count num">{{ fmtInt(nth + 1) }}</td><th scope="row"><NuxtLink :to="`/scans/${s.id}`"><AppTime :at="s.startedAt" /></NuxtLink></th><td>{{ scanTypeWord(s.type) }}</td><td>{{ scanStateWord(s.state) }}</td><td class="r">{{ fmtInt(s.pagesRead) }}</td><td>{{ statusLine(s.byStatus) }}</td><td class="r">{{ fmtScore(s.score) }}</td><td class="small">{{ s.engines }}</td></tr>
          </tbody>
        </table>
      </div>
      <p v-if="r.scansTotal > r.scans.length" class="small">The latest {{ r.scans.length }} of {{ fmtInt(r.scansTotal) }} scans are listed.</p>
    </section>
  </div>
</template>
