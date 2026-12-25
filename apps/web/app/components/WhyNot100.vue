<script setup lang="ts">
// Why a score with no failed test is not 100 (design §7.2): 100 is kept for
// a site with nothing left to do. Says what kind of thing is left, in words.
defineProps<{ held: "unread" | "aside" | "review" | "tests" | null; siteId?: number; link?: boolean }>();
</script>

<template>
  <p v-if="held" class="standing" data-kind="held">
    <strong>Why this is not 100:</strong> no test failed, but
    <template v-if="held === 'review'">something is still waiting for a person to check, or a person checked it and found a problem.</template>
    <template v-else-if="held === 'tests'">one of the checks did not finish on every page. The next scan tries again.</template>
    <template v-else>not every page could be read.</template>
    100 is given only when nothing is left to do.
    <NuxtLink v-if="held === 'review' && siteId && link !== false" :to="`/sites/${siteId}/review`">See what is waiting</NuxtLink>
  </p>
</template>
