<script setup lang="ts">
// A filter kept in the address. Changing it goes back to the first page of results.
const props = defineProps<{ name: string; label: string; options: { value: string; label: string }[]; all?: string; fallback?: string }>();
const route = useRoute();
const value = computed(() => (typeof route.query[props.name] === "string" ? (route.query[props.name] as string) : (props.fallback ?? "")));
const change = (event: Event) => navigateTo({ query: { ...route.query, [props.name]: (event.target as HTMLSelectElement).value || undefined, page: undefined, skip: undefined } });
</script>

<template>
  <div>
    <label :for="`f-${name}`">{{ label }}</label>
    <!-- Drawn again only when what it holds changes: otherwise Vue writes every value anew each time the screen is, every two seconds during a scan. -->
    <select :id="`f-${name}`" v-memo="[name, value, all, JSON.stringify(options)]" class="sel" :value="value" @change="change">
      <option v-if="all" value="">{{ all }}</option>
      <option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option>
    </select>
  </div>
</template>
