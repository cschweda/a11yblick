<script setup lang="ts">
// Content on the site's pages that comes from somebody else (design §10.6).
import type { ElsewhereItem, OthersReport } from "@a11yblick/db";

const id = useSiteId();
const { data, refresh } = await usePageData<{ site: { id: number; name: string; baseUrl: string } ; elsewhere: (ElsewhereItem & { pictureAt: string | null })[]; elsewhereCut: boolean; canEdit: boolean } & OthersReport>(`/api/sites/${id}/others`);
const mayShare = useMayShare();
const mayDownload = useMayDownload();
// Without any, there is no Word report to make.
const some = computed(() => data.value.sources.length || data.value.noFailure.length || data.value.elsewhere.length);
const untitled = computed(() => new Set([...data.value.sources, ...data.value.noFailure].flatMap((s) => s.pages.filter((p) => p.title === null).map((p) => p.id))).size);
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Third-party content" :files="[...(some ? [{ to: `/api/sites/${id}/others.docx`, label: 'Download the report', kind: 'Word' as const }] : []), { to: `/api/sites/${data.site.id}/export/third-party-content.csv`, label: 'Download the list' }]" />
    <ElsewherePanel v-if="data.elsewhere.length" :site-id="id" :items="data.elsewhere" :cut="data.elsewhereCut" :can-edit="data.canEdit" @changed="refresh()" />
    <section class="section panel panel-third" aria-labelledby="oth-h">
      <h2 id="oth-h"><template v-if="data.pages">{{ plural(data.pages, "page") }} cannot reach 100 because of content from other suppliers</template><template v-else>The automated tests record no failure in content shown inside this site’s pages</template></h2>
      <ThirdPartyWhose v-if="data.pages" />
      <p>The scanner knows such content by the address it comes from. <NuxtLink to="/third-party">Third-party content on every site</NuxtLink> is listed together.</p>
      <p v-if="data.elsewhere.length && !data.pages">That is the result of the tests of the site’s own pages, with what they show in frames. The items above are listed apart.</p>
      <p v-if="!data.elsewhere.length">Other websites that the site links to are not tested. <NuxtLink to="/check">Check one page</NuxtLink> can test a page by its address.</p>
      <p class="small muted">Scans record where such content is on a page since version 1.0.39. A page scanned before then shows no picture of it here, and content with no failure is not listed for it.</p>
    </section>
    <section v-if="mayDownload && some" class="section panel panel-third noprint" aria-labelledby="mail-h">
      <h2 id="mail-h">A report to e-mail</h2>
      <p>A Word document to attach to an e-mail to the author or the head of the unit. For each page it has the address, the title, the type of content, its supplier, each issue and what has to change. For each item that the site links to or shows it also has a picture, and what to check it with. It explains itself to a reader who has never seen this app.</p>
      <p class="actions"><DownloadButton :to="`/api/sites/${id}/others.docx`" label="Download the report" kind="Word" /> <DownloadButton :to="`/api/sites/${id}/export/third-party-content.csv`" label="Download the list" /></p>
      <p v-if="data.sources.length + data.noFailure.length > 1" class="small">Only the content from: <template v-for="(s, nth) in [...data.sources, ...data.noFailure]" :key="s.host">{{ " " }}<DownloadButton small :to="`/api/sites/${id}/others.docx?from=${encodeURIComponent(s.host)}`" :label="s.name ?? s.host" kind="Word" /></template></p>
      <p v-if="untitled" class="small muted">Page titles are recorded since version 1.0.77. {{ plural(untitled, "page") }} here {{ untitled === 1 ? "has" : "have" }} none until the next scan reads {{ untitled === 1 ? "it" : "them" }}.</p>
    </section>
    <SharePanel v-if="mayShare && data.sources.length" :site-id="id" report="others" title="Or send a link">
      <p>Makes a web page that anyone with its link can read, with no account. It says whose content it is, that nothing on this site can fix it, that the page cannot reach 100 while a failure remains, and exactly what fails.</p>
    </SharePanel>
    <NeedsLevel v-if="!data.canEdit" class="noprint" can="Sending a link to this report, passing an item by hand or testing one again" level="Editor" style="margin-top: 1.75rem" />
    <h2 v-if="data.sources.length" class="sr-only">What fails, and where</h2>
    <OthersReport :site="data.site.name" :sources="data.sources" :no-failure="data.noFailure">
      <template #notes="{ host, who }"><h4>Notes on this supplier</h4><NotesPanel plain :site-id="id" :about="`supplier:${host}`" :what="who" /></template>
      <template #quiet="{ host, who }"><NotesFold :site-id="id" :about="`supplier:${host}`" :what="who" /></template>
    </OthersReport>
  </div>
</template>
