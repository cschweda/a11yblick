<script setup lang="ts">
const help = useHelp();
const mayDownload = useMayDownload();
const me = useMe();
import type { SiteStatus, SiteSummary, WaitingScan } from "@a11yblick/db";

useHead({ title: "Sites · a11yblick" });
const { data, refresh } = await usePageData<{ sites: (SiteSummary & { externalFiles: number | null; status: SiteStatus; pictured: number | null; ownPicture: boolean })[]; waiting: WaitingScan[]; canAdd: boolean; workerHeartbeat: string | null }>("/api/sites");
const { statuses, order } = useLive();
const names = useState<Record<number, string>>("site-names", () => ({}));
names.value = Object.fromEntries(data.value.sites.map((s) => [s.id, s.name]));
const statusOf = (site: { id: number; status: SiteStatus }) => statuses.value[site.id] ?? site.status;

const shown = computed(() => data.value.sites.map((s) => ({ id: s.id, name: s.name, status: statusOf(s) })));

// The file over every site is given out only when no scan is unfinished; the
// server says the same (server/api/export).
const unfinished = computed(() => {
  const now = activityOf(shown.value);
  return now.scans.length + now.paused.length + now.scansWaiting.length > 0;
});

// The order is in the address, so it stays on a reload and can be bookmarked.
const route = useRoute();
const ordered = computed(() => sortSites(withTag(data.value.sites, tagOf(route.query.tag)).map((s) => ({ ...s, scannedAt: statusOf(s).lastScan?.finishedAt ?? null })), siteSortOf(route.query.sort)));

// A scan ending changes scores: fetch the list again when any site goes quiet.
const running = computed(() => data.value.sites.filter((s) => statusOf(s).current).length);
watch(running, (now, before) => {
  if (now < before) void refresh();
});

const known = (points: { score: number | null }[]) => points.map((p) => p.score).filter((p): p is number => p !== null);
// The first and last scores of the line beside it, in words.
function moved(points: { score: number | null }[]): string {
  const scores = known(points);
  if (scores.length === 0) return "No score to compare yet";
  if (scores.length === 1) return "One score so far";
  const first = scores[0]!;
  const last = scores.at(-1)!;
  const change = Math.round((last - first) * 10) / 10;
  return `${change === 0 ? "No change" : `${change > 0 ? "▲ Up" : "▼ Down"} ${Math.abs(change).toFixed(1)}`}: ${first.toFixed(1)} to ${last.toFixed(1)}, over ${scores.length} scores`;
}

