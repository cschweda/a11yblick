<script setup lang="ts">
// How much of a site a screen reader has read, from Voicecap's reports.
import type { SiteReadings } from "@a11yblick/db";
const props = defineProps<{ readings: SiteReadings; siteId: number }>();
const mayDownload = useMayDownload();
const reports = computed(() => props.readings.reports.map((url) => webAddress(url)).filter((url) => url !== null));
const days = computed(() => (props.readings.first === props.readings.last ? `on ${fmtDay(props.readings.last)}` : `between ${fmtDay(props.readings.first)} and ${fmtDay(props.readings.last)}`));
</script>

<template>
  <section class="section panel" aria-labelledby="readings-h">
    <h2 id="readings-h">Read by a screen reader</h2>
    <p><strong>{{ readings.screenReader }} read {{ fmtInt(readings.pages) }} of this site’s {{ plural(readings.of, "page") }}</strong>, {{ days }}. {{ readings.problemPages ? `Problems were flagged in what it said on ${plural(readings.problemPages, "page")}.` : "No problem was flagged in what it said." }}<template v-if="readings.incomplete"> On {{ plural(readings.incomplete, "more page") }} it did not reach the end.</template></p>
    <details v-if="readings.notReadCount" style="margin: 0 0 1rem">
      <summary>{{ plural(readings.notReadCount, "page is", "pages are") }} not in Voicecap’s report</summary>
      <p class="small muted" style="margin-top: 0.5rem">Voicecap reads the pages it was given when it ran. a11yblick also follows links, so it can find newer pages, and the same page at a second address, such as a contact form opened with its subject filled in. Each address counts as one page here.</p>
      <ul>
        <li v-for="p in readings.notRead" :key="p.id" class="url"><PageLink :id="p.id" :url="p.url" /></li>
      </ul>
      <p v-if="readings.notReadCount > readings.notRead.length" class="small">The first {{ readings.notRead.length }} are shown.{{ mayDownload ? " The CSV has them all." : "" }}</p>
    </details>
    <p>Each of those pages shows what was said, under its results. <template v-for="(url, i) in reports" :key="url">{{ i ? " · " : "" }}<a :href="url" target="_blank" rel="noopener noreferrer">The Voicecap report{{ reports.length > 1 ? ` ${i + 1}` : "" }}<span class="sr-only"> (opens in a new tab)</span></a></template><template v-if="mayDownload"> · <a :href="`/api/sites/${siteId}/export/screen-reader.csv`">Download the list of pages (CSV)</a></template></p>
    <p class="small muted">{{ readings.screenReader }} is a screen reader used by people who are blind or have low vision. A program, Voicecap, had it read each page and recorded its output. That recording is not a review by a person, and it is not part of the score: someone must still listen to the results and decide whether the page can be understood and used. Pages may have changed since.<template v-if="readings.copyNote"> {{ readings.copyNote }}</template></p>
  </section>
</template>
