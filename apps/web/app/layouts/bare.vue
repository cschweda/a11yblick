<script setup lang="ts">
const homepage = useRuntimeConfig().public.homepage;
</script>

<template>
  <div class="page">
    <a class="skip" href="#main">Skip to content</a>
    <header class="mast"><a class="brand" :href="homepage"><svg class="brandmark" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="1" y="1" width="6" height="22" fill="currentColor"/><rect x="10" y="10" width="13" height="13" class="brandmark-accent"/></svg>a11yblick</a></header>
    <main id="main" tabindex="-1" style="outline: none; padding: clamp(2.5rem, 8vw, 6rem) 0 4rem">
      <slot />
    </main>
  </div>
</template>
