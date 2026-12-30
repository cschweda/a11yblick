<script setup lang="ts">
// Make, copy and turn off the links to one of a site's reports (design
// §10.6). A link is shown once: only its hash is kept.
import type { auth } from "@a11yblick/db";

const props = defineProps<{ siteId: number; report: "images" | "others"; title: string }>();
const { data, refresh } = await usePageData<{ links: auth.SharedReport[] }>(`/api/sites/${props.siteId}/shared`);
const links = computed(() => data.value.links.filter((l) => l.report === props.report));
const made = ref<{ link: string; expiresAt: string } | null>(null);
const busy = ref(false);
const copied = ref(false);
const error = ref("");
const said = ref("");
const box = ref<HTMLElement | null>(null);

async function act(work: () => Promise<void>) {
  busy.value = true;
  error.value = "";
  said.value = "";
  try {
    await work();
    await refresh();
  } catch (e) {
    error.value = (e as Error).message;
  }
  busy.value = false;
}
const make = () =>
  act(async () => {
    copied.value = false;
    made.value = await api(`/api/sites/${props.siteId}/shared`, { method: "POST", body: { report: props.report } });
    await nextTick();
    box.value?.focus();
  });
const end = (link: auth.SharedReport) =>
  act(async () => {
    await api(`/api/sites/${props.siteId}/shared/${link.id}`, { method: "DELETE" });
    made.value = null;
    said.value = "The link is off. Anyone who opens it is told that it does not work.";
  });
async function copy() {
  if (!made.value) return;
  await navigator.clipboard.writeText(made.value.link);
  copied.value = true;
}
</script>

<template>
  <section class="section panel noprint" aria-labelledby="share-h">
    <h2 id="share-h">{{ title }}</h2>
    <slot />
    <p class="small muted">It shows what is still to fix, so it gets shorter as pages are fixed and scanned again.<template v-if="report === 'others'"> It also lists, by address and title, the pages whose third-party content showed no failure.</template> It says nothing else about the site, and not who made it. Anyone who is given the link can open it and pass it on.</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p><UButton :disabled="busy" @click="make">{{ links.length ? "Create another link" : "Create a link to send" }}</UButton></p>
    <div v-if="made" ref="box" class="notice" tabindex="-1" role="group" aria-label="The new link">
      <p style="margin: 0 0 0.4rem"><strong>The link is ready.</strong> Copy it now: it is not kept, so it cannot be shown again. It works until <AppTime :at="made.expiresAt" format="date" />, unless it is turned off here.</p>
      <p class="mono" style="margin: 0; overflow-wrap: anywhere"><a :href="made.link" target="_blank" rel="noopener">{{ made.link }}<span class="sr-only"> (opens in a new tab)</span></a></p>
      <p style="margin: 0.6rem 0 0"><UButton size="sm" color="neutral" variant="outline" @click="copy">{{ copied ? "Copied" : "Copy the link" }}</UButton></p>
    </div>
    <p role="status">{{ said }}</p>
    <div v-if="links.length" class="tablewrap" tabindex="0" role="group" aria-label="Table: scrolls sideways on a narrow screen">
      <table class="t">
        <caption class="sr-only">Links that work now</caption>
        <thead><tr><th scope="col" class="count">No.</th><th scope="col">Made</th><th scope="col">By</th><th scope="col">Works until</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
        <tbody>
          <tr v-for="(l, nth) in links" :key="l.id">
            <td class="count num">{{ fmtInt(nth + 1) }}</td>
            <th scope="row"><AppTime :at="l.createdAt" /></th>
            <td>{{ l.by }}</td>
            <td><AppTime :at="l.expiresAt" format="date" /></td>
            <td><button type="button" class="linkbutton" :disabled="busy" @click="end(l)">Turn off<span class="sr-only"> link number {{ nth + 1 }}</span></button></td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
