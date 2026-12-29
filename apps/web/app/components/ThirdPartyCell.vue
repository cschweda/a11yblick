<script setup lang="ts">
// What fails in content from another address, such as a map, a chart or a
// video. Two kinds, never added up: what is shown on the site's own pages,
// which is in the score because visitors meet it there (design §10.6), and
// what is published on another service and was tested at its own address,
// which is not (design §10.9). The second is named item by item.
import type { SiteSummary } from "@a11yblick/db";

const props = defineProps<{ found: SiteSummary["failing"]["thirdParty"]; siteId: number; site: string }>();
const MOST = 3;
const apart = computed(() => props.found.elsewhere.failing);
const list = computed(() => `/sites/${props.siteId}/others`);
const HOW = { link: "linked", embed: "shown on a page", both: "linked, and shown on a page" } as const;
</script>

<template>
  <template v-if="found.elements || !apart.length">
    <dd class="figure" :class="found.elements ? 'tone-third' : ''"><NuxtLink :to="list" class="plain">{{ fmtInt(found.elements) }}<span class="sr-only"> third-party content {{ found.elements === 1 ? "issue" : "issues" }} on the site’s pages, {{ site }}</span></NuxtLink></dd>
    <template v-if="found.elements">
      <dd class="small">On {{ plural(found.pages, "page") }}, from {{ found.from.slice(0, 3).join(", ") }}<template v-if="found.from.length > 3"> and {{ fmtInt(found.from.length - 3) }} more</template></dd>
      <dd class="small muted">Not in the site’s own code. Only whoever made or supplies this content can fix it. It counts in the score.</dd>
    </template>
    <dd v-else class="small muted">None found in content shown on the site’s pages</dd>
  </template>
  <template v-if="apart.length">
    <dd v-if="found.elements" class="small"><NuxtLink :to="list">{{ plural(apart.length, "item") }} on other services</NuxtLink> {{ apart.length === 1 ? "fails" : "fail" }} too (not in the score):</dd>
    <template v-else>
      <dd class="figure tone-third"><NuxtLink :to="list" class="plain">{{ fmtInt(apart.length) }}<span class="sr-only"> {{ apart.length === 1 ? "item" : "items" }} on other services with failures, {{ site }}</span></NuxtLink></dd>
      <dd class="small">{{ apart.length === 1 ? "Item on another service that fails" : "Items on other services that fail" }} at {{ apart.length === 1 ? "its" : "their" }} own address (not in the score):</dd>
    </template>
    <dd class="small">
      <ul class="apart">
        <li v-for="c in apart.slice(0, MOST)" :key="c.id"><a :href="webAddress(c.url) ?? undefined" rel="noopener noreferrer">{{ c.name }}</a> <span class="muted">({{ c.name.startsWith(c.kind) ? "" : `${c.service} ${c.kind.toLowerCase()}, ` }}{{ HOW[c.how] }}): {{ plural(c.elements, "element") }} {{ c.elements === 1 ? "fails" : "fail" }}</span></li>
        <li v-if="apart.length > MOST"><NuxtLink :to="list">{{ fmtInt(apart.length - MOST) }} more<span class="sr-only"> items on other services that fail, {{ site }}</span></NuxtLink></li>
      </ul>
    </dd>
    <dd v-if="!found.elements" class="small muted">No failure was found in third-party content shown on the site’s own pages.</dd>
  </template>
  <dd v-if="found.elsewhere.untested" class="small"><NuxtLink :to="list">{{ fmtInt(found.elsewhere.untested) }} {{ apart.length ? "more " : "" }}{{ found.elsewhere.untested === 1 ? "item" : "items" }} on other services<span class="sr-only">, {{ site }}</span></NuxtLink> not tested yet: no result either way.</dd>
</template>
