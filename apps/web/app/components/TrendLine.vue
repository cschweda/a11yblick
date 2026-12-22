<script setup lang="ts">
// The score over time: one thin line. Vertical dashes mark the points where
// the engines, the rule map or the formula changed, so a step there is read
// as the tools moving, not the site (design §7.6).
const props = defineProps<{ points: (number | null)[]; markers?: number[]; height?: number; label?: string; figures?: boolean }>();
const W = 300;
const H = computed(() => props.height ?? 60);
const known = computed(() => props.points.map((score, i) => ({ score, i })).filter((p): p is { score: number; i: number } => p.score !== null));
const range = computed(() => {
  const values = known.value.map((p) => p.score);
  if (values.length === 0) return { min: 0, max: 100 };
  const min = Math.min(...values);
  const max = Math.max(...values);
  // At least ten points of height, so a flat line is not drawn as drama.
  const pad = Math.max(0, (10 - (max - min)) / 2);
  return { min: Math.max(0, min - pad), max: Math.min(100, max + pad) };
});
const x = (i: number) => (props.points.length <= 1 ? W : (i / (props.points.length - 1)) * W);
const y = (score: number) => {
  const { min, max } = range.value;
  return max === min ? H.value / 2 : H.value - 3 - ((score - min) / (max - min)) * (H.value - 6);
};
const path = computed(() => known.value.map((p) => `${x(p.i).toFixed(1)},${y(p.score).toFixed(1)}`).join(" "));
const last = computed(() => known.value.at(-1));
const summary = computed(() => {
  const first = known.value[0];
  if (!first || !last.value) return "No score history yet.";
  if (known.value.length === 1) return `One score so far: ${first.score.toFixed(1)}.`;
  return `${props.label ?? "Score"} over the last ${known.value.length} times it was settled: from ${first.score.toFixed(1)} to ${last.value.score.toFixed(1)}.`;
});
</script>

<template>
  <div>
  <svg class="trend" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" role="img" :aria-label="summary" :style="{ height: `${H}px` }">
    <line class="axis" x1="0" :y1="H - 0.5" :x2="W" :y2="H - 0.5" />
    <line v-for="m in markers ?? []" :key="m" class="marker" :x1="x(m)" y1="0" :x2="x(m)" :y2="H" />
    <polyline v-if="known.length > 1" :points="path" />
    <line v-if="last" class="dot" :x1="x(last.i)" :y1="y(last.score)" :x2="x(last.i)" :y2="y(last.score)" />
  </svg>
  <p v-if="figures && known.length > 1" class="trend-figures num" aria-hidden="true">
    <span>First <strong>{{ known[0]!.score.toFixed(1) }}</strong></span>
    <span>Lowest <strong>{{ Math.min(...known.map((p) => p.score)).toFixed(1) }}</strong></span>
    <span>Highest <strong>{{ Math.max(...known.map((p) => p.score)).toFixed(1) }}</strong></span>
    <span>Now <strong>{{ last!.score.toFixed(1) }}</strong></span>
  </p>
  </div>
</template>
