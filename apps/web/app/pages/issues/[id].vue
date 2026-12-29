<script setup lang="ts">
import type { IssueDetail } from "@a11yblick/db";
import type { Progress, Scanning } from "../../composables/scan";

const id = Number(useRoute().params.id);
const route = useRoute();
interface Example {
  pageId: number;
  url: string;
  at: string;
  width: number;
  height: number;
  mark: { n: number; x: number; y: number; w: number; h: number };
}
const { data, refresh, reread } = await usePageData<{ site: { id: number; name: string; baseUrl: string }; canEdit: boolean; isAdmin: boolean; issue: IssueDetail; example: Example | null; seen: Record<number, { shot: Pick<Example, "at" | "width" | "height">; place: Omit<Example["mark"], "n"> }>; pageSize: number; where: { id: number; url: string }[]; rescanPages: number; scanning: Scanning | null; progress: Progress }>(`/api/issues/${id}`, () => ({ page: route.query.page }));
const start = useListStart(() => data.value.pageSize);
const issue = computed(() => data.value.issue);
// Both engines, side by side: each one's rule for this, and whether it reported it on this site.
const engineRows = computed(() => {
  const by = issue.value.foundBy;
  return [
    { name: "Alfa", by: "Siteimprove", upper: true, rules: issue.value.engineRules.alfa, reported: by === "both" || by === "mixed" || by === "alfa" },
    { name: "axe-core", by: "Deque", upper: false, rules: issue.value.engineRules.axe, reported: by === "both" || by === "mixed" || by === "axe" },
  ];
});

// Fixed it? Scan the pages it is on again, all of them or one, without
// waiting for the schedule. The page is read again when the scan ends.
const rescanned = ref(false);
const { scanning, scans, asked: look } = useScanning(data, reread, () => (rescanned.value = true));
const asked = () => {
  rescanned.value = false;
  return look();
};
const mayDownload = useMayDownload();
const mayRescan = computed(() => data.value.canEdit && data.value.rescanPages > 0);
// One button a page, on the first of its open elements in the table.
const firstOfPage = computed(() => {
  const seen = new Set<number>();
  const first = new Set<number>();
  for (const o of issue.value.occurrenceRows) {
    if (o.state !== "open" || seen.has(o.pageId)) continue;
    seen.add(o.pageId);
    first.add(o.id);
  }
  return first;
});

