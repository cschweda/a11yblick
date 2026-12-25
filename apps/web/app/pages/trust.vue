<script setup lang="ts">
import type { InstanceCounts } from "@a11yblick/db";

useHead({ title: "Can I trust this? · a11yblick" });
// Each row of the reconciliation table opens onto the test that holds it, in the public source.
const mergeTest = useSource()("packages/scan-core/test/merge.test.ts");

interface EngineProof {
  rules: number;
  cases: number;
  correct: number;
  couldNotTell: number;
  missed: number;
  falsePositives: number;
}
interface Proof {
  countedOn: string;
  engines: { alfa: string; axe: string; ibm?: string };
  tests: { total: number; passed: number };
  act: { cases: number; run: number; alfa: EngineProof; axe: EngineProof; ibm?: EngineProof; lowTrustRules: number };
  traps: { total: number; held: number };
  recorded: { pages: number; runsEach: number; identical: number };
  selfScan: { screens: number; failures: number; toReview: number };
}
// Signed in: this instance's own counts as well. A visitor (when the public
// pages are on) gets what the test suite measured, and none of the instance's data.
const me = useMe();
// What a figure opens onto: the sites it was counted over, as far as this reader may see them.
const behind = computed(() => (me.value ? "/" : "/summary"));
const { data, refresh } = await usePageData<{ at?: string; version: string; counts?: InstanceCounts; proof: Proof | null }>(me.value ? "/api/trust" : "/api/public/trust");

// The numbers are counted again while the page is open: every ten seconds,
// and at once when the tab is looked at again.
const announce = ref("");
let timer: ReturnType<typeof setInterval> | undefined;
async function recount() {
  if (document.visibilityState !== "visible" || !data.value.counts) return;
  const before = JSON.stringify(data.value.counts);
  await refresh().catch(() => {});
  if (data.value.counts && JSON.stringify(data.value.counts) !== before) announce.value = `Numbers updated: ${fmtInt(data.value.counts.pagesRead)} pages read.`;
}
onMounted(() => {
  timer = setInterval(recount, 10_000);
  document.addEventListener("visibilitychange", recount);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  document.removeEventListener("visibilitychange", recount);
});

const blank: InstanceCounts = { sites: 0, scans: 0, pagesRead: 0, pagesNotCounted: 0, checks: { passed: 0, failed: 0 }, needsReview: 0, falsePositives: 0, engines: { failed: 0, both: 0, separately: 0, alfaOnly: 0, axeOnly: 0, own: 0 }, lastScanAt: null } as unknown as InstanceCounts;
const c = computed(() => data.value.counts ?? blank);
const p = computed(() => data.value.proof);
const settled = computed(() => c.value.checks.passed + c.value.checks.failed);
const share = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "—");
const agreed = computed(() => c.value.engines.both);
const single = computed(() => c.value.engines.alfaOnly + c.value.engines.axeOnly + c.value.engines.separately);
</script>

