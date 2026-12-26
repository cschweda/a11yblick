<script setup lang="ts">
const props = defineProps<{ total: number; pageSize: number; what: string; above?: boolean }>();
const route = useRoute();
const page = computed(() => Math.max(1, Number(route.query.page ?? 1) || 1));
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)));
const from = computed(() => (props.total === 0 ? 0 : (page.value - 1) * props.pageSize + 1));
const to = computed(() => Math.min(props.total, page.value * props.pageSize));
const link = (n: number) => ({ query: { ...route.query, page: n === 1 ? undefined : n } });
</script>

<template>
  <nav class="pager" :class="{ 'pager-top': above }" :aria-label="`Pages of ${what}, ${above ? 'above' : 'below'} the list`">
    <span class="num muted">{{ shownOf(from, to, total, what) }}</span>
    <NuxtLink v-if="page > 1" :to="link(page - 1)" rel="prev">Previous</NuxtLink>
    <NuxtLink v-if="page < pages" :to="link(page + 1)" rel="next">Next</NuxtLink>
  </nav>
</template>
