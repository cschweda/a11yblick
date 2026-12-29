<script setup lang="ts">
// At the end of every page that is longer than the window. A link, so that it
// works before the page's code has loaded; then the way up is slow.
const long = ref(true);
let watching: ResizeObserver | undefined;
const measure = () => (long.value = document.documentElement.scrollHeight > window.innerHeight * 1.25);
onMounted(() => {
  measure();
  watching = new ResizeObserver(measure);
  watching.observe(document.body);
  window.addEventListener("resize", measure);
});
onBeforeUnmount(() => {
  watching?.disconnect();
  window.removeEventListener("resize", measure);
});
/** The keyboard goes up too: the next Tab begins in the page's content, not at its end. */
const up = () => scrollToTop(() => document.getElementById("main")?.focus({ preventScroll: true }));
</script>

<template>
  <p v-show="long" class="totop noprint"><a href="#main" @click.exact.prevent="up"><span aria-hidden="true">↑ </span>Back to top</a></p>
</template>
