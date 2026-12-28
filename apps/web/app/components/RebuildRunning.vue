<script setup lang="ts">
// A rebuild started here, while it lasts: that it is running, for how long
// already, and what comes after it. `strip` is the same on one line, for a
// card on the Sites screen. One that waits says what it waits for.
import config from "../../../../a11yblick.config.ts";

const props = defineProps<{ rebuild: { askedAt: string; startedAt?: string; seen: boolean; scan?: "full" | "incremental" }; /** it has not started: others are ahead of it, or the site is being scanned */ waiting?: boolean; strip?: boolean }>();
const now = ref(0);
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  now.value = Date.now();
  timer = setInterval(() => (now.value = Date.now()), 1000);
});
onBeforeUnmount(() => clearInterval(timer));
const seconds = computed(() => Math.max(0, Math.round((now.value - Date.parse(props.rebuild.startedAt ?? props.rebuild.askedAt)) / 1000)));
const scan = computed(() => (props.rebuild.scan === "full" ? "A full scan" : "An incremental scan"));
</script>

<template>
  <div class="rebuild" :class="strip ? 'rebuild-strip' : 'scan-live'">
    <div v-if="!waiting" class="rebuild-run" aria-hidden="true"><span /></div>
    <p v-if="waiting"><strong>Rebuild waiting to start</strong></p>
    <p v-else><strong>{{ rebuild.seen ? "Rebuilding on Netlify" : "Waiting for Netlify to start the rebuild" }}</strong><template v-if="now">: <span class="num">{{ Math.floor(seconds / 60) }}:{{ String(seconds % 60).padStart(2, "0") }}</span> so far</template></p>
    <p class="small">
      <template v-if="waiting">It starts by itself, in the order asked, when fewer than {{ config.rebuild.atOnce }} rebuilds are running, no scan of this site is under way or paused, and Netlify answers and is not building it already. {{ scan }} follows.<template v-if="!strip"> Asked for <AppTime :at="rebuild.askedAt" format="short" />. This page may be closed.</template></template>
      <template v-else-if="strip">{{ scan }} follows when the new version is live.</template>
      <template v-else>Asked for <AppTime :at="rebuild.askedAt" format="short" />. {{ scan }} is requested when Netlify reports that the new version is live. This page may be closed.</template>
    </p>
  </div>
</template>
