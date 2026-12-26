<script setup lang="ts">
// One element as it looked on the page, under its entry in a list: the part
// of the page's own picture around it, outlined. The picture is fetched only
// when it is opened, because a list can hold a hundred.
const props = defineProps<{
  pageId: number;
  about: string;
  /** null: the picture does not have this element */
  place: { x: number; y: number; w: number; h: number } | null;
  shot: { at: string; width: number; height: number } | null;
  /** the picture has its outline already */
  marked?: boolean;
}>();
const open = ref(false);
</script>

<template>
  <details v-if="props.place && props.shot" class="seeit small" @toggle="open = ($event.target as HTMLDetailsElement).open">
    <summary>See it on the page<span class="sr-only">: {{ about }}</span></summary>
    <template v-if="open">
      <ShotView :page-id="pageId" :width="props.shot.width" :height="props.shot.height" :version="props.shot.at" :focus="props.place" :outline="!marked" alt="Part of the page as it was scanned, with this element outlined." />
      <p class="muted" style="margin: 0.4rem 0 0">As it was scanned <AppTime :at="props.shot.at" />. Form fields, email addresses and phone numbers are blocked out in grey.</p>
    </template>
  </details>
  <p v-else class="small muted" style="margin: 0.4rem 0 0">No picture of this one: it was hidden, in a frame, or further down than the page’s picture goes, or the page’s latest picture is of another scan.</p>
</template>
