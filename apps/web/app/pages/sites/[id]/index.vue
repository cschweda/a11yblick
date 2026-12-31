<script setup lang="ts">
import config from "../../../../../../a11yblick.config.ts";
const mayDownload = useMayDownload();
import type { Rebuild, SiteOverview, SiteStatus, SpotCheck, SiteReadings, CrossFigures } from "@a11yblick/db";

const id = useSiteId();
const { data, refresh } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; canEdit: boolean; rebuildOn: boolean; rebuild: Rebuild | null; isAdmin: boolean; overview: SiteOverview; externalFiles: number | null; status: SiteStatus; spotChecks: SpotCheck[]; readings: SiteReadings | null; cross: CrossFigures | null }>(`/api/sites/${id}`, undefined, overviewKey(id));
const { statuses } = useLive();
const status = computed(() => statuses.value[id] ?? data.value.status);
const o = computed(() => data.value.overview);

const message = ref("");
// When the scan ends the numbers are settled: read them again.
watch(
  () => status.value.current?.scanId ?? null,
  (now, before) => {
    // What was said when the scan was asked for is out of date once it starts, and again when it ends.
    if (now !== before) message.value = now === null ? "The scan has ended. The figures here are the latest." : "";
    if (before !== null && now !== before) void refresh();
  },
);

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
const scan = (type: "full" | "incremental") => act(type, `/api/sites/${id}/scan`, { type }, status.value.current ? `A${type === "incremental" ? "n" : ""} ${type} scan will start when the current one ends.` : `A${type === "incremental" ? "n" : ""} ${type} scan has been requested. It starts by itself, as soon as there is room.`);

// A rebuild is followed by the server; this screen reads how far it is.
const rebuild = ref(data.value.rebuild);
watch(() => data.value.rebuild, (now) => (rebuild.value = now));
const rebuilding = computed(() => rebuild.value?.state === "building");
const rebuildWaits = computed(() => rebuild.value?.state === "waiting");
// What Netlify says of the newest build, whoever started it; not known until it was read once.
const netlify = ref<"building" | "success" | "failed" | "canceled" | null>();
// When the live version was published, as Netlify gives it.
const published = ref<{ at: string | null; told: boolean } | null>();
const readRebuild = async () => {
  const was = rebuilding.value || rebuildWaits.value;
  const read = await api<{ last: Rebuild | null; netlify: "building" | "success" | "failed" | "canceled" | null; published: { at: string | null; told: boolean } | null }>(`/api/sites/${id}/rebuild`);
  rebuild.value = read.last;
  netlify.value = read.netlify;
  published.value = read.published;
  // It has ended: show the scan that was asked for.
  if (was && !rebuilding.value && !rebuildWaits.value) await refresh();
};
const afterRebuild = ref<"incremental" | "full">("incremental");
async function startRebuild() {
  await act("rebuild", `/api/sites/${id}/rebuild`, { scan: afterRebuild.value }, "");
  // A request Netlify refused is kept as a failed rebuild, with its ticket.
  await readRebuild().catch(() => undefined);
}
async function cancelRebuild() {
  await act("rebuild-cancel", `/api/sites/${id}/rebuild`, { cancel: true }, "The waiting rebuild was cancelled.");
  await readRebuild().catch(() => undefined);
}
let stopRebuild: (() => void) | undefined;
onMounted(() => {
  if (data.value.rebuildOn) void readRebuild().catch(() => (netlify.value = published.value = null));
  stopRebuild = keepFresh(() => config.rebuild.everyMs, () => data.value.rebuildOn && !document.hidden, readRebuild);
});
onBeforeUnmount(() => stopRebuild?.());

