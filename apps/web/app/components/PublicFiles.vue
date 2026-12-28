<script setup lang="ts">
// On a site's card of the public summary: the files its pages link to. The
// first few by name, and the whole list when somebody asks for it.
import type { PublicFile, PublicSummary } from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";

const props = defineProps<{ site: PublicSummary["sites"][number] }>();
const files = computed(() => props.site.files);
const whole = ref<PublicFile[] | null>(null);
const open = ref(false);
const error = ref("");
const shown = computed(() => (open.value && whole.value ? whole.value : (files.value?.first ?? [])));
const listId = useId();
const many = computed(() => !!files.value?.list && files.value.count > files.value.first.length);
async function read() {
  error.value = "";
  try {
    whole.value = (await api<{ files: PublicFile[] }>(files.value!.list!)).files;
    open.value = true;
  } catch (e) {
    error.value = (e as Error).message;
  }
}
const toggle = () => (open.value ? void (open.value = false) : read());
// The list follows the site while it is open.
watch(() => JSON.stringify(files.value), () => {
  if (!files.value?.list) open.value = false;
  else if (open.value) void read();
});
</script>

<template>
  <div class="pub-files">
    <h3 class="label">Files linked from these pages<span class="sr-only">: {{ site.name }}</span></h3>
    <p v-if="!files" class="muted">{{ FILES_NOT_COUNTED }}</p>
    <template v-else>
      <p class="pub-change">{{ files.complete ? "" : "At least " }}{{ plural(files.count, "file") }}</p>
      <template v-if="files.count">
        <p v-if="files.external !== null" class="pub-whose"><span class="statusdot statusdot-ok"><span class="dot" aria-hidden="true" />{{ fmtInt(files.count - files.external) }} ours</span> <span class="statusdot statusdot-down"><span class="dot" aria-hidden="true" />{{ fmtInt(files.external) }} external</span></p>
        <p class="small muted"><template v-if="files.external !== null">“Ours” is a file on this organization’s own servers. “External” is a file on another organization’s server, which only that organization can correct. </template>Files are not in the score.<template v-if="!files.list"> The names of this site’s files are not published.</template></p>
        <div v-if="files.list" :id="listId" :class="{ 'pub-files-all': open }" v-bind="open ? { tabindex: 0, role: 'group', 'aria-label': `All files: ${site.name}` } : {}">
          <ol>
            <li v-for="f in shown" :key="f.url"><a v-if="webAddress(f.url)" :href="f.url" rel="noopener noreferrer"><bdi>{{ f.name }}</bdi></a><bdi v-else>{{ f.name }}</bdi><span v-if="f.external !== null" class="statusdot small" :class="f.external ? 'statusdot-down' : 'statusdot-ok'"><span class="dot" aria-hidden="true" />{{ f.external ? "External" : "Ours" }}</span></li>
          </ol>
        </div>
        <p v-if="open && shown.length < files.count" class="small">The first {{ fmtInt(config.publicSummary.filesMost) }} by name are listed.</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <UButton v-if="many" type="button" size="sm" color="neutral" variant="outline" :aria-expanded="open" :aria-controls="listId" @click="toggle">{{ open ? "Show fewer files" : `Show all ${fmtInt(files.count)} files` }}<span class="sr-only">: {{ site.name }}</span></UButton>
      </template>
      <p v-else class="muted">{{ files.complete ? "No page visibly links to a PDF, Word, Excel or PowerPoint file." : "None found so far: not every page has been read for files." }}</p>
    </template>
  </div>
</template>
