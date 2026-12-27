<script setup lang="ts">
// The notice that automated testing is only part of a review (design §11). It
// stands wherever a score does: whole, or `brief`, one paragraph with a link
// to the whole. Its words are in a11yblick.config.ts, its counts in
// rule-map/coverage.json, written from the rule map.
import config from "../../../../a11yblick.config.ts";
import coverage from "../../../../rule-map/coverage.json";
withDefaults(defineProps<{ brief?: boolean; /** where the whole notice stands; null: no link */ to?: string | null }>(), { brief: false, to: "/trust#human" });
const h = config.instance.what.human;
const none = coverage.untested.length;
</script>

<template>
  <p v-if="brief" class="human-brief"><span class="human-mark" aria-hidden="true">⚠</span><span><strong>{{ h.heading }}</strong> Of {{ coverage.criteria }} WCAG 2.1 A and AA requirements, {{ none }} are not addressed by the automated tests behind this score, and most of the others are tested only in part. Review by a person includes listening to the pages with a screen reader, such as NVDA or JAWS.<template v-if="to">{{ " " }}<NuxtLink :to="to">What a person must review</NuxtLink></template></span></p>
  <section v-else id="human" class="human" aria-labelledby="human-h">
    <h2 id="human-h" class="human-h"><span class="human-mark" aria-hidden="true">⚠</span><span>{{ h.heading }}</span></h2>
    <div class="human-body">
      <p>{{ h.text }}</p>
      <div class="human-bar" aria-hidden="true"><span :style="{ flexGrow: coverage.tested }" /><span :style="{ flexGrow: none }" /></div>
      <div class="human-parts">
        <div data-kind="tested">
          <p class="human-n">{{ coverage.tested }} of {{ coverage.criteria }} requirements</p>
          <p><strong>{{ h.testedTitle }}</strong></p>
          <p>{{ h.tested }}</p>
        </div>
        <div data-kind="untested">
          <p class="human-n">{{ none }} of {{ coverage.criteria }} requirements</p>
          <p><strong>{{ h.untestedTitle }}</strong></p>
          <p>{{ h.untested }}</p>
        </div>
      </div>
      <div class="human-two">
      <div>
      <p>{{ h.judgment }}</p>
      <div class="human-reader">
        <p><strong>{{ h.reader.title }}</strong></p>
        <p>{{ h.reader.text }}</p>
        <p>{{ h.reader.voicecap }} <a :href="h.reader.url" rel="noopener noreferrer">{{ h.reader.name }}</a></p>
      </div>
      </div>
      <div>
      <details>
        <summary>The {{ none }} requirements that a person must evaluate in full</summary>
        <ul class="human-list small"><li v-for="c in coverage.untested" :key="c.id"><span class="num">{{ c.id }}</span> {{ c.title }} ({{ c.level }})</li></ul>
      </details>
      <p class="small">A requirement is one WCAG 2.1 Level A or AA success criterion. 4.1.1 Parsing is not counted: the W3C now considers it always satisfied for HTML.</p>
      <ul class="human-src small"><li v-for="s in h.sources" :key="s.url">{{ s.text }} <a :href="s.url" rel="noopener noreferrer">{{ s.name }}</a></li></ul>
      </div>
      </div>
    </div>
  </section>
</template>
