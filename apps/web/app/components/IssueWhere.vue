<script setup lang="ts">
import type { Scanning } from "../composables/scan";

// Exactly where an issue is: the address of each of the first pages it is
// on, as a link to that page's findings, then a button that lists the others
// in place. With `canScan`, each page can be scanned again from here.
type Where = { id: number; url: string };
const props = defineProps<{ issueId: number; pages: number; where: Where[] | undefined; canScan?: boolean; scanning?: Scanning | null; scans: number }>();
defineEmits<{ asked: [] }>();
const all = ref<Where[] | null>(null);
const busy = ref(false);
const error = ref("");
const shown = computed(() => all.value ?? props.where ?? []);
const rest = computed(() => Math.max(0, props.pages - shown.value.length));
async function toggle() {
  if (all.value) return void (all.value = null);
  busy.value = true;
  error.value = "";
  try {
    all.value = (await api<{ pages: Where[] }>(`/api/issues/${props.issueId}/pages`)).pages.slice(0, props.pages);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div v-if="where?.length" class="where">
    <ul class="plainlist">
      <li v-for="w in shown" :key="w.id"><span class="sr-only">On page </span><PageCell :id="w.id" :url="w.url" :can-scan="canScan ?? false" :scanning="scanning" :scans="scans" @asked="$emit('asked')" /></li>
      <li v-if="all && rest"><NuxtLink :to="`/issues/${issueId}`">and {{ plural(rest, "more page") }}<span class="sr-only"> with this issue ({{ issueId }})</span></NuxtLink></li>
    </ul>
    <button v-if="all || rest" type="button" class="linkbutton noprint" :aria-expanded="all !== null" :disabled="busy" @click="toggle">{{ all ? "Show fewer pages" : `Show ${plural(rest, "more page")}` }}<span class="sr-only"> with this issue ({{ issueId }})</span></button>
    <p v-if="!all && rest" class="printonly">and {{ plural(rest, "more page") }}, listed in the CSV report</p>
    <p v-if="error" class="error small" role="alert">{{ error }}</p>
  </div>
</template>
