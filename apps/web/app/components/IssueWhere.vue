<script setup lang="ts">
// Exactly where an issue is: the address of each of the first pages it is
// on, as a link to that page's findings, then how many more there are.
const props = defineProps<{ issueId: number; pages: number; where: { id: number; url: string }[] | undefined; more?: string }>();
const rest = computed(() => Math.max(0, props.pages - (props.where?.length ?? 0)));
</script>

<template>
  <ul v-if="where?.length" class="where">
    <li v-for="w in where" :key="w.id"><span class="sr-only">On page </span><NuxtLink :to="`/pages/${w.id}`">{{ w.url }}</NuxtLink></li>
    <li v-if="rest"><NuxtLink :to="more ?? `/issues/${issueId}`">and {{ plural(rest, "more page") }}<span class="sr-only"> with this issue ({{ issueId }})</span></NuxtLink></li>
  </ul>
</template>
