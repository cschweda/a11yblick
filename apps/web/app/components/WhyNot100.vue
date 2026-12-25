<script setup lang="ts">
// Why a score with no failed test is not 100 (design §7.2): 100 is kept for
// a site with nothing left to do. Says what kind of thing is left, in words.
// A yes-or-no property that is not given is false in Vue: links are shown unless a page says otherwise.
withDefaults(defineProps<{ held: "unread" | "aside" | "covered" | "review" | "tests" | null; siteId?: number; link?: boolean }>(), { link: true });
</script>

<template>
  <p v-if="held" class="standing" data-kind="held">
    <strong>Why this is not 100:</strong> no test failed, but
    <template v-if="held === 'review'">at least one question about Level A or AA is waiting for a person to decide, or a person decided that it is a failure.</template>
    <template v-else-if="held === 'tests'">at least one test did not finish on every page. The next scan will repeat it.</template>
    <template v-else-if="held === 'covered'">at least one page opened with a box in front of it that switched off the rest of the page, so that page was not fully tested.</template>
    <template v-else>not every page could be read.</template>
    A score of 100 is shown only when nothing remains unresolved.
    <NuxtLink v-if="held === 'review' && siteId && link !== false" :to="`/sites/${siteId}/review`">See what is waiting</NuxtLink>
  </p>
</template>
