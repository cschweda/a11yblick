<script setup lang="ts">
// Content from other suppliers on every site: what fails in it, listed apart
// from what the sites themselves can fix (design §10.6).
interface Embed { host: string; name: string | null; kind: string }
interface On { id: number; url: string; title: string | null }
interface Apart extends Embed { id: number; url: string; title: string | null; elements: number; result: "fails" | "no failure" | "not scanned"; tried: boolean; verified: boolean; issues: { title: string; elements: number; criteria: string[] }[]; pages: On[] }
interface Data { sites: { id: number; name: string; scanned: boolean; elsewhere: Apart[]; fails: (Embed & { elements: number; pages: (On & { issues: { title: string; elements: number; criteria: string[] }[] })[] })[]; noFailure: (Embed & { pages: On[] })[] }[] }
const { data } = await usePageData<Data>("/api/third-party");
useHead({ title: "Third-party content" });
const mayDownload = useMayDownload();
const ORDER = ["fails", "not scanned", "no failure"];
const failing = computed(() => data.value.sites.flatMap((site) => site.fails.flatMap((s) => s.pages.map((p) => ({ site, from: s, page: p, elements: p.issues.reduce((n, i) => n + i.elements, 0) })))));
const quiet = computed(() => data.value.sites.flatMap((site) => site.noFailure.map((q) => ({ site, from: q }))));
const apart = computed(() => data.value.sites.flatMap((site) => site.elsewhere.map((c) => ({ site, c }))).sort((a, b) => Number(a.c.verified) - Number(b.c.verified) || ORDER.indexOf(a.c.result) - ORDER.indexOf(b.c.result)));
const byHand = computed(() => apart.value.filter((r) => r.c.result === "not scanned" && !r.c.verified).length);
const elements = computed(() => failing.value.reduce((n, r) => n + r.elements, 0));
const sitesWith = computed(() => new Set(failing.value.map((r) => r.site.id)).size);
const unread = computed(() => data.value.sites.filter((s) => !s.scanned));
</script>

