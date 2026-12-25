<script setup lang="ts">
// What does not score 100 (design §10.5): the trap pages, each with a fault
// planted in it, what each engine made of it alone, and its repaired copy.
// Every figure is from rule-map/traps.json, which the release gate checks
// against a fresh run. None is this instance's data.
useHead({ title: "Proof: what does not score 100 · a11yblick" });
interface Tally { score: number | null; passed: number; failed: number }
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
      <h1 class="display">A 100 is earned.<br /><span class="accent">Here is what doesn’t earn it.</span></h1>
      <p class="lede">If every site scored 100, you would be right to ask whether the scanner can find anything. So here are pages we broke on purpose, and what it made of each.</p>
    </header>

    <nav class="proofnav" aria-label="On this page">
      <ul>
        <li v-if="data.real.length"><a href="#real-h">Real pages, real scores</a></li>
        <li><a href="#each-h">Pages broken on purpose</a></li>
        <li><a href="#ok-h">Nothing failed, and still not 100</a></li>
        <li><a href="#self-h">Check it without us</a></li>
      </ul>
    </nav>

    <section v-if="data.real.length" class="section" aria-labelledby="real-h">
      <h2 id="real-h">Real pages, real scores</h2>
      <p>These are pages from the sites checked here, with the figures from the latest scan of each. Open the page and look for yourself. Then ask WAVE, a free checker by WebAIM with an engine of its own.</p>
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
            <p>{{ p.scores.combined.passed }} of {{ plural(p.scores.combined.passed + p.scores.combined.failed, "test") }} passed. <template v-if="p.fails.length"><strong>Fails:</strong> <template v-for="(c, i) in p.fails" :key="c.id">{{ i ? "; " : "" }}{{ c.id }} {{ c.title }} (level {{ c.level }})</template>.</template><template v-else>No automated failure found.</template></p>
            <p v-if="p.needsReview || p.setAside" class="small muted"><template v-if="p.needsReview">{{ plural(p.needsReview, "result") }} on this page could not be settled by a machine and {{ p.needsReview === 1 ? "waits" : "wait" }} for a person. While anything waits, a page cannot score 100. </template><template v-if="p.setAside">A reviewer judged {{ plural(p.setAside, "failed test") }} to be a false alarm, and {{ p.setAside === 1 ? "it counts" : "they count" }} as passed.</template></p>
            <p class="small muted">Scanned <AppTime :at="p.scannedAt" />. If the page has changed since, a check today can differ.</p>
            <WaveLink :url="p.url" :about="p.url" />
          </div>
        </li>
      </ul>
    </section>

    <p v-if="!t" class="notice">This copy of a11yblick has no trap results to show.</p>
    <template v-else>
      <section class="section" aria-labelledby="all-h">
        <h2 id="all-h">{{ t.composite.pages }} broken pages, scored as one site</h2>
        <p>Each page has at least one fault planted in it that breaks WCAG 2.1 level A or AA. Each also has a repaired copy: the same page with the fault put right.</p>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: the broken pages and their repaired copies, scored together">
          <table class="t">
            <thead><tr><th scope="col">Tested by</th><th scope="col" class="r">Tests failed, broken</th><th scope="col" class="r">Score, broken</th><th scope="col" class="r">Tests failed, repaired</th><th scope="col" class="r">Score, repaired</th></tr></thead>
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
                <td class="r">{{ t.composite.broken.combined.failed }} of {{ t.composite.broken.combined.passed + t.composite.broken.combined.failed }}</td>
                <td class="r figure" :data-band="scoreBand(t.composite.broken.combined.score)">{{ fmtScore(t.composite.broken.combined.score) }}</td>
                <td class="r">{{ t.composite.repaired.combined.failed }} of {{ t.composite.repaired.combined.passed + t.composite.repaired.combined.failed }}</td>
                <td class="r figure" :data-band="scoreBand(t.composite.repaired.combined.score)">{{ fmtScore(t.composite.repaired.combined.score) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p style="margin-top: 1.25rem"><strong>Why a broken page can still score in the 80s.</strong> These are very small pages, and most have one fault. A page with seven things to test and one of them wrong passes six of seven, which is 85.7. What matters here is that no page with a planted A or AA fault reaches 100. Both engines miss one of them, the flyer described only by its file name, and give it 100. a11yblick’s own check is there to catch it.</p>
      </section>

      <section class="section" aria-labelledby="each-h">
        <h2 id="each-h">Page by page</h2>
        <p>Each one says what is wrong, what to fix, and what every checker made of it. The red outline is added to the picture to show where the fault is. The pages are plain because they are made for testing.</p>
        <p><strong>Not convinced?</strong> Under most of them is a button that opens the same page in WAVE, a free checker by WebAIM, which we have no part in. WAVE has a score of its own, out of 10 and worked out differently, so compare the faults and not the numbers. No checker tests everything: WAVE can miss a fault that is here, or raise a point we do not count. Then try the repaired copy.</p>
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
              <p v-if="x.live" class="small"><a :href="live(x)" rel="noopener noreferrer">Open the broken page<span class="sr-only">: {{ x.title }}</span></a> · <a :href="live(x, 'twin')" rel="noopener noreferrer">Open the repaired copy<span class="sr-only">: {{ x.title }}</span></a></p>
              <p class="small"><a :href="file(x)" rel="noopener noreferrer">The broken page’s code<span class="sr-only">: {{ x.title }}</span></a> · <a :href="twin(x)" rel="noopener noreferrer">The repaired copy’s<span class="sr-only">: {{ x.title }}</span></a></p>
            </div>
          </li>
        </ul>
      </section>

      <section class="section" aria-labelledby="none-h">
        <h2 id="none-h">Pages that get no score at all</h2>
        <p>A page that could not be read properly is never given a number, good or bad.</p>
        <ul class="traps">
          <li v-for="x in unread" :key="x.trap + x.page" class="panel trap">
            <img :src="picture(x)" width="560" height="300" alt="" loading="lazy" />
            <div><h3>{{ x.title }}</h3><p>{{ x.plain }}</p><p><strong>No score.</strong> {{ why(x) }}.</p><p class="small"><a :href="file(x)" rel="noopener noreferrer">The page’s code<span class="sr-only">: {{ x.title }}</span></a></p></div>
          </li>
        </ul>
      </section>

      <section class="section" aria-labelledby="ok-h">
        <h2 id="ok-h">Nothing failed, and still not 100</h2>
        <p>100 is kept for a page with nothing left to do. Some things no machine can settle, so they are put on a list for a person. They are not counted as passed or as failed. Until a person has settled every one, the page stops at 99.9.</p>
        <ul class="traps">
          <li v-for="x in waiting" :key="x.trap + x.page" class="panel trap">
            <img :src="picture(x)" width="560" height="300" alt="" loading="lazy" />
            <div><h3>{{ x.title }}</h3><p>{{ x.plain }}</p><p v-if="x.fix"><strong>What to fix:</strong> {{ x.fix }}</p><p><strong>Score: <span :data-band="scoreBand(x.scores!.combined.score)">{{ fmtScore(x.scores!.combined.score) }}</span></strong></p><p v-if="x.live"><WaveLink :url="live(x)" :about="x.title" /></p><p class="small"><a :href="file(x)" rel="noopener noreferrer">The page’s code<span class="sr-only">: {{ x.title }}</span></a></p></div>
          </li>
        </ul>
        <p style="margin-top: 1.25rem">The score is about WCAG 2.1 level A and AA, the standard the law names. Even a 100 is not a statement that a page conforms to it: much of the standard can only be tested by a person using the page.</p>
      </section>

      <section class="section" aria-labelledby="self-h">
        <h2 id="self-h">Check it without us</h2>
        <ul>
          <li><strong>The engines are not ours.</strong> Alfa {{ t.engines.alfa }} is Siteimprove’s and axe-core {{ t.engines.axe }} is Deque’s. Both are open source and used here unmodified. Run either on any page and compare. One scored test is ours, and it can only lower a score: an image described by nothing but its file name, which the W3C lists as a failure (<a href="https://www.w3.org/WAI/WCAG21/Techniques/failures/F30" rel="noopener noreferrer">technique F30</a>).</li>
          <li><strong>A third engine already checks us.</strong> IBM’s <a href="https://www.ibm.com/able/toolkit/tools/" rel="noopener noreferrer">Equal Access Checker</a> tests every page after the other two. It cannot turn a failed test into a passed one. What only it reports goes to a person, and holds the page below 100 until that is settled. IBM gives it away as a browser extension, so you can run it on the same page.</li>
          <li><strong>Ask a fourth.</strong> <a href="https://wave.webaim.org/" rel="noopener noreferrer">WAVE</a>, from WebAIM, is free, has an engine of its own and has no part in a11yblick.</li>
          <li><strong>The pages are public.</strong> Open any of them above, or run them all: <code>pnpm corpus:traps</code> in <a :href="source('corpus/traps/run.ts')" rel="noopener noreferrer">the source</a>.</li>
          <li><strong>These figures cannot drift.</strong> Every release scans the trap pages again. If one is missed, or a figure on this page differs from the new run, the release’s tests fail.</li>
          <li v-if="data.act"><strong>We did not write every test.</strong> Both engines are also run on {{ fmtInt(data.act.run) }} test pages published by the W3C, which writes WCAG. Those results, misses included, are on <NuxtLink to="/trust">Can I trust this?</NuxtLink></li>
        </ul>
        <p class="small muted">Last changed <time :datetime="t.countedOn">{{ t.countedOn }}</time>. These pages show that the scanner finds the faults planted in them. They do not show that it finds every fault a page can have: no automated tool does.</p>
      </section>
    </template>
  </div>
</template>
