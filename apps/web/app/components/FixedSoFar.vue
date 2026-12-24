<script setup lang="ts">
// What scans have found fixed, in words: elements, whole pages, whole groups.
import type { SiteSummary } from "@a11yblick/db";
const props = defineProps<{ fixed: SiteSummary["failing"]["fixed"] }>();
const words = computed(() => {
  const { elements, pages, groups } = props.fixed;
  if (!elements) return "Nothing fixed yet.";
  const more = [pages ? `${plural(pages, "page")} cleared` : "", groups ? `${plural(groups, "group")} finished` : ""].filter(Boolean);
  return `Fixed so far: ${plural(elements, "element")}${more.length ? `; ${more.join(", ")}` : ""}.`;
});
</script>

<template>
  <span>{{ words }}</span>
</template>
