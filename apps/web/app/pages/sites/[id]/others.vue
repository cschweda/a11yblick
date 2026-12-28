<script setup lang="ts">
// Content on the site's pages that comes from somebody else (design §10.6).
import type { OthersReport } from "@a11yblick/db";

const id = Number(useRoute().params.id);
const { data } = await usePageData<{ site: { id: number; name: string; baseUrl: string } } & OthersReport>(`/api/sites/${id}/others`);
const mayShare = useMayDownload();
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Third-party content" />
    <section class="section panel" aria-labelledby="oth-h">
      <h2 id="oth-h"><template v-if="data.pages">{{ plural(data.pages, "page") }} cannot reach 100 because of content from other suppliers</template><template v-else>The automated tests record no failure in content from other suppliers</template></h2>
      <p>A map, a chart, a video or a form shown inside a page from another address counts in this site’s score, because visitors meet it there. Only its supplier can correct it. The scanner knows such content by the address it comes from.</p>
      <p>A page on a supplier’s own website that this site only links to is not tested. <NuxtLink to="/check">Check one page</NuxtLink> can test one by its address.</p>
      <p class="small muted">Scans record where such content is on a page since version 1.0.39. A page scanned before then shows no picture of it here, and content with no failure is not listed for it.</p>
    </section>
    <SharePanel v-if="mayShare && data.sources.length" :site-id="id" report="others" title="Send this to the people who can fix it">
      <p>Makes a web page that anyone with its link can read, with no account. It says whose content it is, that the people who run this site cannot fix it, that the page cannot reach 100 while a failure remains, and exactly what fails.</p>
    </SharePanel>
    <h2 v-if="data.sources.length" class="sr-only">What fails, and where</h2>
    <OthersReport :site="data.site.name" :sources="data.sources" :no-failure="data.noFailure">
      <template #notes="{ host, who }"><h4>Notes on this supplier</h4><NotesPanel plain :site-id="id" :about="`supplier:${host}`" :what="who" /></template>
      <template #quiet="{ host, who }"><NotesFold :site-id="id" :about="`supplier:${host}`" :what="who" /></template>
    </OthersReport>
  </div>
</template>
