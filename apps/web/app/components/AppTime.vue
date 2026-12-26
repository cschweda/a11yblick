<script setup lang="ts">
const props = defineProps<{ at: string | null | undefined; format?: "full" | "date" | "short" }>();
const tz = useTimeZoneAsSet();
const text = computed(() => fmtDate(props.at, tz.value, props.format ?? "full"));
</script>

<template>
  <time v-if="at" :datetime="at" class="nowrap">{{ text }}</time>
  <span v-else>—</span>
</template>
