<script setup lang="ts">
import { crawl, egressAllowedPorts, rebuild } from "../../../../a11yblick.config.ts";
const limits = { scans: crawl.scansAtOnce, builds: rebuild.atOnce, each: crawl.waitingPerPerson, turn: crawl.turnHours };
// Technical details: what the score is, how the software is built and how it
// is tested. Nothing here is this instance's data, so the page can be public
// (design §10.5). The numbers are from rule-map/proof.json, written by the gates.
// Each release gate opens onto the script or test that runs it, in the public source.
const source = useSource();
useHead({ title: "Technical details · a11yblick" });
interface W3cException { rule: string; act: string; title: string; engineSays: string; w3cSays: string; example: string; link: string }
interface EngineProof { rules: number; cases: number; correct: number; couldNotTell: number; missed: number; falsePositives: number }
interface Proof {
  countedOn: string;
  engines: { alfa: string; axe: string };
  tests: { total: number; passed: number };
  act: { cases: number; run: number; alfa: EngineProof; axe: EngineProof; lowTrustRules: number };
  traps: { total: number; held: number };
  recorded: { pages: number; runsEach: number; identical: number };
  selfScan: { screens: number; failures: number; toReview: number };
}
const { data } = await usePageData<{ version: string; proof: Proof | null; exceptions: W3cException[] }>("/api/public/trust");
const p = computed(() => data.value.proof);
const me = useMe();
</script>

