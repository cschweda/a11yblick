<script setup lang="ts">
// Prints the screen as it stands, headed with what it is: the site, who
// printed it, when (with the time zone), and its address, so that a sheet
// handed to someone can be traced back to the screen it came from.
const props = defineProps<{ title: string; site?: string }>();
const me = useMe();
const tz = useTimeZone();
const version = useRuntimeConfig().public.version as string | undefined;
const at = ref<string | null>(null);
const address = ref("");
const stamp = () => {
  at.value = new Date().toISOString();
  address.value = window.location.href;
};
// Also when the browser's own Print is used.
onMounted(() => window.addEventListener("beforeprint", stamp));
onBeforeUnmount(() => window.removeEventListener("beforeprint", stamp));
async function print() {
  stamp();
  await nextTick();
  window.print();
}
</script>

<template>
  <div>
    <UButton class="noprint" type="button" size="sm" color="neutral" variant="outline" @click="print">Print this as a report</UButton>
    <div class="printonly printhead">
      <p class="printhead-kind">Automated accessibility report · WCAG 2.1 A and AA</p>
      <p v-if="site"><strong>{{ site }}</strong>: {{ props.title }}</p>
      <p>Printed {{ fmtDate(at, tz) }}<template v-if="me"> by {{ me.user.name }}</template>, from a11yblick<template v-if="version"> {{ version }}</template></p>
      <p class="mono">{{ address }}</p>
    </div>
  </div>
</template>
