<script setup lang="ts">
// Notes on one row of a list: fetched when they are opened, not before.
const props = defineProps<{ siteId: number; about: string; what: string; count?: number; title?: string }>();
const opened = ref(false);
const added = ref(0);
const shown = computed(() => (props.count ?? 0) + added.value);
const open = (event: Event) => {
  if ((event.target as HTMLDetailsElement).open) opened.value = true;
};
</script>

<template>
  <details class="small" style="margin-top: 0.4rem" @toggle="open">
    <summary>{{ title ?? "Notes" }}{{ shown ? ` (${fmtInt(shown)})` : "" }}<span class="sr-only">: {{ what }}</span></summary>
    <NotesPanel v-if="opened" plain :site-id="siteId" :about="about" :what="what" @added="added++" />
  </details>
</template>
