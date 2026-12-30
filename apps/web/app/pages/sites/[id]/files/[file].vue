<script setup lang="ts">
// One file, and every page of the site that links to it (design §17.2).
import type { EarlierGrade, FileRow } from "@a11yblick/db";

const id = useSiteId();
const { file } = useRoute().params;
const { data, refresh } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; owner: string; file: FileRow; pages: { id: number; url: string; readAt: string; shown: boolean }[]; history: EarlierGrade[]; mayCheck: boolean; askAgainDays: number }>(`/api/sites/${Number(id)}/files/${Number(file)}`);

const inLine = computed(() => data.value.file.checkedAt === null);
const said = ref("");
const busy = ref(false);
async function again() {
  if (busy.value) return;
  busy.value = true;
  try {
    await api(`/api/sites/${data.value.site.id}/files/${data.value.file.id}`, { method: "POST", body: {} });
    await refresh();
    said.value = "The file is in line to be checked and graded again. That can take some minutes. Open this page again to see the result.";
  } catch (e) {
    said.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="File" :files="[{ to: `/api/sites/${data.site.id}/export/files.csv?file=${data.file.id}`, label: 'Download the pages that link to it' }]" />
    <section class="section panel" aria-labelledby="file-h">
      <h2 id="file-h" style="overflow-wrap: anywhere">{{ data.file.name }}</h2>
      <p class="mono" style="overflow-wrap: anywhere"><a v-if="webAddress(data.file.url)" :href="data.file.url" rel="noopener noreferrer">{{ data.file.url }}</a><template v-else>{{ data.file.url }}</template></p>
      <p v-if="fileTrouble(data.file)"><strong>{{ fileTrouble(data.file) }}</strong></p>
      <dl class="facts" style="margin: 1rem 0 1.25rem">
        <div><dt>Grade</dt><dd><FileGrade :file="data.file" /></dd></div>
        <div><dt>Kind</dt><dd>{{ FILE_KIND[data.file.kind] }}</dd></div>
        <div v-if="data.file.external !== null || data.file.archived"><dt>Server</dt><dd><FileOwner :file="data.file" :owner="data.owner" /></dd></div>
        <div><dt>Date its server gives</dt><dd><FileDate :file="data.file" /></dd></div>
        <div><dt>Size</dt><dd>{{ fmtSize(data.file.size) }}</dd></div>
        <div><dt>First seen by a scan</dt><dd><AppTime :at="data.file.firstSeen" format="date" /></dd></div>
        <div v-if="data.file.checkedAt"><dt>Its server was asked</dt><dd><AppTime :at="data.file.checkedAt" format="short" /></dd></div>
      </dl>
      <p v-if="inLine && !said">This file is in line to be checked.</p>
      <p v-else-if="data.mayCheck && data.file.pages && !inLine"><UButton type="button" color="neutral" variant="outline" :aria-disabled="busy" @click="again">Check this file again now</UButton> <span class="small">For a file that has just been replaced. Otherwise it is checked every {{ plural(data.askAgainDays, "day") }}.</span></p>
      <p role="status">{{ said }}</p>
      <p class="small muted">Files are not in this site’s score. <NuxtLink :to="`${sitePath(data.site.id)}/files`">All files</NuxtLink></p>
    </section>
    <section v-if="data.history.length" class="section panel" aria-labelledby="grades-h">
      <h2 id="grades-h">Every grade this file has had</h2>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Grades, the newest first</caption>
          <thead><tr><th scope="col" class="count">No.</th><th scope="col">Graded</th><th scope="col">Grade</th><th scope="col">The file</th></tr></thead>
          <tbody>
            <tr v-for="(g, nth) in data.history" :key="nth">
              <td class="count num">{{ fmtInt(nth + 1) }}</td>
              <th scope="row"><AppTime :at="g.at" format="short" /></th>
              <td><a v-if="g.reportUrl" :href="g.reportUrl" target="_blank" rel="noopener noreferrer"><strong>{{ g.grade }}</strong>, {{ g.score }} of 100<span class="sr-only">: open that report (opens a new tab)</span></a><span v-else><strong>{{ g.grade }}</strong>, {{ g.score }} of 100</span></td>
              <td>{{ nth === data.history.length - 1 ? "The first grade on record" : g.replaced === null ? "Its server does not say whether it is another file" : g.replaced ? "Another file than the one graded before it" : "The same file, graded again" }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="small muted">Grades have been kept since version 1.0.95. The File Auditor deletes a report after a time, so an old one may no longer open.</p>
    </section>
    <h2>{{ data.file.pages ? `Visibly linked from ${plural(data.file.pages, "page")}` : "No page shows a link to this file" }}</h2>
    <p v-if="data.file.hiddenPages">{{ plural(data.file.hiddenPages, "page") }} {{ data.file.hiddenPages === 1 ? "has" : "have" }} a link to it only in a hidden part, with no button or tab in the page’s code that opens it.</p>
    <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Pages that link to this file</caption>
        <thead><tr><th scope="col" class="count">No.</th><th scope="col">Page</th><th scope="col">The link</th><th scope="col">Links last read</th></tr></thead>
        <tbody>
          <tr v-for="(p, nth) in data.pages" :key="p.id">
            <td class="count num">{{ fmtInt(nth + 1) }}</td>
            <th scope="row" class="url"><PageLink :id="p.id" :url="p.url" /></th>
            <td>{{ p.shown ? "Visible" : "In a hidden part" }}</td>
            <td><AppTime :at="p.readAt" format="short" /></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
