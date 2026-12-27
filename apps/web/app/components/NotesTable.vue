<script setup lang="ts">
import type { auth } from "@a11yblick/db";

defineProps<{ notes: auth.Note[]; what: string; /** the site's address now: a note written under another says so */ address: string }>();
</script>

<template>
  <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
    <table class="t">
      <caption class="sr-only">Notes, oldest first: {{ what }}</caption>
      <thead><tr><th scope="col" class="count">No.</th><th scope="col">Written down</th><th scope="col">What happened</th><th scope="col">The note</th></tr></thead>
      <tbody>
        <tr v-for="(n, nth) in notes" :key="n.seq">
          <td class="count num">{{ fmtInt(nth + 1) }}</td>
          <th scope="row"><AppTime :at="n.at" /><div class="small muted" style="font-weight: 400">by {{ n.byName }}<br /><span style="overflow-wrap: anywhere">{{ n.byEmail }}</span><br />Note {{ fmtInt(n.seq) }} in the record</div><div v-if="n.siteAddress !== address" class="small" style="font-weight: 400; overflow-wrap: anywhere">Written about {{ n.siteName }}, {{ n.siteAddress }}</div></th>
          <td>{{ NOTE_OUTCOMES[n.outcome] }}<div v-if="n.person" class="small"><strong>{{ n.person }}</strong></div></td>
          <td class="wide"><div class="note-body">{{ n.body }}</div></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
