<script setup lang="ts">
interface Sched { every: "day" | "week" | "month"; hour: number; weekday?: number; day?: number }
interface Settings {
  name: string; slug: string; baseUrl: string; sitemapUrls: string[]; include: string[]; exclude: string[]; pageCap: number | null; depthCap: number | null;
  contentSelector: string | null; pressFirst: string | null; crawlDelayMs: number; hashRouting: boolean; staleDays: number; robotsOverride: boolean; robotsReason: string; alsoShow: string[]; tags: string[];
  schedules: { full?: Sched; incremental?: Sched };
}
const id = useSiteId();
const route = useRoute();
const { data, refresh } = await usePageData<{ canEdit: boolean; isAdmin: boolean; isSuper: boolean; fileNames: boolean; passworded: boolean; ownPictureAt: number | null; neverScanned: boolean; rebuildProject: string | null; rebuildHooked: boolean; settings: Settings; timeZone: string }>(`/api/sites/${id}/settings`);
const s = data.value.settings;
const { origin } = new URL(s.baseUrl);
const site = computed(() => ({ id, name: data.value.settings.name, baseUrl: data.value.settings.baseUrl }));
const off = !data.value.isAdmin;

const form = reactive({
  name: s.name,
  slug: s.slug,
  sitemapUrls: s.sitemapUrls.join("\n"),
  include: s.include.join("\n"),
  exclude: s.exclude.join("\n"),
  pageCap: s.pageCap === null ? "" : String(s.pageCap),
  depthCap: s.depthCap === null ? "" : String(s.depthCap),
  contentSelector: s.contentSelector ?? "",
  pressFirst: s.pressFirst ?? "",
  crawlDelayMs: String(s.crawlDelayMs),
  staleDays: String(s.staleDays),
  hashRouting: s.hashRouting,
  robotsOverride: s.robotsOverride,
  robotsReason: s.robotsReason,
  showAaa: s.alsoShow.includes("aaa"),
  showOther: s.alsoShow.includes("other"),
  tags: [...s.tags],
  fileNames: data.value.fileNames,
});
const sched = (x?: Sched) => reactive({ on: !!x, every: x?.every ?? "week", hour: x?.hour ?? 2, weekday: x?.weekday ?? 0, day: x?.day ?? 1 });
const full = sched(s.schedules.full);
// A site that has not been set up yet is offered a nightly look at what changed; saving keeps it.
const unset = data.value.neverScanned && !s.schedules.full && !s.schedules.incremental;
const incremental = sched(s.schedules.incremental ?? (unset ? { every: "day", hour: 3 } : undefined));
const out = (x: ReturnType<typeof sched>): Sched | undefined => (x.on ? { every: x.every, hour: Number(x.hour), ...(x.every === "week" ? { weekday: Number(x.weekday) } : {}), ...(x.every === "month" ? { day: Number(x.day) } : {}) } : undefined);
const split = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);

