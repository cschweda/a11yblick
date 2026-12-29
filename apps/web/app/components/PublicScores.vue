<script setup lang="ts">
// On a site's card of the public summary: every score its scans gave, newest
// first, with the counts each is made of. The score stands beside its date: on a
// phone the rest is reached by moving the table sideways.
import type { PublicScore } from "@a11yblick/db";

const props = defineProps<{ name: string; scores: PublicScore[]; /** when the way of scoring changed */ since: string | null }>();
const BY: Record<PublicScore["by"], string> = { full: "Full scan", incremental: "Incremental scan", urls: "Scan of chosen pages", decision: "A person’s decision", rule: "Change in the way of scoring" };
const rows = computed(() => props.scores.map((s, i) => ({ ...s, change: i ? Math.round((s.score - props.scores[i - 1]!.score) * 10) / 10 : null })).reverse());
const changed = (n: number | null) => (n === null ? "First" : n > 0 ? `+${n.toFixed(1)}` : n < 0 ? `−${Math.abs(n).toFixed(1)}` : "0.0");
</script>

<template>
  <div class="tablewrap pub-scores" tabindex="0" role="group" :aria-label="`Table: every score of ${name}`">
    <table class="t">
      <caption class="sr-only">{{ name }}: every score, newest first, and the tests it is made of</caption>
      <thead><tr><th scope="col" class="count">No.</th><th scope="col">Date</th><th scope="col" class="r">Score</th><th scope="col" class="r">Change</th><th scope="col">Result of</th><th scope="col" class="r">Web pages</th><th scope="col" class="r">Passed</th><th scope="col" class="r">Failed</th><th scope="col" class="r">Waiting<span class="sr-only"> for a person</span></th></tr></thead>
      <tbody>
        <tr v-for="(s, nth) in rows" :key="rows.length - nth">
          <td class="count num">{{ fmtInt(nth + 1) }}</td>
          <th scope="row"><AppTime :at="s.at" /></th>
          <td class="r num"><strong :data-band="scoreBand(s.score)">{{ fmtScore(s.score) }}</strong><span v-if="s.provisional" class="small muted"> provisional</span></td>
          <td class="r num">{{ changed(s.change) }}</td>
          <td>{{ BY[s.by] }}</td>
          <td class="r num">{{ fmtInt(s.pages) }}</td>
          <td class="r num">{{ fmtInt(s.passed) }}</td>
          <td class="r num">{{ fmtInt(s.failed) }}</td>
          <td class="r num">{{ s.waiting === null ? "Not kept" : fmtInt(s.waiting) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
  <p class="small muted">An incremental scan reads the pages that changed. Its row has the whole site’s figures after it. A person’s decision between scans is listed only where it gave the score that stands now.</p>
  <p v-if="since" class="small muted">The way of scoring changed on <AppTime :at="since" format="date" />. Checks before that are among the “Times checked” above, and are not listed, because their scores cannot be compared with these.</p>
</template>
