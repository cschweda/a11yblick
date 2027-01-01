<script setup lang="ts">
import type { PassCounts, PublicRecord } from "@a11yblick/db";

// Score verification (design §15.6): whether a high score is earned, tested
// against the scanner and not for it. The misses are shown with the rest.
useHead({ title: "Score verification · a11yblick" });
interface Row { name: string; criterion: string; failed: number; asked: number; repaired: number; missed: number }
interface Claim { claim: string; by: string; pages: number; outcome: "confirmed" | "refuted" | "technique" | "open"; confirmed: number; found: string }
interface Report {
  by: string;
  breakages: { on: string; pages: number; rows: Row[] };
  outside: { on: string; pages: number; sites: number; drawnFrom: number; checkers: { name: string; version: string; by: string; url: string; clean: number }[]; claims: Claim[] };
}
interface Spot { on: string; looked: number; odd: number; random: number; wrong: number }
const me = useMe();
interface ContrastCheck { on: string; passes: number; pages: number; meets: number; varies: number; short: number; notMeasured: number; lowest: number; pixels: number; faded: number; fadedSeen: number }
const { data } = await usePageData<{ report: Report | null; record: PublicRecord | null; passes?: PassCounts; spotCheck?: Spot | null; contrastCheck?: ContrastCheck | null }>(me.value ? "/api/verification" : "/api/public/verification");
const source = useSource();
const r = computed(() => data.value.report);
const sum = (key: "failed" | "asked" | "repaired" | "missed") => r.value?.breakages.rows.reduce((n, row) => n + row[key], 0) ?? 0;
const runs = computed(() => sum("failed") + sum("asked") + sum("repaired") + sum("missed"));
// The kinds that mostly get through come first: they are what a score cannot show.
const rows = computed(() => [...(r.value?.breakages.rows ?? [])].sort((a, b) => b.missed - a.missed));
const confirmed = computed(() => r.value?.outside.claims.filter((c) => c.outcome === "confirmed") ?? []);
const OUTCOME = { confirmed: "Confirmed", refuted: "Not a failure", technique: "Recommended, not required", open: "Not settled" } as const;
const p = computed(() => data.value.passes);
</script>

