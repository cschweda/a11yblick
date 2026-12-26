<script setup lang="ts">
// Above and below the list of Needs review: how many are left, and the way to
// the others. It counts what is left as verdicts are given, and "Next" begins
// with the first element not shown yet, wherever that is by then.
const props = defineProps<{ start: number; shown: number; total: number; size: number; what: string; place: "above" | "below" }>();
const emit = defineEmits<{ again: [] }>();
const route = useRoute();
const turn = computed(() => turnFrom(props));
const link = (skip: number) => ({ query: { ...route.query, page: undefined, skip: skip || undefined } });
</script>

<template>
  <nav class="pager" :class="{ 'pager-top': place === 'above' }" :aria-label="`${what}, ${place} the list`">
    <span class="num muted"><template v-if="shown">{{ shownOf(turn.from, turn.to, total, what) }}</template><template v-else-if="total">All judged on this list. {{ total === 1 ? shownOf(1, 1, 1, what) : `${fmtInt(total)} ${what}` }}</template><template v-else>None left to judge</template></span>
    <NuxtLink v-if="turn.previous !== null" :to="link(turn.previous)" rel="prev">Previous</NuxtLink>
    <UButton v-if="turn.next !== null && turn.next === start" type="button" size="xs" color="neutral" variant="outline" @click="emit('again')">Show the next ones</UButton>
    <NuxtLink v-else-if="turn.next !== null" :to="link(turn.next)" rel="next">Next</NuxtLink>
  </nav>
</template>
