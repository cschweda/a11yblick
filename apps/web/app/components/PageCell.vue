<script setup lang="ts">
import type { Scanning } from "../composables/scan";

// A page in a list: its address, and to the left of it, for whoever may
// change the site, a button that scans that one page again, for the record.
// How that is going is said under the address, beside the page it is about.
const props = defineProps<{ id: number; url: string; canScan: boolean; scanning: Scanning | null | undefined; mono?: boolean }>();
const emit = defineEmits<{ asked: [] }>();
const busy = ref(false);
const asked = ref<"" | "behind" | "next">("");
const error = ref("");
async function ask() {
  if (busy.value || underway.value) return;
  busy.value = true;
  error.value = "";
  try {
    const answer = await api<{ waitingFor: number | null }>(`/api/pages/${props.id}/rescan`, { method: "POST" });
    asked.value = answer.waitingFor ? "behind" : "next";
    seen.value = false;
    emit("asked");
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
// Over once the scan that was asked for has been seen here and is there no longer.
const seen = ref(false);
watch(() => props.scanning, (now) => {
  if (asked.value && now) seen.value = true;
});
const underway = computed(() => asked.value !== "" && !(seen.value && !props.scanning));
const said = computed(() => {
  if (!asked.value) return "";
  if (!underway.value) return "Scanned again. This is the new result.";
  if (asked.value === "behind") return "Asked for. It starts when the scan of this site now running ends.";
  return props.scanning?.state === "running" ? "Scanning now…" : "Asked for. It starts as soon as the scanner is free.";
});
</script>

<template>
  <div class="pagecell">
    <button v-if="canScan" type="button" class="iconbtn noprint" :aria-label="`Scan again: ${url}`" title="Scan this page again" :aria-disabled="busy || underway" @click="ask">
      <svg :class="{ turning: busy || underway }" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" /></svg>
    </button>
    <div class="pagecell-what">
      <NuxtLink :to="`/pages/${id}`" :class="{ mono }">{{ url }}</NuxtLink>
      <p class="small pagecell-said noprint" role="status">{{ said }}</p>
      <p v-if="error" class="small error noprint" role="alert">{{ error }}</p>
    </div>
  </div>
</template>
