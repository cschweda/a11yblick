<script setup lang="ts">
import type { LedgerCheck, LedgerComparison, SiteEvidence } from "@a11yblick/db";

// Answers for auditors: the questions an auditor, a manager or counsel asks,
// each answered from the database as it is asked. Nothing here is typed.
interface Evidence {
  at: string;
  sites: { id: number; name: string; address: string }[];
  ledger: { entries: number; since: string | null; head: { seq: number; hash: string; at: string } | null; years: number; checkpoints: number };
  questions: { id: string; question: string }[];
  site: SiteEvidence | null;
}
interface Entry { seq: number; at: string; kind: string; siteId: number; scanId: number | null; url: string | null; hash: string; prevHash: string; entry: { unreadable?: string; site?: { name: string }; status?: string; state?: string; result?: { passed: number; failed: number; needsReview: number } | null; score?: { score: number | null; passed: number; failed: number } | null } }

const route = useRoute();
const router = useRouter();
const siteId = computed(() => (typeof route.query.site === "string" && route.query.site ? Number(route.query.site) : null));
const { data } = await usePageData<Evidence>("/api/admin/evidence", () => (siteId.value ? { site: siteId.value } : {}));
const e = computed(() => data.value);
const chosen = ref(siteId.value ? String(siteId.value) : "");
watch(chosen, (id) => router.replace({ query: id ? { site: id } : {} }));

// The ledger, searched.
const filter = reactive({ kind: "", url: "", from: "", to: "" });
const query = computed(() => ({ ...(siteId.value ? { site: siteId.value } : {}), ...(filter.kind ? { kind: filter.kind } : {}), ...(filter.url.trim() ? { url: filter.url.trim() } : {}), ...(filter.from ? { from: filter.from } : {}), ...(filter.to ? { to: filter.to } : {}) }));
const { data: ledger, refresh: search } = await usePageData<{ total: number; rows: Entry[] }>("/api/admin/ledger", () => ({ ...query.value, limit: 25 }));
const csv = computed(() => `/api/admin/ledger/export?${new URLSearchParams(Object.entries(query.value).map(([k, v]) => [k, String(v)])).toString()}`);
const shown = ref<number | null>(null);

// The ledger, verified.
const check = ref<(LedgerCheck & { at: string; compared: LedgerComparison }) | null>(null);
const checking = ref(false);
const checkError = ref("");
async function verify() {
  checking.value = true;
  checkError.value = "";
  try {
    check.value = await api<LedgerCheck & { at: string; compared: LedgerComparison }>("/api/admin/ledger/verify", { method: "POST", body: {} });
  } catch (err) {
    checkError.value = (err as Error).message;
  } finally {
    checking.value = false;
  }
}
const short = (hash: string) => `${hash.slice(0, 12)}…`;
const kindWord = (kind: string) => ({ page: "Page result", scan: "Scan ended", review: "Reviewer’s decision" })[kind] ?? kind;
</script>

