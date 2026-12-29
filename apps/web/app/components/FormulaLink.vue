<script setup lang="ts">
// The number of the formula that calculated a score, as a link to what it says.
const props = defineProps<{ formula: string | number; /** the number alone, where the word stands before it */ bare?: boolean }>();
const known = computed(() => FORMULAS.some((f) => String(f.id) === String(props.formula)));
</script>

<template>
  <NuxtLink v-if="known" :to="`/technical#formula-${formula}`" :aria-label="bare ? `Formula ${formula}: what it is` : undefined">{{ bare ? formula : `Formula ${formula}` }}</NuxtLink>
  <template v-else>{{ bare ? formula : `Formula ${formula}` }}</template>
</template>
