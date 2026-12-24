<script setup lang="ts">
import { retention } from "../../../../a11yblick.config.ts";
import type { SpotCheck } from "@a11yblick/db";
import type CheckResult from "../components/CheckResult.vue";

// Check one page that belongs to no site (design §6.2).
useHead({ title: "Check one page · a11yblick" });
const { data, refresh } = await usePageData<{ checks: SpotCheck[] }>("/api/checks");
const url = ref("");
const heading = ref<HTMLElement | null>(null);
const shown = ref<InstanceType<typeof CheckResult> | null>(null);
const { error, check, busy, ask, open, progress } = usePageCheck("/api/checks", () => {
  (shown.value ?? heading.value)?.focus();
  void refresh();
});
// A result has an address of its own: to come back to, or to reload.
const route = useRoute();
const router = useRouter();
onMounted(() => {
  const id = Number(route.query.id);
  if (Number.isInteger(id) && id > 0) void open(id);
});
watch(() => check.value?.id, (id) => {
  if (id && String(id) !== route.query.id) void router.replace({ query: { id } });
});
const result = computed(() => (check.value?.state === "done" ? (check.value.result as InstanceType<typeof CheckResult>["$props"]["result"]) : null));
</script>

<template>
  <div>
    <div style="padding: 2.25rem 0 1.5rem"><h1>Check one page</h1></div>
    <section class="section panel grid12">
      <div class="col-5">
        <p class="lede">Test any public web page now, with both engines, and see its score and every finding.</p>
        <p class="muted">The page does not have to belong to a site here. Nothing is added to any site: no score, list or history changes. Only you see the result, and it is deleted after {{ plural(retention.spotCheckDays, "day") }}.</p>
        <p class="muted">A page behind a sign-in, on a private network, or that its site’s robots.txt closes to programs cannot be checked.</p>
      </div>
      <form class="col-7 form" style="max-width: none" @submit.prevent="ask(url)">
        <div class="field">
          <label for="url">Page address</label>
          <input id="url" v-model="url" class="inp full mono" type="url" required placeholder="https://www.example.gov/page/" />
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div><UButton type="submit" size="lg" :disabled="busy">Check the page</UButton></div>
        <p role="status" class="small muted">{{ progress }}</p>
      </form>
    </section>

    <section v-if="check && check.state === 'failed'" class="section panel">
      <h2 ref="heading" tabindex="-1">The page could not be checked</h2>
      <p class="mono"><OpenPage :url="check.url" whole /></p>
      <p class="error">{{ check.error }}</p>
    </section>

    <CheckResult v-if="result" ref="shown" :result="result" :site-id="null" />

    <section v-if="data.checks.length" class="section panel" aria-labelledby="recent-h">
      <h2 id="recent-h">Your recent checks</h2>
      <ul style="list-style: none; padding: 0">
        <li v-for="c in data.checks" :key="c.id" class="small" style="padding: 0.5rem 0; border-bottom: 1px solid var(--rule)">
          <span class="mono" style="overflow-wrap: anywhere">{{ c.url }}</span> <OpenPage :url="c.url" /> · <StateWord :value="c.state" /> · <AppTime :at="c.createdAt" format="short" /><template v-if="c.state === 'done' || c.state === 'failed'"> · <button type="button" class="linkbutton" :disabled="busy" @click="open(c.id)">See the result<span class="sr-only">: {{ c.url }}</span></button></template>
        </li>
      </ul>
    </section>
  </div>
</template>