<template>
  <div>
    <h1>Third-party content</h1>
    <section class="section panel panel-third" aria-labelledby="tp-h">
      <h2 id="tp-h"><template v-if="failing.length">{{ plural(elements, "element") }} {{ elements === 1 ? "fails" : "fail" }} in third-party content, on {{ plural(sitesWith, "site") }}</template><template v-else>The automated tests record no failure in third-party content</template></h2>
      <ThirdPartyWhose many />
      <p v-if="mayDownload"><UButton to="/api/export/third-party-content.csv" external download color="neutral" variant="outline">Download this list (CSV)</UButton></p>
      <p>A report on one site, to e-mail to the author or the head of the unit, is on that site’s own list: open it from the table below.</p>
      <p v-if="unread.length" class="small muted">Not known yet for {{ unread.map((s) => s.name).join(", ") }}: no scan has completed.</p>
    </section>
    <section v-if="failing.length" class="panel panel-third" aria-labelledby="tpf-h">
      <h2 id="tpf-h">What fails, and where</h2>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Failures in third-party content, by site and page</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Page</th><th scope="col">Site</th><th scope="col">Type of content</th><th scope="col">Who supplies it</th><th scope="col">What fails</th><th scope="col" class="r">Elements</th></tr></thead>
          <tbody>
            <tr v-for="(r, nth) in failing" :key="`${r.page.id} ${r.from.host}`">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row" class="rep-urls" style="font-weight: 400"><div v-if="r.page.title">{{ r.page.title }}</div><a :href="webAddress(r.page.url) ?? undefined" rel="noopener noreferrer">{{ r.page.url }}</a></th>
              <td><NuxtLink :to="`${sitePath(r.site.id)}/others`">{{ r.site.name }}<span class="sr-only">: its third-party content in full</span></NuxtLink></td>
              <td class="tone-third">{{ r.from.kind }}</td>
              <td>{{ r.from.name ?? r.from.host }}<div v-if="r.from.name" class="small mono">{{ r.from.host }}</div></td>
              <td class="wide"><div v-for="i in r.page.issues" :key="i.title">{{ i.title }} <span class="small muted">({{ i.criteria.join(", ") }}; {{ plural(i.elements, "element") }})</span></div></td>
              <td class="r num tone-third">{{ fmtInt(r.elements) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <section v-if="apart.length" class="panel panel-third" aria-labelledby="tpe-h">
      <h2 id="tpe-h">Content published on another service</h2>
      <p>The sites link to these items or show them. They are listed so that whoever made them, or linked to them, can find and check them. Each is also opened at its own address for a short automated test. What fails there is not in any site’s score.</p>
      <p><strong>The author of each item has to confirm that it meets WCAG 2.1 A and AA, whatever the automated test found.</strong><template v-if="byHand"> {{ plural(byHand, "item") }} could not be scanned, or {{ byHand === 1 ? "has" : "have" }} not been yet.</template></p>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Content published on another service, by site</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Content</th><th scope="col">Site</th><th scope="col">Type of content</th><th scope="col">Who supplies it</th><th scope="col">Automated test</th><th scope="col">Confirmed by its author</th><th scope="col" class="r">Elements that fail</th><th scope="col" class="r">Pages that lead to it</th></tr></thead>
          <tbody>
            <tr v-for="(r, nth) in apart" :key="`${r.site.id} ${r.c.id}`">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row" class="rep-urls" style="font-weight: 400"><div v-if="r.c.title">{{ r.c.title }}</div><a :href="webAddress(r.c.url) ?? undefined" rel="noopener noreferrer">{{ r.c.url }}</a></th>
              <td><NuxtLink :to="`${sitePath(r.site.id)}/others`">{{ r.site.name }}<span class="sr-only">: its third-party content in full</span></NuxtLink></td>
              <td class="tone-third">{{ r.c.kind }}</td>
              <td>{{ r.c.name }}</td>
              <td class="wide"><strong v-if="r.c.result === 'not scanned'">{{ r.c.tried ? "Could not be scanned" : "Not scanned yet" }}</strong><template v-else-if="r.c.result === 'no failure'">No failure recorded</template><div v-for="i in r.c.issues" :key="i.title">{{ i.title }} <span class="small muted">({{ i.criteria.join(", ") }}; {{ plural(i.elements, "element") }})</span></div></td>
              <td>{{ r.c.verified ? "Yes: passed by hand" : "Not yet" }}</td>
              <td class="r num" :class="r.c.elements ? 'tone-third' : ''">{{ r.c.result === "not scanned" ? "–" : fmtInt(r.c.elements) }}</td>
              <td class="r num">{{ fmtInt(r.c.pages.length) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <section v-if="quiet.length" class="panel" aria-labelledby="tpq-h">
      <h2 id="tpq-h">Third-party content with no failure recorded</h2>
      <p>Automated tests cover only part of WCAG, so this does not show that the content is accessible. Its supplier can be asked for an Accessibility Conformance Report.</p>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Third-party content with no failure recorded, by site</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Who supplies it</th><th scope="col">Site</th><th scope="col">Pages</th></tr></thead>
          <tbody>
            <tr v-for="(r, nth) in quiet" :key="`${r.site.id} ${r.from.host}`">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row">{{ r.from.name ?? r.from.host }}<div v-if="r.from.name" class="small mono" style="font-weight: 400">{{ r.from.host }}</div></th>
              <td><NuxtLink :to="`${sitePath(r.site.id)}/others`">{{ r.site.name }}</NuxtLink></td>
              <td class="rep-urls"><div v-for="p in r.from.pages.slice(0, 5)" :key="p.id"><a :href="webAddress(p.url) ?? undefined" rel="noopener noreferrer">{{ p.url }}</a></div><div v-if="r.from.pages.length > 5" class="small muted">and {{ plural(r.from.pages.length - 5, "more page") }}, in the CSV and on the site’s own list</div></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
