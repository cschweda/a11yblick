<script setup lang="ts">
// What a11yblick is, for a visitor who comes to the public summary, or to one
// site's page on it, from a link on a website and has never heard of it.
import { instance } from "../../../../a11yblick.config.ts";

const props = defineProps<{ owner: string }>();
const { repository, createdFor } = instance;
// Another organization's installation says who runs it. The one it was created for need not say so twice.
const runBy = computed(() => (props.owner && !createdFor.includes(props.owner) ? props.owner : ""));
</script>

<template>
  <section class="section panel" aria-labelledby="tool-h">
    <h2 id="tool-h" class="pub-h">What a11yblick is</h2>
    <div class="pub-two">
      <p>The scores on this page come from <strong>a11yblick</strong>, an in-house website accessibility tester created for the websites and web applications of {{ createdFor }}.<template v-if="runBy"> This installation is run by {{ runBy }}.</template> It is open source: anyone can read its code and use it. The code is on GitHub: <a :href="repository" rel="noopener noreferrer">{{ repository.replace("https://", "") }}</a></p>
      <p>Its purpose is similar to that of Siteimprove’s accessibility product: it visits the pages of a website, tests them against WCAG 2.1 A and AA, and records the results over time. It uses Alfa, the engine that Siteimprove develops and publishes as open source, together with axe-core, from Deque. a11yblick is not a product of either company, and is not affiliated with them. <NuxtLink to="/built">How this was built</NuxtLink></p>
    </div>
  </section>
</template>
