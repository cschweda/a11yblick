<script setup lang="ts">
// The small health indicator in the footer of every page, public and signed
// in: a mark and a word (never colour alone), and a link to the status page.
const state = ref<"unknown" | "working" | "trouble">("unknown");
async function check() {
  try {
    const res = await $fetch<{ ok: boolean }>("/api/public/status");
    state.value = res.ok ? "working" : "trouble";
  } catch {
    state.value = "unknown";
  }
}
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  void check();
  timer = setInterval(() => document.visibilityState === "visible" && void check(), 60_000);
});
onBeforeUnmount(() => clearInterval(timer));
const word = computed(() => ({ unknown: "Status", working: "All systems working", trouble: "Something is not working" })[state.value]);
</script>

<template>
  <NuxtLink to="/status" class="health"><span aria-hidden="true" :class="`health-${state}`">{{ state === "trouble" ? "▲" : "●" }}</span> {{ word }}</NuxtLink>
</template>
