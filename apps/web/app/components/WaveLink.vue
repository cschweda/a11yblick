<script setup lang="ts">
// A second opinion from a checker that is neither ours nor one of our two
// engines: WebAIM's WAVE opens on the page itself. Following the link tells
// WebAIM the page's address, so it is offered, never fetched.
const props = defineProps<{ url: string; about: string }>();
const to = computed(() => `https://wave.webaim.org/report#/${props.url}`);
</script>

<template>
  <UButton :to="to" external target="_blank" rel="noopener noreferrer" color="neutral" variant="outline">Not convinced? Cross-check with WebAIM<span class="sr-only">: {{ about }} (opens a new tab)</span></UButton>
</template>
