<script setup lang="ts">
import type { Answer } from "@a11yblick/db";

// The questions about one site, each opened when it is asked. `ask` in the
// address opens one, so a question can be linked to.
const props = defineProps<{ siteId: number; questions: { id: string; question: string }[] }>();
type Shown = Answer & { total: number };
const route = useRoute();
const first = props.questions.find((q) => q.id === route.query.ask)?.id;
const answers = reactive<Record<string, Shown>>({});
const errors = reactive<Record<string, string>>({});

async function ask(id: string) {
  if (answers[id]) return;
  delete errors[id];
  try {
    answers[id] = await api<Shown>(`/api/admin/questions/${id}?site=${props.siteId}`);
  } catch (err) {
    errors[id] = (err as Error).message;
  }
}
const toggled = (event: Event, id: string) => (event.target as HTMLDetailsElement).open && ask(id);
onMounted(() => first && ask(first));
</script>

<template>
  <div class="qa">
    <details v-for="q in questions" :key="q.id" :open="q.id === first" @toggle="toggled($event, q.id)">
      <summary>{{ q.question }}</summary>
      <div aria-live="polite">
        <p v-if="errors[q.id]" class="error">{{ errors[q.id] }}</p>
        <p v-else-if="!answers[q.id]" class="muted">Reading the database…</p>
        <p v-else style="font-weight: 700">{{ answers[q.id]!.answer }}</p>
      </div>
      <template v-if="answers[q.id]?.total">
        <p><a :href="`/api/admin/questions/${q.id}/export?site=${siteId}`">Download {{ answers[q.id]!.total === 1 ? "the row" : `all ${fmtInt(answers[q.id]!.total)} rows` }} (CSV)<span class="sr-only">: {{ q.question }}</span></a><span v-if="answers[q.id]!.total > answers[q.id]!.rows.length" class="small muted"> · the first {{ answers[q.id]!.rows.length }} are shown</span></p>
        <AnswerTable :answer="answers[q.id]!" :site-id="siteId" />
      </template>
    </details>
  </div>
</template>
