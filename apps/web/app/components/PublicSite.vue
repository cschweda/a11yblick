<script setup lang="ts">
// One site on the public pages (design §10.5): a card of the summary, and, with
// `whole`, the body of the site's own page. One component, so that the two can
// never show different figures.
import type { PublicSummary } from "@a11yblick/db";

type Site = PublicSummary["sites"][number];
defineProps<{ site: Site; owner: string; /** the day the way of scoring changed, when the page says it once for every site */ since?: string | null; /** the site's own page: its name stands above, the chart is large and nothing is folded */ whole?: boolean }>();
const tz = useTimeZone();
const atLine = ref<number | null>(null);
const engines = [{ id: "alfa", name: "Alfa", maker: "Siteimprove" }, { id: "axe", name: "axe-core", maker: "Deque" }] as const;
const lower = (site: Site) => whyBelowBoth(site, engines.map((e) => site.splits[e.id]));
const apart = (site: Site, id: "alfa" | "axe") => Object.values(site.splits[id].notCounted).reduce((n, m) => n + m, 0);
const REFERRED = "A report is referred when the rule behind it gave a wrong result on the W3C’s own test pages and the other engine did not confirm it.";
const worked = (site: Site) => `${fmtInt(site.passed)} of ${plural(site.passed + site.failed + site.waiting, "test")} confirmed as passed, ${fmtInt(site.failed)} failed, ${fmtInt(site.waiting)} waiting for a person`;
const scoresSay = (site: Site) => {
  const all = site.trend.map((p) => p.score);
  return `${plural(all.length, "score")}, newest ${fmtDate(site.trend.at(-1)!.at, tz.value, "date")}${all.length > 1 ? `; lowest ${Math.min(...all).toFixed(1)}, highest ${Math.max(...all).toFixed(1)}` : ""}`;
};
const filesSay = (site: Site) =>
  !site.files ? FILES_NOT_COUNTED
  : site.files.count ? `${site.files.complete ? "" : "At least "}${plural(site.files.count, "file")}${site.files.external !== null ? `, ${fmtInt(site.files.external)} of them on other organizations’ servers` : ""}. Not in the score.`
  : site.files.complete ? "None: no page visibly links to a PDF, Word, Excel or PowerPoint file." : "None found so far: not every page has been read for files.";
const sameDay = (a: string, b: string | null | undefined) => !!b && fmtDate(a, tz.value, "date") === fmtDate(b, tz.value, "date");
</script>

