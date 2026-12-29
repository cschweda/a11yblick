<script setup lang="ts">
// The bar at the end of every screen: which version this is, when its code
// was last changed, whether it is working, and where its changes, its
// security audits and its source are. `brief`: for the sign-in page and its
// like, where it stays at the foot of the window.
defineProps<{ brief?: boolean }>();
const me = useMe();
const { version, commit, committedAt, homepage, repository } = useRuntimeConfig().public;
</script>

<template>
  <nav v-if="brief" class="bottombar bottombar-stays" aria-label="About this app">
    <ul>
      <li>a11yblick {{ version }}</li>
      <li><a :href="`${homepage}whats-new/`">Changelog</a></li>
      <li><a :href="repository">GitHub</a></li>
    </ul>
  </nav>
  <nav v-else class="bottombar" aria-label="About this app">
    <ul>
      <li>a11yblick {{ version }}</li>
      <li v-if="committedAt">Last commit <a v-if="commit" :href="`${repository}/commit/${commit}`"><AppTime :at="committedAt" /></a><AppTime v-else :at="committedAt" /></li>
      <li><HealthMark /></li>
      <li><a :href="`${homepage}whats-new/`">Changelog</a></li>
      <!-- Signed out, the same audits, and the same page, are on the project's own site. -->
      <li><NuxtLink v-if="me" to="/security">Security</NuxtLink><a v-else :href="`${homepage}security/`">Security</a></li>
      <li v-if="me"><NuxtLink to="/verification">Score verification</NuxtLink></li>
      <li><NuxtLink v-if="me" to="/built">How this was built</NuxtLink><a v-else :href="`${homepage}built/`">How this was built</a></li>
      <li><a :href="repository">GitHub</a></li>
      <li><a :href="homepage">About a11yblick</a></li>
    </ul>
  </nav>
</template>
