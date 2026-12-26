<script setup lang="ts">
import type { SpotCheck } from "@a11yblick/db";
import type CheckResult from "../../../components/CheckResult.vue";

const id = Number(useRoute().params.id);
const route = useRoute();
type Shown = { site: { id: number; name: string; baseUrl: string }; canEdit: boolean; spotChecks: SpotCheck[] };
// Coming from the overview, what it has loaded holds all of this: it is used, and so kept for the way back.
// From anywhere else only this is read: working out the overview of a large site takes seconds.
const { data: overview } = useNuxtData<Shown>(overviewKey(id));
const { data } = await (overview.value ? usePageData<Shown>(`/api/sites/${id}`, undefined, overviewKey(id)) : usePageData<Shown>(`/api/sites/${id}/check`));
const url = ref(typeof route.query.url === "string" ? route.query.url : "");
const heading = ref<HTMLElement | null>(null);
const shown = ref<InstanceType<typeof CheckResult> | null>(null);
const { error, check, busy, ask, progress } = usePageCheck(`/api/sites/${id}/check`, () => (shown.value ?? heading.value)?.focus());
const result = computed(() => (check.value?.state === "done" ? (check.value.result as InstanceType<typeof CheckResult>["$props"]["result"]) : null));
</script>

<template>
  <div>
    <SiteHead :site="data.site" title="Check a page" />
    <section class="section panel grid12">
      <div class="col-5">
        <p class="lede">Test one page of this site now, with both engines, and see the result in under a minute.</p>
        <p class="muted">Use it to see whether a fix worked. It is a look, not a scan: nothing it finds changes the score, the issue list or the history. Those move at the next completed scan.</p>
      </div>
      <form v-if="data.canEdit" class="col-7 form" style="max-width: none" @submit.prevent="ask(url)">
        <div class="field">
          <label for="url">Page address</label>
          <input id="url" v-model="url" class="inp full mono" type="url" required :placeholder="data.site.baseUrl" />
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div><UButton type="submit" size="lg" :disabled="busy">Check the page</UButton></div>
        <p role="status" class="small muted">{{ progress }}</p>
      </form>
      <p v-else class="col-7 notice-quiet">Checking a page needs the editor role on this site.</p>
    </section>

    <section v-if="check && check.state === 'failed'" class="section panel">
      <h2 ref="heading" tabindex="-1">The page could not be checked</h2>
      <p class="error">{{ check.error }}</p>
    </section>

    <CheckResult v-if="result" ref="shown" :result="result" :site-id="id" />

    <section v-if="!check && data.spotChecks.length" class="section panel" aria-labelledby="recent-h">
      <h2 id="recent-h">Recent checks</h2>
      <ul style="list-style: none; padding: 0">
        <li v-for="c in data.spotChecks" :key="c.id" class="small" style="padding: 0.5rem 0; border-bottom: 1px solid var(--rule)">
          <span class="mono" style="overflow-wrap: anywhere"><OpenPage :url="c.url" whole /></span> · <StateWord :value="c.state" /> · <AppTime :at="c.createdAt" format="short" /> · {{ c.requestedBy }}
        </li>
      </ul>
    </section>
  </div>
</template>
