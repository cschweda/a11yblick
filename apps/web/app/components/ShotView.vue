<script setup lang="ts">
// A page's picture (design §5.6), whole, or the part of it around one
// outlined element. The picture is evidence of where something is, never
// the only way to know: the element's path and markup are always beside it.
const props = defineProps<{
  pageId: number;
  width: number;
  height: number;
  alt: string;
  /** a change of this (the time it was taken) fetches the picture again */
  version: string;
  focus?: { x: number; y: number; w: number; h: number };
  /** draw the outline here: the picture has none for this element */
  outline?: boolean;
  /** where the picture is, when not among the signed-in screens: a shared report has its own */
  from?: string;
  /** show the element from top to bottom, however tall */
  entire?: boolean;
}>();
const src = computed(() => `${props.from ?? `/api/pages/${props.pageId}/shot`}?v=${encodeURIComponent(props.version)}`);
// Around the element: some of the page above and below it, to place it by eye.
const view = computed(() => {
  if (!props.focus) return null;
  const tall = Math.min(props.height, Math.max(360, props.entire ? props.focus.h + 80 : Math.min(720, props.focus.h + 260)));
  const top = Math.max(0, Math.min(props.height - tall, props.focus.y - Math.round((tall - props.focus.h) / 2)));
  // The picture fills the frame's width; this says how far down it is shown from.
  const spare = props.height - tall;
  const f = props.focus;
  const box = { left: `${(f.x / props.width) * 100}%`, top: `${((f.y - top) / tall) * 100}%`, width: `${(f.w / props.width) * 100}%`, height: `${(f.h / tall) * 100}%` };
  return { tall, box, at: spare > 0 ? (top / spare) * 100 : 0 };
});
</script>

<template>
  <div v-if="view" class="shot" :style="{ aspectRatio: `${width} / ${view.tall}` }">
    <img :src="src" :alt="alt" :width="width" :height="height" loading="lazy" decoding="async" :style="{ objectPosition: `0 ${view.at}%` }">
    <span v-if="outline" class="shotmark" :style="view.box" aria-hidden="true"></span>
  </div>
  <div v-else class="shot whole">
    <img :src="src" :alt="alt" :width="width" :height="height" loading="lazy" decoding="async">
  </div>
</template>
