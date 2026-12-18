<script setup lang="ts">
useHead({ title: "Your account · a11yblick" });
const me = useMe();
const name = ref(me.value?.user.name ?? "");
const current = ref("");
const next = ref("");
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
    if (what === "password") (current.value = ""), (next.value = "");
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
      <p class="label">{{ me?.user.email }} · {{ me?.user.role }}</p>
      <h1>Your account</h1>
    </div>
    <p v-if="said" class="notice-quiet" role="status">{{ said }}</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <section class="section grid12" aria-labelledby="a-name">
      <div class="col-4"><h2 id="a-name">Name</h2></div>
      <form class="col-8 form" @submit.prevent="send('name', { name }, 'Name saved.')">
        <div class="field"><label for="name">Your name</label><input id="name" v-model="name" class="inp full" required maxlength="120" autocomplete="name" /></div>
        <div><UButton type="submit" :disabled="!!busy">Save</UButton></div>
      </form>
    </section>
    <section class="section grid12" aria-labelledby="a-pass">
      <div class="col-4"><h2 id="a-pass">Password</h2><p class="small muted">Changing it signs you out everywhere else.</p></div>
      <form class="col-8 form" @submit.prevent="send('password', { currentPassword: current, newPassword: next }, 'Password changed. Your other sessions were signed out.')">
        <div class="field"><label for="current">Current password</label><input id="current" v-model="current" class="inp full" type="password" autocomplete="current-password" required /></div>
        <PasswordFields id="next" v-model="next" label="New password" />
        <div><UButton type="submit" :disabled="!!busy">Change the password</UButton></div>
      </form>
    </section>
    <section class="section grid12" aria-labelledby="a-out">
      <div class="col-4"><h2 id="a-out">Sessions</h2></div>
      <div class="col-8 stack">
        <p>A session ends after 8 hours without use, and after 14 days in any case.</p>
        <div><UButton color="neutral" variant="outline" @click="everywhere">Sign out everywhere</UButton></div>
      </div>
    </section>
  </div>
</template>
