<script setup lang="ts">
import type { Scanning } from "../composables/scan";

// A page in a list: its address, and to the left of it, for whoever may
// change the site, a button that scans that one page again, for the record.
// How that is going is said under the address, beside the page it is about.
const props = defineProps<{ id: number; url: string; canScan: boolean; scanning: Scanning | null | undefined; mono?: boolean }>();
const emit = defineEmits<{ asked: [] }>();
const busy = ref(false);
const asked = ref(false);
const error = ref("");
// Where this page stands in the rescan running or waiting, whoever asked for it.
const place = computed(() => {
  const rescan = props.scanning?.rescan;
  if (rescan?.running.includes(props.url)) return "running";
  return rescan?.waiting.includes(props.url) ? "waiting" : null;
});
// It has been seen there: once it is there no longer, the page has been read.
const seen = ref(false);
watch(place, (now) => {
  if (now) seen.value = true;
});
const underway = computed(() => place.value !== null || (asked.value && !seen.value));
async function ask() {
  if (busy.value || underway.value) return;
  busy.value = true;
  error.value = "";
  try {
    await api(`/api/pages/${props.id}/rescan`, { method: "POST" });
    seen.value = false;
    asked.value = true;
    emit("asked");
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
const said = computed(() => {
  if (place.value === "running") return "Scanning now…";
  if (place.value === "waiting" && props.scanning?.rescan?.scanId) return "Asked for. It starts when the pages being scanned again now are done.";
  if (underway.value) return "Asked for. It starts in a moment.";
  return asked.value ? "Scanned again. This is the new result." : "";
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
