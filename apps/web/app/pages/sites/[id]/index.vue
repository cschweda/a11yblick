<script setup lang="ts">
import type { SiteOverview, SiteStatus, SpotCheck } from "@a11yblick/db";

const id = Number(useRoute().params.id);
const { data, refresh } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; canEdit: boolean; isAdmin: boolean; overview: SiteOverview; status: SiteStatus; spotChecks: SpotCheck[] }>(`/api/sites/${id}`);
const { statuses } = useLive();
const status = computed(() => statuses.value[id] ?? data.value.status);
const o = computed(() => data.value.overview);

// When the scan ends the numbers are settled: read them again.
watch(
  () => status.value.current?.scanId ?? null,
  (now, before) => {
    if (before !== null && now !== before) void refresh();
  },
);

const message = ref("");
const error = ref("");
const busy = ref("");
async function act(what: string, path: string, body: Record<string, unknown>, said: string) {
  busy.value = what;
  error.value = "";
  message.value = "";
  try {
    await api(path, { method: "POST", body });
    message.value = said;
    await refresh();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = "";
  }
}
const scan = (type: "full" | "incremental") => act(type, `/api/sites/${id}/scan`, { type }, status.value.current ? `A${type === "incremental" ? "n" : ""} ${type} scan will start when the current one ends.` : `A${type === "incremental" ? "n" : ""} ${type} scan has been requested. It starts within a few seconds.`);

const total = computed(() => o.value.score.passed + o.value.score.failed);
const markers = computed(() => o.value.trend.map((p, i) => (p.versionChange ? i : -1)).filter((i) => i >= 0));
const changes = computed(() => o.value.trend.filter((p) => p.versionChange || p.cause === "review").slice(-5).reverse());
const levelShare = (l: { passed: number; failed: number; needsReview: number }) => {
  const all = l.passed + l.failed + l.needsReview || 1;
  return { passed: (l.passed / all) * 100, failed: (l.failed / all) * 100, review: (l.needsReview / all) * 100 };
};
const engineRows = computed(() => {
  const e = o.value.engines;
  const share = (n: number) => (e.failed ? (n / e.failed) * 100 : 0);
  return {
    failed: e.failed,
    rows: [
      { label: "Alfa and axe-core, on the same element", note: "Both engines failed it.", engine: "both", n: e.both, share: share(e.both) },
      { label: "Alfa and axe-core, on different elements", note: "Each found a failure the other did not.", engine: "", n: e.separately, share: share(e.separately) },
      { label: "Alfa only", note: "axe-core passed it, could not tell, or has no rule for it.", engine: "alfa", n: e.alfaOnly, share: share(e.alfaOnly) },
      { label: "axe-core only", note: "Alfa passed it, could not tell, or has no rule for it.", engine: "axe", n: e.axeOnly, share: share(e.axeOnly) },
    ].filter((row) => row.n > 0 || row.engine !== ""),
  };
});
const reviewRows = computed(() => Object.entries(o.value.reviewByLabel).filter(([, n]) => n > 0));
</script>

