<script setup lang="ts">
// Whose server a file is on, and whether that is the archive. Nothing while no admin has named any.
import type { FileRow } from "@a11yblick/db";

defineProps<{ file: Pick<FileRow, "url" | "external" | "archived" | "name">; owner: string }>();
</script>

<template>
  <div v-if="file.external !== null || file.archived" class="small" style="margin-top: 0.25rem"><FileWhere v-if="file.external !== null" :external="file.external" :owner="owner" :about="file.name" /><template v-if="file.external">{{ " " }}<span class="muted" style="font-weight: 400; overflow-wrap: anywhere">{{ serverOf(file.url) }}</span></template><template v-if="file.archived">{{ " " }}<FileWhere archived :external="false" :owner="owner" :about="file.name" /></template></div>
</template>
