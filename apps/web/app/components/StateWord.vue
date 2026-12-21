<script setup lang="ts">
const props = defineProps<{ value: string | null | undefined }>();
const state = computed(() => stateOf(props.value));
const tone = computed(() => toneOf(props.value));
</script>

<template>
  <span class="state" :data-mark="state.mark" :data-tone="tone">{{ state.word }}</span>
</template>