const decision = ref<"" | "false-positive" | "acknowledged">("");
const reason = ref("");
const error = ref("");
const busy = ref(false);
async function mark(state: "false-positive" | "acknowledged" | "open") {
  busy.value = true;
  error.value = "";
  try {
    await api(`/api/issues/${id}/mark`, { method: "POST", body: { state, reason: reason.value } });
    decision.value = "";
    reason.value = "";
    await refresh();
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div>
    <SiteHead :site="data.site" :title="issue.title" />

    <div class="panels panels-lead">
      <section class="panel stack" aria-label="The issue">
          <p style="display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; align-items: baseline">
            <strong><StateWord :value="issue.state" /></strong>
            <span v-if="issue.label" class="tag tag-strong">{{ issue.label === "regressed" ? "Came back" : issue.label === "engine-update" ? "From an engine update" : "New" }}</span>
            <span v-if="!issue.scored" class="tag">Not required for WCAG 2.1 AA</span>
            <span class="muted">{{ ownerWord(issue.owner) }}</span>
          </p>
          <div v-if="issue.fixed" class="fixedfact" :class="{ 'fixedfact-unsure': issue.state === 'not-reported' }">
            <template v-if="issue.state === 'not-reported'">
              <p><strong>No longer reported since <AppTime :at="issue.fixed.at" /></strong></p>
              <p class="small"><NuxtLink :to="`/scans/${issue.fixed.scanId}`">Scan {{ issue.fixed.scanId }}</NuxtLink> did not find it, but since it was last found, a11yblick’s own tests had changed, or a box in front of the page had covered or uncovered it. That may be why, so it is not called fixed. Someone may also have fixed it.</p>
            </template>
            <template v-else>
              <p><strong>Found fixed <AppTime :at="issue.fixed.at" /></strong></p>
              <p class="small"><NuxtLink :to="`/scans/${issue.fixed.scanId}`">Scan {{ issue.fixed.scanId }}</NuxtLink> read {{ issue.fixed.pages === 1 ? "the page" : `the last of its ${fmtInt(issue.fixed.pages)} pages` }} again at that time and did not find it. {{ issue.fixed.elements === 1 ? "The one element that had it is fixed." : `All ${fmtInt(issue.fixed.elements)} elements that had it are fixed.` }}</p>
            </template>
            <p v-if="issue.fixed.ledger" class="small muted">That scan is entry {{ fmtInt(issue.fixed.ledger.seq) }} in the scan ledger, where a changed entry breaks the chain: <span class="mono" style="overflow-wrap: anywhere">{{ issue.fixed.ledger.hash }}</span></p>
          </div>
          <h2>What is wrong</h2>
          <p class="lede">{{ issue.help.wrong }}</p>
          <h2>How to fix it</h2>
          <p class="lede">{{ issue.help.fix }}</p>
          <p class="small"><a :href="issue.help.url" rel="noreferrer">More about this check</a></p>
          <div v-if="mayRescan" class="rescan noprint">
            <h2>Fixed it?</h2>
            <div class="rescan-row">
              <RescanButton primary :path="`/api/issues/${id}/rescan`" :label="data.rescanPages === 1 ? 'Scan its page again' : `Scan its ${fmtInt(data.rescanPages)} pages again`" @asked="asked" />
              <UButton v-if="mayDownload" :to="`/api/issues/${id}/report.csv`" external download color="neutral" variant="outline">Download the full CSV</UButton>
            </div>
            <p v-if="mayDownload" class="small muted">The CSV lists every element still to fix, on every page: its address, where the element is, its HTML, what is wrong and how to fix it. Fix them, then scan the pages again.</p>
            <p class="small muted">The scan reads {{ data.rescanPages === 1 ? "the page this issue is on" : `the ${fmtInt(data.rescanPages)} pages this issue is on` }} again now, without waiting for the schedule. An element that is gone is marked fixed and the site’s score moves with it, up or down; the scan and the score it left are kept in <NuxtLink :to="`${sitePath(data.site.id)}/record`">the site’s record</NuxtLink>. To scan one page, use its button under Where it occurs.</p>
          </div>
          <ScanNote :scanning="scanning" :done="rescanned" what="This page" />
          <p v-if="(issue.state === 'false-positive' || issue.state === 'acknowledged') && issue.reason" class="notice">
            Marked {{ stateOf(issue.state).word.toLowerCase() }}<template v-if="issue.decidedBy"> by {{ issue.decidedBy }}</template><template v-if="issue.decidedAt"> on <AppTime :at="issue.decidedAt" /></template>: “{{ issue.reason }}”
          </p>
      </section>
      <div class="panelstack">
        <section class="panel" aria-label="In figures">
          <dl class="facts facts-2">
            <div>
              <dt>Points if fixed</dt>
              <dd class="figure">{{ issue.scored && issue.state === "open" ? fmtPoints(issue.gain.alone) : "—" }}</dd>
              <dd v-for="t in issue.gain.together" :key="t.criterion" class="small muted">{{ fmtPoints(t.points) }} when all {{ t.issues }} issues on {{ t.criterion }} are fixed</dd>
              <dd v-if="!issue.scored" class="small muted">Not a WCAG 2.1 A or AA failure, so it cannot move the score.</dd>
            </div>
            <div>
              <dt>Where</dt>
              <dd class="figure">{{ fmtInt(issue.pages) }}</dd>
              <dd class="small muted">{{ issue.pages === 1 ? "page" : "pages" }}, {{ plural(issue.openOccurrences, "element") }} still to fix</dd>
              <dd v-if="issue.fixedOccurrences" class="small muted">{{ plural(issue.fixedOccurrences, "element") }} fixed so far{{ issue.fixedPages ? `, ${plural(issue.fixedPages, "page")} cleared` : "" }}</dd>
              <dd><IssueWhere :issue-id="id" :pages="issue.pages" :where="data.where" :scans="scans" /></dd>
            </div>
            <div>
              <dt>Found by</dt>
              <dd style="font-weight: 600">{{ foundByWord(issue.foundBy) }}</dd>

            </div>
            <div>
              <dt>Seen</dt>
              <dd class="small">First <AppTime :at="issue.firstSeen" format="date" /><br />Last <AppTime :at="issue.lastSeen" format="date" /></dd>
            </div>
          </dl>
        </section>
        <section class="panel" aria-label="The rule and the engines">
            <h3>The WCAG 2.1 rule it breaks</h3>
            <p v-if="issue.criteriaInfo.length === 0" class="small muted">None in WCAG 2.1 A or AA: it is reported and does not count toward the score.</p>
            <ul v-else style="list-style: none; padding: 0">
              <li v-for="c in issue.criteriaInfo" :key="c.id" style="font-weight: 700"><a :href="c.understanding" rel="noreferrer">Success criterion <span class="num">{{ c.id }}</span> {{ c.title }}</a> <span class="muted" style="font-weight: 400">· Level {{ c.level }}</span></li>
            </ul>
            <p v-if="issue.criteriaInfo.length" class="small muted">The link is the W3C’s own explanation of the criterion.</p>
            <h3 style="margin-top: 1.25rem">What each engine says</h3>
            <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
              <table class="t" data-uncounted="figures">
                <caption class="sr-only">Each engine’s rule for this finding, and whether it reported it on this site</caption>
                <thead><tr><th scope="col">Engine</th><th scope="col">Its rule</th><th scope="col">Reported it here</th></tr></thead>
                <tbody>
                  <tr v-for="e in engineRows" :key="e.name">
                    <th scope="row">{{ e.name }} <span class="muted" style="font-weight: 400">· {{ e.by }}</span></th>
                    <td><template v-if="e.rules.length"><template v-for="(rule, n) in e.rules" :key="rule.id">{{ n ? ", " : "" }}<a :href="rule.url" rel="noreferrer" class="mono">{{ e.upper ? rule.id.toUpperCase() : rule.id }}</a></template></template><span v-else class="muted">No rule for this</span></td>
                    <td>{{ !e.rules.length ? "—" : e.reported ? "Yes" : "No: it did not report this here" }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-if="issue.act.length" class="small muted" style="margin-top: 0.5rem">W3C ACT rule: <template v-for="(a, n) in issue.act" :key="a">{{ n ? ", " : "" }}<a :href="`https://www.w3.org/WAI/standards-guidelines/act/rules/${a}/`" rel="noreferrer" class="mono">{{ a }}</a></template>, the W3C’s shared definition both engines’ rules are checked against.</p>
          </section>
      </div>
    </div>

    <section v-if="data.isAdmin && issue.state !== 'fixed' && issue.state !== 'not-reported' && issue.state !== 'page-gone'" class="section panel noprint" aria-labelledby="decide-h">
      <h2 id="decide-h">Your decision</h2>
      <template v-if="issue.state === 'open'">
        <p class="muted">Fixing the page is the only thing that marks an issue fixed. If the engines are wrong about it, or it is known and waiting, say so here; every decision is recorded with your name.</p>
        <fieldset class="form">
          <legend class="sr-only">Decision</legend>
          <label class="check"><input v-model="decision" type="radio" value="acknowledged" /> <span><strong>Acknowledge it.</strong> It is real and known. Nothing about the score changes.</span></label>
          <label class="check"><input v-model="decision" type="radio" value="false-positive" /> <span><strong>Mark it a false positive.</strong> The engines are wrong. It leaves the score, and is counted beside it as a reviewer's decision.</span></label>
          <div v-if="decision" class="field">
            <label for="reason">Reason</label>
            <textarea id="reason" v-model="reason" class="inp" maxlength="1000" required aria-describedby="reason-hint" />
            <p id="reason-hint" class="hint">One sentence someone reading the audit log later will understand.</p>
          </div>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <div v-if="decision"><UButton :disabled="busy" @click="mark(decision)">Record the decision</UButton></div>
        </fieldset>
      </template>
      <template v-else>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <UButton color="neutral" variant="outline" :disabled="busy" @click="mark('open')">Withdraw the decision and reopen</UButton>
      </template>
    </section>

    <NeedsLevel v-if="!data.isAdmin" class="noprint" can="Acknowledging an issue or marking it a false positive" level="Admin" />

    <NotesPanel :site-id="data.site.id" :about="`issue:${id}`" :what="issue.title" />

    <section v-if="data.example" class="section panel" aria-labelledby="see-h">
      <h2 id="see-h">What it looks like</h2>
      <p class="muted" style="max-width: 60rem">
        Number {{ data.example.mark.n }}, outlined, on <PageLink :id="data.example.pageId" :url="data.example.url" /> as it was scanned <AppTime :at="data.example.at" />. Form fields, email addresses and phone numbers are blocked out in grey.
      </p>
      <ShotView :page-id="data.example.pageId" :width="data.example.width" :height="data.example.height" :version="data.example.at" :focus="data.example.mark" :alt="`Part of the page, with the element that has this issue outlined and numbered ${data.example.mark.n}. Its markup is in the table that follows.`" />
    </section>

    <section class="section panel" aria-labelledby="occ-h">
      <h2 id="occ-h">Where it occurs</h2>
      <Pager above :total="issue.occurrencesTotal" :page-size="data.pageSize" what="elements" />
      <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
        <table class="t">
          <caption class="sr-only">Each element with this issue</caption>
          <thead>
            <tr><th scope="col" class="count">No.</th><th scope="col">Page</th><th scope="col">Element</th><th scope="col">Engines</th><th scope="col">State</th><th scope="col">First seen</th></tr>
          </thead>
          <tbody>
            <tr v-for="(o, nth) in issue.occurrenceRows" :key="o.id">
              <td class="count num">{{ fmtInt(start + nth + 1) }}</td>
              <th scope="row" class="url"><PageCell :id="o.pageId" :url="o.url" :can-scan="mayRescan && firstOfPage.has(o.id)" :scanning="scanning" :scans="scans" @asked="asked" /></th>
              <td class="wide">
                <span class="mono" style="overflow-wrap: anywhere">{{ whereOf(o.nodePath, o.notes) }}</span>
                <div v-if="!o.nodePath && o.notes.some((n) => n.frame)" class="small muted">This content is loaded from another address, so its markup cannot be shown or matched to an element here. It counts, because visitors to the page meet it. Ask whoever provides it to fix it, or replace it.</div>
                <pre v-if="o.snippet" class="snippet">{{ o.snippet }}</pre>
                <SeeIt v-if="o.nodePath && o.state === 'open'" :page-id="o.pageId" :place="data.seen[o.id]?.place ?? null" :shot="data.seen[o.id]?.shot ?? null" marked :about="`${o.nodePath}, on ${o.url}`" />
              </td>
              <td><EngineWhy :agreement="o.agreement" :check="data.issue.check" :notes="o.notes" :about="`${agreementWord(o.agreement)}, on ${o.url}`" /></td>
              <td><StateWord :value="o.state" /><div v-if="o.fixedAt" class="small muted"><AppTime :at="o.fixedAt" /></div></td>
              <td><AppTime :at="o.firstSeen" format="date" /></td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pager :total="issue.occurrencesTotal" :page-size="data.pageSize" what="elements" />
    </section>
  </div>
</template>