<template>
  <div>
    <AdminNav title="Answers for auditors" />

    <section class="section panel grid12" aria-labelledby="ev-what">
      <div class="col-4"><h2 id="ev-what">What this is</h2></div>
      <div class="col-8">
        <p class="lede">The questions an auditor, a manager or counsel asks, answered from the database while you look.</p>
        <p>Every figure on this screen is read when the screen is opened; none is typed. What you download here is what the scans wrote, entry for entry, each with the hash that ties it to the one before it.</p>
      </div>
    </section>

    <section class="section panel" aria-labelledby="ev-site">
      <div class="grid12">
        <div class="col-4"><h2 id="ev-site">About a site</h2></div>
        <div class="col-8">
          <label for="ev-pick">“When did you last scan this?” “Show me every scan.”</label>
          <select id="ev-pick" v-model="chosen" class="sel" style="display: block; margin-top: 0.4rem; min-width: min(100%, 22rem)">
            <option value="">Choose a site</option>
            <option v-for="s in e.sites" :key="s.id" :value="String(s.id)">{{ s.name }} ({{ s.address }})</option>
          </select>
        </div>
      </div>
      <div v-if="e.site" style="margin-top: 2rem">
        <dl class="facts">
          <div><dt>Last scanned</dt><dd style="font-weight: 700"><AppTime :at="e.site.lastScanAt" /></dd></div>
          <div><dt>First scanned</dt><dd style="font-weight: 700"><AppTime :at="e.site.firstScanAt" /></dd></div>
          <div><dt>Completed scans</dt><dd class="figure"><NuxtLink :to="`${sitePath(e.site.site.id)}/scans`">{{ fmtInt(e.site.scansCompleted) }}</NuxtLink></dd></div>
          <div><dt>Score now</dt><dd class="figure" :data-band="scoreBand(e.site.score.score)"><NuxtLink :to="`${sitePath(e.site.site.id)}/record`">{{ fmtScore(e.site.score.score) }}</NuxtLink></dd><dd class="small muted"><NuxtLink :to="`${sitePath(e.site.site.id)}/criteria`">{{ fmtInt(e.site.score.passed) }} passed, {{ fmtInt(e.site.score.failed) }} failed, {{ fmtInt(e.site.score.waiting) }} waiting for a person</NuxtLink>, on <NuxtLink :to="`${sitePath(e.site.site.id)}/pages`">{{ plural(e.site.score.pagesIncluded, "page") }}</NuxtLink></dd></div>
          <div><dt><span class="eng" data-engine="alfa">Alfa alone</span></dt><dd class="figure"><NuxtLink :to="{ path: `${sitePath(e.site.site.id)}/engines`, query: { engine: 'alfa', outcome: 'failed' } }">{{ fmtScore(e.site.engines.alfa.score) }}</NuxtLink></dd></div>
          <div><dt><span class="eng" data-engine="axe">axe-core alone</span></dt><dd class="figure"><NuxtLink :to="{ path: `${sitePath(e.site.site.id)}/engines`, query: { engine: 'axe', outcome: 'failed' } }">{{ fmtScore(e.site.engines.axe.score) }}</NuxtLink></dd></div>
          <div><dt>Ledger entries</dt><dd class="figure"><a href="#ev-ledger">{{ fmtInt(e.site.ledger.entries) }}</a></dd><dd class="small muted">{{ fmtInt(e.site.ledger.pages) }} page results<template v-if="e.site.ledger.first">, since <AppTime :at="e.site.ledger.first" format="date" /></template></dd></div>
        </dl>
        <p style="margin-top: 1.25rem"><NuxtLink :to="`${sitePath(e.site.site.id)}/evidence`">Print-friendly version</NuxtLink> · <NuxtLink :to="`${sitePath(e.site.site.id)}/record`">The site’s record, to print</NuxtLink></p>
        <p class="actions"><DownloadButton :to="`/api/sites/${e.site.site.id}/export/report.csv`" label="Every open finding" /> <DownloadButton :to="`/api/admin/ledger/export?site=${e.site.site.id}`" label="Every ledger entry for this site" /></p>

        <h3 style="margin-top: 2.5rem">Questions about this site</h3>
        <p class="small muted">Open one for its answer, read from the database at that moment. Each downloads whole, for a spreadsheet; times in the file are UTC.</p>
        <AuditQuestions :key="e.site.site.id" :site-id="e.site.site.id" :questions="e.questions" />

        <h3 style="margin-top: 2.5rem">Every score that was settled, newest first</h3>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Score history table">
          <table class="t">
            <caption class="sr-only">The score each time it was settled for {{ e.site.site.name }}</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">When</th><th scope="col">Why</th><th scope="col" class="r">Score</th><th scope="col" class="r">Pages</th><th scope="col">Note</th></tr></thead>
            <tbody>
              <tr v-for="(h, i) in e.site.history" :key="i">
                <td class="count num">{{ fmtInt(i + 1) }}</td>
                <th scope="row"><AppTime :at="h.at" /></th>
                <td><NuxtLink v-if="h.cause === 'scan' && h.scanId" :to="`/scans/${h.scanId}`">Scan {{ h.scanId }}</NuxtLink><template v-else-if="h.byRule">A change in how the score is worked out</template><NuxtLink v-else-if="h.cause !== 'scan'" :to="{ path: '/admin/audit', query: { action: 'issue' } }">A reviewer’s decision</NuxtLink><template v-else>Scan</template></td>
                <td class="r figure">{{ fmtScore(h.score) }}</td>
                <td class="r">{{ fmtInt(h.pagesIncluded) }}</td>
                <td class="small">{{ h.versionChange ?? h.note ?? "" }}</td>
              </tr>
              <tr v-if="e.site.history.length === 0"><td colspan="6">No score has been settled yet.</td></tr>
            </tbody>
          </table>
        </div>

        <h3 style="margin-top: 2.5rem">Every scan, newest first</h3>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Scans table">
          <table class="t">
            <caption class="sr-only">Every scan of {{ e.site.site.name }}</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Scan</th><th scope="col">Started</th><th scope="col">Finished</th><th scope="col">Kind</th><th scope="col">Result</th><th scope="col" class="r">Pages read</th><th scope="col" class="r">Score after</th><th scope="col">Engines</th></tr></thead>
            <tbody>
              <tr v-for="(s, nth) in e.site.scans" :key="s.id">
                <td class="count num">{{ fmtInt(nth + 1) }}</td>
                <th scope="row"><NuxtLink :to="`/scans/${s.id}`">{{ s.id }}</NuxtLink></th>
                <td><AppTime :at="s.startedAt" /></td>
                <td><AppTime :at="s.finishedAt" /></td>
                <td>{{ scanTypeWord(s.type) }}, {{ s.trigger }}</td>
                <td>{{ scanStateWord(s.state) }}</td>
                <td class="r"><NuxtLink :to="`/scans/${s.id}`" :aria-label="`${fmtInt(s.pagesRead)} pages read in scan ${s.id}`">{{ fmtInt(s.pagesRead) }}</NuxtLink></td>
                <td class="r">{{ fmtScore(s.score) }}</td>
                <td class="small">{{ s.engines }}</td>
              </tr>
              <tr v-if="e.site.scans.length === 0"><td colspan="9">No scan yet.</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="section panel" aria-labelledby="ev-ledger">
      <div class="grid12">
        <div class="col-4">
          <h2 id="ev-ledger">The scan ledger</h2>
          <p class="small muted">“Show me the actual result for this page.” “How do I know it was not changed afterwards?”</p>
        </div>
        <div class="col-8">
          <p>Every page of every scan writes one entry here when it is scanned, and every scan writes one when it ends. An entry is never changed, and is kept for {{ e.ledger.years }} years even if its site is deleted. Each carries a hash of its own content and of the entry before it, so changing, removing or inserting one breaks every hash after it.</p>
          <dl class="facts" style="margin-top: 1.25rem">
            <div><dt>Entries</dt><dd class="figure">{{ fmtInt(e.ledger.entries) }}</dd><dd v-if="e.ledger.since" class="small muted">since <AppTime :at="e.ledger.since" format="date" /></dd></div>
            <div><dt>Checkpoints kept apart</dt><dd class="figure">{{ fmtInt(e.ledger.checkpoints) }}</dd><dd class="small muted">in the accounts database, which the scanner cannot open</dd></div>
          </dl>
          <p v-if="e.ledger.head" class="small" style="margin-top: 1rem">Newest entry: {{ fmtInt(e.ledger.head.seq) }}, written <AppTime :at="e.ledger.head.at" />.<br />Its hash: <span class="mono" style="overflow-wrap: anywhere">{{ e.ledger.head.hash }}</span><br /><span class="muted">Write this hash down, or keep a printed record that shows it: it pins every entry before it.</span></p>
          <div style="margin-top: 1.25rem"><UButton type="button" :loading="checking" @click="verify">Check every entry now</UButton></div>
          <div role="status" aria-live="polite" style="margin-top: 1rem">
            <p v-if="check && check.ok" class="notice"><strong>The ledger is intact.</strong> All {{ fmtInt(check.entries) }} entries follow from one another, and {{ plural(check.checkpoints, "checkpoint") }} kept apart from it agree. Checked <AppTime :at="check.at" />; this check is in the audit log.</p>
            <p v-else-if="check" class="error"><strong>The ledger does not verify.</strong> <template v-if="check.brokenAt">Entry {{ check.brokenAt.seq }}: {{ check.brokenAt.why }}. </template><template v-if="check.checkpointMismatch">Entry {{ check.checkpointMismatch.seq }}: {{ check.checkpointMismatch.why }}. </template>Restore from a backup taken before this, and find out how it happened.</p>
            <template v-if="check">
              <p v-if="check.compared.ok" class="notice"><strong>The scores rest on what the scans recorded.</strong> {{ fmtInt(check.compared.same) }} of {{ fmtInt(check.compared.pages) }} stored page results were compared with their entry and agree.<template v-if="check.compared.before"> {{ fmtInt(check.compared.before) }} are from before the ledger began.</template></p>
              <div v-else class="error"><p><strong>{{ plural(check.compared.differing, "stored page result") }} {{ check.compared.differing === 1 ? "is" : "are" }} not what the scan recorded.</strong> The scores cannot be relied on until this is explained. The first of them:</p><ul><li v-for="d in check.compared.differ" :key="d.url">{{ d.url }} (scan {{ d.scanId }}): {{ d.why }}{{ d.criteria.length ? `, ${d.criteria.join(", ")}` : "" }}</li></ul></div>
            </template>
          </div>
          <p v-if="checkError" class="error" role="alert">{{ checkError }}</p>
        </div>
      </div>

      <form class="filters" style="margin-top: 2rem; display: flex; flex-wrap: wrap; gap: 1rem; align-items: end" @submit.prevent="search()">
        <div><label for="lk">Kind</label><select id="lk" v-model="filter.kind" class="sel" style="display: block"><option value="">All</option><option value="page">Page results</option><option value="scan">Scans ended</option><option value="review">Reviewers’ decisions</option></select></div>
        <div style="flex: 1 1 16rem"><label for="lu">Page address, exactly</label><input id="lu" v-model="filter.url" class="inp full" type="text" inputmode="url" autocomplete="off" /></div>
        <div><label for="lf">From</label><input id="lf" v-model="filter.from" class="inp" type="date" style="display: block" /></div>
        <div><label for="lt">To</label><input id="lt" v-model="filter.to" class="inp" type="date" style="display: block" /></div>
        <UButton type="submit">Search</UButton>
        <DownloadButton :to="csv" label="Download these entries" />
      </form>
      <p class="small muted" style="margin-top: 0.75rem" role="status">{{ plural(ledger.total, "entry", "entries") }}<template v-if="e.site"> for {{ e.site.site.name }}</template><template v-if="ledger.total > ledger.rows.length">; the newest {{ ledger.rows.length }} are shown, and the download has them all</template>.</p>
      <div class="tablewrap" tabindex="0" role="group" aria-label="Ledger entries table">
        <table class="t" data-uncounted="numbered">
          <caption class="sr-only">Ledger entries, newest first</caption>
          <thead><tr><th scope="col">Entry</th><th scope="col">Written</th><th scope="col">Kind</th><th scope="col">Site</th><th scope="col">Page or scan</th><th scope="col">Outcome</th><th scope="col" class="r">Passed</th><th scope="col" class="r">Failed</th><th scope="col">Hash</th><th scope="col"><span class="sr-only">The entry itself</span></th></tr></thead>
          <tbody>
            <template v-for="row in ledger.rows" :key="row.seq">
              <tr>
                <th scope="row">{{ row.seq }}</th>
                <td><AppTime :at="row.at" /></td>
                <td>{{ kindWord(row.kind) }}</td>
                <td>{{ row.entry.site?.name }}</td>
                <td class="wide" style="overflow-wrap: anywhere"><span v-if="row.url" class="mono"><OpenPage :url="row.url" whole /></span><span v-else-if="row.scanId">Scan {{ row.scanId }}</span></td>
                <td>{{ row.entry.unreadable !== undefined ? "Unreadable entry" : row.entry.status ?? row.entry.state ?? "" }}<template v-if="row.entry.score && row.entry.score.score !== null"> · score {{ fmtScore(row.entry.score.score) }}</template></td>
                <td class="r">{{ fmtInt(row.entry.result?.passed ?? row.entry.score?.passed) }}</td>
                <td class="r">{{ fmtInt(row.entry.result?.failed ?? row.entry.score?.failed) }}</td>
                <td class="mono small" :title="row.hash">{{ short(row.hash) }}</td>
                <td><button type="button" class="linkbutton" :aria-expanded="shown === row.seq" @click="shown = shown === row.seq ? null : row.seq">{{ shown === row.seq ? "Hide" : "Show" }}<span class="sr-only"> entry {{ row.seq }}</span></button></td>
              </tr>
              <tr v-if="shown === row.seq">
                <td colspan="10" style="background: var(--bg-2)">
                  <p class="small">Hash: <span class="mono" style="overflow-wrap: anywhere">{{ row.hash }}</span><br />Hash of the entry before: <span class="mono" style="overflow-wrap: anywhere">{{ row.prevHash }}</span></p>
                  <pre class="snippet" tabindex="0">{{ JSON.stringify(row.entry, null, 2) }}</pre>
                </td>
              </tr>
            </template>
            <tr v-if="ledger.rows.length === 0"><td colspan="10">No entry matches. The ledger began when this version was installed; scans before that are on each site’s Scans screen.</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="section panel" aria-labelledby="ev-qa">
      <div class="grid12"><div class="col-4"><h2 id="ev-qa">Standing answers</h2></div><div class="col-8"><p class="muted">Short answers to the questions that come up every time, with where to check each one.</p></div></div>
      <div class="qa">
        <details>
          <summary>How can I trust this result, when you built the tool?</summary>
          <p>The tool does not decide what an accessibility failure is. Two engines written by other organizations do: Alfa, by Siteimprove, and axe-core, by Deque. Both are open source and are run unmodified; the versions are stamped on every scan. There is one exception, and it can only lower a score: an image whose description is just its file name is failed by a11yblick’s own check, because the W3C lists that as a failure (technique F30) and neither engine reports it. What else a11yblick adds is the crawling, the bookkeeping and the arithmetic, and all of that is open source too and tested on every release against pages whose right answer is known in advance, including the W3C’s own test cases. Each page’s result is written to a ledger that cannot be changed without it showing. <NuxtLink to="/trust">Can I trust this?</NuxtLink> · <NuxtLink to="/technical">Technical details</NuxtLink></p>
        </details>
        <details>
          <summary>Why did you not use Siteimprove?</summary>
          <p>Siteimprove’s engine is used: Alfa is the accessibility engine Siteimprove built and publishes, and in Siteimprove’s own words “It powers the Siteimprove Accessibility product” (<a href="https://alfa.siteimprove.com/code-checker/faq" rel="noopener noreferrer">alfa.siteimprove.com/code-checker/faq</a>). The same engine reads the same pages here. A second, independent engine, axe-core, checks them as well, and a failure found by either counts. What is left out is what the law does not ask for: the commercial product also reports its own scores and extra categories; this reports conformance testing against WCAG 2.1 level A and AA, which is the legal standard, and nothing else.</p>
          <p class="small muted">Be exact when you say this: it is the same engine, in the version stamped on each scan. Siteimprove’s hosted product may run a different version of Alfa, or add checks of its own, so two reports on the same day can differ in detail.</p>
        </details>
        <details>
          <summary>What is Alfa? What is axe-core?</summary>
          <p><strong>Alfa</strong> is Siteimprove’s open-source accessibility engine (MIT licence). Its rules, named SIA-R1, SIA-R2 and so on, follow the W3C’s format for accessibility test rules. <strong>axe-core</strong> is Deque’s open-source engine (MPL 2.0), the most widely used there is: it is what runs in the accessibility audit of Google’s Lighthouse and Chrome’s developer tools. <a href="https://github.com/Siteimprove/alfa" rel="noopener noreferrer">Alfa’s source</a> · <a href="https://github.com/dequelabs/axe-core" rel="noopener noreferrer">axe-core’s source</a></p>
        </details>
        <details>
          <summary>Does a score of 100 mean the site is accessible?</summary>
          <p>No, and nothing here says so. It means no automated failure of a WCAG 2.1 A or AA success criterion was found on the pages that were scanned. A machine can test only part of the standard; keyboard use, captions, reading order and whether alternative text is meaningful need a person. The score is evidence of regular testing and of what it found, not a statement of conformance.</p>
        </details>
        <details>
          <summary>What happens when a page cannot be read?</summary>
          <p>It is recorded with the reason (failed to load, blocked, would not settle) and is not scored. Problems already known on that page stay open: an issue is marked fixed only when a later completed scan reads the page and no longer finds it. The ledger entry for that page says the same.</p>
        </details>
        <details>
          <summary>Can someone change a result afterwards?</summary>
          <p>Not without it showing. The database itself refuses to change a ledger entry or to delete one before its {{ e.ledger.years }} years are up. Beyond that, each entry’s hash covers the entry before it, and the newest hash is copied, as scans finish, into a second database the scanner cannot open. “Check every entry now”, above, recomputes all of it. Someone who controls the whole server could rewrite both; a hash written down elsewhere, such as on a printed record, would expose that.</p>
        </details>
        <details>
          <summary>How secure is the tool itself?</summary>
          <p>It is attacked and repaired each week in which its code changes, and every finding is published with what was done about it. <NuxtLink to="/security">Security audits</NuxtLink></p>
        </details>
      </div>
    </section>
  </div>
</template>
