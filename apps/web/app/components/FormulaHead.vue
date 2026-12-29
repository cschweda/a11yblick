<script setup lang="ts">
// The heading "Scoring rule" with what it means, for a table of scores. Each
// row's number is a link to the whole list (FormulaLink.vue).
const id = useId();
const { button, panel, open, show, hideSoon } = useTipPanel();
</script>

<template>
  <span class="why" style="white-space: nowrap">
    <span>Scoring rule</span>
    <button ref="button" type="button" class="why-btn noprint" aria-label="What the scoring rule is" :aria-expanded="open" :aria-describedby="id" @mouseenter="show" @mouseleave="hideSoon" @focus="show" @blur="hideSoon" @click="show">
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M8 7v4.5M8 4.2v1.6" stroke="currentColor" stroke-width="1.8" /></svg>
    </button>
    <span :id="id" ref="panel" popover="manual" role="tooltip" class="why-panel" style="text-transform: none; letter-spacing: normal; font-weight: 400; white-space: normal; text-align: left" @mouseenter="show" @mouseleave="hideSoon">The numbered version of the rule that calculated the score. The rule was made stricter {{ FORMULAS.length - 1 }} times during development, so two scores can be compared directly only if the number is the same. Formula {{ CURRENT_FORMULA.id }}, in use since {{ formulaDay(CURRENT_FORMULA.since) }}: checks passed, divided by checks passed, failed and waiting for a person. The number in each row opens the whole list, with the reason for each change.</span>
  </span>
</template>
