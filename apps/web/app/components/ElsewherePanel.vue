<script setup lang="ts">
// Content published on another service that this site links to or shows,
// tested at its own address (design §10.9).
import type { ElsewhereItem } from "@a11yblick/db";

const props = defineProps<{ siteId: number; items: (ElsewhereItem & { pictureAt: string | null })[]; canEdit: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const mayDownload = useMayDownload();
const zone = useTimeZone();
const busy = ref(0);
const said = ref("");
const words = reactive<Record<number, string>>({});
const authors = reactive<Record<number, string>>({});
const noted = reactive<Record<number, number>>({});
const error = ref("");
const unverified = computed(() => props.items.filter((c) => c.ours !== false && !c.verified).length);
const listed = computed(() => props.items.filter((c) => c.ours !== false).length);
const byHand = computed(() => props.items.filter((c) => c.ours !== false && !c.verified && !c.testedAt && !c.elements).length);
const open = computed(() => props.items.filter((c) => c.ours === null).length);
const HOW = { link: "linked", embed: "shown on the page", both: "linked and shown on the page" } as const;
const titled = (c: ElsewhereItem) => c.title ?? c.url;

async function tell(c: ElsewhereItem, say: "ours" | "not-ours" | "undecided" | "verified" | "not-verified" | "test-again") {
  busy.value = c.id;
  error.value = said.value = "";
  try {
    await api(`/api/sites/${props.siteId}/elsewhere`, { method: "POST", body: { id: c.id, say, ...(say === "verified" ? { author: authors[c.id] ?? "", said: words[c.id] ?? "" } : {}) } });
    if (say === "verified") {
      delete words[c.id];
      delete authors[c.id];
      // The list of notes is read again: the pass has added one.
      noted[c.id] = (noted[c.id] ?? 0) + 1;
    }
    said.value = say === "test-again" ? `${titled(c)} will be tested again as soon as no scan is running.` : `Saved for ${titled(c)}.`;
    emit("changed");
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = 0;
  }
}
</script>

<template>
  <section class="section panel panel-third" aria-labelledby="else-h">
    <h2 id="else-h"><template v-if="unverified">{{ plural(unverified, "item") }} published on another service, for {{ unverified === 1 ? "its author" : "their authors" }} to check</template><template v-else-if="listed">Every item published on another service is confirmed by its author</template><template v-else>Content published on another service</template></h2>
    <p>This site links to these story maps, dashboards, videos and forms, or shows them on its pages. They are listed so that whoever made them, or linked to them, can find them. Each is also opened at its own address about once a week, between scans, for a picture and a short automated test. <strong>What fails there is not in this site’s score</strong>, because the score covers the site’s own pages and what is shown on them.</p>
    <p><strong>The author of each item has to confirm that it meets WCAG 2.1 A and AA.</strong> The report to e-mail names the item, shows a picture of it, and says what to check it with and what to send back.<template v-if="canEdit"> When the author has answered, pass the item by hand, with the author’s e-mail address and what the author confirmed.</template> A passed item is no longer tested or counted as waiting, and stays on this site’s record. It is the author’s word, not a result of a test, and it changes no score.</p>
    <p>Content like this is often changed. Each new answer is added as a note, with its date and the name of whoever wrote it down. The notes before it stay.</p>
    <p v-if="byHand">{{ plural(byHand, "item") }} could not be scanned, or {{ byHand === 1 ? "has" : "have" }} not been yet. Some services are too slow for an automated test, or do not allow one. Nothing is known then about whether the content is accessible.</p>
    <p>If this organization published the content, its author can correct what the tool allows. The rest is for the company that supplies the tool. What the service puts around the content, such as its own menus, is tested with it.</p>
    <p v-if="canEdit && open">For {{ plural(open, "item") }} the question “Did this organization publish it?” has no answer yet. Until it has one, an item is treated like one the organization published: it is tested, counted and in the report. Choose No for content that others made, such as a news channel’s video: it is then no longer tested, and is left out of the counts and the report.</p>
    <p class="small muted">Automated tests cover only part of WCAG. They cannot tell whether a video’s captions are correct. Some story maps load a map or a video only while it is in view, so a part of one can go untested.</p>
    <p role="status" class="small">{{ said }}</p>
    <p v-if="error" role="alert" class="tone-bad">{{ error }}</p>
    <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Content published on another service</caption>
        <thead><tr><th scope="col" class="count">No.</th><th scope="col">Content</th><th scope="col">Type</th><th scope="col">Automated test</th><th scope="col">Confirmed by its author</th><th scope="col">On this site</th><th scope="col">Did this organization publish it?</th></tr></thead>
        <tbody>
          <tr v-for="(c, nth) in items" :key="c.id">
            <td class="count num">{{ fmtInt(nth + 1) }}</td>
            <th scope="row" class="rep-urls" style="font-weight: 400"><div v-if="c.title">{{ c.title }}</div><a :href="webAddress(c.url) ?? undefined" rel="noopener noreferrer">{{ c.url }}</a><img v-if="c.pictureAt" class="contentpic" :src="`/api/sites/${siteId}/content-picture?content=${c.id}&at=${encodeURIComponent(c.pictureAt)}`" :alt="`The top of ${titled(c)}, as it looked on ${fmtDate(c.pictureAt, zone, 'date')}`" loading="lazy" width="240" /></th>
            <td><span class="tone-third">{{ c.kind }}</span><div class="small">{{ c.name }}</div></td>
            <td class="wide">
              <template v-if="c.ours === false">Not tested: it is not published by this organization</template>
              <template v-else>
                <details v-if="c.elements"><summary><span class="tone-third">{{ plural(c.elements, "element") }} {{ c.elements === 1 ? "fails" : "fail" }}</span><span class="sr-only">: {{ titled(c) }}</span></summary>
                  <div v-for="f in c.failures" :key="f.check" style="margin-top: 0.5rem"><strong>{{ f.title }}</strong> <span class="small muted">({{ f.criteria.map((x) => x.id).join(", ") }}; {{ plural(f.elements, "element") }})</span><div class="small">{{ f.fix }}</div></div>
                </details>
                <div v-else-if="c.testedAt">No failure recorded</div>
                <div v-else><strong>{{ c.problem ? "Could not be scanned" : "Not scanned yet" }}</strong></div>
                <div v-if="c.waiting" class="small">{{ plural(c.waiting, "question") }} only a person can answer</div>
                <div v-if="c.problem" class="small">{{ c.testedAt ? "The last try could not test it" : "Reason" }}: {{ c.problem }}</div>
                <div v-if="c.testedAt" class="small muted">Tested {{ fmtDate(c.testedAt, zone, "date") }}</div>
                <div v-if="mayDownload" style="margin: 0.35rem 0"><DownloadButton small :to="`/api/sites/${siteId}/others.docx?content=${c.id}`" label="Report to e-mail" kind="Word" :about="titled(c)" /></div>
                <UButton v-if="canEdit && !c.verified && (c.testedAt || c.problem)" size="xs" color="neutral" variant="outline" :loading="busy === c.id" @click="tell(c, 'test-again')">Test again<span class="sr-only">: {{ titled(c) }}</span></UButton>
              </template>
            </td>
            <td class="wide">
              <template v-if="c.ours !== false">
                <strong>{{ c.verified ? "Yes: passed by hand" : "Not yet" }}</strong>
                <template v-if="c.verified"><div class="small" style="overflow-wrap: anywhere">Confirmed by {{ c.verified.author }}</div><div class="small muted" style="overflow-wrap: anywhere">Passed by {{ c.verified.by }}, {{ fmtDate(c.verified.at, zone, "date") }}</div></template>
                <details v-if="canEdit" class="small" style="margin-top: 0.4rem"><summary>{{ c.verified ? "Add a newer confirmation" : "Pass by hand" }}<span class="sr-only">: {{ titled(c) }}</span></summary>
                  <form class="form" @submit.prevent="tell(c, 'verified')">
                    <div class="field"><label :for="`author-${c.id}`">Author’s e-mail address</label><input :id="`author-${c.id}`" v-model="authors[c.id]" class="inp full" type="email" maxlength="200" autocomplete="off" required /></div>
                    <div class="field"><label :for="`word-${c.id}`">Note: what the author confirmed</label><textarea :id="`word-${c.id}`" v-model="words[c.id]" class="inp full" rows="5" maxlength="5000" required :aria-describedby="`wordhint-${c.id}`" /><p :id="`wordhint-${c.id}`" class="small muted">Paste the author’s message. It has to say that the content meets WCAG 2.1 A and AA. This note is kept for good.</p></div>
                    <UButton type="submit" size="xs" style="justify-self: start; align-self: flex-start" :loading="busy === c.id">Pass<span class="sr-only"> {{ titled(c) }}, on its author’s word</span></UButton>
                  </form>
                </details>
                <UButton v-if="canEdit && c.verified" size="xs" color="neutral" variant="outline" :disabled="busy === c.id" @click="tell(c, 'not-verified')">Take back<span class="sr-only"> the pass of {{ titled(c) }}: its notes stay</span></UButton>
                <NotesFold :key="noted[c.id] ?? 0" :site-id="siteId" :about="`supplier:${c.url}`" :what="titled(c)" />
              </template>
            </td>
            <td class="rep-urls"><details><summary>{{ plural(c.pages.length, "page") }}<span class="sr-only"> that lead to {{ titled(c) }}</span></summary><div v-for="p in c.pages.slice(0, 20)" :key="p.id" class="small"><a :href="webAddress(p.url) ?? undefined" rel="noopener noreferrer">{{ p.url }}</a> ({{ HOW[p.how] }})</div><div v-if="c.pages.length > 20" class="small muted">and {{ plural(c.pages.length - 20, "more page") }}, in the CSV</div></details></td>
            <td>
              <div>{{ c.ours === null ? "Not answered yet" : c.ours ? "Yes" : "No" }}</div>
              <div v-if="c.decidedAt" class="small muted">{{ c.decidedBy }}, {{ fmtDate(c.decidedAt, zone, "date") }}</div>
              <div v-if="canEdit" class="actions">
                <template v-if="c.ours === null"><UButton size="xs" color="neutral" variant="outline" :disabled="busy === c.id" @click="tell(c, 'ours')">Yes<span class="sr-only">, this organization published {{ titled(c) }}</span></UButton> <UButton size="xs" color="neutral" variant="outline" :disabled="busy === c.id" @click="tell(c, 'not-ours')">No<span class="sr-only">, this organization did not publish {{ titled(c) }}</span></UButton></template>
                <UButton v-else size="xs" color="neutral" variant="outline" :disabled="busy === c.id" @click="tell(c, 'undecided')">Take back<span class="sr-only"> the answer for {{ titled(c) }}</span></UButton>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