const adding = ref(false);
const form = reactive({ name: "", baseUrl: "" });
const error = ref("");
const busy = ref(false);
async function add() {
  busy.value = true;
  error.value = "";
  try {
    const { id } = await api<{ id: number }>("/api/sites", { method: "POST", body: { ...form } });
    await readSiteNames();
    await navigateTo(`${sitePath(id)}/settings?new=1`);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div>
    <div style="padding: 2.25rem 0 2rem; display: flex; flex-wrap: wrap; gap: 1rem 2rem; align-items: end; justify-content: space-between">
      <div>
        <p class="label">{{ plural(data.sites.length, "site") }}</p>
        <h1>Sites</h1>
      </div>
      <UButton v-if="data.canAdd && !adding" size="lg" @click="adding = true">Add a site</UButton>
    </div>

    <NeedsLevel v-if="!data.canAdd" can="Adding a site" level="Admin" style="margin-bottom: 1.25rem" />
    <RunningNow v-if="data.sites.length" :sites="shown" :order="order ?? data.waiting" :some="!readsAll(me?.user.role)" />

    <section v-if="adding" class="section" aria-labelledby="add-h" style="border-top: 2px solid var(--rule-strong)">
      <h2 id="add-h">Add a site</h2>
      <form class="form" @submit.prevent="add">
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div class="field">
          <label for="site-name">Name</label>
          <input id="site-name" v-model="form.name" class="inp full" required maxlength="200" />
        </div>
        <div class="field">
          <label for="site-url">Address</label>
          <input id="site-url" v-model="form.baseUrl" class="inp full" type="url" required placeholder="https://www.example.gov/" aria-describedby="site-url-hint" />
          <p id="site-url-hint" class="hint">The page the crawl starts from. Pages on the same host, at or under this address, are in scope. You can change the scope, the schedule and the limits next.</p>
        </div>
        <div style="display: flex; gap: 0.75rem">
          <UButton type="submit" :disabled="busy">Add the site</UButton>
          <UButton type="button" color="neutral" variant="outline" @click="adding = false">Cancel</UButton>
        </div>
      </form>
    </section>

    <p v-if="data.sites.length === 0 && !adding" class="lede" style="padding: 2rem 0">
      {{ data.canAdd ? "No sites yet. Add one to start scanning." : readsAll(me?.user.role) ? "No sites yet. An admin adds them." : "You have not been given access to any site yet. " + (help ? `To ask for it, file a ticket with ${help}.` : "Ask an admin.") }}
    </p>

    <ScoreKey v-if="data.sites.length" style="margin-bottom: 1rem" />
    <div v-if="data.sites.length > 1 || (data.sites.length && mayDownload)" class="filters">
      <FilterSelect v-if="data.sites.length > 1" name="sort" label="Sort sites by" fallback="name" :options="[...SITE_SORTS]" />
      <DownloadButton v-if="mayDownload" to="/api/export/report.csv" label="Download every open issue on every site" :off="unfinished ? 'Available when no scan is running or waiting, so that it has the finished results of every site.' : undefined" />
    </div>
    <TagFilter :sites="data.sites" one="site" many="sites" />
    <ul v-if="ordered.length" class="sitecards" aria-label="Sites, with each one's Automated WCAG 2.1 AA score, pages with failures, third-party content, checks waiting for a person and scan status">
      <li v-for="site in ordered" :key="site.id" class="panel sitecard">
        <NuxtLink v-if="site.pictured" :to="sitePath(site.id)" class="sitecard-pic"><img class="homepic" :src="`/api/sites/${site.id}/picture?v=${site.pictured}`" :alt="`Open ${site.name}: a picture of ${site.ownPicture ? 'it' : 'its home page'}`" width="1280" height="800" loading="lazy" /><span class="small muted sitecard-taken">{{ site.ownPicture ? "Picture supplied" : "Picture taken" }} <AppTime :at="new Date(site.pictured).toISOString()" /></span></NuxtLink>
        <div class="sitecard-name">
          <h2><NuxtLink :to="sitePath(site.id)">{{ site.name }}</NuxtLink></h2>
          <p class="small muted"><OpenPage :url="site.baseUrl" whole /></p>
          <SiteTags :tags="site.tags" :site="site.name" path="/" />
        </div>
        <dl class="sitecard-figures">
          <div>
            <dt>Automated WCAG 2.1 AA score</dt>
            <dd>
              <NuxtLink v-if="site.score !== null" :to="`${sitePath(site.id)}/record`" class="score-s plain" :data-band="scoreBand(site.score)">{{ fmtScore(site.score) }}<span class="sr-only">{{ site.provisional ? " (provisional)" : "" }}: the record of {{ site.name }}</span></NuxtLink>
              <span v-else class="sitecard-none">No score yet</span>
            </dd>
            <dd v-if="site.provisional" class="small"><span class="tag tag-provisional">Provisional</span> <NuxtLink :to="{ path: `${sitePath(site.id)}/pages`, query: { status: 'unread' } }">{{ plural(site.pagesNotRead, "page") }} not read<span class="sr-only">: {{ site.name }}</span></NuxtLink></dd>
            <dd v-else-if="site.score === null && site.why" class="small muted">{{ site.why }}</dd>
            <dd v-else-if="site.score !== null && !site.pagesSetAside" class="small muted">Every page read</dd>
            <dd v-if="site.score !== null && site.pagesCovered" class="small"><NuxtLink :to="{ path: `${sitePath(site.id)}/pages`, query: { status: 'covered' } }">{{ plural(site.pagesCovered, "page") }} not fully tested: a box was in front<span class="sr-only">: {{ site.name }}</span></NuxtLink></dd>
            <dd v-if="site.held === 'tests'" class="small">Not 100 yet: a check did not finish. The next scan tries again.</dd>
            <dd v-if="site.pagesSetAside" class="small"><NuxtLink :to="{ path: `${sitePath(site.id)}/pages`, query: { status: 'set-aside' } }">{{ plural(site.pagesSetAside, "page") }} set aside<span class="sr-only">: {{ site.name }}</span></NuxtLink></dd>
          </div>
          <div class="sitecard-trend">
            <dt>Trend</dt>
            <dd v-if="known(site.trend).length > 1"><TrendLine :points="site.trend" :height="36" :label="`${site.name}: score`" /></dd>
            <dd class="small muted">{{ moved(site.trend) }}</dd>
          </div>
          <div>
            <dt>Pages with failures</dt>
            <template v-if="site.pagesIncluded">
              <dd class="figure" :class="!site.failing.pages && (site.waiting || site.held || site.failing.thirdParty.pages) ? '' : countTone(site.failing.pages, 'bad')"><NuxtLink :to="`${sitePath(site.id)}/issues`" class="plain">{{ fmtInt(site.failing.pages) }}<span class="sr-only"> pages with failures, {{ site.name }}</span></NuxtLink></dd>
              <dd v-if="site.failing.elements" class="small">{{ plural(site.failing.elements, "element") }} to fix, in {{ plural(site.failing.groups, "group") }}</dd>
              <dd v-if="site.failing.elements" class="small muted">
                <NuxtLink :to="`${sitePath(site.id)}/issues?owner=content`">{{ fmtInt(site.failing.content) }} in content<span class="sr-only">, {{ site.name }}</span></NuxtLink> · <NuxtLink :to="`${sitePath(site.id)}/issues?owner=code`">{{ fmtInt(site.failing.code) }} in code<span class="sr-only">, {{ site.name }}</span></NuxtLink><template v-if="site.failing.other"> · <NuxtLink :to="`${sitePath(site.id)}/issues?owner=other`">{{ fmtInt(site.failing.other) }} not sorted<span class="sr-only"> into content or code, {{ site.name }}</span></NuxtLink></template>
              </dd>
              <dd v-if="site.failing.elements || site.failing.fixed.elements || site.failing.fixed.notReported" class="small muted"><FixedSoFar :fixed="site.failing.fixed" /></dd>
            </template>
            <dd v-else class="small muted">Not known until a scan completes</dd>
          </div>
          <div>
            <dt>Third-party content</dt>
            <ThirdPartyCell v-if="site.pagesIncluded" :found="site.failing.thirdParty" :site-id="site.id" :site="site.name" />
            <dd v-else class="small muted">Not known until a scan completes</dd>
          </div>
          <div>
            <dt>Checks waiting for a person</dt>
            <template v-if="site.pagesIncluded">
              <dd class="figure" :class="site.waiting ? 'tone-caution' : site.held === 'review' ? '' : 'tone-good'"><NuxtLink :to="`${sitePath(site.id)}/review`" class="plain">{{ fmtInt(site.waiting) }}<span class="sr-only"> {{ site.waiting === 1 ? "check" : "checks" }} waiting for a person, {{ site.name }}</span></NuxtLink></dd>
              <dd v-if="site.waiting" class="small">Not failures. Each lowers the score until it is settled.</dd>
              <dd v-else-if="site.held === 'review'" class="small"><NuxtLink :to="`${sitePath(site.id)}/review`">See Needs review<span class="sr-only">: {{ site.name }}</span></NuxtLink>: something there keeps the site from 100.</dd>
              <dd v-else class="small muted">Nothing to decide</dd>
            </template>
            <dd v-else class="small muted">Not known until a scan completes</dd>
          </div>
          <div>
            <dt>Pages in the score</dt>
            <dd class="figure"><NuxtLink v-if="site.pagesIncluded" :to="`${sitePath(site.id)}/pages`" class="plain">{{ fmtInt(site.pagesIncluded) }}<span class="sr-only"> pages, {{ site.name }}</span></NuxtLink><template v-else>0</template></dd>
          </div>
          <div>
            <dt>Files linked</dt>
            <template v-if="site.files">
              <dd class="figure"><NuxtLink :to="`${sitePath(site.id)}/files`" class="plain">{{ fmtInt(site.files.count) }}<span class="sr-only"> files linked from the pages of {{ site.name }}</span></NuxtLink></dd>
              <dd class="small muted">{{ filesNote(site.files, site.externalFiles) }}</dd>
              <dd v-if="site.files.count" class="small"><NuxtLink :to="`${sitePath(site.id)}/files`">Each file and its grade<span class="sr-only">, {{ site.name }}</span></NuxtLink></dd>
            </template>
            <dd v-else class="small muted">{{ FILES_NOT_COUNTED }}</dd>
          </div>
        </dl>
        <ScanStatus :status="statusOf(site)" class="sitecard-scans" />
      </li>
    </ul>
    <p v-if="data.sites.length" class="small"><NuxtLink to="/third-party">Third-party content on every site</NuxtLink>: maps, charts, videos and forms from other addresses, which the sites cannot fix themselves.</p>
  </div>
</template>
