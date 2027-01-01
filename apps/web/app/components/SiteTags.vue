<script setup lang="ts">
// The tags of one site, each a link to the list of every site that has it.
defineProps<{ tags: string[]; site: string; /** the page with the list */ path: string }>();
const route = useRoute();
// On the list itself, the order chosen there stays.
const to = (path: string, tag: string) => ({ path, query: { ...(route.path === path ? route.query : {}), tag } });
// Said of the one chosen alone: a link by itself takes every address on this path for the present one.
const chosen = (path: string, tag: string) => route.path === path && tagOf(route.query.tag) === tag;
</script>

<template>
  <ul v-if="tags.length" class="taglist" :aria-label="`Tags of ${site}`">
    <li v-for="t in tags" :key="t"><NuxtLink :to="to(path, t)" class="sitetag" :aria-current="chosen(path, t) ? 'true' : undefined">{{ tagLabel(t) }}<span class="sr-only">: show only what has this tag</span></NuxtLink></li>
  </ul>
</template>
