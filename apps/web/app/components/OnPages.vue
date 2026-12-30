<script setup lang="ts">
// Where on the site some content is: the pages that link to it or show it,
// in sight and not behind a count, because whoever has to check it begins
// there. A long list is folded after the first few.
interface On { id: number; url: string; title: string | null; how?: "link" | "embed" | "both" }
const props = withDefaults(defineProps<{ pages: On[]; /** what is on them, for a screen reader */ of: string; first?: number }>(), { first: 3 });
const HOW = { link: "Linked on this page", embed: "Shown on this page", both: "Linked and shown on this page" } as const;
const more = computed(() => props.pages.slice(props.first));
</script>

<template>
  <div class="onpages">
    <div v-for="p in pages.slice(0, first)" :key="p.id"><div v-if="p.title">{{ p.title }}</div><a :href="webAddress(p.url) ?? undefined" rel="noopener noreferrer">{{ p.url }}</a><div v-if="p.how" class="small muted">{{ HOW[p.how] }}</div></div>
    <details v-if="more.length"><summary>{{ plural(more.length, "more page") }}<span class="sr-only"> with {{ of }}</span></summary><div class="onpages"><div v-for="p in more" :key="p.id"><div v-if="p.title">{{ p.title }}</div><a :href="webAddress(p.url) ?? undefined" rel="noopener noreferrer">{{ p.url }}</a><div v-if="p.how" class="small muted">{{ HOW[p.how] }}</div></div></div></details>
  </div>
</template>
