<script setup lang="ts">
const help = useHelp();
import type { PublicSummary } from "@a11yblick/db";

// The public summary (design §10.5): what anyone may see without signing in.
// Scores and how they have moved, in plain words. No finding is shown here
// and none is sent to this page.
const { data, refresh } = await usePageData<PublicSummary>("/api/public/summary");
// The page keeps itself current: it asks again every minute while it is open.
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => (timer = setInterval(() => document.visibilityState === "visible" && refresh().catch(() => {}), 60_000)));
onBeforeUnmount(() => clearInterval(timer));
const s = computed(() => data.value);
useHead({ title: `${s.value.owner ? `${s.value.owner}: ` : ""}website accessibility scores`, meta: [{ name: "robots", content: "noindex" }] });

const engines = [{ id: "alfa", name: "Alfa", maker: "Siteimprove" }, { id: "axe", name: "axe-core", maker: "Deque" }] as const;
const pages = computed(() => s.value.sites.reduce((n, site) => n + site.pages, 0));
const latest = computed(() => s.value.sites.map((site) => site.lastScanAt).filter((at): at is string => !!at).sort().at(-1) ?? null);
const moved = (change: number | null) => (change === null ? null : change > 0 ? { mark: "▲", word: `Up ${change.toFixed(1)} points` } : change < 0 ? { mark: "▼", word: `Down ${Math.abs(change).toFixed(1)} points` } : { mark: "", word: "No change" });
/** Whether the tests that wait for a person hold the score below what its passed and failed tests alone would give. */
const belowShare = (site: { score: number | null; passed: number; failed: number }) => site.score !== null && site.score < Math.min(99.9, Math.round((site.passed / (site.passed + site.failed)) * 1000) / 10);
</script>

