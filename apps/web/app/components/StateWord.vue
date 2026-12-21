<script setup lang="ts">
const props = defineProps<{ value: string | null | undefined }>();
const state = computed(() => stateOf(props.value));
</script>

<template>
  <span class="state" :data-mark="state.mark">{{ state.word }}</span>
</template>
