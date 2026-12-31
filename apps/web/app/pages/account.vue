<script setup lang="ts">
const me = useMe();
useHead({ title: () => `${me.value?.held ? "Connect your phone" : "Your account"} · a11yblick` });
// For whoever must set it up before anything else opens it stands first, and stays there while they do.
const first = me.value?.held === true;
const name = ref(me.value?.user.name ?? "");
const current = ref("");
const code = ref("");
const next = ref("");
// Times are shown in the instance's own zone unless this person chose another.
const own = useInstanceTimeZone();
const shown = useTimeZone();
const zone = ref(me.value?.user.timeZone ?? "");
const zones = Intl.supportedValuesOf("timeZone");
async function saveZone() {
  await send("zone", { timeZone: zone.value }, "Time zone saved.");
  if (error.value) return;
  shown.value = zone.value || own.value;
  if (me.value) me.value.user.timeZone = zone.value || null;
}
const now = ref<string | null>(null);
onMounted(() => (now.value = new Date().toISOString()));
const said = ref("");
const error = ref("");
const busy = ref("");
async function send(what: string, body: Record<string, unknown>, done: string) {
  busy.value = what;
  error.value = "";
  said.value = "";
  try {
    await api("/api/auth/account", { method: "POST", body });
    said.value = done;
    if (what === "name" && me.value) me.value.user.name = name.value;
    if (what === "password") (current.value = ""), (code.value = ""), (next.value = "");
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = "";
  }
}
async function everywhere() {
  await api("/api/auth/logout", { method: "POST", body: { everywhere: true } }).catch(() => {});
  window.location.assign("/login");
}
</script>

<template>
  <div>
    <div style="padding: 2.25rem 0 1.5rem">
      <p class="label">{{ me?.user.email }} · {{ me?.user.title || roleWord(me?.user.role ?? "") }}</p>
      <h1>{{ me?.held ? "Connect your phone" : "Your account" }}</h1>
      <p v-if="me?.user.title" style="margin: 0.75rem 0 0">Access: {{ accessWord(me.user.role) }}.</p>
      <p v-if="me?.user.accessUntil" style="margin: 0.75rem 0 0">Your access ends <AppTime :at="me.user.accessUntil" />.</p>
    </div>
    <p v-if="me?.held" class="notice-quiet"><strong>Your account is made. One step is left: connect your phone.</strong> Until its code has been checked, nothing else in a11yblick opens. It takes a free app on your phone and about two minutes.<template v-if="me.setUpBy"> Finish by <AppTime :at="me.setUpBy" />: after that you need a new link to get in.</template></p>
    <TwoStep v-if="first" />
    <p v-if="said" class="notice-quiet" role="status">{{ said }}</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <!-- Nothing else to do or to read here until the phone is connected. -->
    <template v-if="!me?.held">
    <section class="section grid12" aria-labelledby="a-name">
      <div class="col-4"><h2 id="a-name">Name</h2></div>
      <form class="col-8 form" @submit.prevent="send('name', { name }, 'Name saved.')">
        <div class="field"><label for="name">Your name</label><input id="name" v-model="name" class="inp full" required maxlength="120" autocomplete="name" /></div>
        <div><UButton type="submit" :disabled="!!busy">Save</UButton></div>
      </form>
    </section>
    <section class="section grid12" aria-labelledby="a-zone">
      <div class="col-4"><h2 id="a-zone">Time zone</h2><p class="small muted">Every time on screen and on paper is shown in it, for you only.</p></div>
      <form class="col-8 form" @submit.prevent="saveZone">
        <div class="field">
          <label for="zone">Show times in</label>
          <select id="zone" v-model="zone" class="sel full" aria-describedby="zone-hint">
            <option value="">This server’s time zone ({{ own.replaceAll("_", " ") }})</option>
            <option v-for="z in zones" :key="z" :value="z">{{ z.replaceAll("_", " ") }}</option>
          </select>
          <p id="zone-hint" class="hint">Now: {{ fmtDate(now, zone || own) }}. Scan schedules stay in the server’s time zone.</p>
        </div>
        <div><UButton type="submit" :disabled="!!busy">Save</UButton></div>
      </form>
    </section>
    <section class="section grid12" aria-labelledby="a-pass">
      <div class="col-4"><h2 id="a-pass">Password</h2><p class="small muted">Changing it signs you out everywhere else.<template v-if="seesAll(me?.user.role)"> Invitations and links for a new password that you made and nobody has used stop working too.</template></p></div>
      <form class="col-8 form" @submit.prevent="send('password', { currentPassword: current, code, newPassword: next }, 'Password changed. Your other sessions were signed out.')">
        <div class="field"><label for="current">Current password</label><input id="current" v-model="current" class="inp full" type="password" autocomplete="current-password" required /></div>
        <div v-if="me?.user.twoStep" class="field"><label for="pass-code">Code from the app, or a backup code</label><input id="pass-code" v-model="code" class="inp full" autocomplete="one-time-code" autocapitalize="none" spellcheck="false" required maxlength="40" /></div>
        <PasswordFields id="next" v-model="next" label="New password" />
        <div><UButton type="submit" :disabled="!!busy">Change the password</UButton></div>
      </form>
    </section>
    <TwoStep v-if="!first" />
    <section class="section grid12" aria-labelledby="a-out">
      <div class="col-4"><h2 id="a-out">Sessions</h2></div>
      <div class="col-8 stack">
        <p>A session ends after 8 hours without use, and after 14 days in any case.<template v-if="seesAll(me?.user.role)"> When you sign out everywhere, invitations and links for a new password that you made and nobody has used stop working too.</template></p>
        <div><UButton color="neutral" variant="outline" @click="everywhere">Sign out everywhere</UButton></div>
      </div>
    </section>
    </template>
  </div>
</template>
