<script setup lang="ts">
import { egressAllowedPorts } from "../../../../a11yblick.config.ts";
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
        <p>Each scanned page is tested against each WCAG 2.1 level A and AA success criterion that a machine can test. A page either passes a criterion or fails it. The score is the share of those page-and-criterion checks that passed, out of 100, pooled over every scanned page.</p>
        <p>100 means nothing is left to do: every page was read, no test failed, and nothing about WCAG 2.1 A or AA waits for a person to check. While even one of those remains, the score shows 99.9 at most, however large the site.</p>
        <p>The colour of a score only says how high it is. It is the same rule everywhere, and it is not a mark of conformance.</p>
        <ScoreKey style="margin-bottom: 1rem" />
        <p>Only failures of WCAG 2.1 A and AA criteria can move it. Best practices, AAA criteria and criteria new in WCAG 2.2 are recorded and left out of the number, and shown only for a site whose settings ask for them.</p>
        <p>It is not a statement that a site conforms to WCAG. Automated checks can settle only part of the standard: they cannot judge whether alternative text is meaningful, whether a page works by keyboard, whether captions are accurate.</p>
      </div>
    </section>

    <section class="section grid12" aria-labelledby="t-engines">
      <div class="col-4"><h2 id="t-engines">The engines</h2></div>
      <div class="col-8">
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">The rule engines a11yblick runs on every page</caption>
            <thead><tr><th scope="col">Engine</th><th scope="col">By</th><th scope="col">Licence</th><th scope="col">Version</th><th scope="col">How it tests</th></tr></thead>
            <tbody>
              <tr><th scope="row"><a href="https://github.com/Siteimprove/alfa" rel="noopener noreferrer">Alfa</a></th><td>Siteimprove</td><td>MIT</td><td class="mono">{{ p?.engines.alfa ?? "—" }}</td><td>Outside the page, on a copy of the rendered page with its styles and layout. Rules named SIA-R1, SIA-R2 and so on, written to the W3C’s ACT rules format. Siteimprove: “It powers the Siteimprove Accessibility product” (<a href="https://alfa.siteimprove.com/code-checker/faq" rel="noopener noreferrer">source</a>).</td></tr>
              <tr><th scope="row"><a href="https://github.com/dequelabs/axe-core" rel="noopener noreferrer">axe-core</a></th><td>Deque</td><td>MPL 2.0</td><td class="mono">{{ p?.engines.axe ?? "—" }}</td><td>Inside the live page, in the browser. The engine behind the accessibility audit in Google’s Lighthouse and Chrome’s developer tools.</td></tr>
              <tr><th scope="row"><a href="https://github.com/IBMa/equal-access" rel="noopener noreferrer">Equal Access Checker</a></th><td>IBM</td><td>Apache 2.0</td><td class="mono">{{ p?.engines.ibm ?? "—" }}</td><td>Inside the live page, after the score is settled. A cross-check only: it never scores.</td></tr>
            </tbody>
          </table>
        </div>
        <p style="margin-top: 1rem">All three run on every page, unmodified; one of IBM’s rules, which can never fail a page and is very slow on large style sheets, is switched off. The score is made by the first two: their results are matched element by element and combined before anything is counted. <NuxtLink to="/trust#engines">More on why they differ and how they are reconciled</NuxtLink></p>
        <p>A failure either engine finds counts, even when the other passes the element or cannot tell. There are two exceptions. The first is a short list of cases where the W3C’s own rule passes what an engine fails; <a href="#exceptions">every one is listed below</a>. The second is a rule the W3C’s own ACT test cases have shown to be wrong. The threshold is one: a rule that reports a failure on even one case, of an approved ACT rule, whose published answer is “passed” no longer decides alone. What only such rules report goes to Needs review, until a later engine version gets the case right. A rule the W3C has no cases for is taken at its word. Where neither engine reports a failure and at least one cannot tell, the result also goes to Needs review. Nothing in Needs review is in the score.</p>
        <p>The third engine tests the page again once its score is settled. Only its rules for WCAG 2.1 A and AA that report violations are used. Its figure is worked out by the same formula and shown beside the score with how often the two agree. What it alone reports goes to Needs review. If it cannot run on a page, the page keeps its score and is counted as not cross-checked. <NuxtLink to="/trust#third">Why it does not count</NuxtLink></p>
        <p>A large image with a lot of text that is not on the page is pointed out for a person and never scored. Its text is read by Tesseract (Apache 2.0), compiled to WebAssembly, on this server: the older engine, which compares letter shapes and has no neural network. The words are compared with the page and thrown away; only how many there were is kept.</p>
      </div>
    </section>

    <section id="exceptions" class="section grid12" aria-labelledby="t-exceptions">
      <div class="col-4"><h2 id="t-exceptions">Where the W3C overrules an engine</h2><p class="small muted">The whole list, read from the file the scanner uses.</p></div>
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
        <ol style="padding-left: 1.2rem; max-width: 68ch">
          <li><strong>Found.</strong> Pages come from the site’s sitemap and from following its links, within the limits its owner set. robots.txt is obeyed unless an admin sets it aside for a site the organization owns, with a written reason.</li>
          <li><strong>Loaded in a real browser.</strong> Chromium, at 1280 by 1024, in a fixed time zone and locale, with scripts running. The page is given time to settle; one that never does is recorded as unstable and not scored. A number counting up in a line of text, such as a clock, is not such a change.</li>
          <li><strong>Classified.</strong> A page that failed to load, was blocked, or is a firewall’s challenge page is recorded as such and never scored. Only pages with the status “scanned” count.</li>
          <li><strong>Tested twice.</strong> Alfa and axe-core each run their rules. Every result is tied to the element it concerns.</li>
          <li><strong>Reconciled and mapped.</strong> The two sets of results are merged, and each rule is mapped to its WCAG success criteria by a written rule map. A rule the map does not know is flagged, never guessed.</li>
          <li><strong>Recorded.</strong> Each finding becomes an occurrence of an issue. An issue is fixed only when a later completed scan reads its page and no longer finds it. If a11yblick’s own tests changed between the two scans, that may be why it is gone, so it is called “no longer reported”, not fixed. Snippets are redacted when captured: no form values, email addresses or phone numbers are stored.</li>
          <li><strong>Scored.</strong> With the engine versions, rule-map version and formula version stamped on the scan, so a change in any of them is visible on the trend.</li>
          <li><strong>Checked again.</strong> IBM’s engine tests the same page. Its answers are kept apart from the results above and change none of them.</li>
        </ol>
      </div>
    </section>

    <section v-if="p" class="section grid12" aria-labelledby="t-tests">
      <div class="col-4"><h2 id="t-tests">How it is tested</h2><p class="small muted">Measured {{ p.countedOn }}, for this version.</p></div>
      <div class="col-8">
        <p>Every change must pass the same gates before it is released, on a developer’s machine (<span class="mono">pnpm gates</span>) and in the build pipeline. A failed gate stops the release.</p>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">The release gates and their latest results</caption>
            <thead><tr><th scope="col">Gate</th><th scope="col">What it proves</th><th scope="col" class="r">Latest result</th></tr></thead>
            <tbody>
              <tr><th scope="row"><a :href="source('corpus/act/run.ts')" rel="noreferrer">W3C ACT test cases</a></th><td>Each engine’s answer on the W3C’s published test cases is unchanged, and no rule’s trust has moved.</td><td class="r">{{ fmtInt(p.act.run) }} cases run</td></tr>
              <tr><th scope="row"><a :href="source('corpus/traps/run.ts')" rel="noreferrer">Trap pages</a></th><td>Pages with a known right answer: a firewall challenge, a page that never settles, a template defect repeated on many pages, a late-loading app. The scanner must reach each written truth.</td><td class="r">{{ p.traps.held }} of {{ p.traps.total }}</td></tr>
              <tr><th scope="row"><a :href="source('corpus/ledger.ts')" rel="noreferrer">Score ledger</a></th><td>Pinned results on the corpus. Any change in a score needs a recorded reason.</td><td class="r">0 differ</td></tr>
              <tr><th scope="row"><a :href="source('corpus/recorded/run.ts')" rel="noreferrer">Determinism</a></th><td>Recorded real pages, replayed {{ p.recorded.runsEach }} times each, give the same result every time.</td><td class="r">{{ p.recorded.identical }} of {{ p.recorded.pages }}</td></tr>
              <tr><th scope="row"><a :href="source('packages/cli/test/lifecycle.test.ts')" rel="noreferrer">Lifecycle and grouping</a></th><td>An issue is never reported fixed when its page could not be read; one defect in a template is one issue.</td><td class="r">pass</td></tr>
              <tr><th scope="row"><a :href="source('corpus/legal-basis.ts')" rel="noreferrer">Legal basis</a></th><td>Every scored result maps to a WCAG 2.1 A or AA success criterion.</td><td class="r">pass</td></tr>
              <tr><th scope="row"><a :href="source('corpus/self-scan.ts')" rel="noreferrer">Self-scan</a></th><td>a11yblick’s own {{ p.selfScan.screens }} screens, scanned by itself in both themes.</td><td class="r">{{ p.selfScan.failures }} failures</td></tr>
              <tr><th scope="row"><a :href="source('apps/web/test/access.test.ts')" rel="noreferrer">Automated tests</a></th><td>Units, the access rules for every kind of visitor, the egress policy, and each security fix.</td><td class="r">{{ fmtInt(p.tests.passed) }} of {{ fmtInt(p.tests.total) }}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>


    <section class="section grid12" aria-labelledby="t-ledger">
      <div class="col-4"><h2 id="t-ledger">The record cannot be quietly changed</h2></div>
      <div class="col-8">
        <p class="lede">Every page of every scan is written to a ledger when it is scanned, and never changed.</p>
        <ul class="plainlist">
          <li><strong>What is written.</strong> The page’s address and status, what each success criterion came to, what each engine said, which checks failed and on how many elements, and the engine versions. A scan’s end is written too, with the score it settled, and so is any change to a score made by a reviewer’s decision.</li>
          <li><strong>Chained by hash.</strong> Each entry carries a SHA-256 hash of its whole row and of the entry before it. Change, remove or insert an entry and every hash after it stops matching.</li>
          <li><strong>Refused by the database.</strong> SQLite triggers reject any change to an entry, and any deletion before the retention period is up.</li>
          <li><strong>Checked against a second copy.</strong> As scans finish, the newest hash is copied into the accounts database, which the scanner cannot open. A verification recomputes every hash and compares the chain with those checkpoints.</li>
          <li><strong>Kept for seven years</strong> by default (it is a setting), whatever happens to the site, page or scan it describes.</li>
          <li><strong>What it is not.</strong> Tamper-evident, not tamper-proof: someone in control of the whole server could rewrite the ledger and the checkpoints together. A hash kept elsewhere, such as the one shown on a printed record, exposes that.</li>
        </ul>
      </div>
    </section>

    <section class="section grid12" aria-labelledby="t-arch">
      <div class="col-4"><h2 id="t-arch">How it is built</h2></div>
      <div class="col-8">
        <ul class="plainlist">
          <li><strong>Self-hosted.</strong> It runs on the organization’s own server, as containers. Nothing is sent to a11yblick’s authors or to any engine’s maker.</li>
          <li><strong>The worker is treated as untrusted.</strong> It runs other people’s JavaScript, so it holds no keys, cannot open the accounts database, has a read-only file system and no capabilities, and reaches the internet only through a proxy. For every connection the proxy looks the name up itself, refuses it if any address it gives is not public, and connects to the address it checked, so a second lookup cannot answer differently. Refused are private networks (RFC 1918), loopback, link-local (which includes the cloud metadata address, 169.254.169.254), carrier-grade NAT and reserved ranges, their IPv6 counterparts, and every port but {{ egressAllowedPorts.join(" and ") }}. Only an exact host and port named by whoever runs the server is exempt.</li>
          <li><strong>The web app</strong> holds the accounts: passwords hashed with Argon2id, sessions as hashed tokens, roles by site, every change in an audit log. Everything needs a sign-in except what an admin has chosen to make public.</li>
          <li><strong>Data</strong> is SQLite on the server’s disk, with numbered forward-only migrations, backup and restore commands and a retention schedule.</li>
          <li><strong>Stack:</strong> TypeScript on Node 24; Nuxt 4 for the web app; Playwright and Chromium for rendering; Alfa and axe-core for the rules, and IBM’s Equal Access Checker for the cross-check.</li>
          <li><strong>Open source</strong>, MIT licence. Not affiliated with Siteimprove, Deque or IBM.</li>
        </ul>
        <p v-if="me"><NuxtLink to="/security">Security audits</NuxtLink></p>
      </div>
    </section>

    <section class="section grid12" aria-labelledby="t-never">
      <div class="col-4"><h2 id="t-never">What it will not do</h2></div>
      <div class="col-8">
        <ul class="plainlist">
          <li>Report a fix that did not happen.</li>
          <li>Count a firewall’s challenge page as the site.</li>
          <li>Change a score silently. Engine, rule-map and formula versions are recorded on every scan, and a step caused by them is marked on the trend.</li>
          <li>Let a reviewer’s opinion pass as a measurement. Verdicts and false positives are counted beside the score and recorded with a name and a reason.</li>
          <li>Call a site compliant. It reports an automated score; conformance is a claim only people can make.</li>
        </ul>
      </div>
    </section>
  </div>
</template>