<template>
  <section class="pub-site panel" :class="{ 'pub-whole': whole }" :aria-label="whole ? 'The score and what it is made of' : site.name">
    <div v-if="!whole" class="pub-name">
      <h2><NuxtLink v-if="site.slug" :to="`/summary/${site.slug}`">{{ site.name }}</NuxtLink><template v-else>{{ site.name }}</template></h2>
      <div class="pub-at"><p class="mono muted">{{ site.address }}</p><SiteTags :tags="site.tags" :site="site.name" path="/summary" /></div>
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
          <TrendLine :points="site.trend" table-elsewhere :markers="site.trend.flatMap((p, i) => (p.tools ? [i] : []))" :height="whole ? 180 : 56" figures :label="`${site.name}: score`" :line-names="lineNames(site.trend.map((p) => p.tools))" @line="atLine = $event" />
          <ScoreLines :points="site.trend" :name="site.name" :open="whole" :at="atLine" />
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
        <p v-if="site.scoredSince && !since" class="small muted">The way of scoring changed on <AppTime :at="site.scoredSince" format="date" /> (<NuxtLink to="/technical#formulas">what changed, and why</NuxtLink>). Earlier scores are not shown, because they cannot be compared with these.</p>
      </div>
      <div v-if="site.picture">
        <img v-if="site.picture" class="homepic pub-pic" :src="site.picture" :alt="site.pictureSuppliedAt ? `A picture of ${site.name}` : `The home page of ${site.name}`" width="1280" height="800" loading="lazy" />
        <p v-if="site.pictureSuppliedAt" class="small muted">This picture was supplied by an administrator on <AppTime :at="site.pictureSuppliedAt" format="date" />. It was not taken by a scan.</p>
      </div>
    </div>
    <div class="pub-folds">
      <PubFold :open="whole" v-if="site.score !== null" title="How the score is made" :of="site.name" :says="worked(site)" class="pub-made">
      <div class="tablewrap" tabindex="0" role="group" :aria-label="`Table: how the score of ${site.name} is made`">
        <table class="t" data-uncounted="figures">
          <caption class="sr-only">{{ site.name }}: what each engine reports alone, and the combined score</caption>
          <thead><tr><th scope="col">Tested by</th><th scope="col" class="r">Passed</th><th scope="col" class="r">Failed</th><th scope="col" class="r">Waiting<span class="sr-only"> for a person</span></th><th scope="col" class="r">Score</th></tr></thead>
          <tbody>
            <tr v-for="e in engines" :key="e.id">
              <th scope="row"><span class="eng" :data-engine="e.id">{{ e.name }}</span> alone <span class="small muted">by {{ e.maker }}</span></th>
              <td class="r">{{ fmtInt(site.splits[e.id].passed) }} <span class="small muted">of {{ fmtInt(site.splits[e.id].passed + site.splits[e.id].failed) }}</span></td>
              <td class="r">{{ fmtInt(site.splits[e.id].failed) }}</td>
              <td class="r muted small">left out</td>
              <td class="r figure">{{ fmtScore(site.splits[e.id].score) }}</td>
            </tr>
            <tr class="pub-combined">
              <th scope="row">Combined: the site’s score</th>
              <td class="r">{{ fmtInt(site.passed) }} <span class="small muted">of {{ fmtInt(site.passed + site.failed + site.waiting) }}</span></td>
              <td class="r">{{ fmtInt(site.failed) }}</td>
              <td class="r">{{ fmtInt(site.waiting) }}</td>
              <td class="r figure" :data-band="scoreBand(site.score)">{{ fmtScore(site.score) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p><strong>How {{ fmtScore(site.score) }} is worked out:</strong> {{ workedOut(site) }}</p>
      <p><strong>Why the engines have fewer tests:</strong> A test is one requirement of WCAG 2.1 on one web page. Each engine has rules for different requirements, and its line counts only the tests that it settled by itself. The combined line counts each test once. It also includes tests that an engine passed only in part, once a person had judged the rest a pass.</p>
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
      <PubFold :open="whole" v-if="site.trend.length" title="Every scan and its result" :of="site.name" :says="scoresSay(site)"><PublicScores :name="site.name" :scores="site.trend" :since="site.scoredSince" /></PubFold>
      <PubFold :open="whole" title="Files linked from these pages" :of="site.name" :says="filesSay(site)" :plain="!site.files?.count"><PublicFiles :site="site" :owner="owner" /></PubFold>
      <PubFold :open="whole" v-if="thirdPartyFigure(site)" third title="Third-party content" :of="site.name" :says="thirdPartyWords(site)">
        <p v-if="site.embedded.failed"><strong>Shown on these pages.</strong> A map, a chart or a video from another address is part of the page that visitors meet, so its failures count in the score. {{ plural(site.embedded.failed, "test") }} of this site {{ site.embedded.failed === 1 ? "fails" : "fail" }} because of such content alone. Only whoever made or supplies that content can correct it.</p>
        <p v-if="site.elsewhere.items"><strong>Linked or shown.</strong> These pages link to, or show, {{ plural(site.elsewhere.items, "item") }} of third-party content, such as story maps, dashboards, videos or forms. Other organizations’ websites are not scanned. Content that is shown on a page is tested where that is possible. Content that fails, was not tested, or leaves a question only a person can answer has to be corrected, or checked and passed by a person, who records why. <strong>Passed by a person so far: {{ fmtInt(site.elsewhere.confirmed) }}.</strong><template v-if="site.elsewhere.items > site.elsewhere.confirmed"> Of the others, {{ fmtInt(site.elsewhere.tested) }} {{ site.elsewhere.tested === 1 ? "was" : "were" }} tested, and {{ fmtInt(site.elsewhere.failing) }} of those {{ site.elsewhere.failing === 1 ? "fails" : "fail" }}.</template></p>
        <p v-if="site.elsewhere.items" class="small muted">These items are not counted in the score. While one of them still needs a person, the score cannot reach 100.</p>
      </PubFold>
    </div>
  </section>
</template>
