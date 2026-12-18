<template>
  <div class="page">
    <a class="skip" href="#main">Skip to content</a>
    <header class="mast"><span class="brand">a11yblick</span></header>
    <main id="main" tabindex="-1" style="outline: none; padding: clamp(2.5rem, 8vw, 6rem) 0 4rem">
      <slot />
    </main>
  </div>
</template>
