<script setup lang="ts">
// The running record of who was told about something and what they answered
// (design §10.7). Notes are added and never changed: one after another, each
// with the date, the time and the name of whoever wrote it down.
import type { auth } from "@a11yblick/db";

const props = defineProps<{ siteId: number; /** "page:12", "issue:3", "review:4", "supplier:maps.example" or "site:" */ about: string; /** in words, for a screen reader */ what: string; /** inside a table or a list: no panel and no heading of its own */ plain?: boolean; /** the notes stand elsewhere on the screen: only the way to add one, under this heading */ addOnly?: string }>();
const emit = defineEmits<{ added: [] }>();
const uid = useId();
const notes = ref<auth.Note[] | null>(null);
const canEdit = ref(false);
const address = ref("");
const max = ref(0);
const adding = ref(false);
const outcome = ref<"" | auth.NoteOutcome>("");
const person = ref("");
const body = ref("");
const busy = ref(false);
const error = ref("");
const said = ref("");
async function load() {
  const found = await api<{ address: string; canEdit: boolean; max: number; notes: auth.Note[] }>(`/api/sites/${props.siteId}/notes`, { query: { about: props.about } });
  notes.value = found.notes;
  address.value = found.address;
  canEdit.value = found.canEdit;
  max.value = found.max;
}
onMounted(() => load().catch((e: Error) => (error.value = e.message)));
async function setAdding(on: boolean) {
  adding.value = on;
  said.value = "";
  await nextTick();
  document.getElementById(on ? `what-${uid}` : `add-${uid}`)?.focus();
}
async function add() {
  busy.value = true;
  error.value = "";
  try {
    const { seq } = await api<{ seq: number }>(`/api/sites/${props.siteId}/notes`, { method: "POST", body: { about: props.about, outcome: outcome.value, person: person.value, body: body.value } });
    outcome.value = "";
    person.value = "";
    body.value = "";
    await setAdding(false);
    said.value = `Note ${seq} is recorded.`;
    emit("added");
    await load();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section :class="plain ? 'notes-plain' : addOnly ? 'section panel noprint' : 'section panel'" :aria-label="`Notes: ${what}`">
    <h2 v-if="!plain">{{ addOnly ?? "Notes" }}</h2>
    <p v-if="!plain" class="muted noprint" style="max-width: 60rem">Who was told, and what they answered. Paste an email or a chat message here, as many as there are. Each is stamped with the date and time it is added, and with your name. Notes never change the score and are never on a public page. <NuxtLink v-if="!addOnly" :to="`${sitePath(siteId)}/notes`">All notes on this site</NuxtLink></p>
    <NotesTable v-if="notes?.length && !addOnly" :notes="notes" :what="what" :address="address" />
    <p v-else-if="notes && !addOnly" class="small muted">No notes yet.</p>
    <p role="status" class="small">{{ said }}</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div v-if="canEdit" class="noprint">
      <UButton v-if="!adding" :id="`add-${uid}`" type="button" :size="plain ? 'xs' : 'md'" color="neutral" variant="outline" @click="setAdding(true)">Add a new note<span class="sr-only">: {{ what }}</span></UButton>
      <form v-else class="form" @submit.prevent="add">
        <div class="field">
          <label :for="`what-${uid}`">What happened</label>
          <select :id="`what-${uid}`" v-model="outcome" class="sel full" required>
            <option value="" disabled>Choose one</option>
            <option v-for="(word, value) in NOTE_OUTCOMES" :key="value" :value="value">{{ word }}</option>
          </select>
        </div>
        <div class="field">
          <label :for="`who-${uid}`">Who (optional)</label>
          <input :id="`who-${uid}`" v-model="person" class="inp full" maxlength="200" autocomplete="off" :aria-describedby="`whohint-${uid}`" />
          <p :id="`whohint-${uid}`" class="hint">The person or company you told, or who answered.</p>
        </div>
        <div class="field">
          <label :for="`body-${uid}`">The note</label>
          <textarea :id="`body-${uid}`" v-model="body" class="inp" style="min-height: 10rem" :maxlength="max" required :aria-describedby="`bodyhint-${uid}`" />
          <p :id="`bodyhint-${uid}`" class="hint"><strong>A note is permanent.</strong> Once added, nobody can change or delete it, so leave out passwords and anything private. To correct one, add another. If a message has a date of its own, keep it in the text.</p>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 0.6rem">
          <UButton type="submit" :disabled="busy || !outcome || !body.trim()">{{ busy ? "Recording…" : "Record this note for good" }}</UButton>
          <UButton type="button" color="neutral" variant="outline" :disabled="busy" @click="setAdding(false)">Cancel</UButton>
        </div>
      </form>
    </div>
  </section>
</template>
