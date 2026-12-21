<script setup lang="ts">
// The same indicator in the footer of every page, in a sentence.
const { level } = useStatus();
const word = computed(() => ({ unknown: "Status", ok: "All systems operational", degraded: "Degraded: the scanner is not answering", down: "Outage" })[level.value]);
</script>

<template>
  <NuxtLink to="/status" class="health statusdot" :class="`statusdot-${level}`"><span class="dot" aria-hidden="true" />{{ word }}</NuxtLink>
</template>
