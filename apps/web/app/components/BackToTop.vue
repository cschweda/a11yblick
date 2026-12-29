<script setup lang="ts">
// In the bar at the foot of the window, so that it is always in sight, on every page that is longer than the window. A link, so that it
// works before the page's code has loaded; then the way up is slow.
// It is measured when a page opens, and shown for good once the reader has
// scrolled some way. It does not follow the window's size: a scan of this app
// changes that for a moment, and a page that changes under a test has no result.
defineProps<{ /** an entry of the bar; without it, a line of its own */ bar?: boolean }>();
const long = ref(true);
const measure = () => (long.value = document.documentElement.scrollHeight > window.innerHeight * 1.25);
const scrolled = () => {
  if (window.scrollY > window.innerHeight / 4) long.value = true;
};
onMounted(() => {
  measure();
  window.addEventListener("scroll", scrolled, { passive: true });
});
const stopListening = useNuxtApp().hook("page:finish", () => void nextTick(measure));
onBeforeUnmount(() => {
  stopListening();
  window.removeEventListener("scroll", scrolled);
});
/** The keyboard goes up too: the next Tab begins in the page's content, not at its end. */
const up = () => scrollToTop(() => document.getElementById("main")?.focus({ preventScroll: true }));
</script>

<template>
  <component :is="bar ? 'li' : 'p'" v-show="long" class="totop noprint"><a href="#main" @click.exact.prevent="up"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2 1h20v4H2zM12 7l10 10h-6.5v6h-7v-6H2z" /></svg><span><span class="sr-only">Back to </span>top</span></a></component>
</template>
