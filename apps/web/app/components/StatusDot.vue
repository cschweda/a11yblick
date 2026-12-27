<script setup lang="ts">
// The status dot in the header of every page, signed in or not: green
// ("Operational") when everything works, yellow when the scanner is silent, the backup late or the disk nearly full, red when the database
// or the app cannot be reached. Always with the word beside it, never the
// colour alone, and a link to the status page.
const { level } = useStatus();
</script>

<template>
  <NuxtLink to="/status" class="statusdot" :class="`statusdot-${level}`">
    <span class="dot" aria-hidden="true" /><span class="sr-only">Status: </span>{{ STATUS_WORDS[level] }}
  </NuxtLink>
</template>
