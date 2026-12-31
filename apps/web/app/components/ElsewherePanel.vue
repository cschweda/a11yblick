<script setup lang="ts">
// Third-party content that this site links to or shows (design §10.9): where
// it is, what it is, what the test said, and what is left to do about it.
import type { ElsewhereItem } from "@a11yblick/db";

const props = defineProps<{ siteId: number; items: (ElsewhereItem & { pictureAt: string | null })[]; /** the site leads to more than is kept */ cut: boolean; canEdit: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const mayDownload = useMayDownload();
const zone = useTimeZone();
const busy = ref(0);
const said = ref("");
const words = reactive<Record<number, string>>({});
const noted = reactive<Record<number, number>>({});
const error = ref("");
const open = computed(() => props.items.filter((c) => c.needsPerson).length);
// What a person has to see to comes first; the rest keep their order.
const rows = computed(() => [...props.items].sort((a, b) => Number(b.needsPerson) - Number(a.needsPerson)));
const titled = (c: ElsewhereItem) => c.title ?? c.url;
const result = (c: ElsewhereItem) => thirdResult({ ...c, linkOnly: c.pages.every((p) => p.how === "link"), tried: c.problem !== null });

async function tell(c: ElsewhereItem, say: "verified" | "not-verified" | "test-again") {
  busy.value = c.id;
  error.value = said.value = "";
  try {
    await api(`/api/sites/${props.siteId}/elsewhere`, { method: "POST", body: { id: c.id, say, ...(say === "verified" ? { said: words[c.id] ?? "" } : {}) } });
    if (say === "verified") {
      delete words[c.id];
      // The list of notes is read again: the pass has added one.
      noted[c.id] = (noted[c.id] ?? 0) + 1;
    }
    said.value = say === "test-again" ? `${titled(c)} will be tested again as soon as no scan is running.` : say === "verified" ? `Passed: ${titled(c)}.` : `The pass of ${titled(c)} was taken back.`;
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
    <h2 id="else-h"><template v-if="open">{{ plural(open, "item") }} of third-party content {{ open === 1 ? "needs" : "need" }} a person</template><template v-else>No third-party content needs a person</template></h2>
    <p>This site links to these maps, dashboards, videos, documents and forms, or shows them on its pages. Content that is shown on a page is tested where that is possible. Content that is only linked is not tested, because other organizations’ websites are not scanned.</p>
    <p><strong>An item that fails, was not tested, or leaves a question only a person can answer has to be fixed or passed by hand. Until then this site’s score cannot reach 100.</strong> A pass needs a note that says why, such as an e-mail from the author, pasted. The note is kept for good, with your name and the date.</p>
    <p v-if="cut" class="standing" data-kind="held"><strong>This list is not complete.</strong> The site links to more third-party content than this app keeps for one site. What is not listed cannot be passed here, so the site’s score stays below 100 while there is more.</p>
    <p role="status" class="small">{{ said }}</p>
    <p v-if="error" role="alert" class="tone-bad">{{ error }}</p>
    <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Third-party content that this site links to or shows</caption>
        <thead><tr><th scope="col" class="count">No.</th><th scope="col">Page on this site</th><th scope="col">Third-party content</th><th scope="col">Automated test</th><th scope="col">Fix it or pass it</th></tr></thead>
        <tbody>
          <tr v-for="(c, nth) in rows" :key="c.id">
            <td class="count num">{{ fmtInt(nth + 1) }}</td>
            <td><OnPages :pages="c.pages" :of="titled(c)" /></td>
            <th scope="row" class="rep-urls" style="font-weight: 400"><div class="small"><span class="tone-third">{{ c.kind }}</span>, {{ c.name }}</div><div v-if="c.title">{{ c.title }}</div><a :href="webAddress(c.url) ?? undefined" rel="noopener noreferrer">{{ c.url }}</a><img v-if="c.pictureAt" class="contentpic" :src="`/api/sites/${siteId}/content-picture?content=${c.id}&at=${encodeURIComponent(c.pictureAt)}`" :alt="`The top of ${titled(c)}, as it looked on ${fmtDate(c.pictureAt, zone, 'date')}`" loading="lazy" width="240" /></th>
            <td class="wide">
              <strong :class="c.elements ? 'tone-third' : ''">{{ result(c) }}</strong>
              <details v-if="c.elements"><summary>What fails<span class="sr-only"> in {{ titled(c) }}</span></summary>
                <div v-for="f in c.failures" :key="f.check" style="margin-top: 0.5rem"><strong>{{ f.title }}</strong> <span class="small muted">({{ f.criteria.map((x) => x.id).join(", ") }}; {{ plural(f.elements, "element") }})</span><div class="small">{{ f.fix }}</div></div>
              </details>
              <div v-if="c.problem" class="small muted">{{ c.testedAt ? "The last try could not test it" : "Reason" }}: {{ c.problem }}</div>
              <div v-if="c.testedAt" class="small muted">Tested {{ fmtDate(c.testedAt, zone, "date") }}</div>
              <UButton v-if="canEdit && c.testable && !c.verified && (c.testedAt || c.problem)" size="xs" color="neutral" variant="outline" style="margin-top: 0.35rem" :disabled="busy === c.id" @click="tell(c, 'test-again')">Test again<span class="sr-only">: {{ titled(c) }}</span></UButton>
            </td>
            <td class="wide">
              <template v-if="c.verified">
                <strong>Passed by hand</strong>
                <div class="small muted" style="overflow-wrap: anywhere">{{ c.verified.by }}, {{ fmtDate(c.verified.at, zone, "date") }}</div>
              </template>
              <strong v-else-if="!c.needsPerson">Nothing to do</strong>
              <template v-else><strong>Needs a person</strong><div v-if="c.kind === 'Video'" class="small">Check above all that its captions are correct.</div></template>
              <details v-if="canEdit && (c.needsPerson || c.verified)" class="small" style="margin-top: 0.4rem"><summary>{{ c.verified ? "Add a newer note" : "Pass by hand" }}<span class="sr-only">: {{ titled(c) }}</span></summary>
                <form class="form" @submit.prevent="tell(c, 'verified')">
                  <div class="field"><label :for="`word-${c.id}`">Why does it pass?</label><textarea :id="`word-${c.id}`" v-model="words[c.id]" class="inp full" rows="5" minlength="10" maxlength="5000" required :aria-describedby="`wordhint-${c.id}`" /><p :id="`wordhint-${c.id}`" class="small muted">Paste the e-mail that says it may pass, or give your own reason. Say who decided. This note is kept for good.</p></div>
                  <UButton type="submit" size="xs" style="justify-self: start; align-self: flex-start" :loading="busy === c.id">{{ c.verified ? "Save the note" : "Pass" }}<span class="sr-only">: {{ titled(c) }}</span></UButton>
                </form>
              </details>
              <UButton v-if="canEdit && c.verified" size="xs" color="neutral" variant="outline" :disabled="busy === c.id" @click="tell(c, 'not-verified')">Take back<span class="sr-only"> the pass of {{ titled(c) }}: its notes stay</span></UButton>
              <NotesFold :key="noted[c.id] ?? 0" :site-id="siteId" :about="`supplier:${c.url}`" :what="titled(c)" />
              <div v-if="mayDownload && c.needsPerson" style="margin-top: 0.4rem"><DownloadButton small :to="`/api/sites/${siteId}/others.docx?content=${c.id}`" label="Report to e-mail" kind="Word" :about="titled(c)" /></div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