<template>
  <div>
    <div style="padding: 2.25rem 0 1.5rem">
      <p class="label">a11yblick · version {{ data.version }}</p>
      <h1>Technical details</h1>
    </div>

    <section class="section grid12" aria-labelledby="t-score">
      <div class="col-4"><h2 id="t-score">The score</h2></div>
      <div class="col-8">
        <p class="lede">One score for a site: the Automated WCAG 2.1 AA score.</p>
        <p>Each scanned page is tested against each WCAG 2.1 level A and AA success criterion that a machine can test. Each such check is counted as passed, as failed, or as waiting for a person. A check waits when a question about it has not been judged a pass by a person and no result makes it fail. The score is the checks passed, divided by the checks passed, failed and waiting for a person, out of 100, pooled over every scanned page. A check that waits is not a failure. It counts as not yet passed, so the score is the share of the checks that is confirmed as passed.</p>
        <p>A score of 100 is shown only when every page in scope has been read, no page opened with a dialog box that left the rest of it partly untested, no counted test failed, no reported Level A or AA question remains unresolved, and no third-party content that the site links to or shows still needs a person. Otherwise the score is 99.9 at most, however small the share that is left.</p>
        <p>The color of a score indicates only its range. It does not indicate conformance.</p>
        <ScoreKey style="margin-bottom: 1rem" />
        <p>Only failures of WCAG 2.1 A and AA criteria can move it. Best practices, AAA criteria and criteria new in WCAG 2.2 are recorded and left out of the number, and shown only for a site whose settings ask for them.</p>
        <p>The score is not a determination that a site conforms to WCAG. Automated tests can evaluate only part of the standard. They cannot determine, for example, whether alternative text is meaningful, whether a page can be operated by keyboard, or whether captions are accurate.</p>
      </div>
    </section>

    <section id="formulas" class="section grid12" aria-labelledby="t-formulas">
      <div class="col-4"><h2 id="t-formulas">The formulas</h2><p class="small muted">Every version of the rule that calculates the score.</p></div>
      <div class="col-8">
        <template v-for="w in FORMULA_WHY" :key="w.title">
          <h3 style="margin-top: 1.25rem">{{ w.title }}</h3>
          <p>{{ w.text }}</p>
        </template>
        <h3 style="margin-top: 1.75rem">Each formula, and the reason for it</h3>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t" data-uncounted="numbered">
            <caption class="sr-only">Every version of the formula, since when it was used, its rule and its reason</caption>
            <thead><tr><th scope="col">Formula</th><th scope="col">Since</th><th scope="col">Rule</th><th scope="col">Reason</th></tr></thead>
            <tbody>
              <tr v-for="f in FORMULAS" :id="`formula-${f.id}`" :key="f.id"><th scope="row" style="white-space: nowrap">Formula {{ f.id }}<div v-if="f.id === CURRENT_FORMULA.id" class="small">In use</div></th><td>{{ formulaDay(f.since) }}<div class="small muted">{{ f.release }}</div></td><td>{{ f.rule }}</td><td>{{ f.why }}</td></tr>
            </tbody>
          </table>
        </div>
        <h3 style="margin-top: 1.75rem">The same results under each formula</h3>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t" data-uncounted="numbered">
            <caption class="sr-only">Three examples, and the score each formula gives them</caption>
            <thead><tr><th scope="col">Formula</th><th v-for="e in FORMULA_EXAMPLES" :key="e.name" scope="col" class="r" style="text-transform: none; letter-spacing: normal">{{ e.name }}</th></tr></thead>
            <tbody><tr v-for="f in FORMULAS" :key="f.id"><th scope="row" style="white-space: nowrap">Formula {{ f.id }}</th><td v-for="e in FORMULA_EXAMPLES" :key="e.name" class="r">{{ f.score(e.tally).toFixed(1) }}</td></tr></tbody>
          </table>
        </div>
        <p class="small muted" style="margin-top: 0.75rem">{{ FORMULA_EXAMPLE_NOTE }}</p>
      </div>
    </section>

    <HumanReview brief />

    <section class="section grid12" aria-labelledby="t-engines">
      <div class="col-4"><h2 id="t-engines">The engines</h2></div>
      <div class="col-8">
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">The rule engines a11yblick runs on every page</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Engine</th><th scope="col">By</th><th scope="col">License</th><th scope="col">Version</th><th scope="col">How it tests</th></tr></thead>
            <tbody>
              <tr><td class="count num">1</td><th scope="row"><a href="https://github.com/Siteimprove/alfa" rel="noopener noreferrer">Alfa</a></th><td>Siteimprove</td><td>MIT</td><td class="mono">{{ p?.engines.alfa ?? "—" }}</td><td>Outside the page, on a copy of the rendered page with its styles and layout. Rules named SIA-R1, SIA-R2 and so on, written to the W3C’s ACT rules format. Siteimprove: “It powers the Siteimprove Accessibility product” (<a href="https://alfa.siteimprove.com/code-checker/faq" rel="noopener noreferrer">source</a>).</td></tr>
              <tr><td class="count num">2</td><th scope="row"><a href="https://github.com/dequelabs/axe-core" rel="noopener noreferrer">axe-core</a></th><td>Deque</td><td>MPL 2.0</td><td class="mono">{{ p?.engines.axe ?? "—" }}</td><td>Inside the live page, in the browser. The engine behind the accessibility audit in Google’s Lighthouse and Chrome’s developer tools.</td></tr>
              <tr><td class="count num">3</td><th scope="row"><a href="https://github.com/IBMa/equal-access" rel="noopener noreferrer">Equal Access Checker</a></th><td>IBM</td><td>Apache 2.0</td><td class="mono">{{ p?.engines.ibm ?? "—" }}</td><td>Inside the live page, after the other two. A cross-check only: it makes no test pass or fail.</td></tr>
            </tbody>
          </table>
        </div>
        <p style="margin-top: 1rem">All three run on every page, unmodified; one of IBM’s rules, which can never fail a page and is very slow on large style sheets, is switched off. The score is made by the first two: their results are matched element by element and combined before anything is counted. <NuxtLink to="/trust#engines">More on why they differ and how they are reconciled</NuxtLink></p>
        <p>A failure either engine finds counts, even when the other passes the element or cannot tell. There are two exceptions. The first is a short list of cases where the W3C’s own rule passes what an engine fails; <a href="#exceptions">every one is listed below</a>. The second is a rule that the W3C’s own ACT test cases have shown to be unreliable. The threshold is one case: a rule that reports a failure on even one case, of an approved ACT rule, whose published answer is “passed” is no longer sufficient alone. What only such rules report goes to Needs review, until a later engine version gets the case right. A rule for which the W3C has no cases is not affected. Where neither engine reports a failure and at least one cannot tell, the result also goes to Needs review. A check with a result in Needs review that no person has judged a pass is counted as not yet passed, unless another result makes it fail. It lowers the score until it is settled, and is not reported as a failure.</p>
        <p>The third engine tests the page again after the results of the first two have been combined. Only its rules for WCAG 2.1 A and AA that report violations are used. Its figure is the checks it passed, as a share of those it passed or failed, and is shown beside the score with how often the two agree. What it alone reports goes to Needs review. If it cannot run on a page, the page is counted as not cross-checked, and its score is 99.9 at most until a later scan completes the check. <NuxtLink to="/trust#third">Why it is kept separate</NuxtLink></p>
        <p>A large image containing a lot of text that is not on the page is referred to a person. Its text is read by Tesseract (Apache 2.0), compiled to WebAssembly, on this server: the older engine, which compares letter shapes and has no neural network. The words are compared with the page and discarded; only the number of words is kept.</p>
      </div>
    </section>

    <section id="exceptions" class="section grid12" aria-labelledby="t-exceptions">
      <div class="col-4"><h2 id="t-exceptions">Where the W3C’s rule is applied instead of an engine’s</h2><p class="small muted">The whole list, read from the file the scanner uses.</p></div>
      <div class="col-8">
        <p>Sometimes an engine is stricter than the W3C, which writes the standard and publishes rules for testing it. In the cases below the W3C’s rule decides, unless the other engine fails the element too. The engine itself is not changed, and its own figure still counts the failure.</p>
        <div v-for="e in data.exceptions" :key="e.rule + e.act" style="margin-top: 1.25rem">
          <h3>{{ e.title }}</h3>
          <p>{{ e.engineSays }} {{ e.w3cSays }}</p>
          <p>For example: {{ e.example }}</p>
          <p class="small muted">Engine rule <span class="mono">{{ e.rule }}</span> · <a :href="e.link" rel="noopener noreferrer">W3C rule {{ e.act }}</a></p>
        </div>
      </div>
    </section>

    <section class="section grid12" aria-labelledby="t-how">
      <div class="col-4"><h2 id="t-how">How a page is scanned</h2></div>
      <div class="col-8">
        <ol style="list-style: decimal; padding-left: 1.4rem; max-width: 68ch">
          <li><strong>Found.</strong> Pages come from the site’s sitemap and from following its links, within the limits its owner set. robots.txt is followed unless an administrator sets it aside for a site, with a written reason.</li>
          <li><strong>Loaded in a real browser.</strong> Chromium, at 1280 by 1024, in a fixed time zone and locale, with scripts running. The page is given time to settle; one that never does is recorded as unstable and not scored. A number counting up in a line of text, such as a clock, is not such a change.</li>
          <li><strong>Classified.</strong> A page that failed to load, was blocked, or is a firewall’s challenge page is recorded as such and never scored. Only pages with the status “scanned” count.</li>
          <li><strong>Tested twice.</strong> Alfa and axe-core each run their rules. Every result is tied to the element it concerns.</li>
          <li><strong>Reconciled and mapped.</strong> The two sets of results are merged, and each rule is mapped to its WCAG success criteria by a written rule map. A rule that is not in the map is reported to an administrator and is not scored.</li>
          <li><strong>Recorded.</strong> Each finding becomes an occurrence of an issue. An issue is recorded as fixed only when a later completed scan has read its page and no longer finds it. If the tests themselves changed between the two scans, or if a dialog box had covered or uncovered the page, it is recorded as “no longer reported” instead. Snippets are redacted when captured: no form values, email addresses or phone numbers are stored.</li>
          <li><strong>Scored.</strong> With the engine versions, rule-map version and formula version stamped on the scan, so a change in any of them is visible on the trend.</li>
          <li><strong>Checked again.</strong> IBM’s engine tests the same page. Its answers are kept apart from the results above and change none of them.</li>
        </ol>
      </div>
    </section>

    <section v-if="p" class="section grid12" aria-labelledby="t-tests">
      <div class="col-4"><h2 id="t-tests">How it is tested</h2><p class="small muted">Measured {{ p.countedOn }}, for this version.</p></div>
      <div class="col-8">
        <p>The checks below are run before each release, on a developer’s machine (<span class="mono">pnpm gates</span>) and in the build pipeline. Under the project’s rules, a version that fails a check is not released.</p>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">The release gates and their latest results</caption>
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Check</th><th scope="col">What it tests</th><th scope="col" class="r">Latest result</th></tr></thead>
            <tbody>
              <tr><td class="count num">1</td><th scope="row"><a :href="source('corpus/act/run.ts')" rel="noreferrer">W3C ACT test cases</a></th><td>Each engine’s answer on the W3C’s published test cases is unchanged, and no rule’s trust has moved.</td><td class="r">{{ fmtInt(p.act.run) }} cases run</td></tr>
              <tr><td class="count num">2</td><th scope="row"><a :href="source('corpus/traps/run.ts')" rel="noreferrer">Trap pages</a></th><td>Pages with a known expected result: a firewall challenge, a page that keeps changing, a template defect repeated on many pages, a late-loading app. The scanner must produce each expected result.</td><td class="r">{{ p.traps.held }} of {{ p.traps.total }}</td></tr>
              <tr><td class="count num">3</td><th scope="row"><a :href="source('corpus/ledger.ts')" rel="noreferrer">Score ledger</a></th><td>Pinned results on the corpus. Any change in a score needs a recorded reason.</td><td class="r">0 differ</td></tr>
              <tr><td class="count num">4</td><th scope="row"><a :href="source('corpus/recorded/run.ts')" rel="noreferrer">Determinism</a></th><td>Recorded real pages, replayed {{ p.recorded.runsEach }} times each, give the same result every time.</td><td class="r">{{ p.recorded.identical }} of {{ p.recorded.pages }}</td></tr>
              <tr><td class="count num">5</td><th scope="row"><a :href="source('packages/cli/test/lifecycle.test.ts')" rel="noreferrer">Lifecycle and grouping</a></th><td>An issue is not recorded as fixed when its page could not be read; one defect in a template is one issue.</td><td class="r">pass</td></tr>
              <tr><td class="count num">6</td><th scope="row"><a :href="source('corpus/legal-basis.ts')" rel="noreferrer">Legal basis</a></th><td>Every scored result maps to a WCAG 2.1 A or AA success criterion.</td><td class="r">pass</td></tr>
              <tr><td class="count num">7</td><th scope="row"><a :href="source('corpus/self-scan.ts')" rel="noreferrer">Self-scan</a></th><td>a11yblick’s own {{ p.selfScan.screens }} screens, scanned by itself in both themes.</td><td class="r">{{ p.selfScan.failures }} failures</td></tr>
              <tr><td class="count num">8</td><th scope="row"><a :href="source('apps/web/test/access.test.ts')" rel="noreferrer">Automated tests</a></th><td>Units, the access rules for every kind of visitor, the egress policy, and each security fix.</td><td class="r">{{ fmtInt(p.tests.passed) }} of {{ fmtInt(p.tests.total) }}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>


    <section class="section grid12" aria-labelledby="t-ledger">
      <div class="col-4"><h2 id="t-ledger">The scan ledger</h2></div>
      <div class="col-8">
        <p class="lede">The result of every page of every scan is entered in a ledger when it is produced. The software has no function that changes an entry.</p>
        <ul class="plainlist">
          <li><strong>What is written.</strong> The page’s address and status, what each success criterion came to, what each engine said, which checks failed and on how many elements, and the engine versions. A scan’s end is written too, with the score it settled, and so is a change to a score that results from a reviewer’s decision.</li>
          <li><strong>Chained by hash.</strong> Each entry carries a SHA-256 hash of its whole row and of the entry before it. Change, remove or insert an entry and every hash after it stops matching.</li>
          <li><strong>Refused by the database.</strong> SQLite triggers reject any change to an entry, and any deletion before the retention period is up.</li>
          <li><strong>Checked against a second copy.</strong> As scans finish, the newest hash is copied into the accounts database, which the scanner cannot open. A verification recomputes every hash and compares the chain with those checkpoints.</li>
          <li><strong>Kept for seven years</strong> by default (it is a setting), whatever happens to the site, page or scan it describes.</li>
          <li><strong>Its limit.</strong> The ledger is tamper-evident, not tamper-proof: someone in control of the whole server could rewrite the ledger and the checkpoints together. A hash kept elsewhere, such as the one shown on a printed record, would reveal that.</li>
        </ul>
      </div>
    </section>

    <section class="section grid12" aria-labelledby="t-arch">
      <div class="col-4"><h2 id="t-arch">How it is built</h2></div>
      <div class="col-8">
        <ul class="plainlist">
          <li><strong>Self-hosted.</strong> It runs on the organization’s own server, as containers. Findings are not sent to a11yblick’s developer or to the engines’ publishers.</li>
          <li><strong>The worker is treated as untrusted.</strong> It runs other people’s JavaScript, so it holds no keys, cannot open the accounts database, has a read-only file system and no capabilities, and reaches the internet only through a proxy. For every connection the proxy looks the name up itself, refuses it if any address it gives is not public, and connects to the address it checked, so a second lookup cannot answer differently. Refused are private networks (RFC 1918), loopback, link-local (which includes the cloud metadata address, 169.254.169.254), carrier-grade NAT and reserved ranges, their IPv6 counterparts, and every port but {{ egressAllowedPorts.join(" and ") }}. Only an exact host and port named by whoever runs the server is exempt.</li>
          <li><strong>The web app</strong> holds the accounts: passwords hashed with Argon2id, sessions as hashed tokens, a second step at sign-in (a code from an authenticator app, RFC 6238), required of everyone, roles by site, every change in an audit log. Everything needs a sign-in except what an admin has chosen to make public.</li>
          <li><strong>The queue.</strong> At most {{ limits.scans }} scans run at once, over all sites and of every kind together. Any others wait, and start by themselves. The queue is a table in the database, so a restart or a crash loses none of it. A request leaves the queue only by becoming a scan, by being cancelled, which the audit log records, or with its site when that is deleted. One person may have {{ limits.each }} waiting; a scheduled scan is never refused. A scan that brings the scanner down again and again is ended, one whose pages never finish is paused, and one that has been at work for {{ limits.turn }} hours gives its place to those who wait and goes on after them. Where a site can be rebuilt from here, at most {{ limits.builds }} such rebuilds run at once, and the others wait in the same way. A build that is started elsewhere, such as by an edit in the site’s content system, is outside this limit. A check of one page runs beside the scans, one at a time.</li>
          <li><strong>Data</strong> is SQLite on the server’s disk, with numbered forward-only migrations, backup and restore commands and a retention schedule.</li>
          <li><strong>Stack:</strong> TypeScript on Node 24; Nuxt 4 for the web app; Playwright and Chromium for rendering; Alfa and axe-core for the rules, and IBM’s Equal Access Checker for the cross-check.</li>
          <li><strong>Open source</strong>, MIT license. Not affiliated with Siteimprove, Deque or IBM.</li>
        </ul>
        <p v-if="me"><NuxtLink to="/security">Security audits</NuxtLink></p>
      </div>
    </section>

    <section class="section grid12" aria-labelledby="t-never">
      <div class="col-4"><h2 id="t-never">What the software is designed not to do</h2></div>
      <div class="col-8">
        <ul class="plainlist">
          <li>Record a fix without confirming it.</li>
          <li>Score a page that it recognizes as a firewall’s challenge page.</li>
          <li>Change a score without recording the cause. Engine, rule-map and formula versions are recorded on every scan, and a step caused by them is marked on the trend.</li>
          <li>Present a reviewer’s decision as a test result. Decisions are recorded with the reviewer’s identity and the date, and are counted beside the score. Marking a failure as incorrect also requires a written reason.</li>
          <li>State that a site conforms to WCAG or complies with a law. It reports an automated score. A determination of conformance requires evaluation by a person.</li>
        </ul>
      </div>
    </section>
  </div>
</template>
