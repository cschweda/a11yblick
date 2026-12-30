<script setup lang="ts">
// Every file to download, everywhere: what most people who read the results
// come for, so it is the same solid block with an arrow and the kind of file.
defineProps<{ to: string; label: string; kind?: "CSV" | "Word"; /** said by a screen reader after the label */ about?: string; small?: boolean }>();
</script>

<template>
  <a :href="to" download class="download noprint" :data-small="small || undefined">
    <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M8 1h4v8h4l-6 6-6-6h4zM2 16h16v3H2z" /></svg>
    <span>{{ label }}<span v-if="about" class="sr-only">: {{ about }}</span></span>
    <span class="download-kind"><span class="sr-only">(</span>{{ kind ?? "CSV" }}<span class="sr-only">)</span></span>
  </a>
</template>
