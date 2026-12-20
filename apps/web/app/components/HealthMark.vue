<script setup lang="ts">
// The same indicator in the footer of every page, in a sentence.
const { level } = useStatus();
const word = computed(() => ({ unknown: "Status", ok: "All systems working", degraded: "The scanner is not answering", down: "Something is not working" })[level.value]);
</script>

<template>
  <NuxtLink to="/status" class="health statusdot" :class="`statusdot-${level}`"><span class="dot" aria-hidden="true" />{{ word }}</NuxtLink>
</template>
