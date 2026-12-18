<script setup lang="ts">
import type { PageDetail } from "@a11yblick/db";

const id = Number(useRoute().params.id);
const { data } = await usePageData<{ site: { id: number; name: string }; canEdit: boolean; page: PageDetail }>(`/api/pages/${id}`);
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
                <span class="mono" style="overflow-wrap: anywhere">{{ g.first.nodePath ?? "The page as a whole" }}</span><pre v-if="g.first.snippet" class="snippet">{{ g.first.snippet }}</pre>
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

    <section class="section" aria-labelledby="cmp-h">
      <h2 id="cmp-h">Alfa and axe-core, side by side</h2>
      <EngineComparison :rows="page.comparison" />
    </section>

    <section v-if="page.review.length" class="section" aria-labelledby="rev-h">
      <h2 id="rev-h">Needs review</h2>
      <p class="muted">What neither engine could settle on this page. <NuxtLink :to="`/sites/${data.site.id}/review`">Judge these</NuxtLink></p>
      <div class="tablewrap">
        <table class="t">
          <thead><tr><th scope="col">Check</th><th scope="col">Element</th><th scope="col">Why it is uncertain</th><th scope="col">Verdict</th></tr></thead>
          <tbody>
            <tr v-for="r in page.review" :key="r.id">
              <th scope="row">{{ r.title }}</th>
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
      <div class="tablewrap">
        <table class="t">
          <thead><tr><th scope="col">Criterion</th><th scope="col">Level</th><th scope="col">Outcome</th></tr></thead>
          <tbody>
            <tr v-for="c in page.criteria" :key="c.id">
              <th scope="row"><span class="num">{{ c.id }}</span> {{ c.title }}</th>
              <td>{{ c.level }}</td>
              <td><StateWord :value="c.outcome === 'failed' ? 'failing' : c.outcome" /></td>
            </tr>
            <tr v-if="page.criteria.length === 0"><td colspan="3">No result on record.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="section" aria-labelledby="hist-h">
      <h2 id="hist-h">Scan history</h2>
      <div class="tablewrap">
        <table class="t">
          <thead><tr><th scope="col">When</th><th scope="col">Scan</th><th scope="col">Page status</th><th scope="col">Note</th></tr></thead>
          <tbody>
            <tr v-for="h in page.history" :key="h.scanId">
              <th scope="row"><AppTime :at="h.at" /></th>
              <td><NuxtLink :to="`/scans/${h.scanId}`">{{ scanTypeWord(h.scanType) }}, {{ scanStateWord(h.scanState) }}</NuxtLink></td>
              <td><StateWord :value="h.status" /></td>
              <td>{{ h.reason ?? "" }}<span v-if="h.httpStatus" class="muted"> HTTP {{ h.httpStatus }}</span></td>
            </tr>
            <tr v-if="page.history.length === 0"><td colspan="4">Not scanned yet.</td></tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
