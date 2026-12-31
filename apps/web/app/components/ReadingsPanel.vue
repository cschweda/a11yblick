<script setup lang="ts">
// How much of a site a screen reader has read, from Voicecap's reports.
import type { SiteReadings } from "@a11yblick/db";
const props = defineProps<{ readings: SiteReadings; siteId: number }>();
const mayDownload = useMayDownload();
const reports = computed(() => props.readings.reports.map((url) => webAddress(url)).filter((url) => url !== null));
const days = computed(() => (props.readings.first === props.readings.last ? `on ${fmtDay(props.readings.last)}` : `between ${fmtDay(props.readings.first)} and ${fmtDay(props.readings.last)}`));
const sample = computed(() => props.readings.sample);
const everyKind = computed(() => sample.value?.kinds.every((k) => k.read > 0) ?? false);
</script>

<template>
  <section class="section panel" aria-labelledby="readings-h">
    <h2 id="readings-h">Read by a screen reader</h2>
    <p v-if="sample"><strong>{{ readings.screenReader }} read a sample of {{ plural(readings.pages, "page") }}, chosen to represent {{ everyKind ? "every group" : "the main groups" }} of pages in this site’s sitemap</strong>, {{ days }}. {{ readings.problemPages ? `Problems were flagged in what it said on ${plural(readings.problemPages, "page")}.` : "No problem was flagged in what it said." }}<template v-if="readings.incomplete"> On {{ plural(readings.incomplete, "more page") }} it did not reach the end.</template></p>
    <p v-else><strong>{{ readings.screenReader }} read {{ readings.pages === readings.of ? "all of" : `${fmtInt(readings.pages)} of` }} this site’s {{ plural(readings.of, "page") }}</strong>, {{ days }}. {{ readings.problemPages ? `Problems were flagged in what it said on ${plural(readings.problemPages, "page")}.` : "No problem was flagged in what it said." }}<template v-if="readings.incomplete"> On {{ plural(readings.incomplete, "more page") }} it did not reach the end.</template></p>
    <p v-if="readings.wholeList">This is not a sample: {{ readings.screenReader }} read every page on the list that Voicecap was given, {{ plural(readings.wholeList, "page") }} in all. It went through each page three times: line by line, by heading, and with the Tab key.</p>
    <p v-if="readings.reviewed"><strong>A person has reviewed what was said on {{ fmtInt(readings.reviewed) }} of the {{ plural(readings.pages, "page") }}</strong>, as recorded in Voicecap. {{ readings.reviewIssues ? `An issue found in that review stands on ${plural(readings.reviewIssues, "page")}.` : "No issue found in that review stands." }}</p>
    <template v-if="sample">
      <p>Most pages of a large site are built from a small number of templates. Pages built from one template share its headings, menus, links and components, and differ in their words. A fault in a template is on every page built from it, so a screen reader meets it on any one of them.</p>
      <p><template v-if="sample.wcagEm">The pages were chosen by <a href="https://www.w3.org/WAI/test-evaluate/conformance/wcag-em/" target="_blank" rel="noopener noreferrer">WCAG-EM<span class="sr-only"> (opens in a new tab)</span></a>, the method that the World Wide Web Consortium (W3C) publishes for evaluating a whole website by a sample. </template>Voicecap’s report records why each page was chosen<template v-if="sample.random">; {{ fmtInt(sample.random) }} were picked at random, as a check on the rest</template>. {{ readings.screenReader }} went through each page three times: line by line, by heading, and with the Tab key.</p>
      <details style="margin: 0 0 1rem">
        <summary>The {{ plural(sample.kinds.length, "group") }} of pages, and how many of each were read</summary>
        <p class="small muted" style="margin-top: 0.5rem">As Voicecap’s report gives them, from the {{ fmtInt(sample.sitePages) }} addresses in the site’s sitemap when the sample was chosen. a11yblick also finds pages that the sitemap does not list, so its own count of the site’s pages differs.</p>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Group of pages</th><th scope="col" class="num">In the sitemap</th><th scope="col" class="num">Read</th></tr></thead>
            <tbody>
              <tr v-for="(k, i) in sample.kinds" :key="i"><td class="count num">{{ i + 1 }}</td><th scope="row">{{ k.name }}</th><td class="num">{{ fmtInt(k.pages) }}</td><td class="num">{{ k.read === k.pages ? `All ${fmtInt(k.read)}` : fmtInt(k.read) }}</td></tr>
            </tbody>
          </table>
        </div>
      </details>
      <p>A sample does not show a mistake in one page’s own content, such as a missing image description. For those that software can detect, a11yblick’s engines test every page it scans.</p>
    </template>
    <details v-if="readings.notReadCount" style="margin: 0 0 1rem">
      <summary>{{ sample ? "Pages outside the sample" : `${plural(readings.notReadCount, "page is", "pages are")} not in Voicecap’s report` }}</summary>
      <p v-if="sample" class="small muted" style="margin-top: 0.5rem">{{ fmtInt(readings.notReadCount) }} of the {{ plural(readings.of, "page") }} in this site’s score. Each address counts as one page.</p>
      <p v-else class="small muted" style="margin-top: 0.5rem">Voicecap reads the pages it was given when it ran. a11yblick also follows links, so it can find newer pages, and the same page at a second address, such as a contact form opened with its subject filled in. Each address counts as one page here.</p>
      <ul>
        <li v-for="p in readings.notRead" :key="p.id" class="url"><PageLink :id="p.id" :url="p.url" /></li>
      </ul>
      <p v-if="readings.notReadCount > readings.notRead.length" class="small">The first {{ readings.notRead.length }} are shown.{{ mayDownload ? " The CSV has them all." : "" }}</p>
    </details>
    <p>Each of those pages shows what was said, under its results. <template v-for="(url, i) in reports" :key="url">{{ i ? " · " : "" }}<a :href="url" target="_blank" rel="noopener noreferrer">The Voicecap report{{ reports.length > 1 ? ` ${i + 1}` : "" }}<span class="sr-only"> (opens in a new tab)</span></a></template></p>
    <p v-if="mayDownload"><DownloadButton :to="`/api/sites/${siteId}/export/screen-reader.csv`" label="Download the list of pages" /></p>
    <p class="small muted">{{ readings.screenReader }} is a screen reader used by people who are blind or have low vision. A program, Voicecap, had it read each page and recorded its output. A recording is not in itself a review by a person, and it is not part of the score: someone must still go through what was said and decide whether the page can be understood and used. Pages may have changed since.<template v-if="readings.copyNote"> {{ readings.copyNote }}</template></p>
  </section>
</template>
