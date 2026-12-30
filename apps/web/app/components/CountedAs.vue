<script setup lang="ts">
import type { Questions } from "@a11yblick/db";

// What the score counts a check as, and how it stands with a person. A check
// with a question open counts as not yet passed, and not as failed.
const props = defineProps<{ value: string; questions?: Questions; falsePositive?: boolean }>();
const q = computed(() => props.questions);
</script>

<template>
  <div>
    <span v-if="value === 'needsReview'" class="tone-caution"><span aria-hidden="true">? </span><strong>{{ q && !q.waiting && !q.fail ? "Not counted" : "Not yet passed" }}</strong></span>
    <StateWord v-else :value="value" />
    <p v-if="value === 'needsReview'" class="small" style="margin: 0.2rem 0 0">{{ q && !q.waiting && !q.fail ? "Neither passed nor failed" : "Waiting for a person; not a failure" }}</p>
    <p v-if="falsePositive" class="small" style="margin: 0.2rem 0 0">A reviewer marked the failure a false positive.</p>
    <p v-if="q?.waiting" class="small tone-caution" style="margin: 0.2rem 0 0"><strong>{{ plural(q.waiting, "question") }} not answered yet</strong></p>
    <p v-if="q?.fail" class="small tone-bad" style="margin: 0.2rem 0 0"><strong>A person judged {{ plural(q.fail, "element") }} a failure</strong></p>
    <p v-if="value === 'needsReview' && q && !q.waiting && !q.fail" class="small" style="margin: 0.2rem 0 0">{{ falsePositive ? "No engine passed it" : "No engine could pass or fail it" }}</p>
    <p v-if="q?.pass" class="small" style="margin: 0.2rem 0 0">A person judged {{ plural(q.pass, "element") }} a pass</p>
  </div>
</template>