<template>
  <div class="trust">
    <header class="trust-top">
      <p class="label">a11yblick · Automated WCAG 2.1 AA score</p>
      <h1 class="display">Don’t take the score on trust.<br /><span class="accent">Check it.</span></h1>
      <p v-if="data.counts" class="lede">Every number on this page is counted, not typed. The first set is read from this instance while you look at it. The second is what the test suite measured for the version that is running.</p>
      <p v-else class="lede">Every number on this page is counted, not typed: it is what the test suite measured for the version of a11yblick that is running here.</p>
    </header>

    <section v-if="data.counts" aria-labelledby="live-h">
      <div class="counted">
        <h2 id="live-h" class="label">This instance, counted just now</h2>
        <p class="counted-at"><AppTime :at="data.at" /></p>
      </div>
      <p class="sr-only" role="status" aria-live="polite">{{ announce }}</p>
      <dl class="tiles">
        <div>
          <dt>pages read</dt>
          <dd class="tile-n"><NuxtLink :to="behind">{{ fmtInt(c.pagesRead) }}</NuxtLink></dd>
          <dd class="tile-t">Each one loaded in a real browser and tested by both engines, over {{ plural(c.scans, "completed scan") }} of {{ plural(c.sites, "site") }}.</dd>
        </div>
        <div>
          <dt>checks settled</dt>
          <dd class="tile-n"><NuxtLink :to="behind">{{ fmtInt(settled) }}</NuxtLink></dd>
          <dd class="tile-t">One success criterion on one page is one check. {{ fmtInt(c.checks.passed) }} passed and {{ fmtInt(c.checks.failed) }} failed. The score is that ratio and nothing else.</dd>
        </div>
        <div>
          <dt>kept out of the score</dt>
          <dd class="tile-n"><NuxtLink :to="behind">{{ fmtInt(c.needsReview) }}</NuxtLink></dd>
          <dd class="tile-t">WCAG 2.1 A and AA results neither engine could settle. They wait for a person under Needs review; a guess never moves the number.</dd>
        </div>
        <div>
          <dt>failed checks both engines found</dt>
          <dd class="tile-n"><NuxtLink :to="behind">{{ fmtInt(agreed) }} <span class="tile-of">of {{ fmtInt(c.engines.failed) }}</span></NuxtLink></dd>
          <dd class="tile-t">{{ share(agreed, c.engines.failed) }} were found by Alfa and axe-core on the same element. {{ fmtInt(c.engines.alfaOnly) }} only Alfa found; {{ fmtInt(c.engines.axeOnly) }} only axe-core found<span v-if="c.engines.separately">; {{ fmtInt(c.engines.separately) }} each found on different elements</span><span v-if="c.engines.own">; {{ fmtInt(c.engines.own) }} only a11yblick's own check found</span>.</dd>
        </div>
        <div>
          <dt>pages not counted</dt>
          <dd class="tile-n"><NuxtLink :to="behind">{{ fmtInt(c.pagesNotCounted) }}</NuxtLink></dd>
          <dd class="tile-t">Pages that failed to load, were blocked or would not settle. They are listed, never scored, and their open issues stay open.</dd>
        </div>
        <div>
          <dt>taken out by a reviewer</dt>
          <dd class="tile-n"><NuxtLink :to="behind">{{ fmtInt(c.falsePositives) }}</NuxtLink></dd>
          <dd class="tile-t">Issues a named person marked false positive, each with a reason, in the audit log. The only other way to take something out of the score by hand is to set a page aside or leave part of a site out; both are counted beside the score.</dd>
        </div>
      </dl>
      <p v-if="c.lastScanAt" class="small muted">Last completed scan: <AppTime :at="c.lastScanAt" />. These figures cover the sites you have access to and are counted again every ten seconds while this page is open.</p>
      <p v-else class="small muted">No scan has completed yet, so the figures above are zero. They fill in as scans finish.</p>
    </section>

    <section class="section grid12" aria-labelledby="one-h">
      <div class="col-4"><p class="label">What it measures</p><h2 id="one-h">One number, and what it is made of</h2></div>
      <div class="col-8">
        <p class="lede">The Automated WCAG 2.1 AA score is the share of checks that passed, out of 100.</p>
        <p>A check is one WCAG 2.1 level A or AA success criterion on one scanned page. It passes or it fails. Best practices, AAA criteria and criteria new in WCAG 2.2 are recorded, and shown only for a site whose settings ask for them; they cannot move the number. 100 is shown only when nothing is left to do: every page was read, no test failed, and nothing waits for a person to check. Until then, the most a site can show is 99.9.</p>
        <p>It is not a statement that a site conforms to WCAG. A machine can settle only part of the standard. Whether alternative text is meaningful, whether the page works by keyboard, whether captions are accurate: a person has to check those, and every site’s overview lists the criteria no automated check covers.</p>
      </div>
    </section>

    <section id="engines" class="section" aria-labelledby="engines-h">
      <div class="grid12">
        <div class="col-4"><p class="label">The two engines</p><h2 id="engines-h">Two checkers, built by different teams</h2></div>
        <div class="col-8">
          <p class="lede">Every page is tested twice, by Alfa and by axe-core. Neither is a11yblick’s own: both are open source, and anyone can read exactly what each rule does.</p>
        </div>
      </div>
      <div class="pair">
        <div>
          <h3>Alfa</h3>
          <p class="label">by Siteimprove · MIT licence<span v-if="p"> · version {{ p.engines.alfa }}</span></p>
          <p>Alfa is Siteimprove’s own engine, published as open source. Siteimprove says of it: “It powers the Siteimprove Accessibility product” (<a href="https://alfa.siteimprove.com/code-checker/faq" rel="noopener noreferrer">Siteimprove’s page on Alfa</a>; <a href="https://github.com/Siteimprove/alfa" rel="noopener noreferrer">source</a>). It is used here unmodified. Its rules carry the names <span class="mono">SIA-R1</span>, <span class="mono">SIA-R2</span> and so on, so a finding here is recognizable to anyone who has used that product.</p>
          <p>It does not run inside the page. It takes a copy of the finished page (the elements, their computed styles, their layout) and reasons about that copy, building its own model of what assistive technology would be told. Its rules are written to follow the W3C’s ACT rules closely.</p>
          <p>Its habit: it is strict and broad. It has rules axe-core lacks, and when it cannot decide it says so instead of guessing.</p>
        </div>
        <div>
          <h3>axe-core</h3>
          <p class="label">by Deque · MPL 2.0 licence<span v-if="p"> · version {{ p.engines.axe }}</span></p>
          <p>axe-core is the most widely used accessibility engine there is. It is what runs when a developer opens the accessibility audit in Chrome’s Lighthouse, and it is built into many testing tools.</p>
          <p>It runs inside the live page, in the browser, and asks the browser itself what is rendered: what is visible, what colour a pixel’s background is, what has focus.</p>
          <p>Its habit: it is cautious. Its makers aim for no false alarms, so where it is unsure it reports “incomplete” and leaves the matter to a person.</p>
        </div>
      </div>
      <div class="grid12" style="margin-top: 2.5rem">
        <div class="col-4"><h3>Why they give different opinions</h3></div>
        <div class="col-8">
          <ul class="plainlist">
            <li><strong>They do not test the same things.</strong> Each has rules the other lacks. A failure only one of them has a rule for is found by one engine, and that is not a disagreement.</li>
            <li><strong>They look at different things.</strong> Alfa reasons from a copy of the page; axe-core asks the live browser. Text over a background image, or an element hidden in an unusual way, can look different to each.</li>
            <li><strong>They draw lines in different places.</strong> Which elements a rule applies to, and which criterion a failure belongs to, are decisions each team made separately.</li>
            <li><strong>They give up at different points.</strong> Where one says “failed”, the other may say “I cannot tell”.</li>
          </ul>
          <p>Two honest tools disagreeing is information. It is where a page is unusual, and where a single tool would have been wrong without anyone knowing.</p>
        </div>
      </div>
      <div id="third" class="grid12" style="margin-top: 2.5rem">
        <div class="col-4"><h3>A third engine checks the other two</h3><p class="small muted">It never scores.</p></div>
        <div class="col-8">
          <p>When a page’s score is settled, IBM’s <a href="https://github.com/IBMa/equal-access" rel="noopener noreferrer">Equal Access Checker</a> (Apache 2.0 licence<span v-if="p?.engines.ibm">, version {{ p.engines.ibm }}</span>) tests the same page. It is a different team’s work, with rules of its own, and it is used here unmodified. One of its rules is switched off: it looks for a visible outline on whatever the keyboard has reached, it can only pass a page or ask a person to look, never fail it, and it is very slow on large style sheets.</p>
          <ul class="plainlist">
            <li><strong>It cannot change a score, up or down.</strong> It runs after the score is worked out. A test compares a page scanned with it and without it: the score and every finding must be the same.</li>
            <li><strong>Its answer is shown beside the score,</strong> with how often the two agree and where they differ, whichever way that comes out.</li>
            <li><strong>What only it reports goes to a person,</strong> under Needs review, until somebody looks. It is not dropped and it is not counted.</li>
            <li><strong>Why it does not count.</strong> Adding an engine to the score would move every score on the day it was added, with nothing on the websites having changed. Kept apart, it is a check on the score instead of a part of it.</li>
          </ul>
          <p class="small muted">Three engines agreeing is stronger evidence than two. It is not proof: no automated tool can test all of WCAG, and all three can miss the same thing.</p>
        </div>
      </div>
      <div class="grid12" style="margin-top: 2.5rem">
        <div class="col-4"><h3>How a11yblick reconciles them</h3><p class="small muted">Element by element, before anything is counted.</p></div>
        <div class="col-8">
          <div class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
            <table class="t">
              <caption class="sr-only">What each combination of the two engines’ results becomes</caption>
              <thead><tr><th scope="col">Alfa says</th><th scope="col">axe-core says</th><th scope="col">Result</th><th scope="col">The test that holds it</th></tr></thead>
              <tbody>
                <tr><td>Failed</td><td>Failed</td><td><strong>Failed.</strong> Both engines agree.</td><td class="small"><a :href="mergeTest" rel="noreferrer">fail + fail = fail, both engines agree<span class="sr-only"> (row 1)</span></a></td></tr>
                <tr><td>Failed</td><td>Passed, or has no rule</td><td><strong>Failed.</strong> Labelled “Alfa only”.</td><td class="small"><a :href="mergeTest" rel="noreferrer">a failure outweighs the other engine’s pass (union policy)<span class="sr-only"> (row 2)</span></a></td></tr>
                <tr><td>Passed, or has no rule</td><td>Failed</td><td><strong>Failed.</strong> Labelled “axe-core only”.</td><td class="small"><a :href="mergeTest" rel="noreferrer">a failure outweighs the other engine’s pass (union policy)<span class="sr-only"> (row 3)</span></a></td></tr>
                <tr><td>Failed</td><td>Cannot tell</td><td><strong>Failed.</strong> Labelled “Alfa failed, axe-core unsure”.</td><td class="small"><a :href="mergeTest" rel="noreferrer">fail + can’t tell = fail, the other engine unsure<span class="sr-only"> (row 4)</span></a></td></tr>
                <tr><td>Cannot tell</td><td>Failed</td><td><strong>Failed.</strong> Labelled “axe-core failed, Alfa unsure”.</td><td class="small"><a :href="mergeTest" rel="noreferrer">fail + can’t tell = fail, the other engine unsure<span class="sr-only"> (row 5)</span></a></td></tr>
                <tr><td>Cannot tell</td><td>Anything but failed</td><td><strong>Needs review.</strong> Not in the score.</td><td class="small"><a :href="mergeTest" rel="noreferrer">Alfa can’t tell + axe … = needs review<span class="sr-only"> (row 6)</span></a></td></tr>
                <tr><td>Passed</td><td>Cannot tell</td><td><strong>Needs review.</strong> Not in the score.</td><td class="small"><a :href="mergeTest" rel="noreferrer">Alfa … + axe can’t tell = needs review<span class="sr-only"> (row 7)</span></a></td></tr>
                <tr><td>Passed</td><td>Passed</td><td><strong>Passed.</strong></td><td class="small"><a :href="mergeTest" rel="noreferrer">pass + pass = pass, both engines agree<span class="sr-only"> (row 8)</span></a></td></tr>
              </tbody>
            </table>
          </div>
          <p style="margin-top: 1.25rem">The rule is: <strong>a failure from either engine counts.</strong> A monitor should lean toward finding problems, and every failure only one engine found says so on the issue, with each engine’s own rule name.</p>
          <p><strong>One test is ours, and it can only lower a score.</strong> Both engines ask whether an image has a description, not whether it says anything. So a flyer described as “Mock Trial Flyer.jpg” passes both. The W3C lists a file name as a failure of 1.1.1 (<a href="https://www.w3.org/WAI/WCAG21/Techniques/failures/F30" rel="noopener noreferrer">technique F30</a>), so a11yblick fails it. Those failures are labelled “a11yblick’s own check” and are credited to neither engine.</p>
          <p><strong>An image full of text is pointed out, and never scored.</strong> When a flyer is posted as a picture and its details are not on the page, a11yblick asks a person to look. A program reads the words on this server, compares them with the page and throws them away. It can misread, and the page may say the same in other words, so it does not decide.</p>
          <p><strong>One safeguard keeps that honest.</strong> Every engine rule is first run against the W3C’s own test cases, which say what the right answer is. A rule that reports a failure where the W3C says “passed” is marked low-trust, and from then on a failure it alone reports goes to Needs review instead of the score<span v-if="p">. Right now {{ plural(p.act.lowTrustRules, "rule is", "rules are") }} held back this way</span>.</p>
          <p><strong>Where the W3C passes what an engine fails, the W3C decides.</strong> It is a short list, and <NuxtLink to="/technical#exceptions">every case is published with its reason</NuxtLink>. It never applies when the other engine fails the element too.</p>
          <p><strong>A site has one score: the combined one.</strong> What each engine reports by itself is shown beside it, on a site’s overview and its record, and so is how many of the failed checks each engine found. Read those figures with care: the engines test different sets of rules, so “Alfa 81, axe-core 88” would not mean axe-core thinks better of the site; it would mean it looked at less. The combined score counts every failure either engine finds, over every check either could settle, so it can sit above or below either engine’s own figure.</p>
        </div>
      </div>
    </section>

    <section v-if="p" class="section" aria-labelledby="proof-h">
      <div class="counted">
        <h2 id="proof-h" class="label">The version running here, as last measured by its test suite</h2>
        <p class="counted-at">{{ p.countedOn }}</p>
      </div>
      <dl class="tiles">
        <div>
          <dt>W3C test cases</dt>
          <dd class="tile-n"><NuxtLink to="/technical#t-tests">{{ fmtInt(p.act.run) }}</NuxtLink></dd>
          <dd class="tile-t">Small test pages published by the W3C, each with the right answer. Both engines are run on them for every release, to see how often each engine is right; of {{ fmtInt(p.act.cases) }} cases, {{ fmtInt(p.act.cases - p.act.run) }} are not web pages and are skipped.</dd>
        </div>
        <div>
          <dt>Alfa, the engine, graded on the W3C’s test pages</dt>
          <dd class="tile-n"><NuxtLink to="/technical#t-tests">{{ fmtInt(p.act.alfa.correct) }} <span class="tile-of">of {{ fmtInt(p.act.alfa.cases) }}</span></NuxtLink></dd>
          <dd class="tile-t">This grades the engine, not a website. Alfa gave the W3C’s answer on {{ share(p.act.alfa.correct, p.act.alfa.cases) }} of the test pages for the {{ p.act.alfa.rules }} rules it covers. On the rest it was unsure ({{ p.act.alfa.couldNotTell }}), missed a real problem ({{ p.act.alfa.missed }}) or flagged a sound page ({{ p.act.alfa.falsePositives }}). Those are its maker’s to fix; they are why a second engine checks every page.</dd>
        </div>
        <div>
          <dt>axe-core, the engine, graded on the W3C’s test pages</dt>
          <dd class="tile-n"><NuxtLink to="/technical#t-tests">{{ fmtInt(p.act.axe.correct) }} <span class="tile-of">of {{ fmtInt(p.act.axe.cases) }}</span></NuxtLink></dd>
          <dd class="tile-t">This grades the engine, not a website. axe-core gave the W3C’s answer on {{ share(p.act.axe.correct, p.act.axe.cases) }} of the test pages for the {{ p.act.axe.rules }} rules it covers. On the rest it was unsure ({{ p.act.axe.couldNotTell }}), missed a real problem ({{ p.act.axe.missed }}) or flagged a sound page ({{ p.act.axe.falsePositives }}). Those are its maker’s to fix; they are why a second engine checks every page.</dd>
        </div>
        <div v-if="p.act.ibm">
          <dt>IBM Equal Access, the cross-check, graded on the W3C’s test pages</dt>
          <dd class="tile-n"><NuxtLink to="/technical#t-tests">{{ fmtInt(p.act.ibm.correct) }} <span class="tile-of">of {{ fmtInt(p.act.ibm.cases) }}</span></NuxtLink></dd>
          <dd class="tile-t">This grades the engine, not a website. IBM’s gave the W3C’s answer on {{ share(p.act.ibm.correct, p.act.ibm.cases) }} of the test pages for the {{ p.act.ibm.rules }} rules it covers. On the rest it was unsure ({{ p.act.ibm.couldNotTell }}), missed a real problem ({{ p.act.ibm.missed }}) or flagged a sound page ({{ p.act.ibm.falsePositives }}). It never changes a score.</dd>
        </div>
        <div>
          <dt>trap pages</dt>
          <dd class="tile-n"><NuxtLink to="/technical#t-tests">{{ p.traps.held }} <span class="tile-of">of {{ p.traps.total }}</span></NuxtLink></dd>
          <dd class="tile-t">Pages built to fool a scanner: a firewall’s challenge page, a page that never stops loading, one defect repeated by a template. Each has a written truth the scanner must reach.</dd>
        </div>
        <div>
          <dt>real pages, scanned five times each</dt>
          <dd class="tile-n"><NuxtLink to="/technical#t-tests">{{ p.recorded.identical }} <span class="tile-of">of {{ p.recorded.pages }}</span></NuxtLink></dd>
          <dd class="tile-t">Recorded pages from real government sites, replayed {{ p.recorded.runsEach }} times. This many gave exactly the same result every time. The same page should never score differently twice.</dd>
        </div>
        <div>
          <dt>automated tests</dt>
          <dd class="tile-n"><NuxtLink to="/technical#t-tests">{{ fmtInt(p.tests.passed) }} <span class="tile-of">of {{ fmtInt(p.tests.total) }}</span></NuxtLink></dd>
          <dd class="tile-t">Including the ones that prove an issue is never reported fixed when its page could not be read.</dd>
        </div>
        <div>
          <dt>a11yblick, scanned by itself</dt>
          <dd class="tile-n"><NuxtLink to="/technical#t-tests">{{ p.selfScan.failures }}</NuxtLink></dd>
          <dd class="tile-t">Automated A or AA failures on its own {{ p.selfScan.screens }} screens, in both themes. {{ p.selfScan.toReview }} results on them need a person’s eye, the same as on any site.</dd>
        </div>
      </dl>
      <p class="small muted">These are written by the test suite itself when it runs. The two engines’ rows are why both are used: each is right most of the time, each misses things, and they miss different things.</p>
    </section>

    <section class="section grid12" aria-labelledby="never-h">
      <div class="col-4"><p class="label">Promises</p><h2 id="never-h">What it will not do</h2></div>
      <div class="col-8">
        <ul class="plainlist">
          <li><strong>Report a fix that did not happen.</strong> An issue is fixed only when a completed scan read its page and no longer found it. If a11yblick’s own tests changed between the two scans, that may be why it is gone, so it is called “no longer reported”, not fixed. If the page failed to load, was blocked or would not settle, the issue stays open.</li>
          <li><strong>Score a firewall’s challenge page as the site.</strong></li>
          <li><strong>Let a result be quietly changed.</strong> What every scan found on every page is written once to a ledger in which each entry carries a hash of the one before it; the database refuses to alter an entry, and it is kept for seven years. <NuxtLink to="/technical#t-ledger">How the ledger works</NuxtLink></li>
          <li><strong>Change a score silently.</strong> Engine, rule-map and formula versions are recorded on every scan, and a step in the trend caused by them is marked as such.</li>
          <li><strong>Call a site compliant.</strong> It reports an automated score. Conformance is a claim only people can make.</li>
          <li><strong>Send your pages anywhere.</strong> It runs on your server. Nothing is sent to a11yblick’s authors or to any engine’s maker.</li>
        </ul>
        <p class="small muted">a11yblick is open source (MIT) and is not affiliated with Siteimprove, Deque or IBM. <NuxtLink to="/technical">Technical details</NuxtLink> · <a :href="`${useRuntimeConfig().public.homepage}questions/`">Hard questions, answered</a></p>
      </div>
    </section>
  </div>
</template>
