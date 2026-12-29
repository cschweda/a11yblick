<script setup lang="ts">
const help = useHelp();
import type { PublicSummary } from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";

// The public summary (design §10.5): what anyone may see without signing in.
// Scores and how they have moved, in plain words. No finding is shown here
// and none is sent to this page.
const { data, reread } = await usePageData<PublicSummary>("/api/public/summary");
// The page follows the sites while it is open. What updates by itself can be paused (WCAG 2.2.2).
const paused = ref(false);
let stop: (() => void) | undefined;
onMounted(() => (stop = keepFresh(() => config.publicSummary.everyMs, () => !paused.value && !document.hidden, reread)));
onBeforeUnmount(() => stop?.());
const s = computed(() => data.value);
useHead({ title: `${s.value.owner ? `${s.value.owner}: ` : ""}website accessibility scores`, meta: [{ name: "robots", content: "noindex" }] });

const engines = [{ id: "alfa", name: "Alfa", maker: "Siteimprove" }, { id: "axe", name: "axe-core", maker: "Deque" }] as const;
const pages = computed(() => s.value.sites.reduce((n, site) => n + site.pages, 0));
const latest = computed(() => s.value.sites.map((site) => site.lastScanAt).filter((at): at is string => !!at).sort().at(-1) ?? null);
type Site = PublicSummary["sites"][number];
const lower = (site: Site) => whyBelowBoth(site, engines.map((e) => site.splits[e.id]));
const apart = (site: Site, id: "alfa" | "axe") => Object.values(site.splits[id].notCounted).reduce((n, m) => n + m, 0);
const REFERRED = "A report is referred when the rule behind it gave a wrong result on the W3C’s own test pages and the other engine did not confirm it.";
const tz = useTimeZone();
// The way of scoring changed on one day for most sites: said once, above the cards, when it is the same for all.
const since = computed(() => {
  const days = new Set(s.value.sites.map((site) => (site.scoredSince ? fmtDate(site.scoredSince, tz.value, "date") : "")));
  return days.size === 1 && s.value.sites.length > 1 ? (s.value.sites[0]!.scoredSince ?? null) : null;
});
const worked = (site: Site) => `${fmtInt(site.passed)} of ${plural(site.passed + site.failed + site.waiting, "test")} confirmed as passed, ${fmtInt(site.failed)} failed, ${fmtInt(site.waiting)} waiting for a person`;
const scoresSay = (site: Site) => {
  const all = site.trend.map((p) => p.score);
  return `${plural(all.length, "score")}, newest ${fmtDate(site.trend.at(-1)!.at, tz.value, "date")}${all.length > 1 ? `; lowest ${Math.min(...all).toFixed(1)}, highest ${Math.max(...all).toFixed(1)}` : ""}`;
};
const filesSay = (site: Site) =>
  !site.files ? FILES_NOT_COUNTED
  : site.files.count ? `${site.files.complete ? "" : "At least "}${plural(site.files.count, "file")}${site.files.external !== null ? `, ${fmtInt(site.files.external)} of them on other organizations’ servers` : ""}. Not in the score.`
  : site.files.complete ? "None: no page visibly links to a PDF, Word, Excel or PowerPoint file." : "None found so far: not every page has been read for files.";

// What is folded can be opened all at once, opens for a link that leads into it, and is on paper whatever is open.
const root = useTemplateRef<HTMLElement>("root");
const folds = () => [...(root.value?.querySelectorAll<HTMLDetailsElement>("details.pub-fold") ?? [])];
const every = ref(false);
const openAll = () => {
  every.value = !every.value;
  for (const fold of folds()) fold.open = every.value;
};
const openTo = () => {
  const target = location.hash ? document.getElementById(location.hash.slice(1)) : null;
  const fold = target?.closest<HTMLDetailsElement>("details.pub-fold");
  if (!fold || fold.open) return;
  fold.open = true;
  target!.scrollIntoView();
};
let forPaper: HTMLDetailsElement[] = [];
const beforePrint = () => {
  forPaper = folds().filter((fold) => !fold.open);
  for (const fold of forPaper) fold.open = true;
};
const afterPrint = () => {
  for (const fold of forPaper.splice(0)) fold.open = false;
};
onMounted(() => {
  openTo();
  window.addEventListener("hashchange", openTo);
  window.addEventListener("beforeprint", beforePrint);
  window.addEventListener("afterprint", afterPrint);
});
onBeforeUnmount(() => {
  window.removeEventListener("hashchange", openTo);
  window.removeEventListener("beforeprint", beforePrint);
  window.removeEventListener("afterprint", afterPrint);
});
const sameDay = (a: string, b: string | null | undefined) => !!b && fmtDate(a, tz.value, "date") === fmtDate(b, tz.value, "date");
</script>

