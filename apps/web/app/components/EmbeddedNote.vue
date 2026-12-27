<script setup lang="ts">
// Says, beside a score, how much of what fails or waits is inside content
// embedded from another address (design §10.6). It counts, and only its
// supplier can correct it. Counts from the results, never a guess.
const props = defineProps<{ embedded: { failed: number; waiting: number; from?: string[] }; /** all failed checks of the site */ failed: number; /** what a check is called: "test" on the public summary */ unit?: string; siteId?: number }>();
const unit = computed(() => props.unit ?? "check");
const fails = computed(() => {
  const n = props.embedded.failed;
  if (!n) return "";
  const which = n === props.failed ? (n === 1 ? `The one failed ${unit.value}` : `All ${fmtInt(n)} failed ${unit.value}s`) : `${fmtInt(n)} of the ${fmtInt(props.failed)} failed ${unit.value}s`;
  return `${which} failed only inside content embedded from another address, such as a map, a chart or a video.`;
});
const waits = computed(() => {
  const n = props.embedded.waiting;
  if (!n) return "";
  return `${plural(n, unit.value)} ${n === 1 ? "waits" : "wait"} for a person only because of ${props.embedded.failed ? "such content" : "content embedded from another address, such as a map, a chart or a video"}.`;
});
</script>

<template>
  <p v-if="fails || waits" class="standing" data-kind="embedded">
    <strong>Third-party embeds with {{ fails ? "issues" : "open questions" }}.</strong> {{ fails }} {{ waits }}<template v-if="embedded.from?.length"> It comes from {{ embedded.from.join(", ") }}.</template>
    It counts in the score, because visitors meet it on the page. Its code comes from that other address, not from this site.
    <NuxtLink v-if="siteId && fails" :to="`/sites/${siteId}/others`">See what fails, and on which pages</NuxtLink>
  </p>
</template>
