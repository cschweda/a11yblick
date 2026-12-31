<script setup lang="ts">
import type { SiteStatus } from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";

// A site's scan status, in sentences (design §6.4): when it was last
// scanned, when it will be scanned next, and, while a scan is waiting or
// running, that it is, how far it has got and how long it has left.
const props = defineProps<{ status: SiteStatus; detailed?: boolean; /** the rebuild is shown elsewhere on the screen */ noRebuild?: boolean }>();
const tz = useTimeZone();
const current = computed(() => props.status.current);
// Under way, and not paused or stalled: the strip has a colour of its own while it lasts.
const live = computed(() => ["discovering", "scanning", "finalizing"].includes(current.value?.state ?? ""));
const rebuild = computed(() => (props.noRebuild ? null : props.status.rebuild));
const percent = computed(() => (current.value && current.value.pagesFound > 0 ? Math.min(100, Math.round((current.value.pagesDone / current.value.pagesFound) * 100)) : 0));
const problems = computed(() => Object.entries(current.value?.byStatus ?? {}).filter(([status, n]) => status !== "scanned" && n > 0));
</script>

<template>
  <div class="stack" :class="{ 'scan-live': live || (rebuild && !rebuild.waiting) }" style="--gap: 0.35rem">
    <RebuildRunning v-if="rebuild" :rebuild="rebuild" :waiting="rebuild.waiting" strip />
    <template v-if="current">
      <p class="scan-kind">{{ scanKind(current.type) }}</p>
      <p style="margin: 0; font-weight: 600">
        <StateWord :value="current.state" />
        <template v-if="current.state === 'scanning' || current.state === 'finalizing' || current.state === 'stalled'">
          : <NuxtLink :to="`/scans/${current.scanId}`" class="num">{{ fmtInt(current.pagesDone) }} of {{ fmtInt(current.pagesFound) }} pages</NuxtLink><template v-if="current.secondsLeft !== null">, {{ fmtDuration(current.secondsLeft) }} left</template>
        </template>
        <template v-else-if="current.state === 'discovering'">: <span class="num">{{ fmtInt(current.pagesFound) }}</span> found so far</template>
      </p>
      <div v-if="current.pagesFound > 0" class="bar" role="progressbar" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100" :aria-label="`${scanKind(current.type).split(':')[0]} progress: ${percent} percent`" style="max-width: 22rem; margin-top: 0.4rem">
        <span class="c" :style="{ width: `${percent}%` }" />
      </div>
      <p v-if="current.state === 'discovering'" class="small" role="status" style="margin: 0.4rem 0 0">Preparing, before any page is scanned: {{ current.step ?? "starting" }}.</p>
      <p v-if="current.state === 'paused'" class="small" style="margin: 0.4rem 0 0">{{ current.pauseReason ?? "The scan is paused." }}</p>
      <p v-if="current.state === 'stalled'" class="small" style="margin: 0.4rem 0 0">No page has finished for 15 minutes. The worker may have stopped; it will pick the scan up again when it is back.</p>
      <p v-if="detailed" class="small muted" style="margin: 0.4rem 0 0">
        Started <AppTime :at="current.startedAt" format="short" />
        <template v-if="current.pagesPerHour">
          · <span class="num">{{ fmtInt(Math.round(current.pagesPerHour)) }}</span> pages an hour{{ current.rateFrom === "last-full-scan" ? " (the last full scan's rate)" : "" }}
        </template>
        <template v-if="current.estimatedFinish"> · expected to finish <AppTime :at="current.estimatedFinish" format="short" /></template>
        <template v-if="problems.length">
          · <span v-for="([status, n], i) in problems" :key="status">{{ i ? ", " : "" }}<NuxtLink :to="{ path: `${sitePath(props.status.siteId)}/pages`, query: { status } }">{{ fmtInt(n) }} {{ stateOf(status).word.toLowerCase() }}</NuxtLink></span>
        </template>
      </p>
      <p v-if="detailed && current.currentUrl" class="small muted mono" style="margin: 0.2rem 0 0; overflow-wrap: anywhere"><OpenPage :url="current.currentUrl" whole /></p>
      <div v-if="detailed && current.notRead?.total" class="notread" role="group" aria-labelledby="notread-h">
        <p id="notread-h" class="notread-h"><span aria-hidden="true">✕ </span>{{ fmtInt(current.notRead.total) }} of the {{ fmtInt(current.pagesDone) }} pages tried so far could not be read</p>
        <p class="small">The scan carries on and each of these is tried again by the next scan. If most pages are failing, something is wrong between the scanner and the site: cancel the scan rather than let it run.</p>
        <ul>
          <li v-for="p in current.notRead.latest" :key="p.pageId">
            <PageLink :id="p.pageId" :url="p.url" mono />
            <span class="small"> <StateWord :value="p.status" />: {{ whyNotRead(p.status, p.reason, p.httpStatus) }}</span>
          </li>
        </ul>
        <p v-if="current.notRead.total > current.notRead.latest.length" class="small">The newest {{ current.notRead.latest.length }} are shown. <NuxtLink :to="`/scans/${current.scanId}`">All of them, on the scan’s own page</NuxtLink></p>
      </div>
    </template>
    <p v-if="status.queued" class="small" style="margin: 0">
      <StateWord value="queued" />: {{ status.queued.type === "incremental" ? "an" : "a" }} {{ scanTypeWord(status.queued.type) }} scan{{ status.queued.type === "urls" || !current ? "" : ", after the scan of this site that is under way" }}<template v-if="status.queued.merged > 0"> ({{ plural(status.queued.merged + 1, "request") }} merged)</template>. It starts by itself when there is room: at most {{ config.crawl.scansAtOnce }} scans run at once<template v-if="status.rebuild && !status.rebuild.waiting">, and none of a site while it is rebuilt</template>.
    </p>
    <p v-if="status.queuedPages" class="small" style="margin: 0"><StateWord value="queued" />: a scan of {{ plural(status.queuedPages.pages, "chosen page") }}.</p>
    <p class="small" :class="{ muted: !!current || !!rebuild }" style="margin: 0">
      <template v-if="status.lastScan">{{ current ? "Last completed scan, before this one:" : "Last scanned" }} <NuxtLink :to="`/scans/${status.lastScan.scanId}`"><AppTime :at="status.lastScan.finishedAt" /></NuxtLink> ({{ scanTypeWord(status.lastScan.type) }}, {{ scanReach(status.lastScan.byStatus, status.lastScan.pages) }}).</template>
      <template v-else>Not scanned yet.</template>
    </p>
    <p v-if="!current && status.lastScan && status.lastScan.pages === 0 && status.lastScan.robotsOut > 0" class="small" style="margin: 0"><strong>That scan read no page, because the site’s robots.txt asks automated visitors to stay away.</strong> If the site is your organization’s own, an admin can allow scans of it: Settings, “How it is read”, robots.txt.</p>
    <!-- A nightly incremental scan often follows a full one within minutes, and stood here alone. -->
    <p v-if="status.lastFull" class="small muted" style="margin: 0">
      Last full scan <NuxtLink :to="`/scans/${status.lastFull.scanId}`"><AppTime :at="status.lastFull.finishedAt" /></NuxtLink> ({{ scanReach(status.lastFull.byStatus, status.lastFull.pages) }}).
    </p>
    <p v-if="status.lastProblem" class="small" style="margin: 0">The most recent scan {{ scanStateWord(status.lastProblem.state) }}<template v-if="status.lastProblem.finishedAt"> on <AppTime :at="status.lastProblem.finishedAt" format="short" /></template>; the score is from the scan before it.</p>
    <p class="small muted" style="margin: 0">
      <template v-if="status.nextScheduled">Next scheduled scan: <AppTime :at="status.nextScheduled.at" /> ({{ scanTypeWord(status.nextScheduled.type) }}).</template>
      <template v-else>No scheduled scan.</template>
    </p>
  </div>
</template>
