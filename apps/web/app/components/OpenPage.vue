<script setup lang="ts">
// Beside every address in the app: opens the page itself, in a new tab, so
// that a result and the page it is about can be looked at side by side.
// `whole` is for an address with no results of its own to lead to: the
// address is then the link, with the icon in it.
const props = defineProps<{ url: string | null | undefined; whole?: boolean }>();
const to = computed(() => webAddress(props.url));
</script>

<template>
  <a v-if="to" :href="to" target="_blank" rel="noopener noreferrer" :class="whole ? 'openwhole' : 'openpage noprint'" title="Open the page itself in a new tab"><template v-if="whole">{{ `${url} ` }}</template><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M10 5H4v15h15v-6M14 3h7v7M21 3l-10 10" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" /></svg><span class="sr-only">{{ whole ? " (opens a new tab)" : `Open the page itself: ${url} (opens a new tab)` }}</span></a>
  <span v-else-if="whole">{{ url }}</span>
</template>
