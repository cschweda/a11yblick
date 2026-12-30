<script setup lang="ts">
// A line on the public summary with its main figures in it, which opens to
// the rest. With nothing more to show it is the line alone.
defineProps<{ title: string; /** whose, for a screen reader */ of?: string; /** the figures, always in sight */ says: string; plain?: boolean; /** a heading of the page, not of a card */ top?: boolean; /** about third-party content, which has a color of its own */ third?: boolean; /** open when the page opens */ open?: boolean }>();
</script>

<template>
  <div v-if="plain" class="pub-fold pub-line"><h3>{{ title }}<span v-if="of" class="sr-only">: {{ of }}</span></h3><p class="muted">{{ says }}</p></div>
  <details v-else class="pub-fold" :open="open || undefined">
    <summary class="pub-line"><component :is="top ? 'h2' : 'h3'" :class="{ 'tone-third': third }">{{ title }}<span v-if="of" class="sr-only">: {{ of }}</span></component><span class="muted">{{ says }}</span></summary>
    <div class="pub-fold-in"><slot /></div>
  </details>
</template>
