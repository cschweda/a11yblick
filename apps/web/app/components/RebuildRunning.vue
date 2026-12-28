<script setup lang="ts">
import type { Rebuild } from "@a11yblick/db";

// A rebuild started here, while it lasts: that it is running, for how long
// already, and what comes after it.
const props = defineProps<{ rebuild: Rebuild }>();
const now = ref(0);
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  now.value = Date.now();
  timer = setInterval(() => (now.value = Date.now()), 1000);
});
onBeforeUnmount(() => clearInterval(timer));
const seconds = computed(() => Math.max(0, Math.round((now.value - Date.parse(props.rebuild.askedAt)) / 1000)));
</script>

<template>
  <div class="rebuild scan-live">
    <div class="rebuild-run" aria-hidden="true"><span /></div>
    <p><strong>Rebuilding on Netlify</strong><template v-if="now">: <span class="num">{{ Math.floor(seconds / 60) }}:{{ String(seconds % 60).padStart(2, "0") }}</span> so far</template></p>
    <p class="small">Asked for <AppTime :at="rebuild.askedAt" format="short" />. The scan is requested when Netlify reports that the new version is live. This page may be closed.</p>
  </div>
</template>
