<script setup lang="ts">
// What does not score 100 (design §10.5): the trap pages, each with a fault
// planted in it, what each engine made of it alone, and its repaired copy.
// Every figure is from rule-map/traps.json, which the release gate checks
// against a fresh run. None is this instance's data.
useHead({ title: "Proof: what does not score 100 · a11yblick" });
interface Tally { score: number | null; passed: number; failed: number; /** checks that wait for a person: not failed, and counted as not yet passed. An engine alone has none */ waiting?: number }
type Trio = Record<"combined" | "alfa" | "axe", Tally>;
interface Trap { trap: string; page: string; title: string; plain: string; fix: string | null; live: boolean; status: string; scores: Trio | null; repaired: Trio; fails: { id: string; title: string; level: string }[]; found: { snippet: string; by: string[] }[] }
interface Shown { countedOn: string; engines: { alfa: string; axe: string }; traps: Trap[]; composite: { pages: number; broken: Trio; repaired: Trio } }
interface Real { site: string; url: string; scannedAt: string; scores: Trio; needsReview: number; setAside: number; fails: { id: string; title: string; level: string }[]; picture: { src: string; width: number; height: number } | null }
interface Act { cases: number; run: number }
const { data } = await usePageData<{ traps: Shown | null; act: Act | null; real: Real[] }>("/api/public/proof");
const source = useSource();
const t = computed(() => data.value.traps);
// The commonest real one first: a flyer whose words are only in the picture.
const FIRST = "27-flyer-no-description";
const faulty = computed(() => (t.value?.traps.filter((x) => x.fails.length) ?? []).sort((a, b) => Number(b.trap === FIRST) - Number(a.trap === FIRST)));
const live = (x: Trap, page = x.page) => `${useRuntimeConfig().public.homepage}examples/${x.trap}/${page}.html`;
const unread = computed(() => t.value?.traps.filter((x) => !x.scores) ?? []);
// No test failed, and something waits for a person: never 100.
/** the tests a combined score is out of */
const counted = (x: Tally) => x.passed + x.failed + (x.waiting ?? 0);
const waiting = computed(() => t.value?.traps.filter((x) => x.scores && !x.fails.length && x.scores.combined.score! < 100) ?? []);
const rows = [{ id: "alfa", name: "Alfa", maker: "Siteimprove" }, { id: "axe", name: "axe-core", maker: "Deque" }] as const;
const file = (x: Trap) => source(`corpus/traps/pages/${x.trap}/${x.page}.html`);
const twin = (x: Trap) => source(`corpus/traps/pages/${x.trap}/twin.html`);
const picture = (x: Trap) => `/trap-pages/${x.trap}-${x.page}.png`;
const why = (x: Trap) => (x.status === "blocked" ? "Blocked: the real page was never seen" : "Unstable: the page never settled");
</script>

