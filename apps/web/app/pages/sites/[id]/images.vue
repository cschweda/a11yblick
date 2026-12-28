<script setup lang="ts">
import type { ImagePages, ImageRow } from "@a11yblick/db";

const id = Number(useRoute().params.id);
const route = useRoute();
const { data } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; count: ImagePages; pdfNote: string; total: number; rows: ImageRow[]; pageSize: number }>(`/api/sites/${id}/images`, () => ({ page: route.query.page }));
const start = useListStart(() => data.value.pageSize);
const mayDownload = useMayDownload();
const mayShare = useMayShare();
const history = computed(() => [...data.value.count.history].reverse().slice(0, 12));
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Images of text" />
    <section class="section panel" aria-labelledby="img-h">
      <h2 id="img-h"><template v-if="!data.count.looked">No scan has looked for these yet</template><template v-else-if="data.count.pages === 0">No pages found with this problem</template><template v-else>{{ fmtInt(data.count.pages) }} of {{ plural(data.count.of, "page") }} {{ data.count.pages === 1 ? "has" : "have" }} an image that a screen reader may not be able to read</template></h2>
      <p v-if="!data.count.looked">The next full scan will.</p>
      <template v-else>
        <p>There are two kinds, and a page can have both.</p>
        <ul class="plainlist">
          <li><strong>{{ plural(data.count.fileName, "page") }}: an image described only by its file name.</strong> This fails WCAG 1.1.1 and is in the score.</li>
          <li><strong>{{ plural(data.count.text, "page") }}: an image with a lot of text that is not on the page.</strong> This is a question for a person and is never in the score.</li>
        </ul>
        <p>The person who can edit the page has two ways to fix it: type the details on the page as text, or delete the image.</p>
        <p class="small muted">The text in a large image is read by a program on this server, only to compare it with the page. It is then thrown away; the number of words is all that is kept. The program can misread, so an image can be missed or listed wrongly.<template v-if="data.count.unread"> {{ plural(data.count.unread, "large image") }} could not be read, and {{ data.count.unread === 1 ? "is" : "are" }} not counted here.<template v-if="data.count.toAnswer"> <NuxtLink :to="`/sites/${id}/review?why=own-review`">See {{ data.count.toAnswer === 1 ? "it" : "them" }} in Needs review</NuxtLink>, where a person can answer instead.</template></template></p>
      </template>
    </section>
    <SharePanel v-if="mayShare && data.total" :site-id="id" report="images" title="Send these to the people who can fix them">
      <p>Makes a web page about this site’s images that anyone with its link can read, with no account. It explains why a picture of text shuts people out and how to fix one, then shows each image: a picture of it, the address of every page it is on, what is wrong and what to do.</p>
    </SharePanel>
    <p v-if="mayDownload && data.total" style="margin: 0 0 0.75rem"><UButton :to="`/api/sites/${id}/export/images-to-fix.csv`" external download color="neutral" variant="outline">Download this list (CSV)</UButton></p>
    <Pager above v-if="data.total" :total="data.total" :page-size="data.pageSize" what="images" />
    <div v-if="data.total" class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Images to fix</caption>
        <thead><tr><th scope="col" class="count">No.</th><th scope="col">Page</th><th scope="col">Problem</th><th scope="col">In the score</th><th scope="col">Results</th></tr></thead>
        <tbody>
          <tr v-for="(r, i) in data.rows" :key="i">
            <td class="count num">{{ fmtInt(start + i + 1) }}</td>
            <th scope="row" class="wide"><PageLink :id="r.pageId" :url="r.url" /><pre v-if="r.snippet" class="snippet" style="font-weight: 400">{{ r.snippet }}</pre></th>
            <td><template v-if="r.kind === 'file-name'">Described only by its file name</template><template v-else>A lot of text that is not on the page<div v-if="r.words !== null" class="small muted">{{ fmtInt(r.missing ?? 0) }} of the {{ fmtInt(r.words) }} different words read in it</div><div v-if="r.pdf" class="small">{{ data.pdfNote }}</div></template></td>
            <td>{{ r.kind === "file-name" ? "Yes" : "No" }}</td>
            <td><NuxtLink v-if="r.issueId" :to="`/issues/${r.issueId}`">The issue<span class="sr-only">: {{ r.url }}</span></NuxtLink><NuxtLink v-else :to="`/sites/${id}/review?why=own-review&onpage=${r.pageId}`">Judge it<span class="sr-only">: {{ r.url }}</span></NuxtLink><NotesFold :site-id="id" :about="`page:${r.pageId}`" :what="r.url" title="Notes on this page" /></td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pager v-if="data.total" :total="data.total" :page-size="data.pageSize" what="images" />
    <section v-if="history.length > 1" class="section panel" aria-labelledby="img-t">
      <h2 id="img-t">How the count has changed</h2>
      <table class="t">
        <caption class="sr-only">Pages with such an image, each time the score was settled, newest first</caption>
        <thead><tr><th scope="col" class="count">No.</th><th scope="col">Date</th><th scope="col" class="r">Pages</th></tr></thead>
        <tbody><tr v-for="(h, nth) in history" :key="h.at"><td class="count num">{{ fmtInt(nth + 1) }}</td><th scope="row"><AppTime :at="h.at" /></th><td class="r">{{ fmtInt(h.pages) }}</td></tr></tbody>
      </table>
    </section>
  </div>
</template>
