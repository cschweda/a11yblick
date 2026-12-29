<script setup lang="ts">
// What other companies' content on a site's pages fails, for whoever chose
// that content and for the company behind it. The people who run the site
// cannot change it: that is the first thing said.
import type { OthersReport } from "@a11yblick/db";

const props = defineProps<{ site: string; sources: OthersReport["sources"]; noFailure: OthersReport["noFailure"]; /** where the pictures are; the app's own when left out */ pictures?: string }>();
const nameOf = (s: { name: string | null; host: string }) => s.name ?? s.host;
const times = (n: number) => plural(n, "element");
const from = (id: number) => (props.pictures ? `${props.pictures}/${id}` : undefined);
</script>

<template>
  <div>
    <article v-for="s in sources" :key="s.host" class="panel panel-third rep-item" :aria-labelledby="`from-${s.host}`">
      <h3 :id="`from-${s.host}`" class="pub-h">Content from {{ nameOf(s) }}</h3>
      <p class="tone-third small"><strong>Third-party content: {{ s.kind.toLowerCase() }}</strong></p>
      <p><strong>{{ times(s.elements) }} in this content {{ s.elements === 1 ? "fails" : "fail" }} the tests, on {{ plural(s.pages.length, "page") }} of {{ site }}.</strong> The content is supplied by <span class="mono">{{ s.host }}</span> and shown inside {{ s.pages.length === 1 ? "the page" : "these pages" }}. Only whoever made or supplies it can fix it: nothing in {{ site }}’s own content or code can.</p>
      <section v-for="p in s.pages" :key="p.id" class="rep-page" :aria-label="`${nameOf(s)} on ${p.url}`">
        <h4>On this page</h4>
        <p v-if="p.title" style="margin-bottom: 0">{{ p.title }}</p>
        <p class="rep-urls"><a :href="webAddress(p.url) ?? undefined" rel="noopener noreferrer">{{ p.url }}</a></p>
        <template v-if="p.picture">
          <ShotView :page-id="p.picture.pageId" :width="p.picture.width" :height="p.picture.height" :version="p.picture.at" :focus="p.picture" :from="from(p.picture.pageId)" outline entire :alt="`The content from ${nameOf(s)}, outlined in blue, in a picture of the page.`" />
          <p class="small muted">The page as it was on <AppTime :at="p.picture.at" format="date" />. The first content from {{ s.host }} on it is outlined in blue. Other outlines, if there are any, mark other results of the scan.</p>
        </template>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">What the content from {{ nameOf(s) }} fails on {{ p.url }}</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">What fails</th><th scope="col">Elements</th><th scope="col">WCAG 2.1</th><th scope="col">What has to change in this content</th></tr></thead>
            <tbody>
              <tr v-for="(f, nth) in p.failures" :key="f.check">
                <td class="count num">{{ fmtInt(nth + 1) }}</td>
                <th scope="row" class="wide">{{ f.title }}<p class="small" style="font-weight: 400; margin: 0.25rem 0 0">{{ f.wrong }}</p>
                  <details v-if="f.said.length" class="small" style="font-weight: 400"><summary>What the test program reported</summary><ul class="plainlist"><li v-for="m in f.said" :key="m" class="mono" style="overflow-wrap: anywhere">{{ m }}</li></ul></details>
                </th>
                <td class="num">{{ fmtInt(f.elements) }}</td>
                <td><div v-for="c in f.criteria" :key="c.id"><a :href="c.understanding" rel="noopener noreferrer">{{ c.id }} {{ c.title }}</a> ({{ c.level }})</div></td>
                <td class="wide">{{ f.fix }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="p.ownToo" class="small">This page also has failures of its own, which are for the people who run {{ site }} to fix and are not listed here.</p>
      </section>
      <!-- The app's own screen puts its notes here; the report sent by link has none. -->
      <slot name="notes" :host="s.host" :who="nameOf(s)" />
    </article>
    <section v-if="noFailure.length" class="panel" aria-labelledby="quiet-h">
      <h3 id="quiet-h" style="margin-top: 0">Other content from elsewhere, with no failure recorded</h3>
      <p>Automated tests cover only part of WCAG, so this does not show that the content is accessible. Its supplier can be asked for an Accessibility Conformance Report.</p>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Other content from elsewhere</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">From</th><th scope="col">Pages</th></tr></thead>
          <tbody><tr v-for="(q, nth) in noFailure" :key="q.host"><td class="count num">{{ fmtInt(nth + 1) }}</td><th scope="row">{{ nameOf(q) }}<div v-if="q.name" class="small mono" style="font-weight: 400">{{ q.host }}</div><slot name="quiet" :host="q.host" :who="nameOf(q)" /></th><td class="rep-urls"><div v-for="p in q.pages.slice(0, 10)" :key="p.id"><a :href="webAddress(p.url) ?? undefined" rel="noopener noreferrer">{{ p.url }}</a></div><div v-if="q.pages.length > 10" class="small muted">and {{ plural(q.pages.length - 10, "more page") }}</div></td></tr></tbody>
        </table>
      </div>
    </section>
  </div>
</template>