<template>
  <div class="trust proof">
    <header class="trust-top">
      <p class="label">a11yblick · Proof</p>
      <h1 class="display">Results on pages<br /><span class="accent">with known faults</span></h1>
      <p class="lede">This page shows how the scanner performs on faults that are known to be present. Each test page contains a deliberate fault, and the result from each engine is given with it.</p>
    </header>

    <HumanReview brief />

    <nav class="proofnav" aria-label="On this page">
      <ul>
        <li v-if="data.real.length"><a href="#real-h">Results on live pages</a></li>
        <li><a href="#each-h">Test pages with deliberate faults</a></li>
        <li><a href="#ok-h">No failure, but a question unresolved</a></li>
        <li><a href="#self-h">How to verify these results independently</a></li>
      </ul>
    </nav>

    <section v-if="data.real.length" class="section" aria-labelledby="real-h">
      <h2 id="real-h">Results on live pages</h2>
      <p>These are pages from the sites checked here, with the figures from the latest scan that read each one. An administrator selected them; they are not a random sample. Each page can be opened and tested independently, for example with WAVE, a free checker from WebAIM that uses its own engine.</p>
      <ul class="traps">
        <li v-for="p in data.real" :key="p.url" :class="['panel', 'realpage', { trap: p.picture }]">
          <PagePicture v-if="p.picture" :picture="p.picture" :about="p.url" />
          <div>
            <h3>{{ p.site }}</h3>
            <p><span class="mono" style="overflow-wrap: anywhere"><OpenPage :url="p.url" whole /></span></p>
            <dl class="trap-scores">
              <div><dt>Score</dt><dd :data-band="scoreBand(p.scores.combined.score)">{{ fmtScore(p.scores.combined.score) }}</dd></div>
              <div v-for="e in rows" :key="e.id"><dt><span class="eng" :data-engine="e.id">{{ e.name }}</span> alone</dt><dd>{{ fmtScore(p.scores[e.id].score) }}</dd></div>
            </dl>
            <p>{{ p.scores.combined.passed }} of {{ plural(counted(p.scores.combined), "test") }} passed<template v-if="p.scores.combined.waiting">, and {{ p.scores.combined.waiting }} {{ p.scores.combined.waiting === 1 ? "waits" : "wait" }} for a person</template>. <template v-if="p.fails.length"><strong>Fails:</strong> <template v-for="(c, i) in p.fails" :key="c.id">{{ i ? "; " : "" }}{{ c.id }} {{ c.title }} (level {{ c.level }})</template>.</template><template v-else>No automated failure found.</template></p>
            <p v-if="p.needsReview || p.setAside" class="small muted"><template v-if="p.needsReview">{{ plural(p.needsReview, "result") }} on this page could not be settled by automated testing and {{ p.needsReview === 1 ? "is" : "are" }} referred to a person. A test with an unresolved question counts as not yet passed. </template><template v-if="p.setAside">A reviewer judged {{ plural(p.setAside, "failed test") }} to have been reported in error, and {{ p.setAside === 1 ? "it counts" : "they count" }} as passed.</template></p>
            <p class="small muted">Scanned <AppTime :at="p.scannedAt" />. If the page has changed since, a check today can differ.</p>
            <WaveLink :url="p.url" :about="p.url" />
          </div>
        </li>
      </ul>
    </section>

    <p v-if="!t" class="notice">This copy of a11yblick has no trap results to show.</p>
    <template v-else>
      <section class="section" aria-labelledby="all-h">
        <h2 id="all-h">{{ t.composite.pages }} test pages, scored together as one site</h2>
        <p>Each page contains at least one deliberate failure of WCAG 2.1 Level A or AA. Each also has a repaired copy, in which that fault has been corrected.</p>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: the pages with faults and their repaired copies, scored together">
          <table class="t" data-uncounted="figures">
            <thead><tr><th scope="col">Tested by</th><th scope="col" class="r">Tests failed, with fault</th><th scope="col" class="r">Score, with fault</th><th scope="col" class="r">Tests failed, repaired</th><th scope="col" class="r">Score, repaired</th></tr></thead>
            <tbody>
              <tr v-for="e in rows" :key="e.id">
                <th scope="row"><span class="eng" :data-engine="e.id">{{ e.name }}</span> alone <span class="small muted">by {{ e.maker }}</span></th>
                <td class="r">{{ t.composite.broken[e.id].failed }} of {{ t.composite.broken[e.id].passed + t.composite.broken[e.id].failed }}</td>
                <td class="r figure" :data-band="scoreBand(t.composite.broken[e.id].score)">{{ fmtScore(t.composite.broken[e.id].score) }}</td>
                <td class="r">{{ t.composite.repaired[e.id].failed }} of {{ t.composite.repaired[e.id].passed + t.composite.repaired[e.id].failed }}</td>
                <td class="r figure" :data-band="scoreBand(t.composite.repaired[e.id].score)">{{ fmtScore(t.composite.repaired[e.id].score) }}</td>
              </tr>
              <tr class="pub-combined">
                <th scope="row">Combined: the score</th>
                <td class="r">{{ t.composite.broken.combined.failed }} of {{ counted(t.composite.broken.combined) }}</td>
                <td class="r figure" :data-band="scoreBand(t.composite.broken.combined.score)">{{ fmtScore(t.composite.broken.combined.score) }}</td>
                <td class="r">{{ t.composite.repaired.combined.failed }} of {{ counted(t.composite.repaired.combined) }}</td>
                <td class="r figure" :data-band="scoreBand(t.composite.repaired.combined.score)">{{ fmtScore(t.composite.repaired.combined.score) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p style="margin-top: 1.25rem"><strong>Why a page with a fault can score above 80.</strong> These pages are small, and most contain one fault. A page on which seven tests were settled and one failed passes six of seven, which is 85.7. No page with a deliberate Level A or AA fault received a combined score of 100. Both engines missed two of these faults, the flyer described only by its file name and the page that sets a text color and no background color, and each engine gave both pages 100. a11yblick’s own tests detect those faults.</p>
      </section>

      <section class="section" aria-labelledby="each-h">
        <h2 id="each-h">Page by page</h2>
        <p>Each entry gives the fault, the correction and the result from each engine. The red outline is added to the picture to show where the fault is. The pages were made for testing and have no other content.</p>
        <p><strong>Independent verification.</strong> Most entries have a button that opens the same page in WAVE, a free checker from WebAIM that is not connected with a11yblick. WAVE has its own score, out of 10 and calculated differently, so the faults should be compared and not the scores. No checker tests everything: WAVE may miss a fault shown here, or report a point that is not counted here. The repaired copy can be tested in the same way.</p>
        <ul class="traps">
          <li v-for="x in faulty" :key="x.trap + x.page" class="panel trap">
            <img :src="picture(x)" width="560" height="300" alt="" loading="lazy" />
            <div>
              <h3>{{ x.title }}</h3>
              <p>{{ x.plain }}</p>
              <p v-if="x.fix"><strong>What to fix:</strong> {{ x.fix }}</p>
              <p class="small"><strong>Fails:</strong> <template v-for="(c, i) in x.fails" :key="c.id">{{ i ? "; " : "" }}{{ c.id }} {{ c.title }} (level {{ c.level }})</template></p>
              <dl class="trap-scores">
                <div v-for="e in rows" :key="e.id"><dt><span class="eng" :data-engine="e.id">{{ e.name }}</span></dt><dd>{{ fmtScore(x.scores![e.id].score) }}</dd></div>
                <div><dt>Combined</dt><dd :data-band="scoreBand(x.scores!.combined.score)">{{ fmtScore(x.scores!.combined.score) }}</dd></div>
                <div><dt>Repaired copy</dt><dd :data-band="scoreBand(x.repaired.combined.score)">{{ fmtScore(x.repaired.combined.score) }}</dd></div>
              </dl>
              <details class="small">
                <summary>The code at fault<span class="sr-only">: {{ x.title }}</span></summary>
                <p v-for="(f, i) in x.found" :key="i"><code>{{ f.snippet }}</code><br />Reported by {{ f.by.length === 0 ? "a11yblick’s own check; neither engine" : f.by.length === 2 ? "both engines" : f.by[0] === "alfa" ? "Alfa only" : "axe-core only" }}</p>
              </details>
              <p v-if="x.live"><WaveLink :url="live(x)" :about="x.title" /></p>
              <p v-if="x.live" class="small"><a :href="live(x)" rel="noopener noreferrer">Open the page with the fault<span class="sr-only">: {{ x.title }}</span></a> · <a :href="live(x, 'twin')" rel="noopener noreferrer">Open the repaired copy<span class="sr-only">: {{ x.title }}</span></a></p>
              <p class="small"><a :href="file(x)" rel="noopener noreferrer">The code of the page with the fault<span class="sr-only">: {{ x.title }}</span></a> · <a :href="twin(x)" rel="noopener noreferrer">The repaired copy’s<span class="sr-only">: {{ x.title }}</span></a></p>
            </div>
          </li>
        </ul>
      </section>

      <section class="section" aria-labelledby="none-h">
        <h2 id="none-h">Pages that receive no score</h2>
        <p>No score is calculated for a page that could not be read.</p>
        <ul class="traps">
          <li v-for="x in unread" :key="x.trap + x.page" class="panel trap">
            <img :src="picture(x)" width="560" height="300" alt="" loading="lazy" />
            <div><h3>{{ x.title }}</h3><p>{{ x.plain }}</p><p><strong>No score.</strong> {{ why(x) }}.</p><p class="small"><a :href="file(x)" rel="noopener noreferrer">The page’s code<span class="sr-only">: {{ x.title }}</span></a></p></div>
          </li>
        </ul>
      </section>

      <section class="section" aria-labelledby="ok-h">
        <h2 id="ok-h">No failure, but a question unresolved</h2>
        <p>Some questions cannot be settled by automated tests and are referred to a person. A test with such a question is not counted as failed. It counts as not yet passed, so the page’s score is lower until a person has settled it.</p>
        <ul class="traps">
          <li v-for="x in waiting" :key="x.trap + x.page" class="panel trap">
            <img :src="picture(x)" width="560" height="300" alt="" loading="lazy" />
            <div><h3>{{ x.title }}</h3><p>{{ x.plain }}</p><p v-if="x.fix"><strong>What to fix:</strong> {{ x.fix }}</p><p><strong>Score: <span :data-band="scoreBand(x.scores!.combined.score)">{{ fmtScore(x.scores!.combined.score) }}</span></strong></p><p v-if="x.live"><WaveLink :url="live(x)" :about="x.title" /></p><p class="small"><a :href="file(x)" rel="noopener noreferrer">The page’s code<span class="sr-only">: {{ x.title }}</span></a></p></div>
          </li>
        </ul>
        <p style="margin-top: 1.25rem">The score concerns WCAG 2.1 Levels A and AA. A score of 100 is not a determination that a page conforms to WCAG, because much of the standard can be evaluated only by a person.</p>
      </section>

      <section class="section" aria-labelledby="self-h">
        <h2 id="self-h">How to verify these results independently</h2>
        <ul>
          <li><strong>The engines were developed by other organizations.</strong> Alfa {{ t.engines.alfa }} is Siteimprove’s and axe-core {{ t.engines.axe }} is Deque’s. Both are open source and used here unmodified. Either can be run on the same page, and the results compared. Two scored tests were written for a11yblick, and they can only add failures: an image whose only description is its file name (<a href="https://www.w3.org/WAI/WCAG21/Techniques/failures/F30" rel="noopener noreferrer">technique F30</a>), and a page that sets only one of text color and background color (<a href="https://www.w3.org/WAI/WCAG21/Techniques/failures/F24" rel="noopener noreferrer">technique F24</a>). The W3C lists both as failures.</li>
          <li><strong>A third engine is used as a cross-check.</strong> IBM’s <a href="https://www.ibm.com/able/toolkit/tools/" rel="noopener noreferrer">Equal Access Checker</a> tests every page after the other two. It cannot make a test pass or fail. What it alone reports about Level A or AA is referred to a person. Until that person has decided, the check concerned is counted as not yet passed, and the page cannot score 100. IBM also offers it as a free browser extension.</li>
          <li><strong>An unrelated checker is available.</strong> <a href="https://wave.webaim.org/" rel="noopener noreferrer">WAVE</a>, from WebAIM, is free, has an engine of its own and has no part in a11yblick.</li>
          <li><strong>The test pages are public.</strong> Each can be opened from this page, and all of them can be run together with <code>pnpm corpus:traps</code> in <a :href="source('corpus/traps/run.ts')" rel="noopener noreferrer">the source</a>.</li>
          <li><strong>The figures are verified before each release.</strong> The test pages are scanned again. If a fault is missed, or a figure on this page differs from the new run, the release checks fail.</li>
          <li v-if="data.act"><strong>The W3C’s test cases are also used.</strong> Both engines are also run on {{ fmtInt(data.act.run) }} test pages published by the W3C, which publishes WCAG. Those results, including the errors, are on <NuxtLink to="/trust">Can I trust this?</NuxtLink></li>
        </ul>
        <p class="small muted">Last changed <time :datetime="t.countedOn">{{ t.countedOn }}</time>. These pages show that the scanner detects the faults placed in them. They do not show that it detects every fault that a page can have. No automated tool does.</p>
      </section>
    </template>
  </div>
</template>
