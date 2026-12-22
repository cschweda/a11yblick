<script setup lang="ts">
import { scoreColours } from "../../../../a11yblick.config.ts";

// What the colour of a score means, wherever scores are shown large. The
// cut-offs are set in a11yblick.config.ts.
const under = (n: number) => (n - 0.1).toFixed(1);
</script>

<template>
  <ul class="scorekey small" aria-label="What the colour of a score means">
    <li><span class="scorekey-mark" data-band="good" aria-hidden="true" />Green: {{ scoreColours.good }} or above</li>
    <li><span class="scorekey-mark" data-band="caution" aria-hidden="true" />Amber, caution: {{ scoreColours.caution }} to {{ under(scoreColours.good) }}</li>
    <li><span class="scorekey-mark" data-band="bad" aria-hidden="true" />Red: below {{ scoreColours.caution }}</li>
  </ul>
</template>
