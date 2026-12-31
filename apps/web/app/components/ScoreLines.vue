<script setup lang="ts">
// Below a score chart: what each of its numbered dotted lines means (utils/milestones.ts).
// The one the pointer is on in the chart is marked.
const props = defineProps<{ points: { at: string; score: number | null; tools: string | null }[]; name?: string; open?: boolean; /** the line pointed at, counted from 0 */ at?: number | null }>();
const lines = computed(() =>
  props.points.flatMap((p, i) => (p.tools ? [{ at: p.at, before: props.points.slice(0, i).findLast((q) => q.score !== null)?.score ?? null, after: p.score, changes: milestones(p.tools) }] : [])),
);
</script>

<template>
  <details v-if="lines.length" class="scorelines small" :open="open">
    <summary>What the {{ lines.length === 1 ? "dotted line means" : `${fmtInt(lines.length)} dotted lines mean` }}<span v-if="name" class="sr-only">: {{ name }}</span></summary>
    <p>Each numbered line marks the first score after the way of testing or scoring was changed, for every site. The website itself did not cause that change. A step at a line can therefore come from the new rules and not from the website.</p>
    <ol>
      <li v-for="(line, i) in lines" :key="i" :class="{ 'is-at': i === at }">
        <p><strong><AppTime :at="line.at" format="date" /></strong><template v-if="line.before !== null && line.after !== null">. Score before: {{ fmtScore(line.before) }}. Score after: {{ fmtScore(line.after) }}.</template></p>
        <p v-for="(c, n) in line.changes" :key="n"><strong><NuxtLink v-if="c.formula" :to="`/technical#formula-${c.formula}`">{{ c.title }}</NuxtLink><template v-else>{{ c.title }}</template>.</strong> {{ c.what }} <span class="muted"><strong>Why:</strong> {{ c.why }}</span></p>
      </li>
    </ol>
    <p class="muted">A formula is the rule that turns the results of the tests into one score. Earlier scores are not recalculated. <NuxtLink to="/technical#formulas">Every formula, and why it was changed</NuxtLink></p>
  </details>
</template>