<template>
  <div>
    <SiteHead :site="data.site" />

    <section class="section" aria-labelledby="score-h">
      <div class="grid12">
        <div class="col-7">
          <h2 id="score-h" class="label" style="font-size: 0.8125rem">Automated WCAG 2.1 AA score</h2>
          <p class="score">{{ fmtScore(o.score.score) }}</p>
          <p v-if="o.score.score === null" class="lede" style="margin-top: 1.25rem">{{ o.score.why ?? "There is no score yet." }}</p>
          <p v-else class="muted" style="margin-top: 1.25rem">
            Out of 100. Of <span class="num">{{ fmtInt(total) }}</span> checks of a success criterion on a page that both engines could settle, <span class="num">{{ fmtInt(o.score.passed) }}</span> passed and <span class="num">{{ fmtInt(o.score.failed) }}</span> failed, across {{ plural(o.score.pagesIncluded, "scanned page") }}.
          </p>
          <div style="margin-top: 1.75rem; max-width: 40rem">
            <TrendLine :points="o.trend.map((p) => p.score)" :markers="markers" :height="84" />
            <p class="small muted" style="margin-top: 0.4rem">
              The score each time it was settled, oldest to newest.<template v-if="markers.length"> A dashed line marks a change of engine, rule map or formula: a step there is the tools moving, not the site.</template>
            </p>
          </div>
        </div>
        <div class="col-5">
          <dl class="facts">
            <div>
              <dt>Needs review</dt>
              <dd><NuxtLink :to="`/sites/${id}/review`" class="figure plain">{{ fmtInt(o.needsReview) }}</NuxtLink></dd>
              <dd class="small muted">Results neither engine could settle. They are not in the score.</dd>
            </div>
            <div>
              <dt>Pages in the score</dt>
              <dd class="figure">{{ fmtInt(o.score.pagesIncluded) }}</dd>
              <dd v-if="o.score.pagesExcluded" class="small muted">
                {{ plural(o.score.pagesExcluded, "page") }} left out:
                <span v-for="(e, i) in o.score.excluded" :key="e.status">{{ i ? ", " : "" }}{{ fmtInt(e.pages) }} {{ stateOf(e.status).word.toLowerCase() }}</span>. <NuxtLink :to="`/sites/${id}/pages?sort=status`">See them</NuxtLink>
              </dd>
            </div>
            <div>
              <dt>Marked false positive</dt>
              <dd class="figure">{{ fmtInt(o.falsePositiveIssues) }}</dd>
              <dd class="small muted">{{ o.falsePositiveIssues === 1 ? "Issue" : "Issues" }} a reviewer took out of the score ({{ plural(o.score.falsePositives, "result") }}). <NuxtLink :to="`/sites/${id}/issues?state=false-positive`">Audit them</NuxtLink></dd>
            </div>
            <div>
              <dt>Confirmed by a person</dt>
              <dd class="figure">{{ fmtInt(o.confirmedByReview) }}</dd>
              <dd class="small muted">Uncertain results a reviewer judged to be failures. Counted here; never in the automated score.</dd>
            </div>
          </dl>
          <p v-if="o.stale.results" class="notice small" style="margin-top: 1.5rem">{{ plural(o.stale.results, "page's result", "pages' results") }} in the score {{ o.stale.results === 1 ? "is" : "are" }} more than {{ o.stale.days }} days old.</p>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="scans-h">
      <div class="grid12">
        <div class="col-7">
          <h2 id="scans-h">Scans</h2>
          <ScanStatus :status="status" detailed />
        </div>
        <div v-if="data.canEdit" class="col-5">
          <h3>Scan now</h3>
          <div style="display: flex; flex-wrap: wrap; gap: 0.75rem">
            <UButton :disabled="!!busy" @click="scan('incremental')">Incremental scan</UButton>
            <UButton color="neutral" variant="outline" :disabled="!!busy" @click="scan('full')">Full scan</UButton>
            <UButton v-if="status.current?.state === 'paused'" color="neutral" variant="outline" :disabled="!!busy" @click="act('resume', `/api/sites/${id}/resume`, {}, 'The scan is going again.')">Resume</UButton>
            <UButton v-if="status.queued" color="neutral" variant="ghost" :disabled="!!busy" @click="act('cq', `/api/sites/${id}/cancel`, { what: 'queued' }, 'The waiting scan was cancelled.')">Cancel the waiting scan</UButton>
            <UButton v-if="status.current && data.isAdmin" color="neutral" variant="ghost" :disabled="!!busy" @click="act('cr', `/api/sites/${id}/cancel`, { what: 'running' }, 'The scan is being cancelled.')">Cancel the running scan</UButton>
          </div>
          <p class="hint">An incremental scan re-reads pages that changed and pages with open issues. A full scan reads every page. Either way, the score moves only when the scan completes.</p>
          <p v-if="message" class="notice-quiet small" role="status">{{ message }}</p>
          <p v-if="error" class="error small" role="alert">{{ error }}</p>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="fix-h">
      <h2 id="fix-h">Fix first</h2>
      <p class="muted">Open issues in order of what fixing each would add to the score. Where several issues fail the same criterion on the same pages, the gain comes only when all of them are fixed, and is shown for the group.</p>
      <p v-if="o.fixFirst.length === 0" class="lede">{{ o.score.score === null ? "Nothing to show until a scan completes." : "No open issue is holding the score down." }}</p>
      <div v-else class="tablewrap">
        <table class="t">
          <thead>
            <tr>
              <th scope="col">Issue</th>
              <th scope="col">Success criteria</th>
              <th scope="col">Whose</th>
              <th scope="col" class="r">Pages</th>
              <th scope="col" class="r">Points if fixed</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="f in o.fixFirst" :key="f.issueId">
              <th scope="row" class="wide"><NuxtLink :to="`/issues/${f.issueId}`">{{ f.title }}</NuxtLink></th>
              <td class="num">{{ f.criteria.join(", ") || "—" }}</td>
              <td>{{ ownerWord(f.owner) }}</td>
              <td class="r">{{ fmtInt(f.pages) }}</td>
              <td class="r">
                <strong>{{ fmtPoints(f.alone) }}</strong>
                <div v-if="f.together && f.together.points > f.alone" class="small muted">{{ fmtPoints(f.together.points) }} with the {{ f.together.issues - 1 }} other{{ f.together.issues - 1 === 1 ? "" : "s" }} on {{ f.together.criterion }}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p style="margin-top: 1rem"><NuxtLink :to="`/sites/${id}/issues`">All issues</NuxtLink></p>
    </section>

    <section class="section" aria-labelledby="levels-h">
      <div class="grid12">
        <div class="col-6">
          <h2 id="levels-h">By conformance level</h2>
          <div v-for="level in (['A', 'AA'] as const)" :key="level" style="margin-bottom: 1.5rem">
            <h3>Level {{ level }}</h3>
            <div class="bar" aria-hidden="true">
              <span class="a" :style="{ width: `${levelShare(o.levels[level]).passed}%` }" /><span class="c" :style="{ width: `${levelShare(o.levels[level]).failed}%` }" /><span class="b" :style="{ width: `${levelShare(o.levels[level]).review}%` }" />
            </div>
            <p class="small" style="margin-top: 0.4rem"><span class="num">{{ fmtInt(o.levels[level].passed) }}</span> passed · <span class="num">{{ fmtInt(o.levels[level].failed) }}</span> failed · <span class="num">{{ fmtInt(o.levels[level].needsReview) }}</span> need review</p>
          </div>
          <p><NuxtLink :to="`/sites/${id}/criteria`">Every success criterion</NuxtLink> · <NuxtLink :to="`/sites/${id}/issues`">Issues by success criterion</NuxtLink></p>
          <p class="small"><a :href="`/api/sites/${id}/export/report.csv`">Download the full report (CSV)</a>: every open issue, page and element, with its success criterion and how to fix it.</p>
        </div>
        <div class="col-6">
          <h2>Two engines, one score</h2>
          <p class="muted">Every page is tested by Alfa and by axe-core, and their results are combined into the one score. This is where they differed on the {{ fmtInt(engineRows.failed) }} failed checks in it.</p>
          <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
            <table class="t">
              <caption class="sr-only">Failed checks in the score, by which engine found the failure</caption>
              <thead>
                <tr><th scope="col">Failed checks found by</th><th scope="col" class="r">Checks</th><th scope="col" class="r">Share</th></tr>
              </thead>
              <tbody>
                <tr v-for="row in engineRows.rows" :key="row.label">
                  <th scope="row">
                    <NuxtLink v-if="row.engine" :to="`/sites/${id}/issues?engine=${row.engine}`">{{ row.label }}</NuxtLink><span v-else>{{ row.label }}</span>
                    <div class="small muted" style="font-weight: 400">{{ row.note }}</div>
                  </th>
                  <td class="r">{{ fmtInt(row.n) }}</td>
                  <td class="r">{{ row.share.toFixed(0) }}%</td>
                </tr>
              </tbody>
            </table>
          </div>
          <dl class="facts" style="margin-top: 1.5rem">
            <div><dt>Alfa alone</dt><dd class="figure">{{ fmtScore(o.engineFigures.alfa.score) }}</dd><dd class="small muted">{{ fmtInt(o.engineFigures.alfa.failed) }} of the {{ fmtInt(o.engineFigures.alfa.checks) }} checks it settled failed.</dd></div>
            <div><dt>axe-core alone</dt><dd class="figure">{{ fmtScore(o.engineFigures.axe.score) }}</dd><dd class="small muted">{{ fmtInt(o.engineFigures.axe.failed) }} of the {{ fmtInt(o.engineFigures.axe.checks) }} checks it settled failed.</dd></div>
          </dl>
          <p class="small muted" style="margin-top: 0.75rem">A check is one success criterion on one page. Each engine’s own figure is what it would report by itself; they test different sets of rules, so the two are not a contest, and the site’s score is the combined one above. <NuxtLink to="/trust#engines">What each engine is, and how they are reconciled</NuxtLink> · <NuxtLink :to="`/sites/${id}/record`">This site’s record, to print</NuxtLink></p>
          <p v-if="reviewRows.length" class="small muted" style="margin-top: 0.75rem">
            In Needs review: <span v-for="([label, n], i) in reviewRows" :key="label">{{ i ? "; " : "" }}{{ fmtInt(n) }} where {{ agreementWord(label).toLowerCase() }}</span>.
          </p>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="moved-h">
      <div class="grid12">
        <div class="col-6">
          <h2 id="moved-h">Recently fixed</h2>
          <p v-if="o.recentlyFixed.length === 0" class="muted">Nothing yet. An issue is fixed only when a completed scan read its pages and no longer found it.</p>
          <ul v-else style="list-style: none; padding: 0; margin: 0">
            <li v-for="f in o.recentlyFixed" :key="f.issueId" style="padding: 0.6rem 0; border-bottom: 1px solid var(--rule)">
              <NuxtLink :to="`/issues/${f.issueId}`">{{ f.title }}</NuxtLink>
              <div class="small muted"><AppTime :at="f.fixedAt" format="date" /> · {{ plural(f.pages, "page") }}</div>
            </li>
          </ul>
        </div>
        <div class="col-6">
          <h2>Came back</h2>
          <p v-if="o.regressed.length === 0" class="muted">No fixed issue has come back.</p>
          <ul v-else style="list-style: none; padding: 0; margin: 0">
            <li v-for="f in o.regressed" :key="f.issueId" style="padding: 0.6rem 0; border-bottom: 1px solid var(--rule)">
              <NuxtLink :to="`/issues/${f.issueId}`">{{ f.title }}</NuxtLink>
              <div class="small muted">{{ plural(f.pages, "page") }}</div>
            </li>
          </ul>
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="limits-h">
      <div class="grid12">
        <div class="col-6">
          <h2 id="limits-h">What this score does not cover</h2>
          <p>{{ plural(o.notTestable.length, "WCAG 2.1 A and AA success criterion", "WCAG 2.1 A and AA success criteria") }} cannot be tested by either engine at all, and most others only in part. They need a person: keyboard use, captions, reading order, meaningful alternative text.</p>
          <details>
            <summary>The criteria no automated check covers</summary>
            <ul class="small" style="columns: 2; padding-left: 1.1rem; margin-top: 0.75rem">
              <li v-for="c in o.notTestable" :key="c.id"><span class="num">{{ c.id }}</span> {{ c.title }} ({{ c.level }})</li>
            </ul>
          </details>
        </div>
        <div class="col-6">
          <h2>What produced it</h2>
          <p v-if="o.versions" class="small">
            Engines: <span class="mono">{{ o.versions.engines }}</span><br />
            Rule map: <span class="mono">{{ o.versions.ruleMap }}</span> · Formula: <span class="mono">{{ o.versions.formula }}</span><br />
            <span class="muted">as of <AppTime :at="o.versions.at" /></span>
          </p>
          <p v-else class="muted">No completed scan yet.</p>
          <template v-if="changes.length">
            <h3 style="margin-top: 1.25rem">Steps that were not the site changing</h3>
            <ul class="small" style="padding-left: 1.1rem">
              <li v-for="(p, i) in changes" :key="i"><AppTime :at="p.at" format="date" />: {{ p.versionChange ?? p.note ?? "A reviewer's decision" }} ({{ fmtScore(p.score) }})</li>
            </ul>
          </template>
        </div>
      </div>
    </section>
  </div>
</template>
