<script setup lang="ts">
import type { PublicSitePage } from "@a11yblick/db";
import config from "../../../../../a11yblick.config.ts";

// One site's own public page (design §10.5), for a link on the site itself.
// Everything on it is on the public summary too, and it can change nothing:
// no finding is shown here, and none is sent to this page.
const help = useHelp();
const name = String(useRoute().params.site ?? "");
const { data, reread } = await usePageData<PublicSitePage>(`/api/public/summary/${encodeURIComponent(name)}`);
// The page follows the site while it is open. What updates by itself can be paused (WCAG 2.2.2).
const paused = ref(false);
let stop: (() => void) | undefined;
onMounted(() => (stop = keepFresh(() => config.publicSummary.everyMs, () => !paused.value && !document.hidden, reread)));
onBeforeUnmount(() => stop?.());
const s = computed(() => data.value);
const site = computed(() => s.value.site);
const tz = useTimeZone();
const words = computed(() => inWords({ ...site.value, pagesIncluded: site.value.pages }, (at) => fmtDate(at, tz.value, "date")));
useHead({ title: () => `${site.value.name}: website accessibility`, meta: [{ name: "robots", content: "noindex" }] });
const { root } = usePubFolds();
</script>

<template>
  <div ref="root" class="pub pub-one">
    <p class="small pub-back"><NuxtLink to="/summary">All websites</NuxtLink></p>
    <div class="pub-hero">
      <div class="pub-block">
        <p class="label"><span>{{ s.owner || "Website accessibility" }}</span><span>WCAG 2.1 A/AA</span></p>
        <h1 class="display">{{ site.name }}: website accessibility</h1>
        <p class="lede">The web pages of this site are tested, at intervals, against WCAG 2.1, Levels A and AA. This page gives the present result, how it has changed, and how the testing is done. A score reports automated tests, and does not show that a site is free of barriers.</p>
      </div>
      <div class="pub-outline">
        <dl class="tiles">
          <div><dt>web pages tested</dt><dd class="tile-n">{{ fmtInt(site.pages) }}</dd></div>
          <div><dt>times checked</dt><dd class="tile-n">{{ fmtInt(site.scans) }}</dd></div>
          <div><dt>last checked</dt><dd class="tile-n"><AppTime v-if="site.lastScanAt" :at="site.lastScanAt" format="date" /><template v-else>Not yet</template></dd></div>
        </dl>
        <p class="mono pub-where"><a :href="site.address">{{ site.address }}</a></p>
        <div class="actions" style="align-items: center; margin-top: 0.75rem">
          <p class="small muted" style="margin: 0">{{ paused ? "Updates are paused." : `This page checks for new figures every ${config.publicSummary.everyMs / 1000} seconds.` }}</p>
          <UButton type="button" color="neutral" variant="outline" size="xs" @click="paused = !paused">{{ paused ? "Resume updates" : "Pause updates" }}</UButton>
        </div>
      </div>
    </div>

    <section v-if="words.length" class="section" aria-labelledby="words-h">
      <h2 id="words-h" class="pub-h">Where the site stands</h2>
      <dl class="pub-words">
        <div v-for="w in words" :key="w.heading"><dt>{{ w.heading }}</dt><dd>{{ w.text }}</dd></div>
      </dl>
    </section>

    <PublicSite :site="site" :owner="s.owner" whole />

    <HumanReview />

    <section class="section panel" aria-labelledby="done-h">
      <h2 id="done-h" class="pub-h">How the testing is done</h2>
      <div class="pub-two">
        <div>
          <h3>Two engines test every page that is read</h3>
          <p><span class="eng" data-engine="alfa">Alfa</span><template v-if="s.engines">&nbsp;{{ s.engines.alfa }}</template>, by Siteimprove, and <span class="eng" data-engine="axe">axe-core</span><template v-if="s.engines">&nbsp;{{ s.engines.axe }}</template>, by Deque, are separate and open source. One WCAG 2.1 A or AA requirement on one web page is one test. A failure found by either engine counts, with two published exceptions. <NuxtLink to="/summary#made-h">How the two are combined</NuxtLink></p>
          <p>What the engines cannot decide is referred to a person. It counts as not yet passed until a person has judged it a pass.</p>
        </div>
        <div>
          <h3>Whether the scores are what the scans found</h3>
          <RecordNote :record="s.record" />
          <p>No score is typed in. Once a day, the stored result of every page is compared with the log that was written when the page was scanned. <NuxtLink to="/verification">Score verification</NuxtLink> explains this. Anyone can test any page of this site with another checker: <a :href="`https://wave.webaim.org/report#/${site.address}`" rel="noopener noreferrer">open its home page in WAVE</a>.</p>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="barrier-h">
      <h2 id="barrier-h" class="pub-h">A problem using the site</h2>
      <p>To report something on the site that is difficult or impossible to use, contact the organization through <a :href="site.address">the site itself</a>.</p>
      <p v-if="help">For access to the detailed findings, or with a question about this page, please file a ticket with {{ help }}.</p>
      <p v-else-if="s.contact.name || s.contact.email">For the detailed findings, or with a question about this page, please contact <strong>{{ s.contact.name }}</strong><template v-if="s.contact.email"><span v-if="s.contact.name">, </span><a :href="`mailto:${s.contact.email}`">{{ s.contact.email }}</a></template>.</p>
    </section>
    <p class="small muted" style="padding-bottom: 2rem">Measured with a11yblick, open-source software that is not affiliated with Siteimprove or Deque.</p>
  </div>
</template>
