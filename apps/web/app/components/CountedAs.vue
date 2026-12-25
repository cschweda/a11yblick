<script setup lang="ts">
import type { Questions } from "@a11yblick/db";

// What the score counts a check as, and how it stands with a person. A check
// that passed with a question still open is never shown as simply passed.
const props = defineProps<{ value: string; questions?: Questions; falsePositive?: boolean }>();
const q = computed(() => props.questions);
</script>

<template>
  <div>
    <StateWord :value="value" />
    <p v-if="falsePositive" class="small" style="margin: 0.2rem 0 0">A reviewer marked the failure a false positive.</p>
    <p v-if="q?.waiting" class="small tone-caution" style="margin: 0.2rem 0 0"><strong>{{ plural(q.waiting, "question") }} not answered yet</strong></p>
    <p v-if="q?.fail" class="small tone-bad" style="margin: 0.2rem 0 0"><strong>A person judged {{ plural(q.fail, "element") }} a failure</strong></p>
    <p v-if="q?.pass" class="small" style="margin: 0.2rem 0 0">A person judged {{ plural(q.pass, "element") }} a pass</p>
  </div>
</template>
