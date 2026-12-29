<script setup lang="ts">
import type { Answer, SiteEvidence, SiteReadings, CrossFigures } from "@a11yblick/db";

// What an auditor asks about this site, answered on one page: to print, or
// to read signed in, where each figure leads to what is behind it.
type Evidence = Pick<SiteEvidence, "site" | "score" | "engines" | "firstScanAt" | "lastScanAt" | "scansCompleted"> & {
  at: string;
  ledger: SiteEvidence["ledger"] & { head: { seq: number; hash: string; at: string } | null };
  answers: (Answer & { total: number })[];
  readings: SiteReadings | null;
  noted: number;
  cross: CrossFigures | null;
};
const id = useSiteId();
const { data } = await usePageData<Evidence>(`/api/sites/${id}/evidence`);
const e = computed(() => data.value);
const me = useMe();
const admin = computed(() => readsAll(me.value?.user.role));
</script>

<template>
  <div class="evidence">
    <SiteHead :site="{ id: e.site.id, name: e.site.name, baseUrl: e.site.address }" title="For auditors" :files="[{ to: `/api/sites/${e.site.id}/export/report.csv`, label: 'Download every open issue' }]" />

    <section class="section panel" aria-labelledby="ev-now">
      <h2 id="ev-now">{{ e.site.name }}</h2>
      <p class="mono" style="overflow-wrap: anywhere">{{ e.site.address }}</p>
      <dl class="facts" style="margin-top: 1.25rem">
        <div><dt>Automated WCAG 2.1 AA score</dt><dd class="figure" :data-band="scoreBand(e.score.score)">{{ fmtScore(e.score.score) }}</dd><dd class="small muted">{{ fmtInt(e.score.passed) }} passed, {{ fmtInt(e.score.failed) }} failed, {{ fmtInt(e.score.waiting) }} waiting for a person, on {{ plural(e.score.pagesIncluded, "page") }}</dd></div>
        <div><dt>Last scanned</dt><dd style="font-weight: 700"><AppTime :at="e.lastScanAt" /></dd></div>
        <div><dt>First scanned</dt><dd style="font-weight: 700"><AppTime :at="e.firstScanAt" /></dd></div>
        <div><dt>Completed scans</dt><dd class="figure">{{ fmtInt(e.scansCompleted) }}</dd></div>
      </dl>
      <p style="margin-top: 1.25rem">The score is the automated checks that passed, as a share of those that passed, failed or wait for a person. A check with a question that no person has judged a pass waits, unless another result makes it fail. It is not a failure, and counts as not yet passed. Two independent engines, Alfa and axe-core, test every page. Two more tests are a11yblick’s own: an image whose description is only its file name fails 1.1.1, as the W3C’s technique F30 says it should, and a page that sets only one of text color and background color fails 1.4.3, as technique F24 says. A machine can test only part of WCAG, so this is evidence of regular testing and of what it found, not a statement of conformance.</p>
    </section>

    <section v-for="a in e.answers" :key="a.id" class="section panel" :aria-labelledby="`q-${a.id}`">
      <h2 :id="`q-${a.id}`" style="font-size: 1.375rem">{{ a.question }}</h2>
      <p style="font-weight: 700; margin-top: 0.5rem">{{ a.answer }}</p>
      <template v-if="a.total">
        <AnswerTable :answer="a" :site-id="e.site.id" />
        <p v-if="a.total > a.rows.length || admin" class="small muted" style="margin-top: 0.5rem"><template v-if="a.total > a.rows.length">The first {{ a.rows.length }} of {{ fmtInt(a.total) }} rows. </template><DownloadButton v-if="admin" small :to="`/api/admin/questions/${a.id}/export?site=${e.site.id}`" :label="`Download ${a.total === 1 ? 'the row' : `all ${fmtInt(a.total)} rows`}`" :about="a.question" /></p>
      </template>
    </section>

    <CrossCheckPanel v-if="data.cross" :cross="data.cross" :site-id="data.site.id" />
    <ReadingsPanel v-if="data.readings" :readings="data.readings" :site-id="data.site.id" />

    <section class="section panel" aria-labelledby="ev-notes">
      <h2 id="ev-notes" style="font-size: 1.375rem">Who was told about the problems found, and what did they answer?</h2>
      <p>{{ data.noted ? `${plural(data.noted, "note")} on this site ${data.noted === 1 ? "records" : "record"} it, each with its date, time and author.` : "No notes have been written on this site." }} <NuxtLink :to="`${sitePath(data.site.id)}/notes`">The notes on this site</NuxtLink></p>
    </section>

    <section class="section panel" aria-labelledby="ev-proof">
      <h2 id="ev-proof" style="font-size: 1.375rem">How can it be shown that a result was not changed later?</h2>
      <p>Every page result is written to a ledger in which each entry carries a hash of itself and of the one before, so a change shows. This site has {{ plural(e.ledger.entries, "entry", "entries") }}<template v-if="e.ledger.first"> since <AppTime :at="e.ledger.first" format="date" /></template>.</p>
      <p v-if="e.ledger.head" class="small">Newest entry: {{ e.ledger.head.seq }}, <AppTime :at="e.ledger.head.at" />. Its hash: <span class="mono" style="overflow-wrap: anywhere">{{ e.ledger.head.hash }}</span></p>
      <p class="small muted">Read from the database <AppTime :at="e.at" />.</p>
    </section>
  </div>
</template>
