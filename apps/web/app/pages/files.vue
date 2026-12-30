<script setup lang="ts">
// The files of every site, for whoever sees to files: how many, their grades,
// and what was replaced. Each figure opens the files behind it (design §17.2).
interface Row { id: number; name: string; files: number; external: number | null; archived: number | null; grades: Record<string, number>; ungraded: number; better: number; worse: number; broken: number; pagesRead: number; pagesInAll: number; full: boolean }
const { data } = await usePageData<{ grader: string | null; sites: Row[] }>("/api/files");
useHead({ title: "Files · a11yblick" });
const GRADES = ["A", "B", "C", "D", "F"] as const;
type Column = { key: string; label: string; query: Record<string, string>; n: (r: Row) => number; what: string };
const named = computed(() => data.value.sites.some((r) => r.archived !== null));
const COLUMNS = computed<Column[]>(() => [
  ...(named.value ? [{ key: "archived", label: "Archived", query: { archive: "yes" }, n: (r: Row) => r.archived ?? 0, what: "archived files" }] : []),
  ...GRADES.map((g) => ({ key: g, label: g, query: { grade: g }, n: (r: Row) => r.grades[g] ?? 0, what: `files with grade ${g}` })),
  { key: "none", label: "No grade", query: { grade: "none" }, n: (r) => r.ungraded, what: "files without a grade" },
  { key: "better", label: "Replaced, better", query: { moved: "better" }, n: (r) => r.better, what: "files replaced by one with a higher score" },
  { key: "worse", label: "Replaced, worse", query: { moved: "worse" }, n: (r) => r.worse, what: "files replaced by one with a lower score" },
  { key: "broken", label: "Not found", query: { answer: "broken" }, n: (r) => r.broken, what: "files not found" },
]);
const total = (n: (r: Row) => number) => data.value.sites.reduce((sum, r) => sum + n(r), 0);
const partly = computed(() => data.value.sites.filter((r) => r.full || r.pagesRead < r.pagesInAll));
</script>

<template>
  <div>
    <h1 style="padding: 2.25rem 0 1.5rem">Files</h1>
    <section class="section panel" aria-labelledby="files-h">
      <h2 id="files-h">{{ plural(total((r) => r.files), "file") }} linked from {{ plural(data.sites.length, "site") }}</h2>
      <p>These are the PDF, Word, Excel and PowerPoint files that the sites’ pages visibly link to. <strong>Every number opens the files behind it</strong>, and each file’s grade opens its full report. A file that two sites link to is counted for each.</p>
      <p>Files are not in any site’s score.<template v-if="data.grader"> The grades come from {{ data.grader }}, which runs automated tests on documents. A grade does not show that a file is free of barriers.</template><template v-else> Grading is switched off on this instance.</template></p>
      <p><strong>Replaced</strong> means that the file at the same address is now another one, as its size or date shows, and that the new one has been graded. A new version put up under another name is a new file, and is not counted as replaced.</p>
      <p v-if="named"><strong>Archived</strong> files are on a server that an admin has named as this organization’s archive. They are in the other columns too. The mark says where a file is, not whether it is accessible.</p>
      <p v-if="partly.length" class="small">Not complete for {{ partly.map((r) => r.name).join(", ") }}: not every link there has been read.</p>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Files linked from each site, by grade</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Site</th><th scope="col" class="r">Files</th><th v-for="c in COLUMNS" :key="c.key" scope="col" class="r"><span v-if="c.label.length === 1" class="sr-only">Grade </span>{{ c.label }}</th></tr></thead>
          <tbody>
            <tr v-for="(r, nth) in data.sites" :key="r.id">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row"><NuxtLink :to="`${sitePath(r.id)}/files`">{{ r.name }}<span class="sr-only">: its files</span></NuxtLink></th>
              <td class="r num"><NuxtLink :to="`${sitePath(r.id)}/files`">{{ fmtInt(r.files) }}<span class="sr-only"> files, {{ r.name }}</span></NuxtLink></td>
              <td v-for="c in COLUMNS" :key="c.key" class="r num"><NuxtLink v-if="c.n(r)" :to="{ path: `${sitePath(r.id)}/files`, query: c.query }">{{ fmtInt(c.n(r)) }}<span class="sr-only"> {{ c.what }}, {{ r.name }}</span></NuxtLink><template v-else>0</template></td>
            </tr>
            <tr v-if="data.sites.length === 0"><td :colspan="COLUMNS.length + 3">No sites yet.</td></tr>
          </tbody>
          <tfoot v-if="data.sites.length > 1"><tr><th scope="row" :colspan="2">All sites</th><td class="r num">{{ fmtInt(total((r) => r.files)) }}</td><td v-for="c in COLUMNS" :key="c.key" class="r num">{{ fmtInt(total(c.n)) }}</td></tr></tfoot>
        </table>
      </div>
    </section>
  </div>
</template>
