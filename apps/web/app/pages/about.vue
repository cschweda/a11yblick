<script setup lang="ts">
useHead({ title: "About · a11yblick" });
const { data } = await usePageData<{ version: string; lastScan: { versions: Record<string, unknown>; at: string } | null }>("/api/about");
</script>

<template>
  <div>
    <div style="padding: 2.25rem 0 1.5rem">
      <p class="label">Version {{ data.version }}</p>
      <h1>About the score</h1>
    </div>
    <section class="section grid12">
      <div class="col-4"><h2>One number</h2></div>
      <div class="col-8">
        <p class="lede">a11yblick reports one score for a site: the Automated WCAG 2.1 AA score.</p>
        <p>Each scanned page is tested against each WCAG 2.1 level A and AA success criterion that a machine can test. A page either passes a criterion or fails it. The score is the share of those page-and-criterion checks that passed, out of 100, pooled over every scanned page.</p>
        <p>100 means no automated failure was found. While even one remains, the score shows 99.9 at most, however large the site.</p>
        <p>Only failures of WCAG 2.1 A and AA criteria can move it. Best practices, AAA criteria and criteria new in WCAG 2.2 are reported, labelled “not scored”, and left out of the number.</p>
      </div>
    </section>
    <section class="section grid12">
      <div class="col-4"><h2>Two engines</h2></div>
      <div class="col-8">
        <p>Every page is tested twice: by Alfa and by axe-core, two open-source rule engines built by different teams. They overlap, and each catches things the other misses.</p>
        <p>Their results are combined before anything is counted. A failure either engine finds counts, provided the rule that found it has shown, on the W3C's own test cases, that it can be trusted to decide alone. Where one engine fails something and the other cannot tell, or neither can tell, the result goes to Needs review and stays out of the score. Each page shows the two engines side by side, with every difference explained.</p>
        <p>A site has one score, the combined one. What each engine reports by itself is shown beside it, on a site’s overview and its record, for comparing with other tools; the two engines test different sets of rules, so those figures are not a contest.</p>
      </div>
    </section>
    <section class="section grid12">
      <div class="col-4"><h2>What it is not</h2></div>
      <div class="col-8">
        <p>It is not a statement that a site conforms to WCAG. Automated checks can settle only part of the standard: they cannot judge whether alternative text is meaningful, whether a page works by keyboard, whether captions are accurate. A high score means the machine-testable part is in good order on the pages that were scanned; a person still has to check the rest.</p>
      </div>
    </section>
    <section class="section grid12">
      <div class="col-4"><h2>What it will not do</h2></div>
      <div class="col-8">
        <ul style="padding-left: 1.1rem; max-width: 68ch">
          <li>Report a fix that did not happen. An issue is fixed only when a completed scan read its page and no longer found it. If the page failed to load, was blocked or would not settle, the issue stays open.</li>
          <li>Count a firewall's challenge page as the site.</li>
          <li>Change a score silently. Engine, rule-map and formula versions are recorded on every scan, and a step caused by them is marked on the trend.</li>
          <li>Let a reviewer's opinion pass as a measurement. Verdicts and false positives are counted beside the score and recorded with a name and a reason.</li>
        </ul>
      </div>
    </section>
    <section class="section grid12">
      <div class="col-4"><h2>Now running</h2></div>
      <div class="col-8">
        <p v-if="data.lastScan" class="small">As of the last completed scan, <AppTime :at="data.lastScan.at" />:</p>
        <pre v-if="data.lastScan" class="snippet">{{ JSON.stringify(data.lastScan.versions, null, 2) }}</pre>
        <p v-else class="muted">No scan has completed yet.</p>
        <p class="small muted" style="margin-top: 1rem">a11yblick is open source (MIT). Alfa is by Siteimprove (MIT); axe-core is by Deque (MPL 2.0). It is not affiliated with either.</p>
      </div>
    </section>
  </div>
</template>
