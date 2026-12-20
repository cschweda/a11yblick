<script setup lang="ts">
import type { PageDetail } from "@a11yblick/db";

const id = Number(useRoute().params.id);
interface Shot {
  at: string;
  scanId: number;
  width: number;
  height: number;
  cut: boolean;
  unmarked: number;
  marks: { n: number; path: string }[];
}
const { data } = await usePageData<{ site: { id: number; name: string }; canEdit: boolean; page: PageDetail; shot: Shot | null }>(`/api/pages/${id}`);
const numberOf = (path: string | null) => (path ? (data.value.shot?.marks.find((m) => m.path === path)?.n ?? null) : null);
const page = computed(() => data.value.page);
const open = computed(() => page.value.findings.filter((f) => f.state === "open"));
const groups = computed(() => {
  const byIssue = new Map<number, { first: (typeof open.value)[number]; all: typeof open.value }>();
  for (const f of open.value) {
    const g = byIssue.get(f.issueId);
    if (g) g.all.push(f);
    else byIssue.set(f.issueId, { first: f, all: [f] });
  }
  // What counts toward the score comes first.
  return [...byIssue.values()].sort((a, b) => Number(b.first.scored) - Number(a.first.scored));
});
const failing = computed(() => page.value.criteria.filter((c) => c.outcome === "failed"));
const titleOf = (url: string) => {
  try {
    const u = new URL(url);
    return u.pathname + u.search || "/";
  } catch {
    return url;
  }
};
</script>

