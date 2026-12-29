<script setup lang="ts">
import type { Answer } from "@a11yblick/db";

// The first rows of an answer to an auditor's question. Issues, scans and
// pages lead to their own screens, to see what is behind the figure.
const props = defineProps<{ answer: Answer; siteId: number }>();
type Cell = Answer["rows"][number][number];
const columns = computed(() => props.answer.brief.map((name) => ({ name: name.replace(" (UTC)", ""), at: props.answer.header.indexOf(name) })));
const isTime = (cell: Cell): cell is string => typeof cell === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(cell);
const to = (column: string, cell: Cell) => {
  if (cell === null) return null;
  if (column === "issue") return `/issues/${cell}`;
  if (column === "scan" || column === "shown by scan") return `/scans/${cell}`;
  if (column === "criterion") return { path: `${sitePath(props.siteId)}/issues`, query: { criterion: String(cell), owner: "all" } };
  if (column === "page") return { path: `${sitePath(props.siteId)}/pages`, query: { q: String(cell) } };
  return null;
};
const words = (cell: Cell) => (cell === null || cell === "" ? "–" : Array.isArray(cell) ? cell.join(", ") : typeof cell === "number" ? fmtInt(cell) : cell);
const score = (column: string) => column.startsWith("score");
</script>

<template>
  <div class="tablewrap" tabindex="0" role="group" :aria-label="`Table: ${answer.question}`">
    <table class="t">
      <caption class="sr-only">{{ answer.question }}</caption>
      <thead><tr><th scope="col" class="count">No.</th><th v-for="c in columns" :key="c.name" scope="col">{{ c.name }}</th></tr></thead>
      <tbody>
        <tr v-for="(row, i) in answer.rows" :key="i">
          <td class="count num">{{ fmtInt(i + 1) }}</td>
          <td v-for="c in columns" :key="c.name" style="overflow-wrap: anywhere">
            <NuxtLink v-if="to(c.name, row[c.at]!)" :to="to(c.name, row[c.at]!)!">{{ c.name === "issue" || c.name.endsWith("scan") ? row[c.at] : words(row[c.at]!) }}</NuxtLink><template v-if="c.name === 'page'"> <OpenPage :url="String(row[c.at])" /></template>
            <AppTime v-else-if="isTime(row[c.at]!)" :at="(row[c.at] as string)" />
            <template v-else-if="score(c.name)">{{ fmtScore(row[c.at] as number | null) }}</template>
            <template v-else>{{ words(row[c.at]!) }}</template>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
