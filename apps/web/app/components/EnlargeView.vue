<script setup lang="ts">
import type { ReviewRow } from "@a11yblick/db";
// The small colour sample beside a measured contrast, enlarged: the two
// colours at a size they can be judged at, and the element outlined where it
// is in the page's own picture, when the picture has it.
const props = defineProps<{ measured: NonNullable<ReviewRow["measured"]>; about: string; pageId: number; place: ReviewRow["place"]; shot: { at: string; width: number; height: number } | null }>();
const box = useTemplateRef<HTMLDialogElement>("box");
const open = ref(false);
const heading = useId();
async function show() {
  open.value = true;
  await nextTick();
  box.value?.showModal();
}
</script>

<template>
  <button type="button" class="swatch" :style="{ background: measured.background }" @click="show"><span :style="{ background: measured.text }"></span><span class="sr-only">Enlarge: {{ about }}</span></button>
  <dialog ref="box" class="enlarge" :aria-labelledby="heading" @close="open = false">
    <template v-if="open">
      <div class="enlarge-head">
        <h2 :id="heading">{{ measured.ratio.toFixed(2) }}:1, where WCAG asks {{ measured.required }}:1</h2>
        <UButton type="button" color="neutral" variant="outline" @click="box?.close()">Close</UButton>
      </div>
      <p class="mono" style="overflow-wrap: anywhere">{{ about }}</p>
      <div class="bigswatch" :style="{ background: measured.background }" aria-hidden="true"><span :style="{ background: measured.text }"></span></div>
      <p>The block in the middle is the text color, <span class="mono">{{ measured.text }}</span>. Around it is the background, <span class="mono">{{ measured.background }}</span>.</p>
      <template v-if="shot && place">
        <h3>On the page</h3>
        <ShotView :page-id="pageId" :width="shot.width" :height="shot.height" :version="shot.at" :focus="place" outline alt="Part of the page as it was scanned, with this element outlined." />
      </template>
      <p v-else class="muted">There is no picture of this element on its page: it was hidden, inside a frame, or further down than the picture goes, or the page has not been scanned since these pictures were added. <NuxtLink :to="`/pages/${pageId}`">Open the page's results</NuxtLink></p>
    </template>
  </dialog>
</template>
