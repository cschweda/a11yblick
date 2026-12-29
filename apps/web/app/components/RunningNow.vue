<script setup lang="ts">
import type { SiteStatus, WaitingScan } from "@a11yblick/db";

// The bar at the top of the Sites screen: which scans and rebuilds run now,
// and what waits. It is always there, so that nothing below it moves when a
// scan starts. The layout's live region says what starts and ends, so this
// has none of its own. A rebuild is one started from here: one that a push
// to GitHub or Netlify itself starts is not known to this app.
const props = defineProps<{ sites: { id: number; name: string; status: SiteStatus }[]; /** what waits, the next one first */ order: WaitingScan[]; /** this person sees some of the sites only */ some?: boolean }>();
const now = computed(() => activityOf(props.sites, props.order));
const live = computed(() => now.value.scans.length + now.value.rebuilds.length > 0);
const waiting = computed(() => [
  { what: now.value.scansWaiting.length > 1 ? "Scans waiting, in the order they will run" : "Scans waiting", sites: now.value.scansWaiting },
  { what: "Scans paused", sites: now.value.paused },
  { what: "Rebuilds waiting", sites: now.value.rebuildsWaiting },
].filter((line) => line.sites.length));
const clock = ref(0);
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  clock.value = Date.now();
  timer = setInterval(() => (clock.value = Date.now()), 1000);
});
onBeforeUnmount(() => clearInterval(timer));
const kind = (type: string) => scanKind(type).split(":")[0]!;
</script>

<template>
  <section class="running" :class="{ 'scan-live': live }" aria-labelledby="running-h">
    <h2 id="running-h" class="sr-only">Running now</h2>
    <p v-if="!live" class="running-none">No scan is running{{ some ? " on the sites you can see" : "" }}. No Netlify rebuild is running.</p>
    <div v-else class="running-cols">
      <div v-if="now.scans.length">
        <h3>{{ plural(now.scans.length, "scan") }} running</h3>
        <ul>
          <li v-for="scan in now.scans" :key="scan.scanId">
            <p><NuxtLink :to="`/sites/${scan.siteId}`">{{ scan.name }}</NuxtLink> <span class="small">{{ kind(scan.type) }}</span></p>
            <div v-if="scan.percent !== null" class="bar" role="progressbar" :aria-valuenow="scan.percent" aria-valuemin="0" aria-valuemax="100" :aria-label="`${scan.name}, ${kind(scan.type).toLowerCase()}: ${scan.percent} percent`"><span class="c" :style="{ width: `${scan.percent}%` }" /></div>
            <p class="small num">
              <template v-if="scan.state === 'discovering'">Preparing<template v-if="scan.pagesFound">: {{ plural(scan.pagesFound, "page") }} found so far</template></template>
              <template v-else><template v-if="scan.state !== 'scanning'"><StateWord :value="scan.state" />: </template>{{ fmtInt(scan.pagesDone) }} of {{ fmtInt(scan.pagesFound) }} pages<template v-if="scan.secondsLeft !== null">, {{ fmtDuration(scan.secondsLeft) }} left</template></template>
            </p>
          </li>
        </ul>
      </div>
      <div v-if="now.rebuilds.length">
        <h3>{{ plural(now.rebuilds.length, "rebuild") }} running</h3>
        <ul>
          <li v-for="build in now.rebuilds" :key="build.siteId">
            <p><NuxtLink :to="`/sites/${build.siteId}`">{{ build.name }}</NuxtLink></p>
            <p class="running-build">
              <span class="rebuild-badge" data-tone="run"><span class="rebuild-who">Netlify</span><span class="rebuild-word"><span class="rebuild-ring turning" aria-hidden="true" />{{ build.seen ? "Rebuilding" : "Waiting to start" }}</span></span>
              <span v-if="clock" class="small num">{{ fmtClock(Math.max(0, Math.round((clock - Date.parse(build.startedAt)) / 1000))) }} so far</span>
            </p>
          </li>
        </ul>
      </div>
    </div>
    <p v-for="line in waiting" :key="line.what" class="small running-wait">{{ line.what }}: <template v-for="(site, i) in line.sites" :key="i">{{ i ? ", " : "" }}<NuxtLink :to="`/sites/${site.siteId}`">{{ site.name }}</NuxtLink></template></p>
  </section>
</template>
