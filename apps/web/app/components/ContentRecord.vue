<script setup lang="ts">
// Content on other services on a site's record (design §10.9): what a person
// passed on its author's word, and how much still waits for that.
import type { ElsewhereItem } from "@a11yblick/db";

const props = defineProps<{ siteId: number; items: (ElsewhereItem & { called: string })[] }>();
const passed = computed(() => props.items.filter((c) => c.verified));
const waiting = computed(() => props.items.length - passed.value.length);
</script>

<template>
  <section v-if="items.length" class="section panel panel-third" aria-labelledby="content-h">
    <h2 id="content-h">Content on other services</h2>
    <p>The site links to, or shows, {{ plural(items.length, "item") }} published on another service, such as a story map, a dashboard or a video. {{ passed.length ? `${fmtInt(passed.length)} ${passed.length === 1 ? "was" : "were"} passed by hand, on the word of ${passed.length === 1 ? "its author" : "their authors"}` : "None was passed by hand" }}, and {{ fmtInt(waiting) }} {{ waiting === 1 ? "waits" : "wait" }} for that. A pass records what the author confirmed. It is not a result of a test, and none of this is in the score. <NuxtLink :to="`${sitePath(siteId)}/others#else-h`" class="noprint">Every item</NuxtLink></p>
    <div v-if="passed.length" class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Content on other services passed by hand on its author’s word</caption>
        <thead><tr><th scope="col" class="count">No.</th><th scope="col">Content</th><th scope="col">What its author confirmed</th><th scope="col">Author</th><th scope="col">Passed by</th><th scope="col">When</th></tr></thead>
        <tbody>
          <tr v-for="(c, nth) in passed" :key="c.id">
            <td class="count num">{{ fmtInt(nth + 1) }}</td>
            <th scope="row" class="rep-urls" style="font-weight: 400"><div>{{ c.called }}</div><a :href="webAddress(c.url) ?? undefined" rel="noopener noreferrer">{{ c.url }}</a></th>
            <td class="wide" style="white-space: pre-line; overflow-wrap: anywhere">{{ c.verified!.said }}</td>
            <td style="overflow-wrap: anywhere">{{ c.verified!.author }}</td>
            <td style="overflow-wrap: anywhere">{{ c.verified!.by }}</td>
            <td><AppTime :at="c.verified!.at" /></td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
