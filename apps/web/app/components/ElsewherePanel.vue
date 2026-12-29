<script setup lang="ts">
// Content published on another service that this site links to or shows,
// tested at its own address (design §10.9).
import type { ElsewhereItem } from "@a11yblick/db";

const props = defineProps<{ siteId: number; items: ElsewhereItem[]; canEdit: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const mayDownload = useMayDownload();
const zone = useTimeZone();
const busy = ref(0);
const said = ref("");
const error = ref("");
const failing = computed(() => props.items.filter((c) => c.ours !== false && c.elements > 0));
const byHand = computed(() => props.items.filter((c) => c.ours !== false && !c.testedAt && !c.elements).length);
const open = computed(() => props.items.filter((c) => c.ours === null).length);
const HOW = { link: "linked", embed: "shown on the page", both: "linked and shown on the page" } as const;
const titled = (c: ElsewhereItem) => c.title ?? c.url;

async function tell(c: ElsewhereItem, say: "ours" | "not-ours" | "undecided" | "test-again") {
  busy.value = c.id;
  error.value = said.value = "";
  try {
    await api(`/api/sites/${props.siteId}/elsewhere`, { method: "POST", body: { id: c.id, say } });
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
    <h2 id="else-h"><template v-if="failing.length">{{ plural(failing.length, "item") }} published on another service {{ failing.length === 1 ? "fails" : "fail" }} at {{ failing.length === 1 ? "its" : "their" }} own address</template><template v-else>Content published on another service</template></h2>
    <p>This site links to these story maps, dashboards, videos and forms, or shows them on its pages. They are listed so that whoever made them, or linked to them, can find and check them. Where that is possible, each is also tested at its own address, between scans and about once a week. <strong>What fails there is not in this site’s score</strong>, because the score covers the site’s own pages and what is shown on them.</p>
    <p v-if="byHand"><strong>{{ plural(byHand, "item") }} {{ byHand === 1 ? "has" : "have" }} not been scanned and {{ byHand === 1 ? "needs" : "need" }} a manual check.</strong> Some services are too slow for an automated test, or do not allow one. Nothing is known then about whether the content is accessible. Its author can check it by hand: with the keyboard alone, with a screen reader, and for descriptions, captions and contrast.</p>
    <p>If this organization published the content, its author can correct what the tool allows. The rest is for the company that supplies the tool. What the service puts around the content, such as its own menus, is tested with it.</p>
    <p v-if="canEdit && open">For {{ plural(open, "item") }} nobody has said yet whether this organization published it. An item marked as not published by it is no longer tested, and is left out of the counts and the report.</p>
    <p class="small muted">Automated tests cover only part of WCAG. They cannot tell whether a video’s captions are correct. Some story maps load a map or a video only while it is in view, so a part of one can go untested.</p>
    <p role="status" class="small">{{ said }}</p>
    <p v-if="error" role="alert" class="tone-bad">{{ error }}</p>
    <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Content published on another service</caption>
        <thead><tr><th scope="col" class="count">No.</th><th scope="col">Content</th><th scope="col">Type</th><th scope="col">Result at its own address</th><th scope="col">On this site</th><th scope="col">Published by this organization</th></tr></thead>
        <tbody>
          <tr v-for="(c, nth) in items" :key="c.id">
            <td class="count num">{{ fmtInt(nth + 1) }}</td>
            <th scope="row" class="rep-urls" style="font-weight: 400"><div v-if="c.title">{{ c.title }}</div><a :href="webAddress(c.url) ?? undefined" rel="noopener noreferrer">{{ c.url }}</a></th>
            <td><span class="tone-third">{{ c.kind }}</span><div class="small">{{ c.name }}</div></td>
            <td class="wide">
              <template v-if="c.ours === false">Not tested: it is not published by this organization</template>
              <template v-else>
                <details v-if="c.elements"><summary><span class="tone-third">{{ plural(c.elements, "element") }} {{ c.elements === 1 ? "fails" : "fail" }}</span><span class="sr-only">: {{ titled(c) }}</span></summary>
                  <div v-for="f in c.failures" :key="f.check" style="margin-top: 0.5rem"><strong>{{ f.title }}</strong> <span class="small muted">({{ f.criteria.map((x) => x.id).join(", ") }}; {{ plural(f.elements, "element") }})</span><div class="small">{{ f.fix }}</div></div>
                </details>
                <div v-else-if="c.testedAt">No failure recorded</div>
                <div v-else><strong>{{ c.problem ? "Could not be scanned" : "Not scanned yet" }}: needs a manual check</strong></div>
                <div v-if="c.waiting" class="small">{{ plural(c.waiting, "question") }} only a person can answer</div>
                <div v-if="c.problem" class="small">{{ c.testedAt ? "The last try could not test it" : "Reason" }}: {{ c.problem }}</div>
                <div v-if="c.testedAt" class="small muted">Tested {{ fmtDate(c.testedAt, zone, "date") }}</div>
                <div v-if="mayDownload" class="small"><a :href="`/api/sites/${siteId}/others.docx?content=${c.id}`" download>Report to e-mail (Word)<span class="sr-only">: {{ titled(c) }}</span></a></div>
                <UButton v-if="canEdit && (c.testedAt || c.problem)" size="xs" color="neutral" variant="outline" :loading="busy === c.id" @click="tell(c, 'test-again')">Test again<span class="sr-only">: {{ titled(c) }}</span></UButton>
              </template>
            </td>
            <td class="rep-urls"><details><summary>{{ plural(c.pages.length, "page") }}<span class="sr-only"> that lead to {{ titled(c) }}</span></summary><div v-for="p in c.pages.slice(0, 20)" :key="p.id" class="small"><a :href="webAddress(p.url) ?? undefined" rel="noopener noreferrer">{{ p.url }}</a> ({{ HOW[p.how] }})</div><div v-if="c.pages.length > 20" class="small muted">and {{ plural(c.pages.length - 20, "more page") }}, in the CSV</div></details></td>
            <td>
              <div>{{ c.ours === null ? "Nobody has said" : c.ours ? "Yes" : "No" }}</div>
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
