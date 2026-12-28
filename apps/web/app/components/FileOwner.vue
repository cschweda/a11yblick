<script setup lang="ts">
// Whose server a file is on: a dot and the words, so that the colour is never
// the only sign (WCAG 1.4.1). Nothing while no admin has said which servers are ours.
import type { FileRow } from "@a11yblick/db";

defineProps<{ file: Pick<FileRow, "url" | "external"> }>();
</script>

<template>
  <div v-if="file.external !== null" class="small" style="font-weight: 600; margin-top: 0.25rem"><span class="statusdot" :class="file.external ? 'statusdot-down' : 'statusdot-ok'"><span class="dot" aria-hidden="true" />{{ file.external ? "External" : "Ours" }}</span><span v-if="file.external" class="muted" style="font-weight: 400; overflow-wrap: anywhere">: {{ serverOf(file.url) }}</span></div>
</template>
