<script setup lang="ts">
// What a11yblick is, as a picture, for someone who arrives without knowing:
// a heading, the three engines by name, what is scanned and what is not, and that no AI is used. Shown on the
// sign-in page, on every page a visitor can read (within the text of the public summary), and on "Can I trust
// this?" and "Technical details" for everyone. The words are set once, in
// a11yblick.config.ts (`instance.what`). Not a heading element: each page
// keeps its own first heading.
const { what, notFiles } = useRuntimeConfig().public;
</script>

<template>
  <aside class="what" aria-label="What a11yblick is">
    <p class="label">What this is</p>
    <p class="what-h">{{ what.heading }}</p>
    <ul class="what-engines">
      <li v-for="engine in what.engines" :key="engine.name"><strong><a :href="engine.url" rel="noopener noreferrer">{{ engine.name }}</a></strong> <span class="what-by">by {{ engine.by }}</span><br />{{ engine.text }}</li>
    </ul>
    <ul class="what-scope">
      <li data-kind="yes"><span class="what-mark" aria-hidden="true">✓</span><span>{{ what.scans }}.</span></li>
      <li data-kind="no"><span class="what-mark" aria-hidden="true">✕</span><span>{{ what.doesNot }}. {{ what.instead }} <a :href="notFiles.url" rel="noopener noreferrer">{{ notFiles.name }}</a>.</span></li>
      <li><span class="what-mark" aria-hidden="true">⊘</span><span><strong>{{ what.noAi.title }}.</strong> {{ what.noAi.text }}</span></li>
    </ul>
  </aside>
</template>
