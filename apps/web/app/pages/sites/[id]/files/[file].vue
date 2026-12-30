<script setup lang="ts">
// One file, and every page of the site that links to it (design §17.2).
import type { FileRow } from "@a11yblick/db";

const id = useSiteId();
const { file } = useRoute().params;
const { data } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; owner: string; file: FileRow; pages: { id: number; url: string; readAt: string; shown: boolean }[] }>(`/api/sites/${Number(id)}/files/${Number(file)}`);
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
        <div v-if="data.file.external !== null"><dt>Server</dt><dd><FileOwner :file="data.file" :owner="data.owner" /></dd></div>
        <div><dt>Date its server gives</dt><dd><FileDate :file="data.file" /></dd></div>
        <div><dt>Size</dt><dd>{{ fmtSize(data.file.size) }}</dd></div>
        <div><dt>First seen by a scan</dt><dd><AppTime :at="data.file.firstSeen" format="date" /></dd></div>
        <div v-if="data.file.checkedAt"><dt>Its server was asked</dt><dd><AppTime :at="data.file.checkedAt" format="short" /></dd></div>
      </dl>
      <p class="small muted">Files are not in this site’s score. <NuxtLink :to="`${sitePath(data.site.id)}/files`">All files</NuxtLink></p>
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
