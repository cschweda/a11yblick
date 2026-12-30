<script setup lang="ts">
// A file's grade, which opens the File Auditor's full report on it; or why there is none.
import type { FileRow } from "@a11yblick/db";
const props = defineProps<{ file: Pick<FileRow, "grade" | "before" | "notGraded" | "answer" | "name" | "pages"> }>();
const why = computed(() => (props.file.answer === "missing" || props.file.answer === "page" ? "No file to grade" : props.file.pages === 0 ? "Not graded: no page shows a link to it" : props.file.notGraded ? `Not graded. ${props.file.notGraded}` : "Not graded yet"));
</script>

<template>
  <template v-if="file.grade">
    <a v-if="file.grade.reportUrl" :href="file.grade.reportUrl" target="_blank" rel="noopener noreferrer" class="nowrap"><strong>{{ file.grade.grade }}</strong>, {{ file.grade.score }} of 100<span class="sr-only">: open the full report on {{ file.name }} (opens a new tab)</span></a>
    <span v-else class="nowrap"><strong>{{ file.grade.grade }}</strong>, {{ file.grade.score }} of 100</span>
    <div class="small muted">Graded <AppTime :at="file.grade.at" format="date" /></div>
    <div v-if="file.before" class="small">{{ gradeBefore(file.before) }}</div>
    <div v-if="file.grade.changedSince" class="small">The file has changed since. It will be graded again.</div>
  </template>
  <span v-else class="small muted">{{ why }}</span>
</template>
