<script setup lang="ts">
// The files the site's pages link to (design §17.2).
import type { FileList } from "@a11yblick/db";

const id = Number(useRoute().params.id);
const route = useRoute();
const mayDownload = useMayDownload();
const { data } = await usePageData<{ site: { id: number; name: string }; pageSize: number } & Omit<FileList, "all">>(`/api/sites/${id}/files`, () => ({ ...route.query }));
const start = useListStart(() => data.value.pageSize);
const sort = computed(() => (typeof route.query.sort === "string" ? route.query.sort : "pages"));
const dir = computed<"asc" | "desc">(() => (route.query.dir === "asc" || route.query.dir === "desc" ? route.query.dir : ["name", "kind", "date"].includes(sort.value) ? "asc" : "desc"));
const csv = computed(() => {
  const query = new URLSearchParams(Object.entries(route.query).filter((e): e is [string, string] => typeof e[1] === "string" && e[0] !== "page"));
  return `/api/sites/${id}/export/files.csv${query.size ? `?${query}` : ""}`;
});
const unread = computed(() => data.value.pagesInAll - data.value.pagesRead);
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Files" />
    <section class="section panel" aria-labelledby="files-h">
      <h2 id="files-h">{{ data.files ? `${plural(data.files, "file")} linked from this site’s pages` : "No linked files recorded yet" }}</h2>
      <p>These are the PDF, Word, Excel and PowerPoint files that the site’s pages visibly link to, as each page was last scanned. When a link is taken off a page, the next scan of that page takes it off this list. A file that no page links to is not listed, even if it is still on a server.</p>
      <p><strong>Files are not in this site’s score.</strong> The score is about web pages. The files have not been tested for accessibility here.</p>
      <dl v-if="data.files" class="facts" style="margin: 1rem 0 1.25rem">
        <div><dt>PDF</dt><dd>{{ fmtInt(data.kinds.pdf) }}</dd></div>
        <div><dt>Word</dt><dd>{{ fmtInt(data.kinds.word) }}</dd></div>
        <div><dt>Excel</dt><dd>{{ fmtInt(data.kinds.excel) }}</dd></div>
        <div><dt>PowerPoint</dt><dd>{{ fmtInt(data.kinds.powerpoint) }}</dd></div>
        <div><dt>Files not found</dt><dd :class="countTone(data.broken, 'bad')">{{ fmtInt(data.broken) }}</dd></div>
      </dl>
      <p v-if="data.hiddenOnly">{{ plural(data.hiddenOnly, "more file") }} {{ data.hiddenOnly === 1 ? "is" : "are" }} linked only from a part of a page that is not visible when the page opens, such as a closed section or a menu. A visitor may be able to open that part. {{ data.hiddenOnly === 1 ? "It is" : "They are" }} not in the figures above. <NuxtLink :to="{ query: { show: 'hidden' } }">Show {{ data.hiddenOnly === 1 ? "it" : "them" }}</NuxtLink></p>
      <p v-if="data.full"><strong>This list is full.</strong> It holds {{ fmtInt(data.files + data.hiddenOnly) }} files, the most kept for one site. The site may link to more.</p>
      <p v-if="unread > 0"><strong>This list is not complete yet.</strong> The links on {{ plural(unread, "page") }} of {{ fmtInt(data.pagesInAll) }} have not been read for files. The next full scan reads them.</p>
      <p v-if="data.waiting">The server of {{ plural(data.waiting, "file") }} has not been asked for a date yet. That is done one file at a time, in the background.</p>
      <details>
        <summary>What the date means, and what this list can miss</summary>
        <p>The date is the one the file’s server gives as its last change. For a file added through a content system, that is usually the day it was uploaded. It is not always the day the document was written or posted: moving a file to another server can give it a new date. Some servers give no date.</p>
        <p>A file is known by the ending of its address, such as .pdf. A file whose address has no such ending, or that a page offers only after a visitor presses a button or searches, can be missing from the list.</p>
      </details>
    </section>
    <template v-if="data.files || data.hiddenOnly">
      <div class="filters">
        <FilterSelect name="show" label="Linked" all="Visibly, on at least one page" :options="[{ value: 'hidden', label: 'Only from a hidden part of a page' }]" />
        <FilterSelect name="kind" label="Kind" all="Any" :options="[{ value: 'pdf', label: 'PDF' }, { value: 'word', label: 'Word' }, { value: 'excel', label: 'Excel' }, { value: 'powerpoint', label: 'PowerPoint' }]" />
        <FilterSelect name="answer" label="Link" all="Any" :options="[{ value: 'broken', label: 'File not found' }, { value: 'unknown', label: 'No clear answer from the server' }]" />
        <FilterSearch label="Name or address contains" />
        <a v-if="mayDownload" :href="csv" style="margin-left: auto">Download CSV</a>
      </div>
      <p class="small muted" role="status" style="padding-bottom: 0.75rem">{{ plural(data.total, "file") }} match.</p>
      <Pager above :total="data.total" :page-size="data.pageSize" what="files" />
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Files. Column headers sort the table.</caption>
          <thead>
            <tr>
              <th scope="col" class="count">No.</th>
              <SortTh field="name" :current="sort" :dir="dir">File</SortTh>
              <SortTh field="kind" :current="sort" :dir="dir">Kind</SortTh>
              <SortTh field="date" :current="sort" :dir="dir">Date its server gives</SortTh>
              <SortTh field="size" numeric :current="sort" :dir="dir">Size</SortTh>
              <SortTh field="pages" numeric :current="sort" :dir="dir">Linked from</SortTh>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(f, nth) in data.rows" :key="f.id">
              <td class="count num">{{ fmtInt(start + nth + 1) }}</td>
              <th scope="row" class="url"><a :href="f.url" rel="noopener noreferrer">{{ f.name }}</a><div class="small muted mono" style="overflow-wrap: anywhere; font-weight: 400">{{ f.url }}</div><div v-if="fileTrouble(f)" class="small why">{{ fileTrouble(f) }}</div></th>
              <td>{{ FILE_KIND[f.kind] }}</td>
              <td><FileDate :file="f" /></td>
              <td class="r nowrap">{{ fmtSize(f.size) }}</td>
              <td class="r"><NuxtLink :to="`/sites/${id}/files/${f.id}`">{{ plural(f.pages || f.hiddenPages, "page") }}<span class="sr-only"> that link to {{ f.name }}</span></NuxtLink></td>
            </tr>
            <tr v-if="data.rows.length === 0"><td colspan="6">No file matches.</td></tr>
          </tbody>
        </table>
      </div>
      <Pager :total="data.total" :page-size="data.pageSize" what="files" />
    </template>
  </div>
</template>
