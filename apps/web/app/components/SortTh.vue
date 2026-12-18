<script setup lang="ts">
// A column header that sorts. The sort lives in the address, so it survives
// a reload, can be shared, and is what the CSV download uses.
const props = defineProps<{ field: string; numeric?: boolean; current: string; dir: "asc" | "desc"; firstDir?: "asc" | "desc" }>();
const route = useRoute();
const active = computed(() => props.current === props.field);
const next = computed(() => (active.value ? (props.dir === "asc" ? "desc" : "asc") : (props.firstDir ?? (props.numeric ? "desc" : "asc"))));
const to = computed(() => ({ query: { ...route.query, sort: props.field, dir: next.value, page: undefined } }));
</script>

<template>
  <th scope="col" :class="{ r: numeric }" :aria-sort="active ? (dir === 'asc' ? 'ascending' : 'descending') : undefined">
    <NuxtLink :to="to">
      <slot /><span aria-hidden="true">{{ active ? (dir === "asc" ? " ↑" : " ↓") : "" }}</span>
      <span class="sr-only">{{ active ? `, sorted ${dir === "asc" ? "ascending" : "descending"}. ` : ". " }}Sort {{ next === "asc" ? "ascending" : "descending" }}</span>
    </NuxtLink>
  </th>
</template>
