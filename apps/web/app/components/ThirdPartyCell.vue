<script setup lang="ts">
// Third-party content, such as a map, a chart or a video. Two kinds, never
// added up: what fails inside the site's own pages, which is counted in the
// score because visitors meet it there (design §10.6), and the items a person
// has to fix or pass, which are not counted but keep the score from 100 (§10.9).
// The numbers always show; the rest opens.
import type { SiteSummary } from "@a11yblick/db";

const props = defineProps<{ found: SiteSummary["failing"]["thirdParty"]; siteId: number; site: string }>();
const apart = computed(() => props.found.elsewhere);
const list = computed(() => `${sitePath(props.siteId)}/others`);
const HOW = { link: "linked", embed: "shown on a page", both: "linked, and shown on a page" } as const;
type Item = SiteSummary["failing"]["thirdParty"]["elsewhere"]["first"][number];
const what = (c: Item) => (c.name.startsWith(c.kind) ? "" : `${c.service} ${c.kind.toLowerCase()}, `) + HOW[c.how];
const result = (c: Item) => (c.result === "fails" ? `${plural(c.elements, "element")} ${c.elements === 1 ? "fails" : "fail"}` : c.result === "not scanned" ? "not tested" : `${plural(c.questions, "question")} for a person`);
</script>

<template>
  <template v-if="found.elements || !apart.waiting">
    <dd v-if="apart.waiting" class="small kindof">Shown on this site’s pages</dd>
    <dd class="figure" :class="found.elements ? 'tone-third' : ''"><NuxtLink :to="list" class="plain">{{ fmtInt(found.elements) }}<span class="sr-only"> {{ found.elements === 1 ? "element fails" : "elements fail" }} in third-party content on the site’s pages, {{ site }}</span></NuxtLink></dd>
    <dd v-if="found.elements" class="small">{{ found.elements === 1 ? "Element fails" : "Elements fail" }}. <strong>In the score.</strong></dd>
    <dd v-else class="small muted">No failure found in content shown on the site’s pages</dd>
  </template>
  <template v-if="apart.waiting">
    <dd v-if="found.elements" class="small kindof second">For a person to check</dd>
    <dd class="figure tone-third"><NuxtLink :to="list" class="plain">{{ fmtInt(apart.waiting) }}<span class="sr-only"> {{ apart.waiting === 1 ? "item" : "items" }} of third-party content for a person to check, {{ site }}</span></NuxtLink></dd>
    <dd class="small">{{ apart.waiting === 1 ? "Item" : "Items" }} this site links to or shows. <strong>The score cannot reach 100 until {{ apart.waiting === 1 ? "it is" : "each is" }} fixed or passed.</strong></dd>
  </template>
  <dd v-if="found.elements || apart.waiting" class="small">
    <details class="cellmore">
      <summary>Details<span class="sr-only"> of third-party content, {{ site }}</span></summary>
      <template v-if="found.elements">
        <p v-if="apart.waiting" class="kindof">Shown on this site’s pages</p>
        <p>{{ plural(found.elements, "element") }} {{ found.elements === 1 ? "fails" : "fail" }}, on {{ plural(found.pages, "page") }}, in content from {{ found.from.slice(0, 3).join(", ") }}<template v-if="found.from.length > 3"> and {{ fmtInt(found.from.length - 3) }} more</template>.</p>
        <p class="muted">Not in the site’s own code. Only whoever made or supplies this content can fix it.</p>
      </template>
      <template v-if="apart.waiting">
        <p v-if="found.elements" class="kindof">For a person to check</p>
        <p>Automated test: {{ automated({ failing: apart.failing, notScanned: apart.notScanned, noFailure: apart.waiting - apart.failing - apart.notScanned }) }}. <span class="muted">What is only linked is not tested.</span></p>
        <ul class="apart">
          <li v-for="c in apart.first" :key="c.id"><a :href="webAddress(c.url) ?? undefined" rel="noopener noreferrer">{{ c.name }}</a> <span class="muted">({{ what(c) }}): {{ result(c) }}</span></li>
          <li v-if="apart.waiting > apart.first.length"><NuxtLink :to="list">See all {{ fmtInt(apart.waiting) }} items<span class="sr-only"> for a person to check, {{ site }}</span></NuxtLink></li>
        </ul>
        <p v-if="!found.elements" class="muted">No failure found in third-party content shown on the site’s own pages.</p>
      </template>
    </details>
  </dd>
  <dd v-if="apart.passed" class="small"><NuxtLink :to="list">{{ plural(apart.passed, "item") }}</NuxtLink> passed by hand, with {{ apart.passed === 1 ? "a note" : "a note for each" }}.</dd>
  <dd v-if="apart.clear" class="small"><NuxtLink :to="list">{{ plural(apart.clear, "item") }}</NuxtLink> shown on a page, with no failure found by the automated test.</dd>
</template>