<template>
  <div class="trust proof">
    <header class="trust-top">
      <p class="label">a11yblick · Score verification</p>
      <h1 class="display">Score verification</h1>
      <p class="lede">No screen or address of a11yblick accepts a score. A score is calculated from the results of scans and from the answers that people record. This page reports attempts to show that the scores are wrong, and what came of them, including where the attempts succeeded.</p>
      <p v-if="r" class="small muted">The tests of the scanner were made by {{ r.by }}. They are not an independent audit. Each can be repeated by anyone, as described below.</p>
    </header>

    <HumanReview brief />

    <section class="section panel" aria-labelledby="rec-h">
      <h2 id="rec-h">Whether a stored result was changed after its scan</h2>
      <RecordNote :record="data.record" />
      <p>When a page is scanned, its result is also written to a log. The app refuses to change an entry, and each entry carries a code calculated from its content and from the entry before it. Once a day, the results that the scores are made of are compared with that log, and the log is compared with codes kept in a separate database. A difference raises an alert to the administrators and is shown here and on the public summary.</p>
      <p>This comparison was added on December 29, 2026, because the verification showed that it was missing: in a copy made for the test, a stored failure was changed to a pass, the score rose, and nothing reported it. <strong>Its limits:</strong> it covers what the tests found. The answers that people give are kept apart, each with a name and a time, and are not compared. And a person with full control of the server could rewrite the results, the log and the codes together. A copy of the newest code, kept by somebody else, would show that.</p>
    </section>

    <p v-if="!r" class="notice">This copy of a11yblick has no verification results to show.</p>
    <template v-else>
      <section class="section" aria-labelledby="brk-h">
        <h2 id="brk-h">Real pages, broken on purpose</h2>
        <p>{{ r.breakages.pages }} public web pages, each from a different website, were opened in a test browser. One fault at a time was put into that copy, and the scanner was run on it. The websites themselves were not changed. There were {{ r.breakages.rows.length }} kinds of fault and {{ runs }} scans, on {{ fmtDate(r.breakages.on, "UTC", "date") }}.</p>
        <dl class="facts">
          <div><dt>Reported as a failure</dt><dd class="figure">{{ sum("failed") }}</dd><dd class="small muted">lowers the score</dd></div>
          <div><dt>Referred to a person</dt><dd class="figure">{{ sum("asked") }}</dd><dd class="small muted">keeps the page below 100 until answered</dd></div>
          <div><dt>Not noticed</dt><dd class="figure">{{ sum("missed") }}</dd><dd class="small muted">the score would not show it</dd></div>
          <div v-if="sum('repaired')"><dt>Corrected by the page</dt><dd class="figure">{{ sum("repaired") }}</dd><dd class="small muted">the page’s own code undid the fault</dd></div>
        </dl>
        <p style="margin-top: 1.25rem"><strong>What a score of 100 therefore does not rule out:</strong> the kinds of fault at the top of this table. A person has to look for them.</p>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: each kind of fault and what the scanner made of it">
          <table class="t">
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Fault put into the page</th><th scope="col">Requirement</th><th scope="col" class="r">Not noticed</th><th scope="col" class="r">Referred to a person</th><th scope="col" class="r">Failed</th><th scope="col" class="r">Corrected by the page</th></tr></thead>
            <tbody>
              <tr v-for="(row, i) in rows" :key="row.name">
                <td class="count num">{{ i + 1 }}</td><th scope="row">{{ row.name.charAt(0).toUpperCase() + row.name.slice(1) }}</th><td class="num">{{ row.criterion }}</td>
                <td class="r">{{ row.missed }}</td><td class="r">{{ row.asked }}</td><td class="r">{{ row.failed }}</td><td class="r">{{ row.repaired }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="section" aria-labelledby="out-h">
        <h2 id="out-h">Two other checkers, on pages that score 100</h2>
        <p>{{ r.outside.pages }} pages were drawn at random from the {{ fmtInt(r.outside.drawnFrom) }} pages, on {{ r.outside.sites }} websites, that scored 100 on {{ fmtDate(r.outside.on, "UTC", "date") }}. Two free checkers that have no part in a11yblick were run on them: <template v-for="(c, i) in r.outside.checkers" :key="c.name">{{ i ? " and " : "" }}<a :href="c.url" rel="noopener noreferrer">{{ c.name }}</a> {{ c.version }}, by {{ c.by }}, which reported nothing on {{ c.clean }} of the pages</template>. Each kind of failure they reported against a Level A or AA requirement was then examined.</p>
        <p><strong>{{ confirmed.length === 1 ? "One kind of failure was" : `${confirmed.length} kinds of failure were` }} confirmed,</strong> on {{ confirmed.reduce((n, c) => n + c.confirmed, 0) }} of the {{ r.outside.pages }} pages. a11yblick had not found it.</p>
        <div class="tablewrap" tabindex="0" role="group" aria-label="Table: what the other checkers reported, and what was found">
          <table class="t">
            <thead><tr><th scope="col" class="count">No.</th><th scope="col">Reported</th><th scope="col">By</th><th scope="col" class="r">Pages</th><th scope="col">Outcome</th><th scope="col">What was found</th></tr></thead>
            <tbody>
              <tr v-for="(c, i) in r.outside.claims" :key="c.claim">
                <td class="count num">{{ i + 1 }}</td><th scope="row">{{ c.claim }}</th><td>{{ c.by === "both" ? "Both" : c.by }}</td><td class="r">{{ c.pages || "Several" }}</td><td><strong v-if="c.outcome === 'confirmed'">{{ OUTCOME[c.outcome] }}</strong><template v-else>{{ OUTCOME[c.outcome] }}</template></td><td class="wide">{{ c.found }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>

    <section v-if="p" class="section panel" aria-labelledby="pass-h">
      <h2 id="pass-h">Passes given by a person</h2>
      <p>What the engines cannot decide waits for a person. On the sites you can see, <strong>{{ plural(p.total, "answer") }} of “pass”</strong> {{ p.total === 1 ? "stands" : "stand" }} now, given by {{ plural(p.people, "person", "people") }}. This section is shown only to people who are signed in.</p>
      <dl class="facts">
        <div><dt>Contrast, measured</dt><dd class="figure">{{ fmtInt(p.measured) }}</dd><dd class="small muted">a11yblick measured the colors, and they meet the limit<template v-if="p.measuredEarlier">; {{ fmtInt(p.measuredEarlier) }} of them not measured since version 1.0.112 changed the method</template></dd></div>
        <div><dt>Contrast, measured below the limit</dt><dd class="figure">{{ fmtInt(p.measuredBelow) }}</dd><dd class="small muted">the pass and the measurement disagree</dd></div>
        <div><dt>Keyboard focus, clear</dt><dd class="figure">{{ fmtInt(p.focusClear) }}</dd><dd class="small muted">a clear change was measured when the element had focus</dd></div>
        <div><dt>Keyboard focus, faint or none</dt><dd class="figure">{{ fmtInt(p.focusFaint) }}</dd><dd class="small muted">rests on what the person saw</dd></div>
        <div><dt>Nothing measured</dt><dd class="figure">{{ fmtInt(p.judged) }}</dd><dd class="small muted">rests on the person’s judgment alone</dd></div>
      </dl>
      <p style="margin-top: 1.25rem">Many passes were given to a group at once, after a11yblick had measured each member of the group. A pass never adds a passed test that no engine reported, and it can be withdrawn. Who gave each one, and when, is under Manual approvals on each site.</p>
      <div v-if="data.contrastCheck">
        <h3>Every pass on measured contrast, measured again on {{ fmtDate(data.contrastCheck.on, "UTC", "date") }}</h3>
        <p>Until version 1.0.112 the measurement took the color of the text from the style sheet and compared it with fifteen points of the background. Text faded by something else, such as opacity or a layer over it, could be measured as if it were not faded, and “pass all” relies on the measurement. The fault was found on January 1, 2027, while the method was compared with that of another tool.</p>
        <p>The method now reads both colors from the page as drawn, at every pixel behind the words. All {{ fmtInt(data.contrastCheck.passes) }} passes that rested on the earlier measurement were then measured again on the live pages, {{ fmtInt(data.contrastCheck.pages) }} in number. <strong>{{ fmtInt(data.contrastCheck.meets) }} meet the limit.</strong> {{ fmtInt(data.contrastCheck.short) }} fell short, and {{ fmtInt(data.contrastCheck.notMeasured) }} could not be measured: they are fields that show no text of their own. The lowest ratio was {{ data.contrastCheck.lowest }} to 1, among {{ fmtInt(data.contrastCheck.pixels) }} pixels.</p>
        <p>{{ fmtInt(data.contrastCheck.varies) }} of those that meet the limit stand on a background that is not one plain color: labels of a map, crossed by its lines. Such a text is for a person to judge. These and the fields that could not be measured, {{ fmtInt(data.contrastCheck.varies + data.contrastCheck.notMeasured) }} in all, are asked again when a scan next tests their pages, and count as not yet passed until a person has judged them.</p>
        <p>To show that the method would have seen the fault, each text was then faded on purpose, in the copy of the page that was being tested. It reported {{ fmtInt(data.contrastCheck.fadedSeen) }} of {{ fmtInt(data.contrastCheck.faded) }} as too faint. The check was run by an AI model with a <a :href="source('corpus/verification/contrast-passes.ts')" rel="noopener noreferrer">published script</a>, and not by an independent person. It concerns contrast only, as the pages were on that day.</p>
      </div>
      <p v-if="data.spotCheck"><strong>Spot check of {{ fmtDate(data.spotCheck.on, "UTC", "date") }}:</strong> {{ data.spotCheck.looked }} passes about keyboard focus were looked at again, {{ data.spotCheck.odd }} because the measurement was faint or missing and {{ data.spotCheck.random }} at random. {{ data.spotCheck.wrong === 0 ? "None was found to be wrong." : `${data.spotCheck.wrong} were found to be wrong.` }} The second look was by an AI model, from pictures and in a browser, and not by a second person.</p>
    </section>

    <section class="section" aria-labelledby="self-h">
      <h2 id="self-h">How to check a score yourself</h2>
      <ul>
        <li><strong>In another checker.</strong> Open any page of a site in <a href="https://wave.webaim.org/" rel="noopener noreferrer">WAVE</a>, a free checker from WebAIM that has no part in a11yblick. Compare its “Errors” and “Contrast Errors”, not its own score.</li>
        <li><strong>On known faults.</strong> <NuxtLink to="/proof">Proof</NuxtLink> has pages with faults placed in them, which can be opened and tested.</li>
        <li v-if="me"><strong>On one page here.</strong> Each page’s own screen has “Check this score yourself”: it can be opened in WAVE there, and editors and admins can have it scanned again at once.</li>
        <li><strong>With the same tests.</strong> The script that puts the faults into the pages is <a :href="source('corpus/verification/breakages.ts')" rel="noopener noreferrer">in the source</a>, and runs on any public pages.</li>
      </ul>
      <p>A score of 100 means that every automated test that applied has passed and that no question is left open. It is not a determination that a site conforms to WCAG or complies with a law.</p>
    </section>
  </div>
</template>
