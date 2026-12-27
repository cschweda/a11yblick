<script setup lang="ts">
// The same indicator in the bar at the end of every screen, in a sentence.
const { level } = useStatus();
const word = computed(() => ({ unknown: "Status", ok: "All systems operational", degraded: "Degraded: something needs attention", down: "Outage" })[level.value]);
</script>

<template>
  <NuxtLink to="/status" class="health statusdot" :class="`statusdot-${level}`"><span class="dot" aria-hidden="true" />{{ word }}</NuxtLink>
</template>
