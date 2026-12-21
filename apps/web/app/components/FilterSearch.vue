<script setup lang="ts">
const props = defineProps<{ label: string; name?: string }>();
const route = useRoute();
const key = props.name ?? "q";
const text = ref(typeof route.query[key] === "string" ? (route.query[key] as string) : "");
watch(() => route.query[key], (v) => (text.value = typeof v === "string" ? v : ""));
const submit = () => navigateTo({ query: { ...route.query, [key]: text.value.trim() || undefined, page: undefined } });
</script>

<template>
  <form role="search" style="display: flex; gap: 0.5rem; align-items: end" @submit.prevent="submit">
    <div>
      <label :for="`f-${key}`">{{ label }}</label>
      <input :id="`f-${key}`" v-model="text" class="inp" type="search" maxlength="100" />
    </div>
    <UButton type="submit" color="neutral" variant="outline">Search</UButton>
  </form>
</template>
