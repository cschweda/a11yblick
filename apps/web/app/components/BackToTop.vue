<script setup lang="ts">
// At the end of every page that is longer than the window. A link, so that it
// works before the page's code has loaded; then the way up is slow.
// It is measured when a page opens, and shown for good once the reader has
// scrolled some way. It does not follow the window's size: a scan of this app
// changes that for a moment, and a page that changes under a test has no result.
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
  <p v-show="long" class="totop noprint"><a href="#main" @click.exact.prevent="up"><span aria-hidden="true">↑ </span>Back to top</a></p>
</template>
