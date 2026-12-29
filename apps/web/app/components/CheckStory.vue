<script setup lang="ts">
import type { EngineDetailRow, Questions } from "@a11yblick/db";

// Why the two engines differ on a check, what a person has said about it
// (who, when, why), what to do next, and how to fix it if it is a failure.
const props = defineProps<{ siteId?: number; pageId?: number; criterion: string; differences: EngineDetailRow["differences"]; questions?: Questions; issues?: EngineDetailRow["issues"]; same?: string }>();
const q = computed(() => props.questions);
const review = (verdict: string) => ({ path: `${sitePath(props.siteId)}/review`, query: { onpage: props.pageId, criterion: props.criterion, verdict } });
const judged = computed(() => (q.value ? q.value.pass + q.value.fail : 0));
</script>

<template>
  <div>
    <p v-if="differences.length === 0" class="muted" style="margin: 0">{{ same ?? "The two agree." }}</p>
    <div v-for="(d, i) in differences" :key="i" :style="{ marginTop: i ? '0.75rem' : 0 }">
      <p style="margin: 0">{{ d.explanation }}</p>
      <p v-if="d.suggestion" class="small muted" style="margin: 0.2rem 0 0">{{ d.suggestion }}</p>
      <p v-if="d.rules.length" class="small muted mono" style="margin: 0.2rem 0 0; overflow-wrap: anywhere">{{ d.rules.join(", ") }}</p>
    </div>
    <template v-if="q && siteId && pageId">
      <p v-if="q.last" class="small" style="margin: 0.6rem 0 0">
        <strong>{{ q.waiting ? "Judged in part." : "Judged." }}</strong>
        {{ [q.pass ? `${plural(q.pass, "element")} a pass` : "", q.fail ? `${plural(q.fail, "element")} a failure` : ""].filter(Boolean).join(", ") }}. Latest: {{ q.last.by }}, <AppTime :at="q.last.at" />. <template v-if="q.last.note">Reason: “{{ q.last.note }}”</template><template v-else>No reason was written.</template>
      </p>
      <p v-if="q.waiting" class="small" style="margin: 0.6rem 0 0"><strong>To do:</strong> <NuxtLink :to="review('unreviewed')">answer the {{ plural(q.waiting, "open question") }} on this page<span class="sr-only"> for {{ criterion }}</span></NuxtLink></p>
      <p v-if="judged" class="small" style="margin: 0.3rem 0 0"><NuxtLink :to="review('all')">See each element and its verdict<span class="sr-only"> for {{ criterion }}</span></NuxtLink></p>
    </template>
    <p v-for="i in issues ?? []" :key="i.id" class="small" style="margin: 0.6rem 0 0">
      <NuxtLink :to="`/issues/${i.id}`">{{ i.title }}</NuxtLink><template v-if="i.state === 'false-positive'">: marked a false positive<template v-if="i.by"> by {{ i.by }}</template><template v-if="i.at">, <AppTime :at="i.at" /></template>. Reason: “{{ i.reason }}”</template><template v-else>. <strong>How to fix it:</strong> {{ i.fix }} If the engine is wrong, open the issue and mark it a false positive.</template>
    </p>
    <details v-if="q && (q.waiting || q.fail) && q.help.length" class="small" style="margin-top: 0.6rem">
      <summary>How to fix it, if it is a failure<span class="sr-only">: {{ criterion }}</span></summary>
      <div v-for="h in q.help" :key="h.title" style="margin-top: 0.4rem"><p style="margin: 0"><strong>{{ h.title }}.</strong> {{ h.wrong }}</p><p style="margin: 0.2rem 0 0">{{ h.fix }}</p></div>
    </details>
  </div>
</template>
