<script setup lang="ts">
// How this was built: who made which part, what is not covered, how to check
// it without us, and that an AI assistant helped to write it. The words are
// in utils/built.ts, shared with a11yblick.com; the numbers are from
// rule-map/proof.json. Nothing here is this instance's data (design §10.5).
import { BUILT_LEDE, BUILT_TITLE, built, builtPieces } from "../utils/built";
import type { BuiltCounts } from "../utils/built";
useHead({ title: `${BUILT_TITLE} · a11yblick` });
const { data } = await usePageData<{ version: string; proof: BuiltCounts | null }>("/api/public/trust");
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const sections = computed(() => (data.value.proof ? built(data.value.proof, day) : []));
const Words = (props: { text: string }) =>
  builtPieces(props.text).map((p) => (p.href?.startsWith("/") ? h(resolveComponent("NuxtLink"), { to: p.href }, () => p.text) : p.href ? h("a", { href: p.href, rel: "noopener noreferrer" }, p.text) : p.strong ? h("strong", p.text) : p.text));
Words.props = ["text"];
</script>

<template>
  <div>
    <div style="padding: 2.25rem 0 1.5rem">
      <p class="label">a11yblick · version {{ data.version }}</p>
      <h1>{{ BUILT_TITLE }}</h1>
      <p class="lede" style="margin-top: 1rem">{{ BUILT_LEDE }}</p>
    </div>
    <p v-if="!sections.length">This page needs the software’s own test results, and this copy has none.</p>
    <section v-for="s in sections" :id="s.id" :key="s.id" class="section grid12" :aria-labelledby="`b-${s.id}`">
      <div class="col-4"><h2 :id="`b-${s.id}`">{{ s.title }}</h2></div>
      <div class="col-8">
        <p v-for="t in s.paragraphs" :key="t"><Words :text="t" /></p>
        <div v-if="s.table" class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
          <table class="t">
            <caption class="sr-only">{{ s.table.caption }}</caption>
            <thead><tr><th scope="col" class="count">No.</th><th v-for="t in s.table.head" :key="t" scope="col">{{ t }}</th></tr></thead>
            <tbody>
              <tr v-for="([part, by, does], i) in s.table.rows" :key="part"><td class="count num">{{ i + 1 }}</td><th scope="row"><Words :text="part" /></th><td>{{ by }}</td><td>{{ does }}</td></tr>
            </tbody>
          </table>
        </div>
        <ul v-if="s.list" class="plainlist"><li v-for="t in s.list" :key="t"><Words :text="t" /></li></ul>
        <ol v-if="s.steps" style="list-style: decimal; padding-left: 1.4rem; max-width: 68ch"><li v-for="t in s.steps" :key="t" style="margin-bottom: 0.5rem"><Words :text="t" /></li></ol>
        <p v-for="t in s.after" :key="t" style="margin-top: 1rem"><Words :text="t" /></p>
      </div>
    </section>
  </div>
</template>
