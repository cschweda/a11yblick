<script setup lang="ts">
const help = useHelp();
interface Form {
  settings: { enabled: boolean; contactName: string; contactEmail: string; owner: string; allSites: boolean; proofPages: { siteId: number; url: string; site: string }[] };
  sites: { id: number; name: string; baseUrl: string; shown: boolean }[];
}
const { data, refresh } = await usePageData<Form>("/api/admin/public");
const form = reactive({ ...data.value.settings, sites: data.value.sites.filter((s) => s.shown).map((s) => s.id), proofPages: data.value.settings.proofPages.map((p) => `${p.siteId}:${p.url}`).join("\n") });
const saving = ref(false);
const message = ref("");
const error = ref("");

async function save() {
  saving.value = true;
  message.value = "";
  error.value = "";
  try {
    await api("/api/admin/public", { method: "PUT", body: { ...form, proofPages: chosenPages(form.proofPages) } });
    await refresh();
    message.value = form.enabled ? "Saved. The summary is public." : "Saved. The summary is off: people who are not signed in see only the sign-in page.";
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div>
    <AdminNav title="Public summary" />
    <section class="section grid12">
      <div class="col-4">
        <h2>What it is</h2>
        <p class="muted">One page that anyone can open without signing in. For each site you choose it shows the Automated WCAG 2.1 AA score, when the site was last checked, how many pages were tested, and the score over time.</p>
        <p class="muted">The summary never shows a finding, a page address, an issue count or a download. Everything else in this app still needs a sign-in.</p>
        <p v-if="data.settings.enabled"><NuxtLink to="/summary">Open the public summary</NuxtLink></p>
      </div>
      <div class="col-8">
        <form class="form" @submit.prevent="save">
          <label class="check"><input v-model="form.enabled" type="checkbox" /> <span>Show the public summary to people who are not signed in</span></label>
          <div>
            <label for="owner">Whose sites these are</label>
            <input id="owner" v-model="form.owner" class="inp full" type="text" maxlength="120" autocomplete="organization" />
            <p class="hint">Shown at the top of the page. For example, the agency’s name.</p>
          </div>
          <p v-if="help" class="hint">People who want more are sent to {{ help }}, which this server’s settings name. No person’s name or address is shown.</p>
          <template v-else>
          <div>
            <label for="cname">Contact name</label>
            <input id="cname" v-model="form.contactName" class="inp full" type="text" maxlength="120" autocomplete="name" />
          </div>
          <div>
            <label for="cemail">Contact email</label>
            <input id="cemail" v-model="form.contactEmail" class="inp full" type="email" maxlength="200" autocomplete="email" />
            <p class="hint">The page ends with “Want more, or the detailed findings? Please contact…” and this name and address. They are public.</p>
          </div>
          </template>
          <fieldset style="border: 0; padding: 0; margin: 0">
            <legend style="font-weight: 700; padding: 0; margin-bottom: 0.5rem">Sites on the summary</legend>
            <label class="check"><input v-model="form.allSites" type="checkbox" /> <span>Every site, including any added later</span></label>
            <p class="hint" style="margin-bottom: 0.75rem">With this on, a new site appears on the public page as soon as it is added. Turn it off to choose sites one by one.</p>
            <p v-if="data.sites.length === 0" class="muted">There are no sites yet.</p>
            <label v-for="site in data.sites" v-show="!form.allSites" :key="site.id" class="check"><input v-model="form.sites" type="checkbox" :value="site.id" /> <span>{{ site.name }} <span class="muted small">{{ site.baseUrl }}</span></span></label>
          </fieldset>
          <div>
            <label for="proofpages">Real pages on the Proof page</label>
            <textarea id="proofpages" v-model="form.proofPages" class="inp full mono" rows="6" spellcheck="false" aria-describedby="proofpages-h"></textarea>
            <p id="proofpages-h" class="hint">One address on each line, 12 at most, of pages a scan here has read. The Proof page is public while the summary is. For each page it shows the address, the score, each engine’s own figure, the names of the requirements it fails and a link to cross-check it. It also shows a picture of the page with nothing outlined on it, which the scanner takes the next time it scans that site. It shows no element, code or issue. The site’s name is shown too. If a page is in more than one site here, saving asks which; the number in front of a saved address is its site’s. Include some that fail: a list of nothing but 100s convinces nobody.</p>
            <ul v-if="data.settings.proofPages.length" class="plainlist small"><li v-for="p in data.settings.proofPages" :key="`${p.siteId}:${p.url}`">Shown as <strong>{{ p.site }}</strong>: <span class="mono">{{ p.url }}</span></li></ul>
          </div>
          <div><UButton type="submit" :loading="saving">Save</UButton></div>
          <p v-if="message" class="notice" role="status">{{ message }}</p>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
        </form>
      </div>
    </section>
  </div>
</template>