const total = computed(() => o.value.score.passed + o.value.score.failed + o.value.score.waiting);
const history = computed(() => o.value.trend.map((p) => ({ at: p.at, score: p.score, tools: p.versionChange })));
const atLine = ref<number | null>(null);
const markers = computed(() => o.value.trend.map((p, i) => (p.versionChange ? i : -1)).filter((i) => i >= 0));
// The newest of each kind: a person's decisions, however many, never push a change of the rule out of the list.
const changes = computed(() => {
  const steps = o.value.trend.filter((p) => p.versionChange || p.cause === "review");
  const shown = new Set([...steps.filter((p) => p.versionChange).slice(-5), ...steps.filter((p) => !p.versionChange).slice(-5)]);
  return steps.filter((p) => shown.has(p)).reverse();
});
const levelShare = (l: { passed: number; failed: number; waiting: number }) => {
  const all = l.passed + l.failed + l.waiting || 1;
  return { passed: (l.passed / all) * 100, failed: (l.failed / all) * 100, review: (l.waiting / all) * 100 };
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
      { label: "a11yblick's own check", note: "An image described only by its file name, or a page that sets only one of text color and background color. Neither engine reports these.", engine: "own", n: e.own, share: share(e.own) },
    ].filter((row) => row.n > 0 || (row.engine !== "" && row.engine !== "own")),
  };
});
const reviewRows = computed(() => Object.entries(o.value.reviewByLabel).filter(([, n]) => n > 0));
</script>

