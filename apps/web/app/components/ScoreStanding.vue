<script setup lang="ts">
// Says, beside a score, whether it is the site's score or a provisional one
// (design §7.3): in words first, in colour second.
const props = defineProps<{ score: number | null; provisional: boolean; pagesNotRead: number; pagesIncluded: number; siteId?: number; link?: boolean }>();
const all = computed(() => props.pagesIncluded + props.pagesNotRead);
</script>

<template>
  <div v-if="score !== null && provisional" class="standing" data-kind="provisional">
    <p class="standing-h"><span aria-hidden="true">◔ </span>Provisional score</p>
    <p>
      <strong>{{ fmtInt(pagesNotRead) }} of {{ fmtInt(all) }} {{ all === 1 ? "page" : "pages" }} could not be read</strong>, so this figure covers only the {{ fmtInt(pagesIncluded) }} that {{ pagesIncluded === 1 ? "was" : "were" }}.
      It is something to work from, not the site’s score: the pages that were not read may pass or fail, and nothing is assumed about them. It becomes final when every page has been read.
    </p>
    <p v-if="siteId && link !== false"><NuxtLink :to="{ path: `/sites/${siteId}/pages`, query: { status: 'unread' } }">See {{ pagesNotRead === 1 ? "the page that was not read, and why" : `the ${fmtInt(pagesNotRead)} pages that were not read, and why each was not` }}</NuxtLink></p>
  </div>
  <p v-else-if="score !== null" class="standing" data-kind="complete"><span aria-hidden="true">✓ </span><strong>Every page read.</strong> All {{ fmtInt(pagesIncluded) }} {{ pagesIncluded === 1 ? "page is" : "pages are" }} in this score.</p>
</template>
