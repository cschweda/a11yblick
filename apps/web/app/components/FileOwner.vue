<script setup lang="ts">
// Whose server a file is on. Nothing while no admin has said which servers are the organization's own.
import type { FileRow } from "@a11yblick/db";

defineProps<{ file: Pick<FileRow, "url" | "external" | "name">; owner: string }>();
</script>

<template>
  <div v-if="file.external !== null" class="small" style="margin-top: 0.25rem"><FileWhere :external="file.external" :owner="owner" :about="file.name" /><template v-if="file.external">{{ " " }}<span class="muted" style="font-weight: 400; overflow-wrap: anywhere">{{ serverOf(file.url) }}</span></template></div>
</template>
