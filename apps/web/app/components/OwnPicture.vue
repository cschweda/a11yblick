<script setup lang="ts">
// A picture an admin supplies for a site, in place of the one each scan takes
// of its home page (design §5.6). It is made the right size here, in the
// browser, so that nothing else of the file is ever sent.
import { instance } from "../../../../a11yblick.config.ts";

const props = defineProps<{ siteId: number; suppliedAt: number | null }>();
const emit = defineEmits<{ changed: [] }>();
const { width, height, maxBytes } = instance.ownPicture;
const made = ref<string | null>(null);
const field = ref<HTMLInputElement | null>(null);
const error = ref("");
const said = ref("");
const busy = ref(false);
const shown = computed(() => made.value ?? (props.suppliedAt ? `/api/sites/${props.siteId}/picture?v=${props.suppliedAt}` : null));

async function choose(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  error.value = said.value = "";
  made.value = null;
  if (!file) return;
  try {
    const image = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const draw = canvas.getContext("2d")!;
    draw.fillStyle = "#fff";
    draw.fillRect(0, 0, width, height);
    // It fills the frame. What does not fit is cut off at the bottom, or at both sides.
    const scale = Math.max(width / image.width, height / image.height);
    draw.imageSmoothingQuality = "high";
    draw.drawImage(image, (width - image.width * scale) / 2, 0, image.width * scale, image.height * scale);
    // As good as fits in the space there is.
    for (const quality of [0.9, 0.8, 0.7, 0.55, 0.4, 0.25]) {
      const url = canvas.toDataURL("image/jpeg", quality);
      if ((url.length - url.indexOf(",") - 1) * 0.75 <= maxBytes) {
        made.value = url;
        return;
      }
    }
    error.value = "This picture has too much detail to be made small enough. Choose another one.";
  } catch {
    error.value = "This file could not be opened as a picture. Choose a PNG, JPEG or WebP file.";
  }
}

async function send(remove = false) {
  error.value = said.value = "";
  if (!remove && !made.value) {
    error.value = "Choose a picture first.";
    return;
  }
  busy.value = true;
  try {
    await api(`/api/sites/${props.siteId}/picture`, { method: "PUT", body: remove ? { remove } : { jpeg: made.value!.slice(made.value!.indexOf(",") + 1) } });
    made.value = null;
    if (field.value) field.value.value = "";
    said.value = remove ? "Your picture was removed. The picture from the last scan shows again." : "Saved. This picture shows until you remove it.";
    emit("changed");
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="section panel grid12" aria-labelledby="s-pic">
    <div class="col-4">
      <h2 id="s-pic">Picture of the site</h2>
      <p class="small muted">Each scan takes a picture of the home page. A picture of your own replaces it on the list of sites and on the public summary. It is said there that it was supplied, and when. Pictures in results and on the Proof page always come from a scan.</p>
    </div>
    <form class="col-8 form" style="grid-template-columns: minmax(0, 1fr)" @submit.prevent="send()">
      <p>{{ suppliedAt ? "A picture that an admin supplied is shown." : "The picture from the last scan is shown." }}</p>
      <img v-if="shown" class="homepic" :src="shown" :alt="made ? 'The chosen picture, as it will be shown. It is not saved yet.' : 'The supplied picture'" :width="width" :height="height" style="width: 100%; max-width: 28rem; height: auto" />
      <div class="field">
        <label for="ownpic">{{ suppliedAt ? "Another picture" : "Your picture" }}</label>
        <input id="ownpic" ref="field" type="file" accept="image/png,image/jpeg,image/webp" class="inp full" aria-describedby="ownpic-h" @change="choose" />
        <p id="ownpic-h" class="hint">PNG, JPEG or WebP. It is shown at {{ width }} by {{ height }} pixels, and what does not fit is cut off at the bottom or the sides. <strong>Anyone can see it</strong> if the site is on the public summary, so leave out names and private information.</p>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="said" class="notice-quiet" role="status">{{ said }}</p>
      <div style="display: flex; flex-wrap: wrap; gap: 0.75rem">
        <UButton type="submit" :loading="busy">Save the picture</UButton>
        <UButton v-if="suppliedAt" type="button" color="neutral" variant="outline" :disabled="busy" @click="send(true)">Use the scan’s picture again</UButton>
      </div>
    </form>
  </section>
</template>
