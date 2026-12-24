<script setup lang="ts">
// What a11yblick is, as a picture, for someone who arrives without knowing:
// a heading, three steps, what is scanned and what is not, and that no AI is used. Shown on the
// sign-in page, on every page a visitor can read, and on "Can I trust
// this?" and "Technical details" for everyone. The words are set once, in
// a11yblick.config.ts (`instance.what`). Not a heading element: each page
// keeps its own first heading.
const { what, notFiles } = useRuntimeConfig().public;
</script>

<template>
  <aside class="what" aria-label="What a11yblick is">
    <p class="label">What this is</p>
    <p class="what-h">{{ what.heading }}</p>
    <ol class="what-steps">
      <li v-for="(step, i) in what.steps" :key="step.title"><span class="what-n" aria-hidden="true">{{ i + 1 }}</span><strong>{{ step.title }}</strong><span>{{ step.text }}</span></li>
    </ol>
    <ul class="what-scope">
      <li data-kind="yes"><span class="what-mark" aria-hidden="true">✓</span><span><strong>{{ what.scans }}</strong></span></li>
      <li data-kind="no"><span class="what-mark" aria-hidden="true">✕</span><span><strong>{{ what.doesNot }}.</strong> {{ what.instead }} <a :href="notFiles.url" rel="noopener noreferrer">{{ notFiles.name }}</a>.</span></li>
    </ul>
    <p class="what-third"><span class="what-mark" aria-hidden="true">+</span><span><strong>{{ what.third.title }}.</strong> {{ what.third.text }} <a :href="what.third.url" rel="noopener noreferrer">{{ what.third.name }}</a></span></p>
    <p class="what-noai"><span class="what-mark" aria-hidden="true">⊘</span><span><strong>{{ what.noAi.title }}.</strong> {{ what.noAi.text }}</span></p>
  </aside>
</template>
