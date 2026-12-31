<script setup lang="ts">
import { ACCOUNT, addendumTitle, BRIEF, fixedIn, standing } from "../../../../security/account";
import { TWO_STEP_RULE } from "../../../../security/two-step";
import type { ScoreThen } from "@a11yblick/db";
import type { Account, Addendum, Between } from "../../../../security/account";

// Where each finding was, as the file in the public source.
const source = useSource();
const repository = (useRuntimeConfig().public as unknown as { repository: string }).repository;
const commit = (sha: string) => `${repository}/commit/${encodeURIComponent(sha)}`;
const files = (where: string | undefined) => (where ?? "").split(",").map((part) => part.trim()).filter(Boolean);
// A file, not a folder or a prefix: it has an extension, or is one of the build files that have none.
const isPath = (file: string) => /^[\w@.\-\[\]/]+(\.[a-z]+|\/(Caddyfile|Dockerfile))$/i.test(file);
// The security audits, newest first: the newest open, the others folded.
// Written from security/audits.json, as the README's section is.
useHead({ title: "Security · a11yblick" });
interface Finding { id: string; severity: string; title: string; finding: string; mitigation: string; status: string; where: string }
interface Assessment { purpose: { lead: string; points: { title: string; what: string; where: string }[]; limit: string }; summary: string; strengths: { title: string; what: string; where: string }[]; concerns: { concern: string; answer: string }[]; watch: { title: string; now: string; next: string }[] }
interface Audit { id: string; date: string; number: number; title: string; audited: string; fixed: string | null; fixedAt?: string; scope: string; method: string; result: string; findings: Finding[]; held: string[]; brief: string[]; account: Account; addendum?: Addendum; sites: ScoreThen[]; assessment?: Assessment }
const { data } = await usePageData<{ audits: Audit[]; between: Between<Finding>[] }>("/api/security");
const count = (a: Audit, severity: string) => a.findings.filter((f) => f.severity === severity).length;
const open = (a: Audit) => a.findings.filter((f) => f.status === "Open").length;
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
// "Eighth audit": what a card says it belongs to.
const which = (a: Audit) => a.title.replace(/ red team and blue team audit$/i, " audit");
const latest = computed(() => data.value.audits[0]);
// Checks that waited: kept as a number of its own since formula 6, the same count under formula 5, and not counted before.
const waited = (s: ScoreThen) => s.waiting ?? (Number(s.formula) >= 5 ? s.review : null);
// Every figure is counted from the whole record, what was found between audits included; none is typed.
const apart = computed(() => data.value.between.reduce((n, b) => n + b.findings.length, 0));
const findings = computed(() => [...data.value.audits, ...data.value.between].flatMap((a) => a.findings));
const stillOpen = computed(() => findings.value.filter((f) => f.status === "Open"));
const fixed = computed(() => findings.value.filter((f) => f.status === "Fixed").length);
const reduced = computed(() => findings.value.length - fixed.value - stillOpen.value.length);
const openSerious = computed(() => stillOpen.value.filter((f) => f.severity === "Critical" || f.severity === "High").length);
</script>

