<script setup lang="ts">
import config from "../../../../a11yblick.config.ts";

// Paste a list of page addresses and scan them again as one scan. What was
// asked for leaves the box; what is no page of the site stays in it.
const props = defineProps<{ siteId: number }>();
const emit = defineEmits<{ asked: [] }>();
const most = config.crawl.rescanPaste.pages;
const pasted = ref("");
const busy = ref(false);
const said = ref("");
const error = ref("");
const left = ref<{ setAside: string[]; unknown: string[] }>({ setAside: [], unknown: [] });
async function ask() {
  busy.value = true;
  said.value = "";
  error.value = "";
  left.value = { setAside: [], unknown: [] };
  try {
    const answer = await api<{ pages: number; merged: boolean; waitingFor: number | null; setAside: string[]; unknown: string[] }>(`/api/sites/${props.siteId}/rescan`, { method: "POST", body: { pages: pasted.value } });
    left.value = { setAside: answer.setAside, unknown: answer.unknown };
    pasted.value = answer.unknown.join("\n");
    if (answer.pages) {
      said.value = `${plural(answer.pages, "page")} asked for. ${answer.waitingFor ? "The scan starts when the pages being scanned again now are done." : answer.merged ? "They were added to the pages already waiting." : "The scan starts as soon as the scanner is free."}`;
      emit("asked");
    } else said.value = "No page was asked for.";
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <details class="panel noprint rescan-many">
    <summary><strong>Scan several pages again</strong></summary>
    <form @submit.prevent="ask">
      <label for="rescan-many">Page addresses, one on each line</label>
      <p id="rescan-many-help" class="small muted">Up to {{ fmtInt(most) }} pages of this site. Whole addresses, or only the part after the site’s name, such as /about/contact/. They become one scan.</p>
      <textarea id="rescan-many" v-model="pasted" class="inp" rows="7" spellcheck="false" autocomplete="off" required :maxlength="config.crawl.rescanPaste.characters" aria-describedby="rescan-many-help" />
      <p><UButton type="submit" :disabled="busy">Scan these pages again</UButton></p>
    </form>
    <div role="status">
      <p v-if="said">{{ said }}</p>
      <p v-if="left.setAside.length">{{ plural(left.setAside.length, "page") }} set aside by an admin, so not scanned: {{ left.setAside.join(", ") }}</p>
      <p v-if="left.unknown.length">{{ left.unknown.length === 1 ? "1 line is not the address of a page" : `${fmtInt(left.unknown.length)} lines are not addresses of pages` }} a11yblick has for this site. {{ left.unknown.length === 1 ? "It was" : "They were" }} not scanned, and {{ left.unknown.length === 1 ? "is" : "are" }} still in the box to correct. A new page is found by the next incremental or full scan.</p>
    </div>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
  </details>
</template>

<style scoped>
.rescan-many { margin-bottom: 1rem; }
.rescan-many summary { cursor: pointer; }
.rescan-many form { padding-top: 0.9rem; }
.rescan-many textarea { display: block; width: 100%; max-width: 60rem; height: auto; margin: 0.4rem 0 0.8rem; font-family: ui-monospace, monospace; font-size: 0.875rem; }
.rescan-many p { overflow-wrap: anywhere; }
</style>
