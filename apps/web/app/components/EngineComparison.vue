<script setup lang="ts">
// Alfa's result beside axe-core's, criterion by criterion: where they
// differ, why, and what to do about it. The middle column is the one that
// counts: the reconciled outcome, which is all the score ever sees.
import type { EngineDetailRow, Questions } from "@a11yblick/db";

interface View { outcome: string; failed: number; cantTell: number; passed: number }
interface Row { criterion: string; title: string; alfa: View; axe: View; reconciled: string; identical: boolean; differences: EngineDetailRow["differences"]; questions?: Questions }
const props = defineProps<{ rows: unknown[]; siteId?: number; pageId?: number }>();
const rows = computed(() => props.rows as Row[]);
const onlyDifferent = ref(true);
const different = computed(() => rows.value.filter((r) => !r.identical));
// A criterion neither engine tested here is listed, since it counts, and is in neither engine's tally.
const compared = (list: Row[]) => list.filter((r) => ![r.alfa, r.axe].every((v) => v.outcome === "notApplicable" || v.outcome === "noRule"));
const tested = computed(() => compared(rows.value).length);
const differ = computed(() => compared(different.value).length);
const shown = computed(() => (onlyDifferent.value ? different.value : rows.value));
const view = (v: View) => {
  if (v.outcome === "noRule") return "Has no rule for this";
  if (v.outcome === "notApplicable") return "Not applicable";
  const parts = [v.failed ? `${v.failed} failed` : "", v.cantTell ? `${v.cantTell} could not tell` : "", v.passed ? `${v.passed} passed` : ""].filter(Boolean);
  return `${outcomeWord(v.outcome)}${parts.length ? ` (${parts.join(", ")})` : ""}`;
};
</script>

<template>
  <div>
    <p v-if="rows.length === 0" class="muted">No comparison is on record for this page yet.</p>
    <template v-else>
      <p>
        The two engines gave the same answer on <strong>{{ tested - differ }}</strong> of <strong>{{ tested }}</strong> success criteria that at least one of them tested<template v-if="differ">, and differed on <strong>{{ differ }}</strong></template>.<template v-if="rows.length > tested"> {{ plural(rows.length - tested, "more criterion", "more criteria") }} that neither of them tested {{ rows.length - tested === 1 ? "is" : "are" }} listed, because a question about {{ rows.length - tested === 1 ? "it" : "them" }} was put to a person.</template>
      </p>
      <label class="check small" style="margin-bottom: 0.75rem"><input v-model="onlyDifferent" type="checkbox" /> Show only the criteria where they differ</label>
      <p v-if="shown.length === 0" class="notice-quiet">Alfa and axe-core agree on every criterion on this page.</p>
      <div v-else class="tablewrap">
        <table class="t">
          <caption class="sr-only">Alfa and axe-core, criterion by criterion</caption>
          <thead>
            <tr><th scope="col" class="count">No.</th><th scope="col">Success criterion</th><th scope="col"><span class="eng" data-engine="alfa">Alfa</span></th><th scope="col"><span class="eng" data-engine="axe">axe-core</span></th><th scope="col">Counted as</th><th scope="col">Difference, and what to do</th></tr>
          </thead>
          <tbody>
            <tr v-for="(r, nth) in shown" :key="r.criterion">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row"><NuxtLink v-if="siteId" :to="`${sitePath(siteId)}/criteria#sc-${r.criterion}`"><span class="num">{{ r.criterion }}</span> {{ r.title }}</NuxtLink><template v-else><span class="num">{{ r.criterion }}</span> {{ r.title }}</template></th>
              <td>{{ view(r.alfa) }}</td>
              <td>{{ view(r.axe) }}</td>
              <td><CountedAs :value="r.reconciled" :questions="r.questions" /></td>
              <td class="wide"><CheckStory :site-id="siteId" :page-id="pageId" :criterion="r.criterion" :differences="r.differences" :questions="r.questions" same="The same." /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>
