<script setup lang="ts">
// The bar at the foot of every window, signed in or not: which version is
// running, when its code was last changed, whether it is working, and where
// its changes, its security audits and its source are (utils/bar.ts).
const me = useMe();
const { version, commit, committedAt, homepage, homepageDocs, repository } = useRuntimeConfig().public;
const { running } = useStatus();
// The app was updated while this page was open: the commit it names is no longer the one that runs.
const updated = computed(() => Boolean(running.value) && running.value !== version);
// Signed out, the same audits are on the project's own site.
const links = computed(() => barLinks(homepage, homepageDocs, repository, me.value ? "/security" : undefined));
const reload = () => window.location.reload();
</script>

<template>
  <nav class="bottombar" :aria-label="BAR_LABEL">
    <ul>
      <li>a11yblick {{ running || version }}</li>
      <li v-if="updated"><button type="button" class="linkbutton" @click="reload">Updated: reload this page</button></li>
      <li v-else-if="committedAt">Last commit <a v-if="commit" :href="`${repository}/commit/${commit}`"><AppTime :at="committedAt" /></a><AppTime v-else :at="committedAt" /></li>
      <li><StatusDot /></li>
      <li v-for="l in links" :key="l.label"><NuxtLink :to="l.href">{{ l.label }}</NuxtLink></li>
      <BackToTop bar />
    </ul>
  </nav>
</template>