<template>
  <div>
    <SiteHead :site="data.site" :files="[{ to: `/api/sites/${data.site.id}/export/report.csv`, label: 'Download every open issue' }, { to: `/api/sites/${data.site.id}/export/pages.csv`, label: 'Download every page and its score' }]" />

    <div class="panels panels-lead">
      <section class="panel scorebox" aria-labelledby="score-h">
          <h2 id="score-h" class="label" style="font-size: 0.8125rem">Automated WCAG 2.1 AA score</h2>
          <p class="score" :data-band="scoreBand(o.score.score)">{{ fmtScore(o.score.score) }}</p>
          <ScoreKey v-if="o.score.score !== null" style="margin-top: 1rem" />
          <ScoreStanding :held="o.score.held" :waiting="o.score.waiting" :score="o.score.score" :provisional="o.score.provisional" :pages-not-read="o.score.pagesNotRead" :pages-set-aside="o.score.pagesSetAside" :parts-left-out="o.score.partsLeftOut" :only-parts="o.score.onlyParts" :whole-site="o.score.wholeSite" :pages-beyond="o.score.pagesBeyond" :robots-left-out="o.score.robotsLeftOut" :pages-covered="o.score.pagesCovered" :pages-included="o.score.pagesIncluded" :site-id="id" />
          <EmbeddedNote v-if="o.score.score !== null" :embedded="o.embedded" :failed="o.score.failed" :site-id="id" />
          <p v-if="o.score.score === null" class="lede" style="margin-top: 1.25rem">{{ o.score.why ?? "There is no score yet." }}</p>
          <p v-else class="muted" style="margin-top: 1.25rem">
            Out of 100. Of <NuxtLink :to="`${sitePath(id)}/criteria`" class="num">{{ fmtInt(total) }} checks</NuxtLink>, each of one success criterion on one page, <NuxtLink :to="`${sitePath(id)}/criteria`" class="num">{{ fmtInt(o.score.passed) }} passed</NuxtLink>, <NuxtLink :to="`${sitePath(id)}/issues?owner=all`" class="num">{{ fmtInt(o.score.failed) }} failed</NuxtLink> and <NuxtLink :to="{ path: `${sitePath(id)}/engines`, query: { engine: 'score', outcome: 'cantTell' } }" class="num">{{ fmtInt(o.score.waiting) }} {{ o.score.waiting === 1 ? "waits" : "wait" }} for a person</NuxtLink>, across <NuxtLink :to="`${sitePath(id)}/pages?status=scanned`">{{ plural(o.score.pagesIncluded, "scanned page") }}</NuxtLink>.
          </p>
          <p v-if="settledWords(o.score)" class="muted">{{ settledWords(o.score) }}</p>
          <p v-if="o.score.score !== null && o.engineFigures.alfa.score !== o.engineFigures.axe.score" class="differ"><strong>The engines differ.</strong> axe-core alone: {{ fmtScore(o.engineFigures.axe.score) }}. Alfa alone: {{ fmtScore(o.engineFigures.alfa.score) }}. <NuxtLink :to="{ path: `${sitePath(id)}/engines`, query: { engine: o.engineFigures.alfa.failed >= o.engineFigures.axe.failed ? 'alfa' : 'axe', outcome: 'failed' } }">See each check, what the other engine said, and what the score counts it as</NuxtLink>.</p>
          <div style="margin-top: 1.75rem; max-width: 40rem">
            <h3 class="label">The score over time</h3>
            <TrendLine :points="o.trend" :markers="markers" :height="84" figures :line-names="lineNames(history.map((p) => p.tools))" @line="atLine = $event" />
            <ScoreLines :points="history" open :at="atLine" />
            <p class="small muted" style="margin-top: 0.4rem">One dot for each time the score was settled, oldest to newest.</p>
          </div>
      </section>
      <div class="panelstack">
        <section class="panel" aria-labelledby="beside-h">
          <h2 id="beside-h">Beside the score</h2>
          <dl class="facts facts-2">
            <div>
              <dt>Needs review</dt>
              <dd :class="o.needsReview > 0 ? 'tone-caution' : ''"><NuxtLink :to="`${sitePath(id)}/review`" class="figure plain">{{ fmtInt(o.needsReview) }}</NuxtLink></dd>
              <dd class="small muted">Single WCAG 2.1 A and AA results, not pages, that no person has judged yet. An engine could not tell, or a failure was reported only by a rule or engine that is not trusted to decide alone. None is counted as a failure. Each check with one counts as not yet passed.</dd>
            </div>
            <div>
              <dt>Pages with an unreadable image</dt>
              <dd v-if="!o.images.looked" class="small muted">Not looked for yet. The next full scan will.</dd>
              <template v-else>
                <dd :class="o.images.pages > 0 ? 'tone-caution' : ''"><NuxtLink :to="`${sitePath(id)}/images`" class="figure plain">{{ fmtInt(o.images.pages) }}</NuxtLink></dd>
                <dd v-if="o.images.pages === 0" class="small muted">No pages found with this problem.</dd>
                <dd v-else class="small muted">Of {{ plural(o.images.of, "page") }}: an image a screen reader may not be able to read. <template v-if="o.images.fileName"><strong>{{ o.images.fileName === o.images.pages ? (o.images.pages === 1 ? "It lowers" : "All of them lower") : `${fmtInt(o.images.fileName)} of them ${o.images.fileName === 1 ? "lowers" : "lower"}` }} the score</strong>: the image’s only description is a file name, a failed check on each such page.</template><template v-if="o.images.pages > o.images.fileName"> {{ o.images.fileName ? "Not lowering it" : "Not in the score" }}: {{ plural(o.images.pages - o.images.fileName, "page") }} where an image is full of text, which is a question for a person.</template> <NuxtLink :to="`${sitePath(id)}/images`">See the list</NuxtLink></dd>
              </template>
            </div>
            <div>
              <dt>Pages in the score</dt>
              <dd><NuxtLink :to="`${sitePath(id)}/pages?status=scanned`" class="figure plain">{{ fmtInt(o.score.pagesIncluded) }}</NuxtLink></dd>
              <dd v-if="o.score.pagesExcluded" class="small muted">
                {{ plural(o.score.pagesExcluded, "page") }} left out:
                <span v-for="(e, i) in o.score.excluded" :key="e.status">{{ i ? ", " : "" }}<NuxtLink :to="`${sitePath(id)}/pages?status=${e.status}`">{{ fmtInt(e.pages) }} {{ stateOf(e.status).word.toLowerCase() }}</NuxtLink></span>. <NuxtLink :to="`${sitePath(id)}/pages?sort=status`">See them</NuxtLink>
              </dd>
            </div>
            <div>
              <dt>Files linked</dt>
              <template v-if="o.files">
                <dd><NuxtLink :to="`${sitePath(id)}/files`" class="figure plain">{{ fmtInt(o.files.count) }}</NuxtLink></dd>
                <dd class="small muted">PDF, Word, Excel and PowerPoint files that the pages visibly link to<template v-if="data.externalFiles">, {{ fmtInt(data.externalFiles) }} of them external: on another organization’s server</template>. Not in the score.<template v-if="!o.files.complete"> Not every page has been read for files yet.</template><template v-if="o.files.count"> <NuxtLink :to="`${sitePath(id)}/files`">See each file and its page</NuxtLink></template></dd>
              </template>
              <dd v-else class="small muted">{{ FILES_NOT_COUNTED }}</dd>
            </div>
            <div>
              <dt>Marked false positive</dt>
              <dd><NuxtLink :to="`${sitePath(id)}/issues?owner=all&state=false-positive`" class="figure plain">{{ fmtInt(o.falsePositiveIssues) }}</NuxtLink></dd>
              <dd class="small muted">{{ o.falsePositiveIssues === 1 ? "Issue" : "Issues" }} a reviewer took out of the score ({{ plural(o.score.falsePositives, "result") }}). <NuxtLink :to="`${sitePath(id)}/issues?owner=all&state=false-positive`">Audit them</NuxtLink></dd>
            </div>
            <div>
              <dt>Confirmed by a person</dt>
              <dd :class="o.confirmedByReview > 0 ? 'tone-bad' : ''"><NuxtLink :to="`${sitePath(id)}/review?verdict=fail`" class="figure plain">{{ fmtInt(o.confirmedByReview) }}</NuxtLink></dd>
              <dd class="small muted">Uncertain results a reviewer judged to be failures. None makes a check fail in the automated score. The check it is about is not counted as passed.</dd>
            </div>
          </dl>
          <p v-if="o.stale.results" class="notice small" style="margin-top: 1.5rem">{{ plural(o.stale.results, "page's result", "pages' results") }} in the score {{ o.stale.results === 1 ? "is" : "are" }} more than {{ o.stale.days }} days old.</p>
        </section>
        <section class="panel" aria-labelledby="scans-h">
          <h2 id="scans-h">Scans</h2>
          <ScanStatus :status="status" detailed :no-rebuild="data.rebuildOn" />
          <p v-if="!status.nextScheduled && data.isAdmin" class="small" style="margin: 0.35rem 0 0"><NuxtLink :to="`${sitePath(id)}/settings`">Set a schedule</NuxtLink></p>
          <NeedsLevel v-if="!data.canEdit" can="Scanning this site" level="Editor" />
          <template v-else>
            <div class="actions">
              <UButton :disabled="!!busy" @click="scan('full')">Scan now (full)</UButton>
              <UButton color="neutral" variant="outline" :disabled="!!busy" @click="scan('incremental')">Only what changed (incremental)</UButton>
              <span v-if="data.rebuildOn" class="rebuild-ask">
                <label for="after-rebuild" class="sr-only">Rebuild the site and scan it</label>
                <select id="after-rebuild" v-model="afterRebuild" class="sel" :disabled="!!busy || rebuilding || rebuildWaits">
                  <option value="incremental">Rebuild, then scan what changed</option>
                  <option value="full">Rebuild, then full scan</option>
                </select>
                <UButton color="neutral" variant="outline" :disabled="!!busy || rebuilding || rebuildWaits" @click="startRebuild">Rebuild</UButton>
                <UButton v-if="rebuildWaits" color="neutral" variant="ghost" :disabled="!!busy" @click="cancelRebuild">Cancel the waiting rebuild</UButton>
                <RebuildBadge :state="netlify" :rebuild="rebuild" />
              </span>
              <UButton v-if="status.current?.state === 'paused'" color="neutral" variant="outline" :disabled="!!busy" @click="act('resume', `/api/sites/${id}/resume`, {}, 'The scan is going again.')">Resume</UButton>
              <UButton v-if="status.queued" color="neutral" variant="ghost" :disabled="!!busy" @click="act('cq', `/api/sites/${id}/cancel`, { what: 'queued', request: status.queued.requestId }, 'The waiting scan was cancelled.')">Cancel the waiting scan</UButton>
              <UButton v-if="status.queuedPages" color="neutral" variant="ghost" :disabled="!!busy" @click="act('cp', `/api/sites/${id}/cancel`, { what: 'queued', request: status.queuedPages.requestId }, 'The waiting list of pages was cancelled.')">Cancel the waiting list of pages ({{ fmtInt(status.queuedPages.pages) }})</UButton>
              <UButton v-if="status.current && data.isAdmin" color="neutral" variant="ghost" :disabled="!!busy" @click="act('cr', `/api/sites/${id}/cancel`, { what: 'running', scan: status.current.scanId }, 'The scan is being cancelled.')">Cancel the running scan</UButton>
            </div>
            <p v-if="data.rebuildOn" class="small" style="margin: 0.75rem 0 0">
              <template v-if="published?.at">The live version of this site was published on Netlify <strong><AppTime :at="published.at" /></strong>.</template>
              <template v-else-if="published">Netlify does not tell this app when the live version of this site was published. The date is in the site’s Netlify account.</template>
              <template v-else-if="published === null">When the live version of this site was published could not be read from Netlify just now.</template>
              <template v-else>Reading from Netlify when the live version of this site was published.</template>
            </p>
            <QueueNote :rebuilds="data.rebuildOn" :after="[busy, status.queued, status.current?.scanId, rebuild?.state]" />
            <RebuildRunning v-if="data.rebuildOn && (rebuilding || rebuildWaits) && rebuild" :rebuild="rebuild" :waiting="rebuildWaits" />
            <p v-else-if="data.rebuildOn && rebuild?.state === 'done'" class="small muted" style="margin: 0.75rem 0 0">Last rebuilt from here <AppTime :at="rebuild.endedAt ?? rebuild.askedAt" format="short" />, and {{ rebuild.scan === "full" ? "a full scan" : "an incremental scan" }} was requested.</p>
            <NeedsLevel v-if="!data.isAdmin" can="Rebuilding a site, or cancelling a scan that runs," level="Admin" />
            <p class="hint" style="margin-top: 1rem">A full scan reads every page. An incremental scan reads new pages, pages whose content changed, pages the last scan could not read, and pages whose last result is older than the limit in Settings. It does not notice a change made only outside a page’s main content, such as in a shared header or footer: use a full scan after one. Either way, the score moves only when the scan completes.</p>
            <p v-if="data.rebuildOn && rebuild?.state === 'failed'" class="sr-only" role="status">The last rebuild was not followed by a scan. The details are below.</p>
            <RebuildFailed v-if="data.rebuildOn && rebuild?.state === 'failed'" :site="data.site" :rebuild="rebuild" />
            <p v-if="message" class="notice-quiet small" role="status">{{ message }}</p>
            <p v-if="error" class="error small" role="alert">{{ error }}</p>
          </template>
        </section>
      </div>
    </div>

    <HumanReview brief to="#human" />

    <section class="panel" aria-labelledby="fix-h">
      <h2 id="fix-h">What is left to fix</h2>
      <template v-if="o.failing.elements || o.failing.thirdParty.elements || o.failing.thirdParty.elsewhere.waiting || o.failing.thirdParty.elsewhere.passed || o.failing.fixed.elements || o.failing.fixed.notReported">
        <dl class="facts" style="margin-bottom: 1rem">
          <div>
            <dt>Pages with failures</dt>
            <dd class="figure" :class="countTone(o.failing.pages, 'bad')">{{ fmtInt(o.failing.pages) }}</dd>
            <dd class="small muted">Pages where the site’s own content or code has at least one failure of WCAG 2.1 A or AA. {{ o.failing.fixed.pages ? `${plural(o.failing.fixed.pages, "page")} had failures and ${o.failing.fixed.pages === 1 ? "has" : "have"} none now.` : "No page has been cleared yet." }}</dd>
          </div>
          <div>
            <dt>Elements to fix</dt>
            <dd class="figure" :class="countTone(o.failing.elements, 'bad')">{{ fmtInt(o.failing.elements) }}</dd>
            <dd class="small muted">Every single image, link, field or piece of text that fails. {{ o.failing.fixed.elements ? `${plural(o.failing.fixed.elements, "element")} ${o.failing.fixed.elements === 1 ? "has" : "have"} been fixed.` : "None has been fixed yet." }}<template v-if="o.failing.fixed.notReported">{{ " " }}<NuxtLink :to="`${sitePath(id)}/issues?state=not-reported`">{{ plural(o.failing.fixed.notReported, "element") }}</NuxtLink> {{ o.failing.fixed.notReported === 1 ? "is" : "are" }} no longer reported since a11yblick’s own tests changed, which may be why, so {{ o.failing.fixed.notReported === 1 ? "it is" : "they are" }} not counted as fixed.</template></dd>
          </div>
          <div>
            <dt>Groups</dt>
            <dd class="figure">{{ fmtInt(o.failing.groups) }}</dd>
            <dd class="small muted">The same elements, sorted: one group is one problem, written one way in the page’s code. {{ plural(o.failing.problems, "kind") }} of problem in all. {{ o.failing.fixed.groups ? `${plural(o.failing.fixed.groups, "group")} finished.` : "No group is finished yet." }}</dd>
          </div>
          <div>
            <dt>Third-party content</dt>
            <ThirdPartyCell :found="o.failing.thirdParty" :site-id="id" :site="data.site.name" />
          </div>
        </dl>
        <p class="small muted" style="max-width: 70ch">Something in the site’s template, such as its footer, is one repair for every page in its group. Something in the content, such as an image, is repaired one element at a time. Something counts as fixed only when a scan has read its page again and no longer found it.</p>
      </template>
      <h3>Fix first</h3>
      <p class="muted">Each row is one group in the site’s own content or code, in the order of what fixing all of it would add to the score. Where several groups fail the same criterion on the same pages, the gain comes only when all of them are fixed, and is shown beside them.</p>
      <p v-if="o.fixFirst.length === 0" class="lede">{{ o.score.score === null ? "Nothing to show until a scan completes." : (o.failing.thirdParty.elements ? "No open issue in the site’s own content or code is holding the score down. What is left is in third-party content." : "No open issue is holding the score down.") }}</p>
      <div v-else class="tablewrap">
        <table class="t">
          <thead>
            <tr>
              <th scope="col" class="count">No.</th>
              <th scope="col">Issue</th>
              <th scope="col">Success criteria</th>
              <th scope="col">Whose</th>
              <th scope="col" class="r">Pages</th>
              <th scope="col" class="r">Points if fixed</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(f, nth) in o.fixFirst" :key="f.issueId">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row" class="wide"><NuxtLink :to="`/issues/${f.issueId}`">{{ f.title }}</NuxtLink></th>
              <td class="num">{{ f.criteria.join(", ") || "—" }}</td>
              <td>{{ ownerWord(f.owner) }}</td>
              <td class="r"><NuxtLink :to="`/issues/${f.issueId}`">{{ fmtInt(f.pages) }}<span class="sr-only"> pages: {{ f.title }}</span></NuxtLink></td>
              <td class="r">
                <strong>{{ fmtPoints(f.alone) }}</strong>
                <div v-if="f.together && f.together.points > f.alone" class="small muted">{{ fmtPoints(f.together.points) }} with the {{ f.together.issues - 1 }} other{{ f.together.issues - 1 === 1 ? "" : "s" }} on {{ f.together.criterion }}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p style="margin-top: 1rem"><NuxtLink :to="`${sitePath(id)}/issues`">All issues the site can fix</NuxtLink><template v-if="o.failing.thirdParty.elements"> · <NuxtLink :to="`${sitePath(id)}/others`">Third-party content, which it cannot</NuxtLink></template></p>
    </section>

    <div class="panels">
      <div class="panelstack">
        <section class="panel" aria-labelledby="levels-h">
          <h2 id="levels-h">By conformance level</h2>
          <div v-for="level in (['A', 'AA'] as const)" :key="level" style="margin-bottom: 1.5rem">
            <h3>Level {{ level }}</h3>
            <div class="bar bar-outcomes" aria-hidden="true">
              <span class="a" :style="{ width: `${levelShare(o.levels[level]).passed}%` }" /><span class="c" :style="{ width: `${levelShare(o.levels[level]).failed}%` }" /><span class="b" :style="{ width: `${levelShare(o.levels[level]).review}%` }" />
            </div>
            <p class="small" style="margin-top: 0.4rem"><NuxtLink :to="`${sitePath(id)}/criteria`" class="num">{{ fmtInt(o.levels[level].passed) }} passed</NuxtLink> · <NuxtLink :to="`${sitePath(id)}/issues?owner=all&level=${level}`" class="num">{{ fmtInt(o.levels[level].failed) }} failed</NuxtLink> · <NuxtLink :to="`${sitePath(id)}/review`" class="num">{{ fmtInt(o.levels[level].waiting) }} waiting for a person</NuxtLink></p>
          </div>
          <p><NuxtLink :to="`${sitePath(id)}/criteria`">Every success criterion</NuxtLink> · <NuxtLink :to="`${sitePath(id)}/issues`">Issues by success criterion</NuxtLink></p>
          <p v-if="mayDownload" class="actions"><DownloadButton :to="`/api/sites/${id}/export/report.csv`" label="Download the full report" /> <DownloadButton v-if="o.failing.thirdParty.elements" :to="`/api/sites/${id}/export/third-party-content.csv`" label="Third-party content" /></p>
          <p v-if="mayDownload" class="small">The full report has every open issue in the site’s own content and code, on every page, with its success criterion and how to fix it.<template v-if="o.failing.thirdParty.elements"> Third-party content is a file of its own.</template></p>
        </section>
        <section class="panel" aria-labelledby="moved-h">
          <h2 id="moved-h">Recently fixed</h2>
          <p v-if="o.recentlyFixed.length === 0" class="muted">Nothing yet. An issue is fixed only when a completed scan read its pages and no longer found it.</p>
          <ul v-else style="list-style: none; padding: 0; margin: 0">
            <li v-for="f in o.recentlyFixed" :key="f.issueId" style="padding: 0.6rem 0; border-bottom: 1px solid var(--rule)">
              <NuxtLink :to="`/issues/${f.issueId}`">{{ f.title }}</NuxtLink>
              <div class="small muted"><AppTime :at="f.fixedAt" /> · {{ plural(f.pages, "page") }}</div>
            </li>
          </ul>
        </section>
        <section class="panel" aria-labelledby="back-h">
          <h2 id="back-h">Came back</h2>
          <p v-if="o.regressed.length === 0" class="muted">No fixed issue has come back.</p>
          <ul v-else style="list-style: none; padding: 0; margin: 0">
            <li v-for="f in o.regressed" :key="f.issueId" style="padding: 0.6rem 0; border-bottom: 1px solid var(--rule)">
              <NuxtLink :to="`/issues/${f.issueId}`">{{ f.title }}</NuxtLink>
              <div class="small muted">{{ plural(f.pages, "page") }}</div>
            </li>
          </ul>
        </section>
      </div>
      <section class="panel" aria-labelledby="engines-h">
          <h2 id="engines-h">Two engines, one score</h2>
          <p class="muted">Every page is tested by Alfa and by axe-core, and their results are combined into the one score, with two checks of a11yblick’s own: for images described only by a file name, and for pages that set only one of text color and background color. <template v-if="engineRows.failed">This is who found the {{ plural(engineRows.failed, "failed check") }} in it.</template><template v-else>No failed check is in it now.</template></p>
          <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
            <table class="t" data-uncounted="figures">
              <caption class="sr-only">Failed checks in the score, by which engine found the failure</caption>
              <thead>
                <tr><th scope="col">Failed checks found by</th><th scope="col" class="r">Checks</th><th scope="col" class="r">Share</th></tr>
              </thead>
              <tbody>
                <tr v-for="row in engineRows.rows" :key="row.label">
                  <th scope="row">
                    <NuxtLink v-if="row.engine" :to="`${sitePath(id)}/issues?owner=all&engine=${row.engine}`">{{ row.label }}</NuxtLink><span v-else>{{ row.label }}</span>
                    <div class="small muted" style="font-weight: 400">{{ row.note }}</div>
                  </th>
                  <td class="r"><NuxtLink :to="row.engine ? `${sitePath(id)}/issues?owner=all&engine=${row.engine}` : `${sitePath(id)}/issues?owner=all`">{{ fmtInt(row.n) }}<span class="sr-only"> failed checks: {{ row.label }}</span></NuxtLink></td>
                  <td class="r share">{{ row.share.toFixed(0) }}%<span class="sharebar" aria-hidden="true"><span :data-engine="row.engine || 'both'" :style="{ width: `${row.share}%` }" /></span></td>
                </tr>
              </tbody>
            </table>
          </div>
          <dl class="facts" style="margin-top: 1.5rem">
            <div><dt><span class="eng" data-engine="alfa">Alfa alone</span></dt><dd class="figure">{{ fmtScore(o.engineFigures.alfa.score) }}</dd><dd class="small muted"><NuxtLink :to="{ path: `${sitePath(id)}/engines`, query: { engine: 'alfa', outcome: 'failed' } }">{{ fmtInt(o.engineFigures.alfa.failed) }} of the {{ fmtInt(o.engineFigures.alfa.checks) }} checks it settled failed: see them and why</NuxtLink></dd></div>
            <div><dt><span class="eng" data-engine="axe">axe-core alone</span></dt><dd class="figure">{{ fmtScore(o.engineFigures.axe.score) }}</dd><dd class="small muted"><NuxtLink :to="{ path: `${sitePath(id)}/engines`, query: { engine: 'axe', outcome: 'failed' } }">{{ fmtInt(o.engineFigures.axe.failed) }} of the {{ fmtInt(o.engineFigures.axe.checks) }} checks it settled failed: see them and why</NuxtLink></dd></div>
          </dl>
          <p v-if="o.score.score !== null" class="small" style="margin-top: 0.75rem"><strong>Not an average.</strong> {{ notAverage(o.score, o.engineFigures) }}</p>
          <p class="small muted" style="margin-top: 0.75rem">A check is one success criterion on one page. Each engine’s own figure is what it would report by itself; they test different sets of rules, so the two are not a contest, and the site’s score is the combined one above. <NuxtLink to="/trust#engines">What each engine is, and how they are reconciled</NuxtLink> · <NuxtLink :to="`${sitePath(id)}/record`">This site’s record, to print</NuxtLink></p>
          <p v-if="reviewRows.length" class="small muted" style="margin-top: 0.75rem">
            In Needs review: <span v-for="([label, n], i) in reviewRows" :key="label">{{ i ? "; " : "" }}<NuxtLink :to="`${sitePath(id)}/review?why=${label}`">{{ fmtInt(n) }} where {{ agreementWord(label).toLowerCase() }}</NuxtLink></span>.
          </p>
      </section>
    </div>

    <CrossCheckPanel v-if="data.cross" :cross="data.cross" :site-id="id" />
    <ReadingsPanel v-if="data.readings" :readings="data.readings" :site-id="id" />

    <HumanReview />

    <div class="panels">
      <section class="panel" aria-labelledby="made-h">
          <h2 id="made-h">What produced it</h2>
          <p v-if="o.versions" class="small">
            Engines: <span class="mono">{{ o.versions.engines }}</span><br />
            Rule map: <span class="mono">{{ o.versions.ruleMap }}</span> · Formula: <span class="mono"><FormulaLink :formula="o.versions.formula" bare /></span><br />
            <span class="muted">as of <AppTime :at="o.versions.at" /></span>
          </p>
          <p v-else class="muted">No completed scan yet.</p>
          <template v-if="changes.length">
            <h3 style="margin-top: 1.25rem">Steps that were not the site changing</h3>
            <ul class="small" style="padding-left: 1.1rem">
              <li v-for="(p, i) in changes" :key="i"><AppTime :at="p.at" format="date" />: {{ [p.versionChange, p.note].filter(Boolean).join(". ") || "A reviewer's decision" }} ({{ fmtScore(p.score) }})</li>
            </ul>
          </template>
      </section>
    </div>
  </div>
</template>