<template>
  <div>
    <SiteHead :site="data.site" :title="titleOf(page.url)" />
    <section class="section">
      <p class="mono" style="overflow-wrap: anywhere"><a :href="page.url" rel="noreferrer">{{ page.url }}</a></p>
      <dl class="facts" style="margin-top: 1.25rem">
        <div><dt>Status</dt><dd style="font-weight: 600"><StateWord :value="page.row.status" /></dd><dd class="small muted">{{ page.row.included ? "In the score" : "Not in the score" }}</dd></div>
        <div><dt>Criteria failing</dt><dd class="figure">{{ fmtInt(failing.length) }}</dd></div>
        <div><dt>Open issues</dt><dd class="figure">{{ fmtInt(page.row.openIssues) }}</dd></div>
        <div><dt>Needs review</dt><dd class="figure">{{ fmtInt(page.row.needsReview) }}</dd></div>
        <div><dt>Last scanned</dt><dd class="small"><AppTime :at="page.row.lastScanned" /></dd></div>
      </dl>
      <p v-if="data.canEdit" style="margin-top: 1.5rem"><NuxtLink :to="{ path: `/sites/${data.site.id}/check`, query: { url: page.url } }">Check this page now</NuxtLink> to see whether a fix worked, without waiting for a scan.</p>
    </section>

    <section class="section" aria-labelledby="found-h">
      <h2 id="found-h">Open on this page</h2>
      <p v-if="open.length === 0" class="muted">Nothing is open on this page.</p>
      <div v-else class="tablewrap">
        <table class="t">
          <thead>
            <tr><th scope="col">Issue</th><th scope="col">Elements</th><th scope="col">Success criteria</th><th scope="col">Engines</th><th scope="col">Whose</th></tr>
          </thead>
          <tbody>
            <tr v-for="g in groups" :key="g.first.issueId">
              <th scope="row"><NuxtLink :to="`/issues/${g.first.issueId}`">{{ g.first.title }}</NuxtLink><div v-if="!g.first.scored" class="small" style="font-weight: 400"><span class="tag">Not scored</span></div></th>
              <td class="wide">
                <span class="mono" style="overflow-wrap: anywhere">{{ g.first.nodePath ?? "The page as a whole" }}</span> <span v-if="numberOf(g.first.nodePath)" class="tag">Number {{ numberOf(g.first.nodePath) }} in the picture</span><pre v-if="g.first.snippet" class="snippet">{{ g.first.snippet }}</pre>
                <details v-if="g.all.length > 1" style="margin-top: 0.5rem">
                  <summary>{{ g.all.length - 1 }} more {{ g.all.length === 2 ? "element" : "elements" }}<span class="sr-only"> with “{{ g.first.title }}”</span></summary>
                  <div v-for="f in g.all.slice(1)" :key="f.id" style="margin-top: 0.6rem"><span class="mono" style="overflow-wrap: anywhere">{{ f.nodePath ?? "The page as a whole" }}</span><pre v-if="f.snippet" class="snippet">{{ f.snippet }}</pre></div>
                </details>
              </td>
              <td class="num">{{ g.first.criteria.join(", ") || "—" }}</td>
              <td>{{ agreementWord(g.first.agreement) }}</td>
              <td>{{ ownerWord(g.first.owner) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-if="data.shot" class="section" aria-labelledby="shot-h">
      <h2 id="shot-h">The page as it was scanned</h2>
      <p class="muted" style="max-width: 60rem">
        Taken <AppTime :at="data.shot.at" />, during <NuxtLink :to="`/scans/${data.shot.scanId}`">that scan</NuxtLink>.
        {{ data.shot.marks.length === 0 ? "Nothing is outlined." : data.shot.marks.length === 1 ? "One failing element is outlined and numbered." : `${data.shot.marks.length} failing elements are outlined and numbered.` }}
        <template v-if="data.shot.unmarked > 0">{{ data.shot.unmarked }} more could not be shown: {{ data.shot.cut ? "they are further down the page than the picture goes, " : "" }}hidden, or inside a frame.</template>
        Form fields, email addresses and phone numbers were blocked out in grey before the picture was taken.
      </p>
      <ShotView :page-id="page.id" :width="data.shot.width" :height="data.shot.height" :version="data.shot.at" :alt="`The page as it was scanned${data.shot.marks.length ? `, with ${data.shot.marks.length === 1 ? 'one failing element' : `${data.shot.marks.length} failing elements`} outlined and numbered` : ''}. Each element is described in the table above.`" />
    </section>

    <section class="section" aria-labelledby="cmp-h">
      <h2 id="cmp-h">Alfa and axe-core, side by side</h2>
      <EngineComparison :rows="page.comparison" :site-id="data.site.id" />
    </section>

    <section v-if="page.review.length" class="section" aria-labelledby="rev-h">
      <h2 id="rev-h">Needs review</h2>
      <p class="muted">What neither engine could settle on this page. <NuxtLink :to="`/sites/${data.site.id}/review`">Judge these</NuxtLink></p>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <thead><tr><th scope="col">Check</th><th scope="col">Element</th><th scope="col">Why it is uncertain</th><th scope="col">Verdict</th></tr></thead>
          <tbody>
            <tr v-for="r in page.review" :key="r.id">
              <th scope="row"><NuxtLink :to="{ path: `/sites/${data.site.id}/review`, query: { onpage: page.id } }">{{ r.title }}</NuxtLink></th>
              <td class="wide"><span class="mono" style="overflow-wrap: anywhere">{{ r.nodePath ?? "The page as a whole" }}</span></td>
              <td>{{ agreementWord(r.agreement) }}</td>
              <td><StateWord :value="r.verdict" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="section" aria-labelledby="crit-h">
      <h2 id="crit-h">Success criteria on this page</h2>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <thead><tr><th scope="col">Criterion</th><th scope="col">Level</th><th scope="col">Outcome</th></tr></thead>
          <tbody>
            <tr v-for="c in page.criteria" :key="c.id">
              <th scope="row"><NuxtLink :to="`/sites/${data.site.id}/criteria#sc-${c.id}`"><span class="num">{{ c.id }}</span> {{ c.title }}</NuxtLink></th>
              <td>{{ c.level }}</td>
              <td><StateWord :value="c.outcome === 'failed' ? 'failing' : c.outcome" /></td>
            </tr>
            <tr v-if="page.criteria.length === 0"><td colspan="3">No result on record.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="section" aria-labelledby="hist-h">
      <h2 id="hist-h"><span id="history"></span>Scan history</h2>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <thead><tr><th scope="col">When</th><th scope="col">Scan</th><th scope="col">Page status</th><th scope="col">Note</th></tr></thead>
          <tbody>
            <tr v-for="h in page.history" :key="h.scanId">
              <th scope="row"><AppTime :at="h.at" /></th>
              <td><NuxtLink :to="`/scans/${h.scanId}`">{{ scanTypeWord(h.scanType) }}, {{ scanStateWord(h.scanState) }}</NuxtLink></td>
              <td><StateWord :value="h.status" /></td>
              <td><template v-if="h.status !== 'scanned'">{{ whyNotRead(h.status, h.reason, h.httpStatus) }}<span v-if="h.reason" class="small muted mono" style="display: block; overflow-wrap: anywhere">{{ h.reason }}</span></template><span v-if="h.httpStatus" class="muted"> HTTP {{ h.httpStatus }}</span></td>
            </tr>
            <tr v-if="page.history.length === 0"><td colspan="4">Not scanned yet.</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
