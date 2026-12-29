<script setup lang="ts">
// Says, beside a score, how much of what fails or waits is inside content
// embedded from another address (design §10.6). It counts, and only its
// supplier can correct it. Counts from the results, never a guess.
const props = defineProps<{ embedded: { failed: number; waiting: number; from?: string[] }; /** all failed checks of the site */ failed: number; /** what a check is called: "test" on the public summary */ unit?: string; siteId?: number }>();
const words = computed(() => embeddedWords(props.embedded, props.failed, props.unit ?? "check"));
const fails = computed(() => words.value.fails);
const waits = computed(() => words.value.waits);
</script>

<template>
  <p v-if="fails || waits" class="standing" data-kind="embedded">
    <strong>Third-party embeds with {{ fails ? "issues" : "open questions" }}.</strong> {{ fails }} {{ waits }}<template v-if="embedded.from?.length"> It comes from {{ embedded.from.join(", ") }}.</template>
    It counts in the score, because visitors meet it on the page. Its code comes from that other address, not from this site, and only whoever made or supplies it can fix it.
    <NuxtLink v-if="siteId && fails" :to="`${sitePath(siteId)}/others`">See what fails, and on which pages</NuxtLink>
  </p>
</template>
