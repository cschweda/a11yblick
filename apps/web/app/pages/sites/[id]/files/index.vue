<script setup lang="ts">
// The files the site's pages link to (design §17.2).
import type { FileList } from "@a11yblick/db";

const id = useSiteId();
const route = useRoute();
const { data, reread } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; pageSize: number; grader: string | null; everyMs: number; owner: string } & Omit<FileList, "all">>(`/api/sites/${id}/files`, () => ({ ...route.query }));
const start = useListStart(() => data.value.pageSize);
const sort = computed(() => data.value.sort);
const dir = computed(() => data.value.dir);
const graded = computed(() => Object.values(data.value.grades).reduce((n, m) => n + m, 0));
const GRADES = ["A", "B", "C", "D", "F"];
const MOVED = [{ value: "better", label: "Replaced, now better" }, { value: "worse", label: "Replaced, now worse" }] as const;
const csv = computed(() => {
  const query = new URLSearchParams(Object.entries(route.query).filter((e): e is [string, string] => typeof e[1] === "string" && e[0] !== "page"));
  return `/api/sites/${id}/export/files.csv${query.size ? `?${query}` : ""}`;
});
// While a scan, dates or grades are under way the screen reads itself again.
// What updates by itself can be paused (WCAG 2.2.2).
const { statuses } = useLive();
const toGrade = computed(() => (data.value.grader ? data.value.toGrade : 0));
const moving = computed(() => !!statuses.value[id]?.current || data.value.waiting > 0 || toGrade.value > 0);
const paused = ref(false);
const said = ref("");
let stop: (() => void) | undefined;
onMounted(() => (stop = keepFresh(() => data.value.everyMs, () => moving.value && !paused.value && !document.hidden, reread)));
onBeforeUnmount(() => stop?.());
watch(moving, (now, before) => {
  if (!before || now) return void (said.value = "");
  said.value = "The list is up to date.";
  if (!paused.value) void reread().catch(() => undefined);
});
const unread = computed(() => data.value.pagesInAll - data.value.pagesRead);
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Files" :files="[{ to: csv, label: 'Download this list' }]" />
    <section class="section panel" aria-labelledby="files-h">
      <h2 id="files-h">{{ filesHeading(data) }}</h2>
      <p>These are the PDF, Word, Excel and PowerPoint files that the site’s pages visibly link to, as each page was last scanned. A link under a tab, or in a section or menu that a visitor can open, counts as visible. When a link is taken off a page, the next scan of that page takes it off this list. A file that no page links to is not listed, even if it is still on a server.</p>
      <p><strong>Files are not in this site’s score.</strong> The score is about web pages.<template v-if="data.grader"> Each file is graded on its own by {{ data.grader }}, which runs automated tests on documents. A grade does not show that a file is free of barriers. <strong>Click a grade to open the full report</strong>, which says what was found in that file and how to fix it.</template><template v-else-if="graded"> The grades below were given earlier by automated tests on documents. No new ones are being given: grading is switched off on this instance.</template><template v-else> The files have not been tested for accessibility here.</template></p>
      <dl v-if="data.files" class="facts" style="margin: 1rem 0 1.25rem">
        <div><dt>PDF</dt><dd>{{ fmtInt(data.kinds.pdf) }}</dd></div>
        <div><dt>Word</dt><dd>{{ fmtInt(data.kinds.word) }}</dd></div>
        <div><dt>Excel</dt><dd>{{ fmtInt(data.kinds.excel) }}</dd></div>
        <div><dt>PowerPoint</dt><dd>{{ fmtInt(data.kinds.powerpoint) }}</dd></div>
        <div v-if="data.external !== null"><dt>External</dt><dd><NuxtLink v-if="data.external" :to="{ query: { whose: 'external' } }">{{ fmtInt(data.external) }}<span class="sr-only"> external files</span></NuxtLink><template v-else>0</template></dd></div>
        <div v-if="data.archived !== null"><dt>Archived</dt><dd><NuxtLink v-if="data.archived" :to="{ query: { archive: 'yes' } }">{{ fmtInt(data.archived) }}<span class="sr-only"> archived files</span></NuxtLink><template v-else>0</template></dd></div>
        <div><dt>Files not found</dt><dd :class="countTone(data.broken, 'bad')">{{ fmtInt(data.broken) }}</dd></div>
      </dl>
      <dl v-if="data.files && (data.grader || graded)" class="facts" style="margin: 1rem 0 1.25rem">
        <div v-for="g in GRADES" :key="g"><dt>Grade {{ g }}</dt><dd><NuxtLink v-if="data.grades[g]" :to="{ query: { grade: g } }">{{ fmtInt(data.grades[g]!) }}<span class="sr-only"> files with grade {{ g }}</span></NuxtLink><template v-else>0</template></dd></div>
        <div v-for="m in MOVED" :key="m.value"><dt>{{ m.label }}</dt><dd><NuxtLink v-if="data[m.value]" :to="{ query: { moved: m.value } }">{{ fmtInt(data[m.value]) }}<span class="sr-only"> files {{ m.label.toLowerCase() }}</span></NuxtLink><template v-else>0</template></dd></div>
        <div><dt>No grade</dt><dd><NuxtLink v-if="data.ungraded" :to="{ query: { grade: 'none' } }">{{ fmtInt(data.ungraded) }}<span class="sr-only"> files without a grade</span></NuxtLink><template v-else>0</template></dd></div>
      </dl>
      <div v-if="moving" class="actions" style="align-items: center; margin: 0 0 1.25rem">
        <p style="margin: 0"><strong>{{ statuses[id]?.current ? "A scan is under way." : toGrade ? `${plural(toGrade, "file")} still to be graded.` : "Files are being checked." }}</strong> {{ paused ? "Updates are paused." : `This page updates itself every ${data.everyMs / 1000} seconds.` }}</p>
        <UButton color="neutral" variant="outline" size="sm" @click="paused = !paused">{{ paused ? "Resume updates" : "Pause updates" }}</UButton>
      </div>
      <p class="sr-only" role="status">{{ said }}</p>
      <p v-if="data.hiddenOnly">{{ plural(data.hiddenOnly, "more file") }} {{ data.hiddenOnly === 1 ? "is" : "are" }} linked only from a hidden part of a page, and the page’s code names no button or tab that opens it. A visitor may still be able to. {{ data.hiddenOnly === 1 ? "It is" : "They are" }} not in the figures above. <NuxtLink :to="{ query: { show: 'hidden' } }">Show {{ data.hiddenOnly === 1 ? "it" : "them" }}</NuxtLink></p>
      <p v-if="data.external"><strong>External</strong> means that the file is on another organization’s server, so only that organization can correct it. {{ plural(data.files - data.external, "file") }} {{ data.files - data.external === 1 ? "is" : "are" }} <strong>local</strong>, on this organization’s own servers: the address of a monitored site, or a server that an admin has named.</p>
      <p v-if="data.archived"><strong>Archived</strong> means that the file is on a server that an admin has named as this organization’s archive. {{ plural(data.files - data.archived, "file") }} {{ data.files - data.archived === 1 ? "is" : "are" }} not: <NuxtLink :to="{ query: { archive: 'no' } }">show only {{ data.files - data.archived === 1 ? "that one" : "those" }}</NuxtLink>. The mark says where a file is, not whether it is accessible. Archived files are graded like the others.</p>
      <p v-if="data.full"><strong>This list is full.</strong> It holds {{ fmtInt(data.files + data.hiddenOnly) }} files. A limit was reached, on the links read from one page or on those kept for one site, so the site may link to more.</p>
      <p v-if="unread > 0"><strong>This list is not complete yet.</strong> The links on {{ plural(unread, "page") }} of {{ fmtInt(data.pagesInAll) }} have not been read for files. The next full scan reads them.</p>
      <p v-if="data.waiting">The server of {{ plural(data.waiting, "file") }} has not been asked for a date yet. That is done one file at a time, in the background.</p>
      <details>
        <summary>What the date means, and what this list can miss</summary>
        <p>The date is the one the file’s server gives as its last change. For a file added through a content system, that is usually the day it was uploaded. It is not always the day the document was written or posted: moving a file to another server can give it a new date. Some servers give no date.</p>
        <p>A file counts as replaced when its server gives another size or date for the same address, and the new file has been graded. Its score is compared with the last different one. A new version put up under another name is a new file here.</p>
        <p>A file is known by the ending of its address, such as .pdf. A file whose address has no such ending, or that a page offers only after a visitor presses a button or searches, can be missing from the list.</p>
      </details>
    </section>
    <template v-if="data.files || data.hiddenOnly">
      <div class="filters">
        <FilterSelect name="show" label="Linked" all="Visibly, on at least one page" :options="[{ value: 'hidden', label: 'Only from a hidden part of a page' }]" />
        <FilterSelect name="kind" label="Kind" all="Any" :options="[{ value: 'pdf', label: 'PDF' }, { value: 'word', label: 'Word' }, { value: 'excel', label: 'Excel' }, { value: 'powerpoint', label: 'PowerPoint' }]" />
        <FilterSelect v-if="data.external !== null" name="whose" label="Server" all="Any" :options="[{ value: 'own', label: 'Local' }, { value: 'external', label: 'External' }]" />
        <FilterSelect v-if="data.archived !== null" name="archive" label="Archive" all="Any" :options="[{ value: 'yes', label: 'Archived files' }, { value: 'no', label: 'Files not archived' }]" />
        <FilterSelect name="answer" label="Link" all="Any" :options="[{ value: 'broken', label: 'File not found' }, { value: 'unknown', label: 'No clear answer from the server' }]" />
        <FilterSelect v-if="data.grader || graded" name="grade" label="Grade" all="Any" :options="[...GRADES.map((g) => ({ value: g, label: g })), { value: 'none', label: 'None' }]" />
        <FilterSelect v-if="data.grader || graded" name="moved" label="Replaced" all="Any" :options="[...MOVED]" />
        <FilterSearch label="Name or address contains" />
      </div>
      <p class="small muted" role="status" style="padding-bottom: 0.75rem">{{ plural(data.total, "file") }} {{ data.total === 1 ? "matches" : "match" }}.</p>
      <Pager above :total="data.total" :page-size="data.pageSize" what="files" />
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Files. Column headers sort the table.</caption>
          <thead>
            <tr>
              <th scope="col" class="count">No.</th>
              <SortTh field="name" :current="sort" :dir="dir">File</SortTh>
              <SortTh v-if="data.grader || graded" field="grade" :current="sort" :dir="dir">Grade</SortTh>
              <SortTh field="kind" :current="sort" :dir="dir">Kind</SortTh>
              <SortTh field="date" :current="sort" :dir="dir">Date its server gives</SortTh>
              <SortTh field="size" numeric :current="sort" :dir="dir">Size</SortTh>
              <SortTh field="pages" first-dir="desc" :current="sort" :dir="dir">On this page</SortTh>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(f, nth) in data.rows" :key="f.id">
              <td class="count num">{{ fmtInt(start + nth + 1) }}</td>
              <th scope="row" class="url"><a v-if="webAddress(f.url)" :href="f.url" rel="noopener noreferrer"><bdi>{{ f.name }}</bdi></a><bdi v-else>{{ f.name }}</bdi><div class="small muted mono" style="overflow-wrap: anywhere; font-weight: 400">{{ f.url }}</div><FileOwner :file="f" :owner="data.owner" /><div v-if="fileTrouble(f)" class="small why">{{ fileTrouble(f) }}</div></th>
              <td v-if="data.grader || graded"><FileGrade :file="f" /></td>
              <td>{{ FILE_KIND[f.kind] }}</td>
              <td><FileDate :file="f" /></td>
              <td class="r nowrap">{{ fmtSize(f.size) }}</td>
              <td class="url"><PageLink :id="f.page.id" :url="f.page.url" /><div class="small" style="margin-top: 0.6rem"><NuxtLink :to="`${sitePath(id)}/files/${f.id}`">{{ (f.pages || f.hiddenPages) > 1 ? `All ${fmtInt(f.pages || f.hiddenPages)} pages` : "About this file" }}<span class="sr-only">: {{ f.name }}</span></NuxtLink></div></td>
            </tr>
            <tr v-if="data.rows.length === 0"><td :colspan="data.grader || graded ? 7 : 6">No file matches.</td></tr>
          </tbody>
        </table>
      </div>
      <Pager :total="data.total" :page-size="data.pageSize" what="files" />
    </template>
  </div>
</template>
