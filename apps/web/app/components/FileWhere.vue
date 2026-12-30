<script setup lang="ts">
// "Local" or "External", with a dot, or the green chip "Archived", so that the colour is never the only
// sign (WCAG 1.4.1). The word is a button that opens what it means.
const props = defineProps<{ external: boolean; /** on the archive server: said in place of whose it is */ archived?: boolean; owner?: string; /** in place of the word alone: a count with the word */ label?: string; /** said of several files */ many?: boolean; /** which file, for a screen reader */ about?: string }>();
const id = useId();
const { button, panel, open, show, hideSoon } = useTipPanel();
const means = computed(() => props.archived ? fileArchived(props.owner) : fileWhere(props.external, props.owner, props.many));
</script>

<template>
  <span class="filewhere">
    <button ref="button" type="button" class="filewhere-btn" :class="archived ? 'filewhere-archived' : external ? 'statusdot statusdot-down' : 'statusdot statusdot-ok'" :aria-describedby="id" @mouseenter="show" @mouseleave="hideSoon" @focus="show" @blur="hideSoon" @click="show"><span v-if="!archived" class="dot" aria-hidden="true" /><span class="filewhere-word" :data-open="open">{{ label ?? (archived ? "Archived" : external ? "External" : "Local") }}</span><span v-if="about" class="sr-only">: {{ about }}</span></button>
    <span :id="id" ref="panel" popover="manual" role="tooltip" class="why-panel" @mouseenter="show" @mouseleave="hideSoon">{{ means }}</span>
  </span>
</template>
