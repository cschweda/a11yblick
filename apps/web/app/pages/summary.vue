<script setup lang="ts">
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
</script>

<template>
  <div class="pub">
      <div class="pub-hero">
        <div class="pub-block">
          <p class="label"><template v-if="s.owner">{{ s.owner }} · </template>Website accessibility, at a glance</p>
          <h1 class="display">How accessible are our websites?</h1>
          <p class="lede">Every web page of each site below is tested, again and again, against WCAG 2.1 level AA: the accessibility standard the law requires of public websites. Each site gets one score out of 100. Higher is better. This page updates itself as sites are checked.</p>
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

      <!-- Said once for every card below, so that no card has to repeat it. -->
      <div v-if="s.sites.length" class="pub-read">
        <p>Every web page is tested twice: by <span class="eng" data-engine="alfa">Alfa</span>, Siteimprove’s engine, and by <span class="eng" data-engine="axe">axe-core</span>, Deque’s. One WCAG 2.1 A or AA requirement on one web page is one test. Each score is the share of tests that passed. The combined score is not an average of the two. It brings both engines’ results together, test by test, so it can be higher or lower than either one. <a href="#made-h">How the two are combined</a></p>
        <div>
          <ScoreKey />
          <p style="margin-top: 0.6rem">In each chart, one dot is one check that gave a score, oldest to newest.</p>
        </div>
      </div>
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
            <p v-if="site.score !== null" class="muted" style="margin: 0.5rem 0 0">out of 100<span v-if="site.score === 100">: nothing failed, nothing left to check</span></p>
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
              <p class="muted">This site has one score so far. Its change over time will appear here once it has another.</p>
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
            <table class="t">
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
          <p>{{ fmtInt(site.passed) }} of {{ fmtInt(site.passed + site.failed) }} tests passed<template v-if="site.held">. No test failed, but something is still left to check, so the score stops at {{ fmtScore(site.score) }}</template><template v-else>, which gives {{ fmtScore(site.score) }}</template>.</p>
          <p v-for="e in engines.filter((e) => site.splits[e.id].failed > site.failed)" :key="e.id"><strong>Why {{ e.name }} alone shows more failed tests:</strong> some of what it reported does not count in the combined score. Either the other engine did not confirm it and the rule behind it has been wrong on the W3C’s own test pages, so it waits for a person, or a person has checked it and recorded that it is a mistake.</p>
          </div>
        </div>
      </section>

      <section v-if="s.sites.length" class="section" aria-labelledby="own-h">
        <p class="label">Check it yourself</p>
        <h2 id="own-h" class="pub-h">Don’t believe a score? Ask a third checker.</h2>
        <p>Any page tested here can be tested again with the free <a href="https://www.ibm.com/able/toolkit/tools/" rel="noopener noreferrer">IBM Equal Access Accessibility Checker</a>, a browser extension. IBM’s engine is separate from both engines used here, and has no part in these scores.</p>
        <p>WAVE is a free checker from WebAIM, at Utah State University. It uses neither of the engines used here, so it is a separate opinion. Each link opens its report on that site’s home page.</p>
        <ul>
          <li v-for="site in s.sites" :key="site.address"><a :href="`https://wave.webaim.org/report#/${site.address}`" rel="noopener noreferrer">Check {{ site.name }} with WAVE</a></li>
        </ul>
        <p>To check any other page, put its address into <a href="https://wave.webaim.org/" rel="noopener noreferrer">WAVE</a>. Google’s <a href="https://pagespeed.web.dev/" rel="noopener noreferrer">PageSpeed Insights</a> runs some of axe-core’s rules, so it is not a separate opinion of that engine.</p>
        <p>Another checker will not show the same number, because each counts in its own way. Compare what it calls an error or a violation. Alerts, and items marked for review, are for a person to judge. In IBM’s checker, “Violations” are failures, and “Needs review” and “Recommendations” are not. In WAVE, only “Errors” and “Contrast Errors” are failures: its “ARIA”, “Features” and “Structure” figures count what is on the page, right or wrong.</p>
      </section>

      <section class="section" aria-labelledby="how-h">
        <p class="label">How these sites are checked</p>
        <h2 id="how-h" class="pub-h">The legal standard, tested by two engines: Siteimprove’s and the industry’s.</h2>
        <div class="pair">
          <div>
            <h3>WCAG 2.1 AA</h3>
            <p class="label">The standard the law names</p>
            <p>The Web Content Accessibility Guidelines, version 2.1, level AA, are what the federal ADA Title II rule and the Illinois Information Technology Accessibility Act require of public websites. The scores here measure that standard and nothing else: no extra ratings, no vendor’s own index.</p>
            <p class="small"><a href="https://www.w3.org/TR/WCAG21/" rel="noopener noreferrer">W3C: WCAG 2.1</a></p>
          </div>
          <div>
            <h3><span class="eng" data-engine="alfa">Alfa</span></h3>
            <p class="label">Siteimprove’s engine, open source<span v-if="s.engines"> · version {{ s.engines.alfa }}</span></p>
            <p>Alfa is the accessibility engine that Siteimprove built and publishes as open source. In Siteimprove’s own words, “It powers the Siteimprove Accessibility product.” These sites are tested with that engine, unmodified, so this is not a different opinion from Siteimprove’s: it is Siteimprove’s engine reading the same pages.</p>
            <p class="small"><a href="https://alfa.siteimprove.com/code-checker/faq" rel="noopener noreferrer">Siteimprove: what Alfa is and what it powers</a><br /><a href="https://alfa.siteimprove.com/code-checker" rel="noopener noreferrer">Siteimprove: the Alfa code checker</a><br /><a href="https://github.com/Siteimprove/alfa" rel="noopener noreferrer">Alfa’s source code</a></p>
          </div>
          <div>
            <h3><span class="eng" data-engine="axe">axe-core</span></h3>
            <p class="label">The industry standard, open source<span v-if="s.engines"> · version {{ s.engines.axe }}</span></p>
            <p>axe-core, by Deque, is the most widely used accessibility engine in the world. It is the engine behind the accessibility audit in Google’s Lighthouse, in every copy of Chrome, and inside Microsoft’s Accessibility Insights. Its makers design it to raise no false alarms. It is a separate product by a separate company, so it works as a second, independent check on the first.</p>
            <p class="small"><a href="https://github.com/dequelabs/axe-core" rel="noopener noreferrer">axe-core’s source code</a><br /><a href="https://developer.chrome.com/docs/lighthouse/accessibility/scoring" rel="noopener noreferrer">Google: Lighthouse’s accessibility audit runs on axe-core</a></p>
          </div>
        </div>
        <div class="grid12" style="margin-top: 2.5rem">
          <div class="col-4"><h3 id="made-h" tabindex="-1">How the two are combined</h3></div>
          <div class="col-8">
            <ol class="pub-steps">
              <li><strong>Both engines test every web page.</strong> Each has its own rules, and each can settle some requirements that the other cannot.</li>
              <li><strong>Their results are laid side by side.</strong> For each web page and each requirement, what Alfa found is matched with what axe-core found.</li>
              <li><strong>A failure found by either engine counts.</strong> There is one exception: a rule that has been wrong on the W3C’s own test pages. What such a rule reports, and the other engine does not confirm, goes to a person and is not scored.</li>
              <li><strong>What neither engine can decide goes to a person.</strong> It is not counted as passed or as failed. While anything is waiting, the score cannot be 100.</li>
              <li><strong>The score is the tests that passed, as a share of those that passed or failed.</strong></li>
            </ol>
            <p>An engine’s own figure is exactly what that engine reported. If a person has found a reported failure to be a mistake, and recorded why, only the combined score takes that into account.</p>
          </div>
        </div>
        <div class="grid12" style="margin-top: 2.5rem">
          <div class="col-4"><h3>How to read a score</h3></div>
          <div class="col-8">
            <p>A web page is one address on the site, such as its home page or a news article. Files offered for download, such as PDF or Word documents, are not web pages: they are not tested here and are in no figure.</p>
            <p>Each web page is tested by both engines against each WCAG 2.1 level A and AA requirement a machine can test. A page either passes a requirement or fails it, and a failure found by either engine counts. The score is the share of those tests that passed. 100 means nothing is left to do: every page was read, no test failed, and nothing waits for a person to check. Until then the score shows 99.9 at most.</p>
            <p>Each web page’s result is written, when it is scanned, to a ledger that cannot be changed afterwards without it showing, and is kept for seven years. <NuxtLink to="/technical#t-ledger">How that works</NuxtLink></p>
            <p>Automated testing can settle only part of the standard. Whether a description of an image is meaningful, or whether a page can be used with a keyboard alone, takes a person. A score is evidence that the machine-testable part is in good order on the pages tested; it is not, on its own, a statement that a site conforms to WCAG.</p>
          </div>
        </div>
      </section>

      <section v-if="s.contact.name || s.contact.email" class="section" aria-labelledby="more-h">
        <div class="counted" style="margin-bottom: 0">
          <h2 id="more-h" class="label">Want more, or the detailed findings?</h2>
          <p style="margin: 0; max-width: 46ch">To see pages that do not score 100, and why, open <NuxtLink to="/proof">Proof</NuxtLink>. How this is measured is on <NuxtLink to="/trust">Can I trust this?</NuxtLink> and <NuxtLink to="/technical">Technical details</NuxtLink>. For anything else, please contact <strong>{{ s.contact.name }}</strong><template v-if="s.contact.email"><span v-if="s.contact.name">, </span><a :href="`mailto:${s.contact.email}`">{{ s.contact.email }}</a></template>.</p>
        </div>
      </section>
      <p class="small muted" style="padding-bottom: 2rem">Measured with a11yblick, open-source software that is not affiliated with Siteimprove or Deque. Alfa is by Siteimprove (MIT license); axe-core is by Deque (MPL 2.0 license).</p>
  </div>
</template>