<template>
  <div class="pub">
      <div class="pub-hero">
        <div class="pub-block">
          <p class="label"><template v-if="s.owner">{{ s.owner }} · </template>Website accessibility, at a glance</p>
          <h1 class="display">How accessible are our websites?</h1>
          <p class="lede">The web pages of each site below are tested, at intervals, against WCAG 2.1, Levels A and AA. Each site receives one score out of 100. A higher score means that a larger share of the tests is confirmed as passed. This page is updated as sites are checked.</p>
        </div>
        <div class="pub-outline">
      <dl class="tiles">
        <div><dt>{{ s.sites.length === 1 ? "website" : "websites" }} checked</dt><dd class="tile-n">{{ fmtInt(s.sites.length) }}</dd></div>
        <div><dt>web pages tested in the latest scores</dt><dd class="tile-n">{{ fmtInt(pages) }}</dd></div>
        <div><dt>most recent check</dt><dd class="tile-n"><AppTime :at="latest" format="date" /></dd></div>
      </dl>
        </div>
      </div>

      <p v-if="s.sites.length === 0" class="lede">No site has been published here yet.</p>

      <WhatThisIs />

      <!-- Said once for every card below, so that no card has to repeat it. -->
      <div v-if="s.sites.length" class="pub-read">
        <p>One WCAG 2.1 A or AA requirement on one web page is one test. Each engine’s own score is the tests that passed, as a share of those it passed or failed. The combined score also counts the tests that wait for a person, as not yet passed. It is not an average of <span class="eng" data-engine="alfa">Alfa</span>’s and <span class="eng" data-engine="axe">axe-core</span>’s. It brings both engines’ results together, test by test, so it can be higher or lower than either one. <a href="#made-h">How the two are combined</a></p>
        <div>
          <ScoreKey />
          <p style="margin-top: 0.6rem">In each chart, one dot is one check that gave a score, oldest to newest.</p>
        </div>
      </div>
      <HumanReview v-if="s.sites.length" brief to="#human" />
      <section v-for="site in s.sites" :key="site.address" class="pub-site panel" :aria-label="site.name">
        <div class="pub-name">
          <h2>{{ site.name }}</h2>
          <p class="mono muted">{{ site.address }}</p>
          <dl class="pub-facts">
            <div><dt>Web pages tested</dt><dd>{{ fmtInt(site.pages) }}</dd></div>
            <div><dt>Times checked</dt><dd>{{ fmtInt(site.scans) }}</dd></div>
            <div><dt>Last checked</dt><dd><AppTime v-if="site.lastScanAt" :at="site.lastScanAt" /><span v-else>Not yet</span></dd></div>
          </dl>
          <img v-if="site.picture" class="homepic pub-pic" :src="site.picture" :alt="`The home page of ${site.name}`" width="1280" height="800" loading="lazy" />
        </div>
        <div class="pub-grid">
          <div>
            <p class="label">Automated WCAG 2.1 AA score</p>
            <p class="score" :data-band="scoreBand(site.score)">{{ fmtScore(site.score) }}</p>
            <p v-if="site.score !== null" class="muted" style="margin: 0.5rem 0 0">out of 100<span v-if="site.score === 100">: no counted test failed, and no reported question is unresolved</span></p>
            <ScoreStanding :held="site.held" :score="site.score" :provisional="site.provisional" :pages-not-read="site.pagesNotRead" :pages-set-aside="site.pagesSetAside" :parts-left-out="site.partsLeftOut" :pages-included="site.pages" noun="web page" />
            <p v-if="site.score === null" class="muted"><template v-if="site.pagesNotRead">Not scored: {{ site.pagesNotRead }} of {{ site.pages + site.pagesNotRead }} web pages could not be read on the last check.</template><template v-else>No score yet: no web page of this site has been read.</template></p>
          </div>
          <div>
            <p class="label">Change over time</p>
            <template v-if="site.first && moved(site.change)">
              <p class="pub-change"><span v-if="moved(site.change)!.mark" aria-hidden="true">{{ moved(site.change)!.mark }}&nbsp;</span>{{ moved(site.change)!.word }}</p>
              <p class="muted">from {{ site.first.score.toFixed(1) }} on <AppTime :at="site.first.at" format="date" /> to {{ fmtScore(site.score) }} now.</p>
              <TrendLine :points="site.trend" :height="56" figures :label="`${site.name}: score`" />
            </template>
            <template v-else-if="site.trend.length === 1">
              <p class="pub-change">First score</p>
              <p class="muted">This site has one score so far by the present way of scoring. Its change over time will appear here once it has another.</p>
            </template>
            <template v-else-if="site.trend.length === 0">
              <p class="pub-change">No score yet</p>
              <p class="muted">Its change over time will appear here once it has two scores.</p>
            </template>
            <template v-else>
              <p class="pub-change">Not known now</p>
              <p class="muted">The site has no score at the moment, so there is nothing to compare its earlier scores with.</p>
            </template>
          </div>
          <div v-if="site.score !== null" class="pub-made">
          <h3 class="label">How the score is made<span class="sr-only">: {{ site.name }}</span></h3>
          <div class="tablewrap" tabindex="0" role="group" :aria-label="`Table: how the score of ${site.name} is made`">
            <table class="t" data-uncounted="figures">
              <caption class="sr-only">{{ site.name }}: what each engine reports alone, and the combined score</caption>
              <thead><tr><th scope="col">Tested by</th><th scope="col" class="r">Passed</th><th scope="col" class="r">Failed</th><th scope="col" class="r">Score</th></tr></thead>
              <tbody>
                <tr v-for="e in engines" :key="e.id">
                  <th scope="row"><span class="eng" :data-engine="e.id">{{ e.name }}</span> alone <span class="small muted">by {{ e.maker }}</span></th>
                  <td class="r">{{ fmtInt(site.splits[e.id].passed) }}</td>
                  <td class="r">{{ fmtInt(site.splits[e.id].failed) }}</td>
                  <td class="r figure">{{ fmtScore(site.splits[e.id].score) }}</td>
                </tr>
                <tr class="pub-combined">
                  <th scope="row">Combined: the site’s score</th>
                  <td class="r">{{ fmtInt(site.passed) }}</td>
                  <td class="r">{{ fmtInt(site.failed) }}</td>
                  <td class="r figure" :data-band="scoreBand(site.score)">{{ fmtScore(site.score) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>{{ fmtInt(site.passed) }} tests passed and {{ fmtInt(site.failed) }} failed.<template v-if="belowShare(site)"> The score is lower than these two figures alone would give, because the tests that wait for a person count as not yet passed. They are not failures.</template></p>
          <p v-for="e in engines.filter((e) => site.splits[e.id].failed > site.failed)" :key="e.id"><strong>Why {{ e.name }} alone shows more failed tests:</strong> some of what it reported does not count in the combined score. Either the other engine did not confirm it and the rule behind it has been wrong on the W3C’s own test pages, so it waits for a person, or a person has checked it and recorded that it is a mistake.</p>
          </div>
        </div>
      </section>

      <HumanReview v-if="s.sites.length" />

      <section v-if="s.sites.length" class="section" aria-labelledby="own-h">
        <p class="label">Independent verification</p>
        <h2 id="own-h" class="pub-h">How to verify a score independently</h2>
        <div class="pub-two">
          <div>
            <h3>With IBM’s checker</h3>
            <p>Any page tested here can be tested again with the free <a href="https://www.ibm.com/able/toolkit/tools/" rel="noopener noreferrer">IBM Equal Access Accessibility Checker</a>, a browser extension. IBM’s engine is separate from the two engines that produce these scores.</p>
            <p>a11yblick also runs it as a cross-check: it cannot make a test pass or fail. What it alone reports about Level A or AA is referred to a person. Until that person has decided, the test concerned is counted as not yet passed, and the site cannot score 100.</p>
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
      </section>

      <section class="section" aria-labelledby="how-h">
        <p class="label">How these sites are checked</p>
        <h2 id="how-h" class="pub-h">The standard, and the two engines that test against it</h2>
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
              <li><strong>Both engines test every web page.</strong> Each has its own rules, and each can settle some requirements that the other cannot.</li>
              <li><strong>Their results are laid side by side.</strong> For each web page and each requirement, what Alfa found is matched with what axe-core found.</li>
              <li><strong>A failure found by either engine counts.</strong> There are two exceptions. The first is a rule that gave a wrong result on the W3C’s own test pages: what such a rule reports, and the other engine does not confirm, is referred to a person and is not counted. The second is a <NuxtLink to="/technical#exceptions">published list</NuxtLink> of cases that the W3C’s own rule passes.</li>
              <li><strong>What the engines cannot decide is referred to a person.</strong> The test concerned is not counted as failed. It counts as not yet passed until a person has settled it.</li>
              <li><strong>The score is the tests that passed, as a share of those that passed, failed or wait for a person.</strong></li>
            </ol>
            <p>An engine’s own figure is exactly what that engine reported. If a person has marked a reported failure as incorrect, with a written reason, only the combined score takes that into account.</p>
          </div>
          <div>
            <h3>How to read a score</h3>
            <p>A web page is one address on the site, such as its home page or a news article. Files offered for download, such as PDF or Word documents, are not web pages: they are not tested here and are in no figure.</p>
            <p>Each web page is tested by both engines against each WCAG 2.1 level A and AA requirement a machine can test. A failure found by either engine counts, subject to the two exceptions under “How the two are combined”. A test with a question that no person has judged a pass waits for a person, unless another result makes it fail. The score is the tests that passed, as a share of those that passed, failed or wait for a person: the share that is confirmed as passed. A score of 100 is shown only when every page in scope has been read, no counted test failed, and no reported Level A or AA question remains unresolved. Otherwise the score is 99.9 at most, however small the share that is left.</p>
            <p>Each web page’s result is written, when it is scanned, to a ledger designed so that a later change can be detected, and is kept for seven years by default. <NuxtLink to="/technical#t-ledger">How that works</NuxtLink></p>
            <p>Automated testing can evaluate only part of the standard. A person must evaluate, for example, whether the description of an image is meaningful, or whether a page can be used with a keyboard alone. A score is evidence of the results of the automated tests on the pages read. It is not a determination that a site conforms to WCAG or complies with a law.</p>
          </div>
        </div>
      </section>

      <section v-if="help || s.contact.name || s.contact.email" class="section" aria-labelledby="more-h">
        <div class="counted" style="margin-bottom: 0">
          <h2 id="more-h" class="label">Want more, or the detailed findings?</h2>
          <p style="margin: 0; max-width: 46ch">Results on pages with known faults are on <NuxtLink to="/proof">Proof</NuxtLink>. <NuxtLink to="/built">How this was built</NuxtLink> says who made which part. How this is measured is on <NuxtLink to="/trust">Can I trust this?</NuxtLink> and <NuxtLink to="/technical">Technical details</NuxtLink>. <template v-if="help">For access to the detailed findings, or with any question, concern or bug, please file a ticket with {{ help }}.</template><template v-else>For anything else, please contact <strong>{{ s.contact.name }}</strong><template v-if="s.contact.email"><span v-if="s.contact.name">, </span><a :href="`mailto:${s.contact.email}`">{{ s.contact.email }}</a></template>.</template></p>
        </div>
      </section>
      <p class="small muted" style="padding-bottom: 2rem">Measured with a11yblick, open-source software that is not affiliated with Siteimprove or Deque. Alfa is by Siteimprove (MIT license); axe-core is by Deque (MPL 2.0 license).</p>
  </div>
</template>
