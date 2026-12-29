<script setup lang="ts">
// What fails inside content from another address, such as a map, a chart or a
// video: counted by itself, because only its supplier can repair it, and
// still in the score, because visitors meet it on the page (design §10.6).
import type { SiteSummary } from "@a11yblick/db";

defineProps<{ found: SiteSummary["failing"]["thirdParty"]; siteId: number; site: string }>();
</script>

<template>
  <dd class="figure" :class="found.elements || found.elsewhere ? 'tone-third' : ''"><NuxtLink :to="`/sites/${siteId}/others`" class="plain">{{ fmtInt(found.elements) }}<span class="sr-only"> third-party content {{ found.elements === 1 ? "issue" : "issues" }}, {{ site }}</span></NuxtLink></dd>
  <template v-if="found.elements">
    <dd class="small">On {{ plural(found.pages, "page") }}, from {{ found.from.slice(0, 3).join(", ") }}<template v-if="found.from.length > 3"> and {{ fmtInt(found.from.length - 3) }} more</template></dd>
    <dd class="small muted">Not in the site’s own code. Only whoever made or supplies this content can fix it. It counts in the score.</dd>
  </template>
  <dd v-else class="small muted">None found in content shown on the site’s pages</dd>
  <dd v-if="found.elsewhere" class="small">{{ plural(found.elsewhere, "item") }} published on another service {{ found.elsewhere === 1 ? "fails" : "fail" }} at {{ found.elsewhere === 1 ? "its" : "their" }} own address <span class="muted">(not in the score)</span></dd>
</template>
