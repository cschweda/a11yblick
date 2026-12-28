<script setup lang="ts">
import type { Rebuild } from "@a11yblick/db";

// The site's newest build on Netlify, as a badge: published, building or failed,
// whoever started it. Drawn here from what the server reads, because
// Netlify's own picture would be a request from this browser to another
// address, which no page here makes.
export type NetlifyState = "building" | "success" | "failed" | "canceled" | null;
const props = defineProps<{ /** undefined until it has been read */ state: NetlifyState | undefined; rebuild: Rebuild | null }>();
const ours = computed(() => props.rebuild?.state === "building");
const shown = computed((): { word: string; tone: "good" | "bad" | "run" | "none"; mark: string } => {
  if (ours.value && props.state !== "building") return { word: props.rebuild!.seen ? "Confirming" : "Waiting to start", tone: "run", mark: "" };
  switch (props.state) {
    case undefined: return { word: "Reading", tone: "none", mark: "" };
    case "building": return { word: "Rebuilding", tone: "run", mark: "" };
    case "success": return { word: "Published", tone: "good", mark: "✓" };
    case "failed": return { word: "Build failed", tone: "bad", mark: "✕" };
    case "canceled": return { word: "Build canceled", tone: "bad", mark: "✕" };
    default: return { word: "Not available", tone: "none", mark: "?" };
  }
});
</script>

<template>
  <p class="rebuild-badge" :data-tone="shown.tone">
    <span class="rebuild-who">Netlify</span>
    <span class="rebuild-word"><span v-if="shown.tone === 'run'" class="rebuild-ring turning" aria-hidden="true" /><span v-else-if="shown.mark" aria-hidden="true">{{ shown.mark }}</span><span role="status"><span class="sr-only">Newest build: </span>{{ shown.word }}</span></span>
  </p>
</template>