<template>
  <div ref="root" class="pub">
      <div class="pub-hero">
        <div class="pub-block">
          <p class="label"><span>{{ s.owner || "Website accessibility" }}</span><span>WCAG 2.1 A/AA</span></p>
          <h1 class="display">Automated accessibility scores for your websites</h1>
          <p class="lede">The web pages of each site below are tested, at intervals, against WCAG 2.1, Levels A and AA. Each site receives one score out of 100. A higher score means that a larger share of the tests is confirmed as passed. A score reports automated tests, and does not show that a site is free of barriers. This page is updated as sites are checked.</p>
        </div>
        <div class="pub-outline">
      <dl class="tiles">
        <div><dt>{{ s.sites.length === 1 ? "website" : "websites" }} checked</dt><dd class="tile-n">{{ fmtInt(s.sites.length) }}</dd></div>
        <div><dt>web pages tested in the latest scores</dt><dd class="tile-n">{{ fmtInt(pages) }}</dd></div>
        <div><dt>most recent check</dt><dd class="tile-n"><AppTime :at="latest" format="date" /></dd></div>
      </dl>
      <div class="actions" style="align-items: center; margin-top: 0.75rem">
        <p class="small muted" style="margin: 0">{{ paused ? "Updates are paused." : `This page checks for new figures every ${config.publicSummary.everyMs / 1000} seconds.` }}</p>
        <UButton type="button" color="neutral" variant="outline" size="xs" @click="paused = !paused">{{ paused ? "Resume updates" : "Pause updates" }}</UButton>
      </div>
        </div>
      </div>

      <p v-if="s.sites.length === 0" class="lede">No site has been published here yet.</p>

      <!-- Said once for every card below, so that no card has to repeat it. -->
      <div v-if="s.sites.length" class="pub-read">
        <div class="pub-key"><ScoreKey /><UButton type="button" color="neutral" variant="outline" size="sm" @click="openAll">{{ every ? "Close all details" : "Open all details" }}</UButton></div>
        <PubFold top title="How to read these scores" says="What one test is, how each engine’s score differs from the site’s, and what the charts show">
          <p>One WCAG 2.1 A or AA requirement on one web page is one test. Each engine’s own score is the tests it passed, as a share of those it passed or failed: what it could not decide is left out. The combined score, which is the site’s score, also counts the tests that wait for a person, as not yet passed. A site can therefore score below 100 when both engines show 100. It is not an average of <span class="eng" data-engine="alfa">Alfa</span>’s and <span class="eng" data-engine="axe">axe-core</span>’s. It brings both engines’ results together, test by test, so it can be higher or lower than either one. <a href="#made-h" @click="nextTick(openTo)">How the two are combined</a></p>
          <p>In each chart, a dot is a score that a check of the site gave, oldest to newest. The last dot is the score now, which a person’s decision can change between checks.</p>
          <p v-if="since">The way of scoring changed on <AppTime :at="since" format="date" />. Earlier scores are not shown, because they cannot be compared with these.</p>
        </PubFold>
      </div>
      <section v-for="site in s.sites" :key="site.address" class="pub-site panel" :aria-label="site.name">
        <div class="pub-name">
          <h2>{{ site.name }}</h2>
          <p class="mono muted">{{ site.address }}</p>
          <dl class="pub-facts">
            <div><dt>Web pages tested</dt><dd>{{ fmtInt(site.pages) }}</dd></div>
            <div><dt>Times checked</dt><dd>{{ fmtInt(site.scans) }}</dd></div>
            <div v-if="thirdPartyFigure(site)"><dt>Third-party content</dt><dd class="tone-third">{{ thirdPartyFigure(site) }}</dd></div>
            <div><dt>Last checked</dt><dd><AppTime v-if="site.lastScanAt" :at="site.lastScanAt" /><span v-else>Not yet</span></dd></div>
          </dl>
        </div>
        <div class="pub-grid">
          <div>
            <p class="label">Automated WCAG 2.1 AA score</p>
            <p class="score" :data-band="scoreBand(site.score)">{{ fmtScore(site.score) }}</p>
            <p v-if="site.score !== null" class="muted" style="margin: 0.5rem 0 0">out of 100<span v-if="site.score === 100">: no counted test failed, and no reported Level A or AA question is unresolved</span></p>
            <ScoreStanding :held="site.held" :waiting="site.waiting" unit="test" :score="site.score" :provisional="site.provisional" :pages-not-read="site.pagesNotRead" :pages-set-aside="site.pagesSetAside" :parts-left-out="site.partsLeftOut" :only-parts="site.onlyParts" :whole-site="site.wholeSite" :pages-beyond="site.pagesBeyond" :robots-left-out="site.robotsLeftOut" :pages-included="site.pages" noun="web page" />
            <EmbeddedNote v-if="site.score !== null" :embedded="site.embedded" :failed="site.failed" unit="test" />
            <p v-if="site.score === null" class="muted">{{ noScoreWords(site.noScore, { pagesIncluded: site.pages, pagesNotRead: site.pagesNotRead }, "web page", "test") }}</p>
          </div>
          <div>
            <p class="label">Change over time</p>
            <template v-if="site.first && moved(site.change)">
              <p class="pub-change"><span v-if="moved(site.change)!.mark" aria-hidden="true">{{ moved(site.change)!.mark }}&nbsp;</span>{{ moved(site.change)!.word }}</p>
              <p class="muted">from {{ site.first.score.toFixed(1) }} on <AppTime :at="site.first.at" :format="sameDay(site.first.at, site.trend.at(-1)?.at) ? 'full' : 'date'" /> to {{ fmtScore(site.score) }} now.</p>
              <TrendLine :points="site.trend" table-elsewhere :height="56" figures :label="`${site.name}: score`" />
            </template>
            <template v-else-if="site.trend.length === 1">
              <p class="pub-change">One score so far</p>
              <p class="muted">Its change over time will appear here once it has another.</p>
            </template>
            <template v-else-if="site.trend.length === 0">
              <p class="pub-change">No score yet</p>
              <p class="muted">Its change over time will appear here once it has two scores.</p>
            </template>
            <template v-else>
              <p class="pub-change">Not known now</p>
              <p class="muted">The site has no score at the moment, so there is nothing to compare its earlier scores with.</p>
            </template>
            <p v-if="site.scoredSince && !since" class="small muted">The way of scoring changed on <AppTime :at="site.scoredSince" format="date" />. Earlier scores are not shown, because they cannot be compared with these.</p>
          </div>
          <div v-if="site.picture">
            <img v-if="site.picture" class="homepic pub-pic" :src="site.picture" :alt="`The home page of ${site.name}`" width="1280" height="800" loading="lazy" />
          </div>
        </div>
        <div class="pub-folds">
          <PubFold v-if="site.score !== null" title="How the score is made" :of="site.name" :says="worked(site)" class="pub-made">
          <div class="tablewrap" tabindex="0" role="group" :aria-label="`Table: how the score of ${site.name} is made`">
            <table class="t" data-uncounted="figures">
              <caption class="sr-only">{{ site.name }}: what each engine reports alone, and the combined score</caption>
              <thead><tr><th scope="col">Tested by</th><th scope="col" class="r">Passed</th><th scope="col" class="r">Failed</th><th scope="col" class="r">Waiting<span class="sr-only"> for a person</span></th><th scope="col" class="r">Score</th></tr></thead>
              <tbody>
                <tr v-for="e in engines" :key="e.id">
                  <th scope="row"><span class="eng" :data-engine="e.id">{{ e.name }}</span> alone <span class="small muted">by {{ e.maker }}</span></th>
                  <td class="r">{{ fmtInt(site.splits[e.id].passed) }}</td>
                  <td class="r">{{ fmtInt(site.splits[e.id].failed) }}</td>
                  <td class="r muted small">left out</td>
                  <td class="r figure">{{ fmtScore(site.splits[e.id].score) }}</td>
                </tr>
                <tr class="pub-combined">
                  <th scope="row">Combined: the site’s score</th>
                  <td class="r">{{ fmtInt(site.passed) }}</td>
                  <td class="r">{{ fmtInt(site.failed) }}</td>
                  <td class="r">{{ fmtInt(site.waiting) }}</td>
                  <td class="r figure" :data-band="scoreBand(site.score)">{{ fmtScore(site.score) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p><strong>How {{ fmtScore(site.score) }} is worked out:</strong> {{ workedOut(site) }}</p>
          <p v-if="lower(site)"><strong>Why the score is lower than both engines’ own:</strong> {{ lower(site) }}</p>
          <template v-for="e in engines" :key="e.id">
            <div v-if="apart(site, e.id)" class="pub-apart">
              <p><strong>Why <template v-if="apart(site, e.id) < site.splits[e.id].failed">{{ fmtInt(apart(site, e.id)) }} of </template>the {{ plural(site.splits[e.id].failed, "test") }} that {{ e.name }} failed {{ apart(site, e.id) === 1 ? "is" : "are" }} not counted as failed:</strong></p>
              <ul>
                <li v-if="site.splits[e.id].notCounted.exception">{{ fmtInt(site.splits[e.id].notCounted.exception) }}: {{ e.name }} reported a kind of case that the W3C’s own rule passes. Every such kind is on a <NuxtLink to="/technical#exceptions">published list</NuxtLink>.</li>
                <li v-if="site.splits[e.id].notCounted.person">{{ fmtInt(site.splits[e.id].notCounted.person) }}: referred to a person, who judged {{ site.splits[e.id].notCounted.person === 1 ? "it" : "each" }} a pass. {{ REFERRED }}</li>
                <li v-if="site.splits[e.id].notCounted.waiting">{{ fmtInt(site.splits[e.id].notCounted.waiting) }}: referred to a person, and waiting. {{ REFERRED }}</li>
                <li v-if="site.splits[e.id].notCounted.marked">{{ fmtInt(site.splits[e.id].notCounted.marked) }}: a person marked what was reported as incorrect, with a written reason.</li>
                <li v-if="site.splits[e.id].notCounted.other">{{ fmtInt(site.splits[e.id].notCounted.other) }}: for several reasons together, or for one not listed here. The detailed findings give them.</li>
              </ul>
            </div>
          </template>
          </PubFold>
          <PubFold v-if="site.trend.length" title="Every scan and its result" :of="site.name" :says="scoresSay(site)"><PublicScores :name="site.name" :scores="site.trend" :since="site.scoredSince" /></PubFold>
          <PubFold title="Files linked from these pages" :of="site.name" :says="filesSay(site)" :plain="!site.files?.count"><PublicFiles :site="site" :owner="s.owner" /></PubFold>
          <PubFold v-if="thirdPartyFigure(site)" third title="Third-party content" :of="site.name" :says="thirdPartyWords(site)">
            <p v-if="site.embedded.failed"><strong>Shown on these pages.</strong> A map, a chart or a video from another address is part of the page that visitors meet, so its failures count in the score. {{ plural(site.embedded.failed, "test") }} of this site {{ site.embedded.failed === 1 ? "fails" : "fail" }} because of such content alone. Only whoever made or supplies that content can correct it.</p>
            <p v-if="site.elsewhere.items"><strong>On other services.</strong> These pages link to, or show, story maps, dashboards, videos or forms that are published on another service. The author of each has to confirm that it meets WCAG 2.1 A and AA. <strong>Confirmed so far: {{ fmtInt(site.elsewhere.confirmed) }}.</strong><template v-if="site.elsewhere.items > site.elsewhere.confirmed"> Of the others, {{ fmtInt(site.elsewhere.tested) }} could be tested at their own address, and {{ fmtInt(site.elsewhere.failing) }} of those {{ site.elsewhere.failing === 1 ? "has" : "have" }} failures of WCAG 2.1 A or AA there.</template></p>
            <p v-if="site.elsewhere.items" class="small muted">Content on other services is not in this site’s score, which covers the site’s own pages and what is shown on them. Only whoever made or supplies the content can correct it.</p>
          </PubFold>
        </div>
      </section>

      <HumanReview v-if="s.sites.length" />

      <section v-if="s.sites.length" class="section panel" aria-labelledby="ver-h">
        <h2 id="ver-h" class="pub-h">Whether the scores are what the scans found</h2>
        <RecordNote :record="s.record" />
        <p>No score is typed in. Once a day, the stored result of every page behind the scores is compared with the log that was written when the page was scanned. <NuxtLink to="/verification">Score verification</NuxtLink> explains this, and reports attempts to show that the scores are wrong.</p>
      </section>

      <details v-if="s.sites.length" class="section pub-fold pub-long">
        <summary><h2 id="own-h" class="pub-h">How to verify a score independently</h2><span class="muted">Two free checkers that anyone can run on these pages, and how to compare what they show</span></summary>
        <div class="pub-two">
          <div>
            <h3>With IBM’s checker</h3>
            <p>Any page tested here can be tested again with the free <a href="https://www.ibm.com/able/toolkit/tools/" rel="noopener noreferrer">IBM Equal Access Accessibility Checker</a>, a browser extension. IBM’s engine is separate from the two engines that produce these scores.</p>
            <p>a11yblick also runs it as a cross-check: it cannot make a test pass or fail. What it alone reports about Level A or AA is referred to a person. Until a person has judged it a pass, the site cannot score 100, and the test concerned, unless it failed, counts as not yet passed.</p>
            <h3>How to compare the results</h3>
            <p>Another checker will not show the same number, because each counts in its own way. Compare what it calls an error or a violation. Alerts, and items marked for review, are for a person to judge. In IBM’s checker, “Violations” are failures, and “Needs review” and “Recommendations” are not. In WAVE, only “Errors” and “Contrast Errors” are failures: its “ARIA”, “Features” and “Structure” figures count what is on the page, right or wrong.</p>
          </div>
          <div>
            <h3>With WAVE</h3>
            <p>WAVE is a free checker from WebAIM, at Utah State University. It uses its own engine and has no part in a11yblick. Each link opens its report on that site’s home page.</p>
            <ul class="pub-links">
              <li v-for="site in s.sites" :key="site.address"><a :href="`https://wave.webaim.org/report#/${site.address}`" rel="noopener noreferrer">{{ site.name }}<span class="sr-only"> in WAVE</span></a></li>
            </ul>
            <h3>Any other page</h3>
            <p>Put its address into <a href="https://wave.webaim.org/" rel="noopener noreferrer">WAVE</a>. Google’s <a href="https://pagespeed.web.dev/" rel="noopener noreferrer">PageSpeed Insights</a> runs some of axe-core’s rules, so it is not a separate opinion of that engine.</p>
          </div>
        </div>
      </details>

      <details class="section pub-fold pub-long">
        <summary><h2 id="how-h" class="pub-h">The standard, and the two engines that test against it</h2><span class="muted">WCAG 2.1 AA, Alfa and axe-core; how the two are combined; how to read a score</span></summary>
        <div class="pair">
          <div>
            <h3>WCAG 2.1 AA</h3>
            <p class="label">The standard used</p>
            <p>The Web Content Accessibility Guidelines (WCAG) 2.1, Levels A and AA, are the technical standard in the U.S. Department of Justice’s rule on the web content of state and local governments (<a href="https://www.ecfr.gov/current/title-28/chapter-I/part-35/subpart-H" rel="noopener noreferrer">28 CFR Part 35, Subpart H</a>) and in the <a href="https://doit.illinois.gov/initiatives/accessibility/iitaa/iitaa-2-1-standards.html" rel="noopener noreferrer">Illinois IITAA 2.1 Standards</a>. Each has its own scope, dates and exceptions. The scores here concern those two levels only.</p>
            <p class="small"><a href="https://www.w3.org/TR/WCAG21/" rel="noopener noreferrer">W3C: WCAG 2.1</a></p>
          </div>
          <div>
            <h3><span class="eng" data-engine="alfa">Alfa</span></h3>
            <p class="label">Siteimprove’s engine, open source<span v-if="s.engines"> · version {{ s.engines.alfa }}</span></p>
            <p>Alfa is the accessibility engine that Siteimprove built and publishes as open source. In Siteimprove’s own words, “It powers the Siteimprove Accessibility product.” That engine is used here unmodified. Siteimprove’s commercial product may use other rules, settings and scoring, so its figures can differ from these.</p>
            <p class="small"><a href="https://alfa.siteimprove.com/code-checker/faq" rel="noopener noreferrer">Siteimprove: what Alfa is and what it powers</a><br /><a href="https://alfa.siteimprove.com/code-checker" rel="noopener noreferrer">Siteimprove: the Alfa code checker</a><br /><a href="https://github.com/Siteimprove/alfa" rel="noopener noreferrer">Alfa’s source code</a></p>
          </div>
          <div>
            <h3><span class="eng" data-engine="axe">axe-core</span></h3>
            <p class="label">Deque’s engine, open source<span v-if="s.engines"> · version {{ s.engines.axe }}</span></p>
            <p>axe-core is the accessibility engine that Deque develops and publishes as open source. Google’s Lighthouse uses it for its accessibility audit. Deque and Siteimprove are separate companies, and the two engines are developed separately. It is used here unmodified.</p>
            <p class="small"><a href="https://github.com/dequelabs/axe-core" rel="noopener noreferrer">axe-core’s source code</a><br /><a href="https://developer.chrome.com/docs/lighthouse/accessibility/scoring" rel="noopener noreferrer">Google: Lighthouse’s accessibility audit runs on axe-core</a></p>
          </div>
        </div>
        <div class="pub-two">
          <div>
            <h3 id="made-h" tabindex="-1">How the two are combined</h3>
            <ol class="pub-steps">
              <li><strong>Both engines test every web page that is read.</strong> Each has its own rules, and each can settle some requirements that the other cannot.</li>
              <li><strong>Their results are laid side by side.</strong> For each web page and each requirement, what Alfa found is matched with what axe-core found.</li>
              <li><strong>A failure found by either engine counts.</strong> There are two exceptions. The first is a rule that gave a wrong result on the W3C’s own test pages: what such a rule reports, and the other engine does not confirm, is referred to a person and is not counted. The second is a <NuxtLink to="/technical#exceptions">published list</NuxtLink> of cases that the W3C’s own rule passes.</li>
              <li><strong>Content embedded from another address counts too.</strong> A map, a chart or a video from a supplier is part of the page that visitors meet. Its code comes from its supplier. Where such content alone made tests fail, the site’s card says how many.</li>
              <li><strong>What the engines cannot decide is referred to a person.</strong> The test concerned is not counted as failed. It counts as not yet passed until a person has judged it a pass. A test that neither engine could pass, and that a person then judged a pass, is left out of the figures: a person’s judgment never adds a passed test.</li>
              <li><strong>The score is the tests that passed, as a share of those that passed, failed or wait for a person.</strong></li>
            </ol>
            <p>An engine’s own figure is exactly what that engine reported. If a person has marked a reported failure as incorrect, with a written reason, only the combined score takes that into account.</p>
          </div>
          <div>
            <h3>How to read a score</h3>
            <p>A web page is one address on the site, such as its home page or a news article. Files offered for download, such as PDF or Word documents, are not web pages. They are not tested here and are not in any score. “Files linked” is the number of PDF, Word, Excel and PowerPoint files that the site’s web pages visibly link to, as each page was last read. Each name opens the file.</p>
            <p>Each web page that is read is tested by both engines, each against the WCAG 2.1 Level A and AA requirements that its own rules address. A failure found by either engine counts, subject to the two exceptions under “How the two are combined”. A test with a question that no person has judged a pass waits for a person, unless another result makes it fail. The score is the tests that passed, as a share of those that passed, failed or wait for a person: the share that is confirmed as passed. A score of 100 is shown only when every page in scope has been read, no counted test failed, and no reported Level A or AA question remains unresolved. Otherwise the score is 99.9 at most, however small the share that is left.</p>
            <p>Each web page’s result is written, when it is scanned, to a ledger designed so that a later change can be detected, and is kept for seven years by default. <NuxtLink to="/technical#t-ledger">How that works</NuxtLink></p>
            <p>Automated testing can evaluate only part of the standard. A person must evaluate, for example, whether the description of an image is meaningful, or whether a page can be used with a keyboard alone. A score is evidence of the results of the automated tests on the pages read. It is not a determination that a site conforms to WCAG or complies with a law.</p>
          </div>
        </div>
      </details>

      <section v-if="help || s.contact.name || s.contact.email" class="section" aria-labelledby="more-h">
        <div class="counted" style="margin-bottom: 0">
          <h2 id="more-h" class="label">Want more, or the detailed findings?</h2>
          <p style="margin: 0; max-width: 46ch">Results on pages with known faults are on <NuxtLink to="/proof">Proof</NuxtLink>. <NuxtLink to="/built">How this was built</NuxtLink> says who made which part. How this is measured is on <NuxtLink to="/trust">Can I trust this?</NuxtLink> and <NuxtLink to="/technical">Technical details</NuxtLink>. <template v-if="help">For access to the detailed findings, or with any question, concern or bug, please file a ticket with {{ help }}.</template><template v-else>For anything else, please contact <strong>{{ s.contact.name }}</strong><template v-if="s.contact.email"><span v-if="s.contact.name">, </span><a :href="`mailto:${s.contact.email}`">{{ s.contact.email }}</a></template>.</template></p>
        </div>
      </section>
      <p class="small muted" style="padding-bottom: 2rem">Measured with a11yblick, open-source software that is not affiliated with Siteimprove or Deque. Alfa is by Siteimprove (MIT license); axe-core is by Deque (MPL 2.0 license).</p>
  </div>
</template>
