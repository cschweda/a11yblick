<script setup lang="ts">
// Ask for a scan, for the record, of the page or pages a finding is on: the
// button beside a finding, for the moment after it has been fixed. The
// result, the issues and the site's score move when the scan ends.
const props = defineProps<{ path: string; label: string; name?: string; primary?: boolean; small?: boolean }>();
const emit = defineEmits<{ asked: [] }>();
const busy = ref(false);
const said = ref("");
const error = ref("");
async function ask() {
  busy.value = true;
  said.value = "";
  error.value = "";
  try {
    const answer = await api<{ merged: boolean; waitingFor: number | null }>(props.path, { method: "POST" });
    said.value = answer.waitingFor ? "Asked for. It starts when the pages being scanned again now are done." : answer.merged ? "Added to the pages waiting to be scanned again." : "Asked for. It starts as soon as the scanner is free.";
    emit("asked");
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <span class="rescan-btn">
    <UButton :size="small ? 'sm' : 'md'" :color="primary ? 'primary' : 'neutral'" :variant="primary ? 'solid' : 'outline'" :disabled="busy" :aria-label="name" @click="ask">{{ label }}</UButton>
    <span v-if="said" role="status" class="small">{{ said }}</span>
    <span v-if="error" role="alert" class="error small">{{ error }}</span>
  </span>
</template>
