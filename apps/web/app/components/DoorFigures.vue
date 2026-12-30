<script setup lang="ts">
// What the instance has done, in large figures, under the sign-in form: the
// look of audit.icjia.app's home page. Nothing at all while the public pages
// are off, or when the figures cannot be had: signing in never waits for them.
interface Figures { at: string; since: string | null; pages: number; checks: number; scans: number; sites: number; files: number; requirements: { all: number; tested: number }; traps: { held: number; total: number } | null; tests: { passed: number; total: number } | null }
const { data } = await useFetch<Figures>("/api/public/figures", { timeout: 4000 });
const { repository } = useRuntimeConfig().public;
const f = computed(() => (data.value?.pages ? data.value : null));
</script>

<template>
  <section v-if="f" class="door-figures" aria-labelledby="figures-h">
    <h2 id="figures-h">a11yblick in numbers</h2>
    <p class="door-figures-lede">Totals for every website monitored here, counted <AppTime :at="f.at" format="short" />. <NuxtLink to="/summary">See the scores</NuxtLink></p>
    <ul>
      <li>
        <p class="big">{{ fmtInt(f.pages) }}</p>
        <h3>Web pages tested</h3>
        <p>Every page tested<template v-if="f.since"> since <AppTime :at="f.since" format="date" /></template>. A page that is tested again counts again.</p>
      </li>
      <li>
        <p class="big">{{ fmtInt(f.checks) }}</p>
        <h3>Accessibility checks made</h3>
        <p>One check is one WCAG 2.1 A or AA requirement on one page. Each ends as passed, failed, or referred to a person.</p>
      </li>
      <li>
        <p class="big">{{ fmtInt(f.scans) }}</p>
        <h3>{{ f.scans === 1 ? "Scan" : "Scans" }} completed</h3>
        <p>A scan reads a whole website, the pages that have changed, or a few chosen pages.</p>
      </li>
      <li>
        <p class="big">{{ fmtInt(f.sites) }}</p>
        <h3>{{ f.sites === 1 ? "Website" : "Websites" }} monitored</h3>
        <p>Each website has one score, made from the results of its pages.</p>
      </li>
      <li>
        <p class="big">{{ fmtInt(f.files) }}</p>
        <h3>{{ f.files === 1 ? "Document" : "Documents" }} found</h3>
        <p>PDF, Word, Excel and PowerPoint files that these websites link to. They are never in a website’s score.</p>
      </li>
      <li>
        <p class="big"><span class="sr-only">{{ f.requirements.tested }} of {{ f.requirements.all }}</span><span aria-hidden="true">{{ f.requirements.tested }}<span class="of">/</span>{{ f.requirements.all }}</span></p>
        <h3>WCAG requirements with automated tests</h3>
        <p>Of the WCAG 2.1 A and AA requirements. A person has to review the other {{ f.requirements.all - f.requirements.tested }}, and most of these {{ f.requirements.tested }} in part.</p>
      </li>
      <li v-if="f.traps">
        <p class="big"><span class="sr-only">{{ f.traps.held }} of {{ f.traps.total }}</span><span aria-hidden="true">{{ f.traps.held }}<span class="of">/</span>{{ f.traps.total }}</span></p>
        <h3>Trap pages judged correctly</h3>
        <p>Test pages built with a known condition, such as a planted fault. The expected result of each is written down, and the scanner must produce it. <NuxtLink to="/proof">See the proof</NuxtLink></p>
      </li>
      <li v-if="f.tests">
        <p class="big">{{ fmtInt(f.tests.passed) }}</p>
        <h3>Tests of the software itself</h3>
        <p>{{ f.tests.passed === f.tests.total ? "All of them passed" : `${fmtInt(f.tests.passed)} of ${fmtInt(f.tests.total)} passed` }} when they were last counted. They are run before each release. <NuxtLink to="/technical#t-tests">How it is tested</NuxtLink></p>
      </li>
      <li>
        <p class="big">100%</p>
        <h3>Open source</h3>
        <p>All of a11yblick’s code is on <a :href="repository" rel="noopener noreferrer">GitHub</a>. Anyone can read it, or run it on a server of their own.</p>
      </li>
    </ul>
  </section>
</template>