const error = ref("");
// Kept while the screen moves to its new address.
const saved = useState(`settings-saved-${id}`, () => "");
onBeforeUnmount(() => {
  if (!moving) saved.value = "";
});
let moving = false;
const busy = ref(false);
async function save() {
  busy.value = true;
  error.value = "";
  saved.value = "";
  try {
    const schedules: Record<string, Sched> = {};
    const f = out(full);
    const i = out(incremental);
    if (f) schedules.full = f;
    if (i) schedules.incremental = i;
    const { changed } = await api<{ changed: string[] }>(`/api/sites/${id}/settings`, {
      method: "PUT",
      body: {
        name: form.name, slug: form.slug, sitemapUrls: split(form.sitemapUrls), include: split(form.include), exclude: split(form.exclude),
        pageCap: form.pageCap === "" ? null : Number(form.pageCap), depthCap: form.depthCap === "" ? null : Number(form.depthCap),
        contentSelector: form.contentSelector, pressFirst: form.pressFirst, crawlDelayMs: Number(form.crawlDelayMs), staleDays: Number(form.staleDays), hashRouting: form.hashRouting, fileNames: form.fileNames, tags: form.tags, schedules, alsoShow: [...(form.showAaa ? ["aaa"] : []), ...(form.showOther ? ["other"] : [])],
        ...(data.value.isAdmin ? { robotsOverride: form.robotsOverride, robotsReason: form.robotsReason } : {}),
      },
    });
    saved.value = !changed.length ? "Nothing was changed." : changed.includes("slug") ? `Saved. The addresses of this site’s screens have the new short name.${changed.length > 1 ? " Changes to scanning apply from the next scan." : ""}` : changed.every((c) => c === "also_show") ? "Saved. It applies now, on every screen of this site." : changed.every((c) => c === "tags") ? "Saved. The Sites screen shows it now." : changed.every((c) => c.startsWith("file names")) ? "Saved. The public summary shows it within seconds." : "Saved. Changes to scanning apply from the next scan.";
    await refresh();
    form.slug = data.value.settings.slug;
    if (changed.includes("slug")) {
      await readSiteNames();
      moving = true;
      await navigateTo({ path: `${sitePath(id)}/settings`, query: route.query }, { replace: true });
    }
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

// The first scan: what is filled in is saved, then every page is scanned.
const first = computed(() => data.value.neverScanned && data.value.isAdmin);
const settingsForm = ref<HTMLFormElement | null>(null);
async function scanNow() {
  if (busy.value || !settingsForm.value?.reportValidity()) return;
  await save();
  if (error.value) return;
  busy.value = true;
  try {
    await api(`/api/sites/${id}/scan`, { method: "POST", body: { type: "full" } });
    await navigateTo(sitePath(id));
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

// Rebuilding on Netlify: saved by itself, because the webhook is never sent back to be saved again.
const hook = ref("");
const project = ref(data.value.rebuildProject ?? "");
const hookSaid = ref("");
// Not entered yet: Netlify may tell it for this site's address. Nothing is saved until the form is.
const projectFound = ref(false);
onMounted(async () => {
  if (!data.value.isSuper || data.value.rebuildProject) return;
  const { project: found } = await api<{ project: string | null }>(`/api/sites/${id}/rebuild-project`).catch(() => ({ project: null }));
  if (!found || project.value) return;
  project.value = found;
  projectFound.value = true;
});
const hookError = ref("");
async function saveHook(remove = false) {
  hookSaid.value = "";
  hookError.value = "";
  try {
    await api(`/api/sites/${id}/rebuild-hook`, { method: "PUT", body: remove ? { remove } : { hook: hook.value, project: project.value } });
    hook.value = "";
    await refresh();
    hookSaid.value = remove ? "The webhook was removed, and the rebuild button is gone from this site’s overview. The project ID was kept." : data.value.rebuildHooked ? "Saved. The rebuild button is on this site’s overview." : "The project ID is saved. The rebuild button appears once a webhook is saved too.";
  } catch (e) {
    hookError.value = (e as Error).message;
  }
}

async function passwordChanged() {
  await refresh();
  form.fileNames = data.value.fileNames;
}

const confirm = ref("");
const deleteError = ref("");
// It cannot be undone, so the password is asked for again.
const who = useTemplateRef<{ sure: <T>(work: () => Promise<T>) => Promise<T> }>("who");
async function remove() {
  deleteError.value = "";
  try {
    await who.value!.sure(() => api(`/api/sites/${id}`, { method: "DELETE", body: { confirm: confirm.value } }));
    await navigateTo("/");
  } catch (e) {
    deleteError.value = (e as Error).message;
  }
}
const HOURS = Array.from({ length: 24 }, (_, h) => h);
</script>

<template>
  <div>
    <SiteHead :site="site" title="Settings" />
    <ConfirmPerson v-if="data.isSuper" ref="who" />
    <section v-if="first" class="firstscan" aria-labelledby="first-h">
      <div>
        <h2 id="first-h">{{ route.query.new ? "The site was added. Scan it now?" : "This site has not been scanned yet" }}</h2>
        <p>Fill in the details below first if you like. Scan now saves them, then starts a full scan of every page.</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
      </div>
      <UButton type="button" size="xl" :disabled="busy" @click="scanNow">Scan now</UButton>
    </section>
    <NeedsLevel v-if="off" can="You can read these settings. Changing them" level="Admin" style="margin-top: 1.75rem" />

    <form ref="settingsForm" :class="{ locked: off }" @submit.prevent="save">
      <section class="section panel grid12" aria-labelledby="s-site">
        <div class="col-4"><h2 id="s-site">The site</h2></div>
        <div class="col-8 form">
          <div class="field"><label for="name">Name</label><input id="name" v-model="form.name" class="inp full" required maxlength="200" :disabled="off" /></div>
          <div class="field">
            <label for="slug">Short name, in the address of its screens</label>
            <input id="slug" v-model="form.slug" class="inp mono" required maxlength="40" autocapitalize="none" autocorrect="off" spellcheck="false" aria-describedby="slug-hint" :disabled="off" />
            <p id="slug-hint" class="hint">The screens of this site are at <span class="mono" style="overflow-wrap: anywhere">{{ `${sitePath(id)}/…` }}</span>. Small letters, digits and dashes. After a change, a bookmark with the old short name no longer works; one with the site’s number, <span class="mono">/sites/{{ id }}</span>, always does.</p>
            <p class="hint">While the site is on the public summary, its own public page is at <span class="mono" style="overflow-wrap: anywhere">/summary/{{ form.slug }}</span>. If a website links to that page, change the link there too when you change this name.</p>
          </div>
          <div class="field">
            <span class="legend">Address</span>
            <p class="mono" style="margin: 0"><OpenPage :url="s.baseUrl" whole /></p>
            <p class="hint">The address cannot be changed: results belong to it. For a different address, add a new site.</p>
          </div>
          <fieldset class="stack" aria-describedby="tags-h">
            <legend class="h3">Tags</legend>
            <label v-for="t in SITE_TAGS" :key="t.id" class="check"><input v-model="form.tags" type="checkbox" :value="t.id" :disabled="off" /> <span><strong>{{ t.label }}</strong>: {{ t.what }}</span></label>
            <p id="tags-h" class="hint">One or more, or none. They stand on the site’s card, and a click on one lists only the sites that have it. While the site is on the public summary, anyone can see its tags there. No scan and no score depends on them.</p>
          </fieldset>
        </div>
      </section>

      <section class="section panel grid12" aria-labelledby="s-names">
        <div class="col-4">
          <h2 id="s-names">Files on the public summary</h2>
          <p class="small muted">Anyone can open the public summary without signing in.</p>
        </div>
        <div class="col-8 form">
          <label class="check"><input v-model="form.fileNames" type="checkbox" :disabled="off || data.passworded" aria-describedby="names-h" /> Show detailed file information on public summary</label>
          <p id="names-h" class="hint">On: the public summary gives the name of each file this site links to, with a link that opens it. Off: it gives only how many files there are, and how many are local and how many external. <strong>Turn this off for an intranet,</strong> or for any site whose files are not for the public. People who are signed in see every file either way.<template v-if="data.passworded"> <strong>It is off while a site password is saved.</strong></template></p>
        </div>
      </section>

      <section class="section panel grid12" aria-labelledby="s-show">
        <div class="col-4">
          <h2 id="s-show">Which guidelines to show</h2>
          <p class="muted small">For everyone who can see this site, on every screen, report and download.</p>
        </div>
        <div class="col-8 form">
          <fieldset class="stack" aria-describedby="show-h">
            <legend class="h3">WCAG 2.1</legend>
            <label class="check"><input type="checkbox" checked disabled /> <span><strong>Level A</strong>: always shown, and counts toward the score</span></label>
            <label class="check"><input type="checkbox" checked disabled /> <span><strong>Level AA</strong>: always shown, and counts toward the score</span></label>
            <label class="check"><input v-model="form.showAaa" type="checkbox" :disabled="off" /> <span><strong>Level AAA</strong>: stricter advice, not required for level AA</span></label>
          </fieldset>
          <fieldset class="stack" aria-describedby="show-h">
            <legend class="h3">Beyond WCAG 2.1</legend>
            <label class="check"><input v-model="form.showOther" type="checkbox" :disabled="off" /> <span><strong>WCAG 2.2 and best practices</strong>: not required for WCAG 2.1 level AA</span></label>
          </fieldset>
          <p id="show-h" class="hint">Levels A and AA are the standard the score is about. The rest is recorded at every scan and never counts, so ticking a box later shows what is already there. Nothing here changes the score.</p>
        </div>
      </section>

      <section class="section panel grid12" aria-labelledby="s-when">
        <div class="col-4">
          <h2 id="s-when">Schedule</h2>
          <p class="muted small">Times are in the instance's time zone, {{ data.timeZone }}. If two sites are due at once they are scanned one after the other.</p>
        </div>
        <div class="col-8 form">
          <fieldset v-for="(x, key) in { full, incremental }" :key="key" class="stack">
            <legend class="h3">{{ key === "full" ? "Full scan: every page" : "Incremental scan: new and changed pages" }}</legend>
            <label class="check"><input v-model="x.on" type="checkbox" :disabled="off" /> On a schedule</label>
            <div v-if="x.on" style="display: flex; flex-wrap: wrap; gap: 0.75rem 1rem">
              <div class="field"><label :for="`${key}-every`">How often</label>
                <select :id="`${key}-every`" v-model="x.every" class="sel" :disabled="off"><option value="day">Every day</option><option value="week">Every week</option><option value="month">Every month</option></select></div>
              <div v-if="x.every === 'week'" class="field"><label :for="`${key}-weekday`">Day</label>
                <select :id="`${key}-weekday`" v-model="x.weekday" class="sel" :disabled="off"><option v-for="(d, n) in WEEKDAYS" :key="d" :value="n">{{ d }}</option></select></div>
              <div v-if="x.every === 'month'" class="field"><label :for="`${key}-day`">Day of the month</label>
                <select :id="`${key}-day`" v-model="x.day" class="sel" :disabled="off"><option v-for="n in 28" :key="n" :value="n">{{ n }}</option></select></div>
              <div class="field"><label :for="`${key}-hour`">Starting at</label>
                <select :id="`${key}-hour`" v-model="x.hour" class="sel" :disabled="off"><option v-for="h in HOURS" :key="h" :value="h">{{ hourWord(h) }}</option></select></div>
            </div>
          </fieldset>
        </div>
      </section>

      <section class="section panel grid12" aria-labelledby="s-scope">
        <div class="col-4">
          <h2 id="s-scope">Which pages</h2>
          <p class="muted small">Pages are found from the sitemap and by following links from the address, on the same host.</p>
        </div>
        <div class="col-8 form">
          <div class="field"><label for="sitemaps">Sitemap addresses</label><textarea id="sitemaps" v-model="form.sitemapUrls" class="inp mono" :disabled="off" aria-describedby="sitemaps-h" /><p id="sitemaps-h" class="hint">One on each line. Leave empty to use the one robots.txt names, or /sitemap.xml.</p></div>
          <div class="field"><label for="include">Only pages matching</label><textarea id="include" v-model="form.include" class="inp mono" :disabled="off" aria-describedby="include-h" /><p id="include-h" class="hint">Path patterns, one on each line, such as <span class="mono">/services/*</span>. Leave empty for the whole site.</p></div>
          <div class="field"><label for="exclude">Never pages matching</label><textarea id="exclude" v-model="form.exclude" class="inp mono" :disabled="off" /></div>
          <div style="display: flex; flex-wrap: wrap; gap: 1rem">
            <div class="field"><label for="cap">Most pages</label><input id="cap" v-model="form.pageCap" class="inp" inputmode="numeric" style="width: 8rem" :disabled="off" aria-describedby="cap-h" /></div>
            <div class="field"><label for="depth">Most links deep</label><input id="depth" v-model="form.depthCap" class="inp" inputmode="numeric" style="width: 8rem" :disabled="off" aria-describedby="cap-h" /></div>
          </div>
          <p id="cap-h" class="hint" style="margin-top: -0.75rem">Empty means the instance's default. A scan that reaches a limit says so.</p>
          <label class="check"><input v-model="form.hashRouting" type="checkbox" :disabled="off" /> <span>This site's pages are told apart by the part of the address after <span class="mono">#</span> (older single-page apps)</span></label>
        </div>
      </section>

      <section class="section panel grid12" aria-labelledby="s-how">
        <div class="col-4"><h2 id="s-how">How it is read</h2></div>
        <div class="col-8 form">
          <div class="field"><label for="selector">Where the content is</label><input id="selector" v-model="form.contentSelector" class="inp full mono" :disabled="off" placeholder="main" aria-describedby="selector-h" /><p id="selector-h" class="hint">A CSS selector for the part of each page that editors write. Issues inside it are labelled “likely content”; issues outside it, or on most pages, “likely code”. Empty: the page's <span class="mono">main</span> landmark.</p></div>
          <div class="field"><label for="press">Button to press first</label><input id="press" v-model="form.pressFirst" class="inp full" maxlength="200" :disabled="off" aria-describedby="press-h" /><p id="press-h" class="hint">Only for a site whose pages open with a box in front, such as a welcome message, that has to be closed before the page can be used. Type the words on the button that closes it, exactly as they are, such as <span class="mono">No thanks</span>. a11yblick presses that button and then tests the page. It presses no other button, and only in such a box. Empty: nothing is pressed.</p></div>
          <div style="display: flex; flex-wrap: wrap; gap: 1rem">
            <div class="field"><label for="delay">Pause between pages, in milliseconds</label><input id="delay" v-model="form.crawlDelayMs" class="inp" inputmode="numeric" style="width: 8rem" :disabled="off" /></div>
            <div class="field"><label for="stale">Call a result old after, in days</label><input id="stale" v-model="form.staleDays" class="inp" inputmode="numeric" style="width: 8rem" :disabled="off" /></div>
          </div>
          <fieldset class="stack">
            <legend class="h3">robots.txt</legend>
            <p class="small muted" style="margin: 0">Scans obey the site's robots.txt. An admin can set it aside for a site the organization owns, with a reason; the reason is kept in the audit log.</p>
            <label class="check"><input v-model="form.robotsOverride" type="checkbox" :disabled="!data.isAdmin" /> Scan pages robots.txt disallows</label>
            <div v-if="form.robotsOverride" class="field"><label for="robots-reason">Reason</label><input id="robots-reason" v-model="form.robotsReason" class="inp full" maxlength="500" :disabled="!data.isAdmin" /></div>
          </fieldset>
        </div>
      </section>

      <section v-if="!off" class="section">
        <p v-if="error && !first" class="error" role="alert">{{ error }}</p>
        <p v-if="saved" class="notice-quiet" role="status">{{ saved }}</p>
        <div style="display: flex; flex-wrap: wrap; gap: 0.75rem">
          <UButton v-if="first" type="button" size="lg" :disabled="busy" @click="scanNow">Save and scan now</UButton>
          <UButton type="submit" size="lg" :disabled="busy" :color="first ? 'neutral' : 'primary'" :variant="first ? 'outline' : 'solid'">Save settings</UButton>
        </div>
      </section>
    </form>

    <SitePassword v-if="data.isAdmin" :site-id="id" :origin="origin" :on="data.passworded" @changed="passwordChanged()" />
    <OwnPicture v-if="data.isAdmin" :site-id="id" :supplied-at="data.ownPictureAt" @changed="refresh()" />

    <section v-if="data.isSuper" class="section panel grid12" aria-labelledby="s-rebuild">
      <div class="col-4">
        <h2 id="s-rebuild">Rebuild on Netlify</h2>
        <p class="small muted">For a site that shows new content only after it is rebuilt. With a webhook here, admins get a button on its overview that rebuilds the site and then scans it: what changed, or every page. Without one, there is no button.</p>
      </div>
      <form class="col-8 form" @submit.prevent="saveHook()">
        <!-- Text fields, not password fields: a browser fills a password field, and the field beside it, with the reader's own sign-in. The address is masked by style. -->
        <div class="field">
          <label for="hook">Webhook address</label>
          <input id="hook" v-model="hook" type="text" name="netlify-build-hook" class="inp full mono masked" autocomplete="off" autocapitalize="none" spellcheck="false" data-1p-ignore data-lpignore="true" data-bwignore="true" :placeholder="data.rebuildHooked ? '•'.repeat(32) : undefined" aria-describedby="hook-h" />
          <p id="hook-h" class="hint">{{ data.rebuildHooked ? "✓ A webhook is saved: the dots stand for it. Leave this as it is to keep it, or paste a new one to replace it." : "No webhook is saved. On Netlify: Project configuration, Developer settings, Continuous deployment, Build hooks. Choose the branch the live site is built from." }} Anyone who has this address can start a build, so it is never shown again.</p>
        </div>
        <div class="field">
          <label for="project">Project ID</label>
          <input id="project" v-model="project" type="text" name="netlify-project-id" class="inp full mono" autocomplete="off" autocapitalize="none" spellcheck="false" data-1p-ignore data-lpignore="true" data-bwignore="true" required aria-describedby="project-h" />
          <p id="project-h" class="hint"><strong v-if="projectFound && !data.rebuildProject">Filled in from Netlify, by this site’s address, and not saved yet. </strong>On Netlify it is called “App ID” (Manage, below the project’s name) or “Project ID” (Project configuration, General). It is how a11yblick sees when the rebuild has finished. It is not a secret.</p>
        </div>
        <p v-if="hookError" class="error" role="alert">{{ hookError }}</p>
        <p v-if="hookSaid" class="notice-quiet" role="status">{{ hookSaid }}</p>
        <div style="display: flex; flex-wrap: wrap; gap: 0.75rem">
          <UButton type="submit">Save</UButton>
          <UButton v-if="data.rebuildHooked" type="button" color="neutral" variant="outline" @click="saveHook(true)">Remove the webhook</UButton>
        </div>
      </form>
    </section>

    <section v-if="data.isSuper" class="section panel grid12" aria-labelledby="s-delete">
      <div class="col-4"><h2 id="s-delete">Delete this site</h2></div>
      <form class="col-8 form" @submit.prevent="remove">
        <p>Deleting removes the site with its pages, results, issues and history. It cannot be undone, except by restoring a backup. Any scan in progress is stopped.</p>
        <div class="field"><label for="confirm">Type the site's name to confirm: {{ data.settings.name }}</label><input id="confirm" v-model="confirm" class="inp full" autocomplete="off" /></div>
        <p v-if="deleteError" class="error" role="alert">{{ deleteError }}</p>
        <div><UButton type="submit" color="error" variant="outline" :disabled="confirm.trim() !== data.settings.name">Delete the site</UButton></div>
      </form>
    </section>
  </div>
</template>
