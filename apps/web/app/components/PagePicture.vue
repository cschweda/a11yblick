<script setup lang="ts">
// A page's clean picture on the public Proof page: the top of it on the
// card, and the whole of it when it is opened.
defineProps<{ picture: { src: string; width: number; height: number }; about: string }>();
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
  <div>
    <button type="button" class="pagepic" @click="show">
      <img :src="picture.src" :width="picture.width" :height="picture.height" alt="" loading="lazy" />
      <span>See the whole page<span class="sr-only">: {{ about }}</span></span>
    </button>
    <dialog ref="box" class="enlarge" :aria-labelledby="heading" @close="open = false">
      <template v-if="open">
        <div class="enlarge-head">
          <h2 :id="heading">The page as it was scanned</h2>
          <UButton type="button" color="neutral" variant="outline" @click="box?.close()">Close</UButton>
        </div>
        <p class="mono" style="overflow-wrap: anywhere">{{ about }}</p>
        <p class="small muted">Form contents, email addresses and phone numbers are covered in grey. Nothing else was changed.</p>
        <img class="pagepic-whole" :src="picture.src" :width="picture.width" :height="picture.height" :alt="`Picture of the page at ${about}`" />
      </template>
    </dialog>
  </div>
</template>
