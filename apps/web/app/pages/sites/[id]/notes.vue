<script setup lang="ts">
// Everything noted on a site, for an auditor or a lawyer: what was found,
// who was told and when, and what they answered (design §10.7).
import type { auth, NotedMatter } from "@a11yblick/db";

const id = Number(useRoute().params.id);
const { data, refresh } = await usePageData<{ site: { id: number; name: string; address: string }; at: string; canEdit: boolean; total: number; notShown: number; check: auth.NotesCheck; last: auth.Note | null; matters: NotedMatter[] }>(`/api/sites/${id}/notes/report`);
const mayDownload = useMayDownload();
const me = useMe();
const link = (m: NotedMatter) => (m.id === null ? null : m.kind === "page" ? `/pages/${m.id}` : m.kind === "issue" ? `/issues/${m.id}` : m.kind === "supplier" ? `/sites/${id}/others` : null);
const told = (m: NotedMatter) => m.notes.find((n) => n.outcome === "told");
const answers = (m: NotedMatter) => m.notes.filter((n) => n.outcome !== "told" && n.outcome !== "other").length;
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Notes" />
    <section class="section panel" aria-labelledby="notes-h">
      <h2 id="notes-h">{{ data.total ? `${plural(data.total, "note")} on ${plural(data.matters.length, "matter")}` : "No notes yet" }}</h2>
      <p>This is the record of accessibility problems raised with the people able to correct them, and of their answers. For each matter it gives what was found, then every note in the order it was written down.</p>
      <p>The date and time on a note are set by the server when the note is added. A message pasted into a note may carry an earlier date of its own. The words are those entered by the person named beside the note; this software does not check them.</p>
      <p v-if="data.total === 0">A note can be added here about the site as a whole, and on the screen of any page, issue, entry in Needs review or third-party supplier.</p>
      <p v-if="data.notShown"><strong>{{ plural(data.notShown, "more note") }}</strong> {{ data.notShown === 1 ? "carries" : "carry" }} the number or the address of this site and {{ data.notShown === 1 ? "is" : "are" }} not shown here, because {{ data.notShown === 1 ? "it was" : "they were" }} written before this site was added or under another entry for it. An administrator can download every note.</p>
      <p v-if="mayDownload && data.total" class="noprint"><UButton :to="`/api/sites/${id}/export/notes.csv`" external download color="neutral" variant="outline">Download these notes (CSV)</UButton></p>
      <p v-if="me && readsAll(me.user.role)" class="small muted noprint"><a href="/api/admin/notes.csv" download>Download every note of every site (CSV)</a>, those of deleted sites included.</p>
    </section>

    <article v-for="m in data.matters" :key="`${m.kind}:${m.id}`" class="section panel matter" :aria-labelledby="`m-${m.notes[0]!.seq}`">
      <h2 :id="`m-${m.notes[0]!.seq}`" style="font-size: 1.375rem; overflow-wrap: anywhere"><NuxtLink v-if="link(m)" :to="link(m)!">{{ m.what }}</NuxtLink><template v-else>{{ m.what }}</template></h2>
      <p v-if="m.pageUrl" class="mono" style="overflow-wrap: anywhere">{{ m.pageUrl }}</p>
      <dl class="facts" style="margin: 1rem 0 1.25rem">
        <div v-if="m.foundAt"><dt>First found by a scan</dt><dd><AppTime :at="m.foundAt" /></dd></div>
        <div><dt>First note that they were told</dt><dd><AppTime v-if="told(m)" :at="told(m)!.at" /><template v-else>None</template></dd></div>
        <div><dt>Answers noted</dt><dd>{{ fmtInt(answers(m)) }}</dd></div>
        <div v-if="m.kind === 'issue'"><dt>On {{ fmtDate(data.at, useTimeZone().value, "date") }}</dt><dd><StateWord v-if="m.state" :value="m.state" /><template v-else>No longer on file</template></dd></div>
      </dl>
      <template v-if="m.help">
        <p><strong>{{ m.kind === "review" ? "What would be wrong, if a person judges it a failure." : "What is wrong." }}</strong> {{ m.help.wrong }}</p>
        <p><strong>{{ m.kind === "review" ? "How to fix it, if so." : "How to fix it." }}</strong> {{ m.help.fix }}</p>
      </template>
      <template v-if="m.open.length">
        <p style="margin-bottom: 0.25rem"><strong>WCAG 2.1 A and AA failures still open {{ m.kind === "page" ? "on this page" : "in this content" }}:</strong></p>
        <ul class="plainlist"><li v-for="o in m.open" :key="o">{{ o }}</li></ul>
      </template>
      <NotesTable :notes="m.notes" :what="m.what" :address="data.site.address" />
    </article>

    <NotesPanel v-if="data.canEdit" :site-id="id" about="site:" what="the site as a whole" add-only="Add a note about the site as a whole" @added="refresh" />

    <section v-if="data.total" class="section panel" aria-labelledby="kept-h">
      <h2 id="kept-h" style="font-size: 1.375rem">How these notes are kept</h2>
      <p>The app has no way to change or delete a note, and its database refuses to. Notes are kept when the page, the issue or the site they are about is gone, and they are in every nightly backup. A correction is a further note.</p>
      <p>Each note carries a hash of itself and of the note before it, so a note that was altered, or taken out from between others, shows. <strong v-if="data.check.ok">All {{ fmtInt(data.check.notes) }} notes kept by this installation were checked on <AppTime :at="data.at" />, and each is as it was written.</strong><template v-else>
        <strong v-if="data.check.wrong.length" class="tone-bad">The check on <AppTime :at="data.at" /> found {{ plural(data.check.wrong.length, "note") }} not as written, or with one missing before: number {{ data.check.wrong.slice(0, 20).join(", ") }}{{ data.check.wrong.length > 20 ? " and more" : "" }}.</strong>{{ " " }}
        <strong v-if="data.check.missing.length" class="tone-bad">The audit log says that {{ plural(data.check.missing.length, "note") }} {{ data.check.missing.length === 1 ? "was" : "were" }} added and {{ data.check.missing.length === 1 ? "is" : "are" }} missing or changed: number {{ data.check.missing.slice(0, 20).join(", ") }}{{ data.check.missing.length > 20 ? " and more" : "" }}.</strong>{{ " " }}
        <strong v-if="!data.check.guarded" class="tone-bad">The rules by which the database refuses to change or delete a note are missing or altered.</strong>
      </template></p>
      <p>This makes a change evident, not impossible. A person who controls the server could write the whole record anew, or remove the latest notes together with the entries about them in the audit log. The hash of the latest note, copied to someone outside, fixes every note up to it.</p>
      <p v-if="data.last" class="small">Latest note on this site: {{ data.last.seq }}, <AppTime :at="data.last.at" />. Its hash: <span class="mono" style="overflow-wrap: anywhere">{{ data.last.hash }}</span></p>
    </section>
  </div>
</template>
