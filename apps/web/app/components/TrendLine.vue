<script setup lang="ts">
// The score over time: a thin line with one dot for each time the score was
// settled, and the dates at its ends. Pointing at the line names the nearest
// dot's date and score in the row below it; every one of them is also in the
// table under the larger charts, so nothing needs a mouse. Numbered vertical dashes
// mark the points where the engines, the rule map or the formula changed, so
// a step there is read as the tools moving, not the site (design §7.6);
// ScoreLines.vue, which stands below, says what each was.
interface Point { at: string; score: number | null }
const props = defineProps<{ points: Point[]; markers?: number[]; height?: number; label?: string; figures?: boolean; /** the table of all the scores stands somewhere else */ tableElsewhere?: boolean }>();
const tz = useTimeZone();
const W = 300;
const H = computed(() => props.height ?? 60);
const known = computed(() => props.points.map((p, i) => ({ at: p.at, score: p.score, i })).filter((p): p is { at: string; score: number; i: number } => p.score !== null));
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
const labels = computed(() => lineLabels((props.markers ?? []).map((m) => (x(m) / W) * 100)));
const y = (score: number) => {
  const { min, max } = range.value;
  return max === min ? H.value / 2 : H.value - 5 - ((score - min) / (max - min)) * (H.value - 10);
};
const path = computed(() => known.value.map((p) => `${x(p.i).toFixed(1)},${y(p.score).toFixed(1)}`).join(" "));
const first = computed(() => known.value[0]);
const last = computed(() => known.value.at(-1));
// Many dots are drawn smaller, so that they stay dots.
const dot = computed(() => (known.value.length <= 25 ? 7 : known.value.length <= 60 ? 5 : 3));
// Two ends on one day are told apart by the hour.
const oneDay = computed(() => !!first.value && !!last.value && fmtDate(first.value.at, tz.value, "date") === fmtDate(last.value.at, tz.value, "date"));
const day = (at: string) => fmtDate(at, tz.value, oneDay.value ? "short" : "date");
const summary = computed(() => trendText(known.value, tz.value, props.label));

const pointed = ref<number | null>(null);
const at = computed(() => (pointed.value === null ? null : (known.value[pointed.value] ?? null)));
function point(event: PointerEvent) {
  const box = (event.currentTarget as Element).getBoundingClientRect();
  if (!box.width || !known.value.length) return;
  const there = ((event.clientX - box.left) / box.width) * W;
  let nearest = 0;
  known.value.forEach((p, i) => {
    if (Math.abs(x(p.i) - there) < Math.abs(x(known.value[nearest]!.i) - there)) nearest = i;
  });
  pointed.value = nearest;
}
</script>

<template>
  <div>
    <div v-if="labels.length" class="trend-lines num" aria-hidden="true"><span v-for="l in labels" :key="l.text" :style="{ left: `${l.left}%` }">{{ l.text }}</span></div>
    <div class="trend-plot" @pointermove="point" @pointerdown="point" @pointerleave="pointed = null">
      <svg class="trend" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" role="img" :aria-label="summary" :style="{ height: `${H}px` }">
        <line class="axis" x1="0" :y1="H - 0.5" :x2="W" :y2="H - 0.5" />
        <line v-for="m in markers ?? []" :key="m" class="marker" :x1="x(m)" y1="0" :x2="x(m)" :y2="H" />
        <line v-if="at" class="hair" :x1="x(at.i)" y1="0" :x2="x(at.i)" :y2="H" />
        <polyline v-if="known.length > 1" :points="path" />
        <line v-for="p in known" :key="p.i" class="dot" :style="{ strokeWidth: dot }" :x1="x(p.i)" :y1="y(p.score)" :x2="x(p.i)" :y2="y(p.score)" />
        <line v-if="at" class="dot dot-at" :x1="x(at.i)" :y1="y(at.score)" :x2="x(at.i)" :y2="y(at.score)" />
      </svg>
    </div>
    <p v-if="first && last && known.length > 1" class="trend-dates num" :class="{ 'is-at': at }" aria-hidden="true">
      <template v-if="at"><strong>{{ at.score.toFixed(1) }}</strong><span>{{ fmtDate(at.at, tz, "full") }}</span></template>
      <template v-else><span>{{ day(first.at) }}</span><span>{{ day(last.at) }}</span></template>
    </p>
    <p v-if="figures && known.length > 1" class="trend-figures num" aria-hidden="true">
      <span>First <strong>{{ first!.score.toFixed(1) }}</strong></span>
      <span>Lowest <strong>{{ Math.min(...known.map((p) => p.score)).toFixed(1) }}</strong></span>
      <span>Highest <strong>{{ Math.max(...known.map((p) => p.score)).toFixed(1) }}</strong></span>
      <span>Now <strong>{{ last!.score.toFixed(1) }}</strong></span>
    </p>
    <details v-if="figures && !tableElsewhere && known.length > 1" class="trend-all small noprint">
      <summary>Every score and its date</summary>
      <div class="trend-table" tabindex="0" role="group" aria-label="Table: scrolls when it is long">
        <table class="t">
          <caption class="sr-only">{{ label ?? "Score" }}, each time it was settled, newest first</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Date</th><th scope="col" class="r">Score</th></tr></thead>
          <tbody><tr v-for="(p, nth) in [...known].reverse()" :key="p.i"><td class="count num">{{ fmtInt(nth + 1) }}</td><td><AppTime :at="p.at" /></td><td class="r num">{{ p.score.toFixed(1) }}</td></tr></tbody>
        </table>
      </div>
    </details>
  </div>
</template>