<template>
  <div>
    <div style="padding: 2.25rem 0 1.5rem">
      <p class="label">Red team and blue team</p>
      <h1>Security audits</h1>
    </div>
    <section class="section grid12">
      <div class="col-4">
        <h2>How it is audited</h2>
      </div>
      <div class="col-8">
        <p class="lede">Each week in which the code has changed, the project audits the security of a11yblick, and the results are published here.</p>
        <p>In the first part of an audit (the “red team”), the code is examined as an attacker would examine it, and each weakness is recorded. In the second (the “blue team”), each finding is corrected, mitigated or accepted with a reason, and where practicable a test is added that fails on the earlier code. These are the project’s own audits; no outside firm has audited the software. Under the project’s rules, no version is released with a critical or high finding open. Every audit stays on this page, newest first.</p>
        <dl v-if="latest" class="facts" style="margin-top: 1.5rem">
          <div><dt>Audits</dt><dd class="figure">{{ data.audits.length }}</dd></div>
          <div><dt>Latest</dt><dd style="font-weight: 700">{{ day(latest.date) }}</dd></div>
          <div><dt>Findings</dt><dd class="figure">{{ findings.length }}</dd><dd class="small muted">{{ fixed }} fixed<template v-if="reduced">, {{ reduced }} mitigated or accepted</template><template v-if="apart">; {{ apart }} found between audits</template></dd></div>
          <div><dt>Open findings</dt><dd class="figure">{{ stillOpen.length }}</dd><dd class="small muted">{{ openSerious || "none" }} critical or high</dd></div>
        </dl>
      </div>
    </section>

    <section class="section grid12" aria-labelledby="two-step-rule">
      <div class="col-4">
        <h2 id="two-step-rule">{{ TWO_STEP_RULE.title }}</h2>
      </div>
      <div class="col-8">
        <p class="lede">{{ TWO_STEP_RULE.lead }}</p>
        <p v-for="p in TWO_STEP_RULE.points" :key="p">{{ p }}</p>
        <p class="small muted">{{ TWO_STEP_RULE.limit }}</p>
      </div>
    </section>
    <section v-if="data.between.length" class="section" aria-labelledby="between-h">
      <h2 id="between-h">Security fixes between audits</h2>
      <p class="lede">Faults found outside a red team and blue team audit, for example by an automated review of new code, with what was done about each and where it stands.</p>
      <div v-for="b in data.between" :key="b.id" class="audit-body between">
        <h3>{{ day(b.date) }}: {{ b.title }}</h3>
        <p class="stamp small muted">Version {{ b.version }}, commit <a :href="commit(b.fixed)" rel="noreferrer" class="mono">{{ b.fixed }}</a>, <AppTime :at="b.fixedAt" /></p>
        <p><strong>{{ standing(b.findings) }}</strong></p>
        <p v-for="text in b.brief" :key="text">{{ text }}</p>
        <p v-if="b.added">{{ b.added }}</p>
          <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
            <table class="t" data-uncounted="numbered">
              <caption class="sr-only">Findings of {{ day(b.date) }}, outside an audit, and what was done about each</caption>
              <thead><tr><th scope="col">#</th><th scope="col">Severity</th><th scope="col">Finding</th><th scope="col">Mitigation</th><th scope="col">Status</th></tr></thead>
              <tbody>
                <tr v-for="f in b.findings" :key="f.id">
                  <td class="mono">{{ f.id }}</td>
                  <td class="nowrap">{{ f.severity }}</td>
                  <th scope="row" class="wide"><span style="font-weight: 700">{{ f.title }}.</span> <span style="font-weight: 400">{{ f.finding }}</span><div class="small mono" style="font-weight: 400; overflow-wrap: anywhere"><template v-for="(file, n) in files(f.where)" :key="file">{{ n ? ", " : "" }}<a v-if="isPath(file)" :href="source(file, b.fixed)" rel="noreferrer">{{ file }}</a><template v-else>{{ file }}</template></template></div></th>
                  <td class="wide">{{ f.mitigation }}</td>
                  <td class="nowrap finding-status" :data-status="f.status">{{ f.status }}</td>
                </tr>
              </tbody>
            </table>
          </div>
      </div>
    </section>

    <h2 class="audits-h">Red team and blue team audits</h2>
    <details v-for="(a, i) in data.audits" :key="a.id" class="audit" :open="i === 0">
      <summary>
        <span class="audit-date">{{ day(a.date) }}<template v-if="a.fixedAt"> · fixes completed <AppTime :at="a.fixedAt" /></template></span>
        <span class="audit-title">{{ a.title }}</span>
        <span class="small muted">{{ count(a, "Critical") }} critical · {{ count(a, "High") }} high · {{ count(a, "Medium") }} medium · {{ count(a, "Low") }} low · {{ count(a, "Informational") }} informational · {{ open(a) }} open</span>
      </summary>
      <div class="audit-body">
        <section :aria-labelledby="`sum-${a.id}`">
          <h3 :id="`sum-${a.id}`">Summary of the audit of {{ day(a.date) }}</h3>
          <AuditStamp :audit="which(a)" :date="day(a.date)" :at="a.fixedAt" />
          <p><strong>{{ standing(a.findings) }}</strong></p>
          <p v-for="(text, n) in a.brief" :key="n"><strong>{{ BRIEF[n] }}.</strong> {{ text }}</p>
          <template v-if="a.addendum">
            <h4>{{ addendumTitle(a.addendum, a.findings) }}</h4>
            <p v-for="text in a.addendum.brief" :key="text">{{ text }}</p>
          </template>
          <h4>The websites on that date</h4>
          <template v-if="a.sites.length">
            <div class="twocol then">
              <p><strong>This table is a record of that date and does not change.</strong> Today’s scores are on the <NuxtLink to="/">Sites page</NuxtLink>. These are the scores that stood when this audit’s fixes were completed, from the score history of this installation. Only sites that are still monitored here and that you may see are listed. Scores calculated by different <NuxtLink to="/technical#formulas">formulas</NuxtLink> cannot be compared directly.</p>
              <HumanReview brief />
            </div>
            <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
              <table class="t">
                <caption class="sr-only">Scores of the websites at the audit of {{ day(a.date) }}</caption>
                <thead><tr><th scope="col" class="count">No.</th><th scope="col">Site</th><th scope="col" class="num">Automated WCAG 2.1 AA score</th><th scope="col" class="num">Failed checks</th><th scope="col" class="num">Waiting for a person</th><th scope="col" class="num">Pages</th><th scope="col"><FormulaHead /></th><th scope="col">Score of</th></tr></thead>
                <tbody>
                  <tr v-for="(s, n) in a.sites" :key="s.id">
                    <td class="count num">{{ n + 1 }}</td>
                    <th scope="row"><NuxtLink :to="sitePath(s.id)">{{ s.name }}</NuxtLink></th>
                    <td class="num">{{ s.score === null ? "Not scored" : fmtScore(s.score) }}</td>
                    <td class="num">{{ fmtInt(s.failed) }}</td>
                    <td class="num">{{ waited(s) === null ? "Not counted then" : fmtInt(waited(s)!) }}</td>
                    <td class="num">{{ fmtInt(s.pages) }}</td>
                    <td><FormulaLink v-if="s.formula" :formula="s.formula" /><template v-else>Not recorded</template></td>
                    <td><AppTime :at="s.at" /></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
          <p v-else>No site that you may see had a score here by then.</p>
        </section>
        <section :aria-labelledby="`all-${a.id}`" class="audit-findings">
          <h3 :id="`all-${a.id}`">Every finding of the audit of {{ day(a.date) }}</h3>
          <AuditStamp :audit="which(a)" :date="day(a.date)" :at="a.fixedAt" />
          <dl class="plainfacts">
            <div><dt>Audited</dt><dd>commit <a :href="commit(a.audited)" rel="noreferrer" class="mono">{{ a.audited }}</a><template v-if="a.fixed">; fixes in <a :href="commit(a.fixed)" rel="noreferrer" class="mono">{{ a.fixed }}</a><template v-if="a.fixedAt">, committed <AppTime :at="a.fixedAt" /></template></template></dd></div>
          </dl>
          <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
            <table class="t" data-uncounted="numbered">
              <caption class="sr-only">Findings of the audit of {{ day(a.date) }}, and what was done about each</caption>
              <thead><tr><th scope="col">#</th><th scope="col">Severity</th><th scope="col">Finding</th><th scope="col">Mitigation</th><th scope="col">Status</th></tr></thead>
              <tbody>
                <tr v-for="f in a.findings" :key="f.id">
                  <td class="mono">{{ f.id }}</td>
                  <td class="nowrap">{{ f.severity }}</td>
                  <th scope="row" class="wide"><span style="font-weight: 700">{{ f.title }}.</span> <span style="font-weight: 400">{{ f.finding }}</span><div class="small mono" style="font-weight: 400; overflow-wrap: anywhere"><template v-for="(file, n) in files(f.where)" :key="file">{{ n ? ", " : "" }}<a v-if="isPath(file)" :href="source(file, fixedIn(a, f.id))" rel="noreferrer">{{ file }}</a><template v-else>{{ file }}</template></template></div></th>
                  <td class="wide">{{ f.mitigation }}</td>
                  <td class="nowrap finding-status" :data-status="f.status">{{ f.status }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <details class="fullrecord">
          <summary>Full record of this audit: scope, method, assessment and the attacks that did not succeed</summary>
          <div class="twocol">
            <div><h4>Result, as recorded</h4><p>{{ a.result }}</p></div>
            <div><h4>Scope</h4><p>{{ a.scope }}</p></div>
            <div><h4>Method</h4><p>{{ a.method }}</p></div>
          </div>
          <div class="twocol">
            <div v-for="{ part, title } in ACCOUNT" :key="part"><h4>{{ title }}</h4><p>{{ a.account[part] }}</p></div>
            <div v-if="a.account.since"><h4>Since then</h4><p>{{ a.account.since }}</p></div>
          </div>
          <p class="small muted">Written on {{ day(a.account.written) }}{{ a.account.written === a.date ? "" : ", from the record of this audit" }}. “Unusual” is the project’s own judgment; it has made no survey of similar software.</p>
          <template v-if="a.assessment">
            <h4>Assessment by the auditor on the day, for managers and auditors</h4>
            <AuditStamp :audit="which(a)" :date="day(a.date)" :at="a.fixedAt" />
            <div class="flow2 whole"><p>{{ a.assessment.summary }}</p></div>
            <h4>Purpose, evidence and limits of the score</h4>
            <div class="flow2">
              <p>{{ a.assessment.purpose.lead }}</p>
              <p v-for="s in a.assessment.purpose.points" :key="s.title"><strong>{{ s.title }}.</strong> {{ s.what }} <span class="small mono files"><template v-for="(file, n) in files(s.where)" :key="file">{{ n ? ", " : "" }}<a v-if="isPath(file)" :href="source(file, a.fixed ?? undefined)" rel="noreferrer">{{ file }}</a><template v-else>{{ file }}</template></template></span></p>
              <p>{{ a.assessment.purpose.limit }}</p>
            </div>
            <h4>What is especially strong or unusual</h4>
            <div class="flow2">
              <p v-for="s in a.assessment.strengths" :key="s.title"><strong>{{ s.title }}.</strong> {{ s.what }} <span class="small mono files"><template v-for="(file, n) in files(s.where)" :key="file">{{ n ? ", " : "" }}<a v-if="isPath(file)" :href="source(file, a.fixed ?? undefined)" rel="noreferrer">{{ file }}</a><template v-else>{{ file }}</template></template></span></p>
            </div>
            <h4>Questions a careful reader asks</h4>
            <dl class="asked twocol"><div v-for="c in a.assessment.concerns" :key="c.concern"><dt>{{ c.concern }}</dt><dd>{{ c.answer }}</dd></div></dl>
            <h4>Safe today, and worth looking into</h4>
            <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
              <table class="t">
                <caption class="sr-only">What is safe today and should be looked into, from the audit of {{ day(a.date) }}</caption>
                <thead><tr><th scope="col" class="count">No.</th><th scope="col">What</th><th scope="col">How it stands</th><th scope="col">What would make it better</th></tr></thead>
                <tbody><tr v-for="(w, nth) in a.assessment.watch" :key="w.title"><td class="count num">{{ fmtInt(nth + 1) }}</td><th scope="row" class="wide">{{ w.title }}</th><td class="wide">{{ w.now }}</td><td class="wide">{{ w.next }}</td></tr></tbody>
              </table>
            </div>
          </template>
          <h4>Attacks that did not succeed</h4>
          <ul class="plainlist twocol tight"><li v-for="line in a.held" :key="line">{{ line }}</li></ul>
          <template v-if="a.addendum">
            <h4>{{ addendumTitle(a.addendum, a.findings) }}</h4>
            <p>Audited: commit <a :href="commit(a.addendum.audited)" rel="noreferrer" class="mono">{{ a.addendum.audited }}</a>; fixes in <a :href="commit(a.addendum.fixed)" rel="noreferrer" class="mono">{{ a.addendum.fixed }}</a>, committed <AppTime :at="a.addendum.fixedAt" />, version {{ a.addendum.version }}.</p>
            <div class="twocol">
              <div><h5>Scope</h5><p>{{ a.addendum.scope }}</p></div>
              <div><h5>Method</h5><p>{{ a.addendum.method }}</p></div>
            </div>
            <h5>Attacks that did not succeed</h5>
            <ul class="plainlist twocol tight"><li v-for="line in a.addendum.held" :key="line">{{ line }}</li></ul>
          </template>
        </details>
      </div>
    </details>
  </div>
</template>
