<script setup lang="ts">
import type { SiteStatus } from "@a11yblick/db";

// A site's scan status, in sentences (design §6.4): when it was last
// scanned, when it will be scanned next, and, while a scan is waiting or
// running, that it is, how far it has got and how long it has left.
const props = defineProps<{ status: SiteStatus; detailed?: boolean }>();
const tz = useTimeZone();
const current = computed(() => props.status.current);
const percent = computed(() => (current.value && current.value.pagesFound > 0 ? Math.min(100, Math.round((current.value.pagesDone / current.value.pagesFound) * 100)) : 0));
const problems = computed(() => Object.entries(current.value?.byStatus ?? {}).filter(([status, n]) => status !== "scanned" && n > 0));
</script>

<template>
  <div class="stack" style="--gap: 0.35rem">
    <template v-if="current">
      <p style="margin: 0; font-weight: 600">
        <StateWord :value="current.state" />
        <template v-if="current.state === 'scanning' || current.state === 'finalizing' || current.state === 'stalled'">
          : <NuxtLink :to="`/scans/${current.id}`" class="num">{{ fmtInt(current.pagesDone) }} of {{ fmtInt(current.pagesFound) }} pages</NuxtLink><template v-if="current.secondsLeft !== null">, {{ fmtDuration(current.secondsLeft) }} left</template>
        </template>
        <template v-else-if="current.state === 'discovering'">: <span class="num">{{ fmtInt(current.pagesFound) }}</span> found so far</template>
      </p>
      <div v-if="current.pagesFound > 0" class="bar" role="progressbar" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100" :aria-label="`Scan progress: ${percent} percent`" style="max-width: 22rem; margin-top: 0.4rem">
        <span class="c" :style="{ width: `${percent}%` }" />
      </div>
      <p v-if="current.state === 'paused'" class="small" style="margin: 0.4rem 0 0">{{ current.pauseReason ?? "The scan is paused." }}</p>
      <p v-if="current.state === 'stalled'" class="small" style="margin: 0.4rem 0 0">No page has finished for 15 minutes. The worker may have stopped; it will pick the scan up again when it is back.</p>
      <p v-if="detailed" class="small muted" style="margin: 0.4rem 0 0">
        {{ scanTypeWord(current.type) }} scan, started <AppTime :at="current.startedAt" format="short" />
        <template v-if="current.pagesPerHour">
          · <span class="num">{{ fmtInt(Math.round(current.pagesPerHour)) }}</span> pages an hour{{ current.rateFrom === "last-full-scan" ? " (the last full scan's rate)" : "" }}
        </template>
        <template v-if="current.estimatedFinish"> · expected to finish <AppTime :at="current.estimatedFinish" format="short" /></template>
        <template v-if="problems.length">
          · <span v-for="([status, n], i) in problems" :key="status">{{ i ? ", " : "" }}<NuxtLink :to="{ path: `/sites/${props.status.siteId}/pages`, query: { status } }">{{ fmtInt(n) }} {{ stateOf(status).word.toLowerCase() }}</NuxtLink></span>
        </template>
      </p>
      <p v-if="detailed && current.currentUrl" class="small muted mono" style="margin: 0.2rem 0 0; overflow-wrap: anywhere">{{ current.currentUrl }}</p>
    </template>
    <p v-if="status.queued" class="small" style="margin: 0">
      <StateWord value="queued" />: a {{ scanTypeWord(status.queued.type) }} scan{{ current ? " will start when this one ends" : "" }}<template v-if="status.queued.merged > 0"> ({{ plural(status.queued.merged + 1, "request") }} merged)</template>.
    </p>
    <p class="small" :class="{ muted: !!current }" style="margin: 0">
      <template v-if="status.lastScan">Last scanned <AppTime :at="status.lastScan.finishedAt" /> ({{ scanTypeWord(status.lastScan.type) }}, {{ plural(status.lastScan.pages, "page") }}).</template>
      <template v-else>Not scanned yet.</template>
    </p>
    <p v-if="status.lastProblem" class="small" style="margin: 0">The most recent scan {{ scanStateWord(status.lastProblem.state) }}<template v-if="status.lastProblem.finishedAt"> on <AppTime :at="status.lastProblem.finishedAt" format="short" /></template>; the score is from the scan before it.</p>
    <p class="small muted" style="margin: 0">
      <template v-if="status.nextScheduled">Next scheduled scan: <AppTime :at="status.nextScheduled.at" /> ({{ scanTypeWord(status.nextScheduled.type) }}).</template>
      <template v-else>No scheduled scan.</template>
    </p>
  </div>
</template>
