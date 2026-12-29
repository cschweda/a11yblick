<script setup lang="ts">
// A report someone sent by its link (design §10.6), for a reader with no
// account who may never have heard of WCAG.
import type { SharedAnswer } from "~~/server/utils/shared";

definePageMeta({ layout: "report" });
const token = String(useRoute().params.token ?? "");
const { data, error } = await useFetch<SharedAnswer>(`/api/shared/${encodeURIComponent(token)}`);
if (error.value && import.meta.server) setResponseStatus(useRequestEvent()!, error.value.statusCode ?? 500);
const gone = computed(() => error.value?.statusCode === 404);
const r = computed(() => data.value);
const title = computed(() => (!r.value ? "This link does not work" : r.value.report === "images" ? `Images to fix on ${r.value.site.name}` : `Third-party content on ${r.value.site.name}`));
useHead({ title: () => `${title.value} · a11yblick`, meta: [{ name: "robots", content: "noindex, nofollow" }] });
const pictures = `/api/shared/${token}/picture`;
const names = computed(() => [...new Set((r.value?.others?.sources ?? []).map((s) => s.name ?? s.host))]);
const listed = computed(() => new Intl.ListFormat("en-US").format(names.value));
</script>

<template>
  <div v-if="!r" style="padding: 3rem 0">
    <h1>{{ gone ? "This link does not work." : "The report could not be shown." }}</h1>
    <p class="lede" style="margin-top: 1.5rem">{{ gone ? "It may have been turned off, or its time may be up. Ask the person who sent it for a new one." : "Try again in a few minutes." }}</p>
  </div>
  <div v-else class="pub">
    <div class="rep-hero">
      <div class="pub-block">
        <p class="label">Accessibility report · {{ r.site.name }}</p>
        <template v-if="r.report === 'images'">
          <h1>{{ r.images!.length === 0 ? "No images left to fix" : "These images hold text that some visitors cannot read" }}</h1>
          <p class="lede">A picture of a flyer is not the same as the words on it. Someone who cannot see the picture, or who has to enlarge it, may not get the date, the place or how to sign up.</p>
          <p class="lede">Only the people who write these pages can fix this. Below: why it matters, how to fix it, and each image.</p>
        </template>
        <template v-else>
          <h1>{{ names.length === 0 ? "The automated tests record no failure in third-party content" : names.length <= 3 ? `Content from ${listed} is not fully accessible` : `Content from ${names.length} other suppliers is not fully accessible` }}</h1>
          <p class="lede">Parts of {{ r.site.name }} come from other suppliers and are shown inside its pages.<template v-if="names.length"> Some of that content fails requirements of WCAG 2.1, Levels A and AA.</template></p>
          <p v-if="names.length" class="lede"><strong>It cannot be fixed on {{ r.site.name }} itself. Only whoever made or supplies the content can fix it.</strong> While a failure remains, the page it is on cannot reach a score of 100.</p>
        </template>
      </div>
      <div class="pub-outline">
        <dl class="tiles">
          <div><dt class="tile-l">{{ r.report === "images" ? "Images to fix" : "Suppliers" }}</dt><dd class="tile-n">{{ fmtInt(r.images?.length ?? r.others!.sources.length) }}</dd></div>
          <div><dt class="tile-l">Pages affected</dt><dd class="tile-n">{{ fmtInt(r.pages) }}</dd></div>
          <div><dt class="tile-l">Last scan</dt><dd class="tile-n"><AppTime :at="r.scannedAt" format="date" /></dd></div>
        </dl>
      </div>
    </div>
    <p class="small muted">Site: <a :href="r.site.address" rel="noopener noreferrer">{{ r.site.address }}</a>. This page follows the scans: what is fixed leaves it after the next scan of the page. The link works until <AppTime :at="r.expiresAt" format="date" />.</p>
    <PrintReport :site="r.site.name" :title="title" />

    <ImagesReport v-if="r.images" :site="r.site.name" :pages="r.pages" :images="r.images" :pictures="pictures" />
    <template v-else-if="r.others">
      <section v-if="r.others.sources.length" class="section" aria-labelledby="who-h">
        <h2 id="who-h">What each side can do</h2>
        <div class="rep-cards">
          <div class="panel"><h3>The supplier of the content</h3><ul class="plainlist"><li>Correct the failures listed below, in its own product.</li><li>Say in writing whether they will be corrected, and by what date.</li><li>Provide its Accessibility Conformance Report, the document in which a supplier states how its product meets WCAG. It is often called a VPAT.</li></ul></div>
          <div class="panel"><h3>Whoever chose the content</h3><ul class="plainlist"><li>Send this page to the supplier and ask for a correction.</li><li>Give the same information on the page in another form meanwhile: a table beside a map or chart, a transcript beside a video, a telephone number and an email address beside a form.</li><li>If the supplier will not correct it, replace the content or take it off the page.</li></ul></div>
        </div>
        <p>The failures count because the content is part of the page. A visitor who cannot use it is shut out in the same way, whoever supplied it. WCAG 2.1 speaks of content that a site’s author does not control under <a href="https://www.w3.org/TR/WCAG21/#conformance-partial" rel="noopener noreferrer">Statement of Partial Conformance: Third Party Content</a>.</p>
        <p class="small muted">Giving the information in another form helps visitors at once. It does not change the score: the failure is still on the page.</p>
      </section>
      <section class="section" aria-labelledby="fail-h">
        <h2 id="fail-h">{{ r.others.sources.length ? "What fails, and where" : "What was found" }}</h2>
        <p v-if="!r.others.sources.length">The automated tests record no failure of WCAG 2.1 A or AA in content that other suppliers show inside this site’s pages.</p>
        <OthersReport :site="r.site.name" :sources="r.others.sources" :no-failure="r.others.noFailure" :pictures="pictures" />
      </section>
      <section class="section" aria-labelledby="what-not-h">
        <h2 id="what-not-h">What this report covers</h2>
        <p>It covers content shown inside this site’s pages. A page on a supplier’s own website that this site only links to, such as a sign-up form that opens at another address, is not tested and is not in this report.</p>
        <p>The failures were found by an automated test program, axe-core, as part of the scans of this site. The program’s own words are given with each.</p>
      </section>
    </template>
    <HumanReview brief :to="null" />
    <WhatThisIs />
  </div>
</template>
