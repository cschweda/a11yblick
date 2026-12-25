<script setup lang="ts">
// Why a score with no failed test is not 100 (design §7.2): 100 is kept for
// a site with nothing left to do. Says what kind of thing is left, in words.
defineProps<{ held: "unread" | "aside" | "review" | "tests" | null; siteId?: number; link?: boolean }>();
</script>

<template>
  <p v-if="held" class="standing" data-kind="held">
    <strong>Why this is not 100:</strong> no test failed, but
    <template v-if="held === 'review'">at least one question about Level A or AA is waiting for a person to decide, or a person decided that it is a failure.</template>
    <template v-else-if="held === 'tests'">at least one test did not finish on every page. The next scan will repeat it.</template>
    <template v-else>not every page could be read.</template>
    A score of 100 is shown only when nothing remains unresolved.
    <NuxtLink v-if="held === 'review' && siteId && link !== false" :to="`/sites/${siteId}/review`">See what is waiting</NuxtLink>
  </p>
</template>
