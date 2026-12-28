<script setup lang="ts">
// The date a file's server gives for it, or why there is none.
import type { FileRow } from "@a11yblick/db";
defineProps<{ file: Pick<FileRow, "answer" | "modifiedAt"> }>();
</script>

<template>
  <AppTime v-if="file.modifiedAt" :at="file.modifiedAt" format="date" />
  <span v-else class="muted">{{ file.answer === null ? "Not asked yet" : file.answer === "file" ? "None given" : "Not known" }}</span>
</template>
