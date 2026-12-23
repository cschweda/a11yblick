<script setup lang="ts">
// Alfa's result beside axe-core's, criterion by criterion: where they
// differ, why, and what to do about it. The middle column is the one that
// counts: the reconciled outcome, which is all the score ever sees.
interface View { outcome: string; failed: number; cantTell: number; passed: number }
interface Row { criterion: string; title: string; alfa: View; axe: View; reconciled: string; identical: boolean; differences: { kind: string; check: string | null; count: number; rules: string[]; explanation: string; suggestion: string }[] }
const props = defineProps<{ rows: unknown[]; siteId?: number }>();
const rows = computed(() => props.rows as Row[]);
const onlyDifferent = ref(true);
const different = computed(() => rows.value.filter((r) => !r.identical));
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
        The two engines gave the same answer on <strong>{{ rows.length - different.length }}</strong> of <strong>{{ rows.length }}</strong> success criteria they looked at<template v-if="different.length">, and differed on <strong>{{ different.length }}</strong></template>.
      </p>
      <label class="check small" style="margin-bottom: 0.75rem"><input v-model="onlyDifferent" type="checkbox" /> Show only the criteria where they differ</label>
      <p v-if="shown.length === 0" class="notice-quiet">Alfa and axe-core agree on every criterion on this page.</p>
      <div v-else class="tablewrap">
        <table class="t">
          <caption class="sr-only">Alfa and axe-core, criterion by criterion</caption>
          <thead>
            <tr><th scope="col">Success criterion</th><th scope="col"><span class="eng" data-engine="alfa">Alfa</span></th><th scope="col"><span class="eng" data-engine="axe">axe-core</span></th><th scope="col">Counted as</th><th scope="col">Difference, and what to do</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in shown" :key="r.criterion">
              <th scope="row"><NuxtLink v-if="siteId" :to="`/sites/${siteId}/criteria#sc-${r.criterion}`"><span class="num">{{ r.criterion }}</span> {{ r.title }}</NuxtLink><template v-else><span class="num">{{ r.criterion }}</span> {{ r.title }}</template></th>
              <td>{{ view(r.alfa) }}</td>
              <td>{{ view(r.axe) }}</td>
              <td><StateWord :value="r.reconciled === 'failed' ? 'failing' : r.reconciled" /></td>
              <td class="wide">
                <span v-if="r.identical" class="muted">The same.</span>
                <div v-for="(d, i) in r.differences" :key="i" :style="{ marginTop: i ? '0.75rem' : 0 }">
                  <p style="margin: 0">{{ d.explanation }}</p>
                  <p class="small muted" style="margin: 0.2rem 0 0">{{ d.suggestion }}</p>
                  <p v-if="d.rules.length" class="small muted mono" style="margin: 0.2rem 0 0">{{ d.rules.join(", ") }}</p>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>
