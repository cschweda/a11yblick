<script setup lang="ts">
// Content from another address, such as a map, a chart or a video. Two kinds,
// never added up: what fails in content shown on the site's own pages, which
// is in the score because visitors meet it there (design §10.6), and the items
// published on another service, which are not (design §10.9). Those are named,
// whatever a test said of them: the author has to be able to find them.
import type { SiteSummary } from "@a11yblick/db";

const props = defineProps<{ found: SiteSummary["failing"]["thirdParty"]; siteId: number; site: string }>();
const apart = computed(() => props.found.elsewhere);
const list = computed(() => `/sites/${props.siteId}/others`);
const HOW = { link: "linked", embed: "shown on a page", both: "linked, and shown on a page" } as const;
type Item = SiteSummary["failing"]["thirdParty"]["elsewhere"]["first"][number];
const what = (c: Item) => (c.name.startsWith(c.kind) ? "" : `${c.service} ${c.kind.toLowerCase()}, `) + HOW[c.how];
const result = (c: Item) => (c.result === "fails" ? `${plural(c.elements, "element")} ${c.elements === 1 ? "fails" : "fail"}` : c.result === "not scanned" ? "not scanned, needs a manual check" : "no failure found by the automated tests");
</script>

<template>
  <template v-if="found.elements || !apart.items">
    <dd class="figure" :class="found.elements ? 'tone-third' : ''"><NuxtLink :to="list" class="plain">{{ fmtInt(found.elements) }}<span class="sr-only"> {{ found.elements === 1 ? "element fails" : "elements fail" }} in third-party content on the site’s pages, {{ site }}</span></NuxtLink></dd>
    <template v-if="found.elements">
      <dd class="small">{{ found.elements === 1 ? "Element fails" : "Elements fail" }} on {{ plural(found.pages, "page") }}, from {{ found.from.slice(0, 3).join(", ") }}<template v-if="found.from.length > 3"> and {{ fmtInt(found.from.length - 3) }} more</template></dd>
      <dd class="small muted">Not in the site’s own code. Only whoever made or supplies this content can fix it. It counts in the score.</dd>
    </template>
    <dd v-else class="small muted">No failure found in content shown on the site’s pages</dd>
  </template>
  <template v-if="apart.items">
    <dd v-if="found.elements" class="small"><NuxtLink :to="list">{{ plural(apart.items, "item") }} on other services</NuxtLink> (not in the score)</dd>
    <template v-else>
      <dd class="figure tone-third"><NuxtLink :to="list" class="plain">{{ fmtInt(apart.items) }}<span class="sr-only"> {{ apart.items === 1 ? "item" : "items" }} on other services, {{ site }}</span></NuxtLink></dd>
      <dd class="small">{{ apart.items === 1 ? "Item" : "Items" }} on other services, linked or shown (not in the score)</dd>
    </template>
    <dd v-if="apart.failing || apart.notScanned" class="small"><template v-if="apart.failing"><strong>{{ fmtInt(apart.failing) }} {{ apart.failing === 1 ? "fails" : "fail" }}</strong> the automated tests. </template><template v-if="apart.notScanned"><strong>{{ fmtInt(apart.notScanned) }} not scanned:</strong> {{ apart.notScanned === 1 ? "needs" : "need" }} a manual check.</template></dd>
    <dd class="small">
      <ul class="apart">
        <li v-for="c in apart.first" :key="c.id"><a :href="webAddress(c.url) ?? undefined" rel="noopener noreferrer">{{ c.name }}</a> <span class="muted">({{ what(c) }}): {{ result(c) }}</span></li>
        <li v-if="apart.items > apart.first.length"><NuxtLink :to="list">{{ fmtInt(apart.items - apart.first.length) }} more<span class="sr-only"> on other services, {{ site }}</span></NuxtLink></li>
      </ul>
    </dd>
    <dd v-if="!found.elements" class="small muted">No failure found in third-party content shown on the site’s own pages.</dd>
  </template>
</template>
