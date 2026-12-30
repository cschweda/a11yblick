<script setup lang="ts">
// The pages before the door: sign-in, an invitation, a new password, the first
// setup. In the look of the public summary's opening: a block of the accent
// that says what this is, and beside it, in the outlined box, the form. The
// form comes first in the page, and so on a phone. The words are set in
// a11yblick.config.ts (`instance.what`).
const { what, notFiles } = useRuntimeConfig().public;
// The figures are for whoever comes to the door, not for someone in the middle of an invitation or a new password.
const signIn = useRoute().path.replace(/\/$/, "") === "/login";
</script>

<template>
  <div class="page">
    <a class="skip" href="#main">Skip to content</a>
    <header class="mast"><a class="brand" href="/"><svg class="brandmark" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="1" y="1" width="6" height="22" fill="currentColor"/><rect x="10" y="10" width="13" height="13" class="brandmark-accent"/></svg>a11yblick</a></header>
    <main id="main" class="pub door" tabindex="-1" style="outline: none; padding: 0 0 2rem">
      <div class="pub-hero">
        <div class="pub-outline"><slot /></div>
        <aside class="pub-block" aria-label="What a11yblick is">
          <p class="label"><span>Website accessibility monitor</span><span>WCAG 2.1 A/AA</span></p>
          <p class="display">{{ what.heading }}</p>
          <ul class="door-scope">
            <li><span aria-hidden="true">✓</span><span>{{ what.scans }}.</span></li>
            <li><span aria-hidden="true">✕</span><span>{{ what.doesNot }}. {{ what.instead }} <a :href="notFiles.url" rel="noopener noreferrer">{{ notFiles.name }}</a>.</span></li>
            <li><span aria-hidden="true">⊘</span><span><strong>{{ what.noAi.title }}.</strong> {{ what.noAi.text }}</span></li>
          </ul>
        </aside>
      </div>
      <ul class="door-engines" aria-label="The engines">
        <li v-for="engine in what.engines" :key="engine.name"><a class="tile-n" :href="engine.url" rel="noopener noreferrer">{{ engine.name }}</a><span class="label">by {{ engine.by }}</span><span>{{ engine.text }}</span></li>
      </ul>
      <DoorFigures v-if="signIn" />
      <HelpDesk />
    </main>
    <BottomBar />
  </div>
</template>
