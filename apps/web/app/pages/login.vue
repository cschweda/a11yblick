<script setup lang="ts">
definePageMeta({ layout: "bare" });
useHead({ title: "Sign in · a11yblick" });
const route = useRoute();
const email = ref("");
const password = ref("");
const error = ref("");
const busy = ref(false);
const errorBox = ref<HTMLElement | null>(null);

async function submit() {
  busy.value = true;
  error.value = "";
  try {
    await api("/api/auth/login", { method: "POST", body: { email: email.value, password: password.value } });
    const next = typeof route.query.next === "string" && /^\/(?!\/)/.test(route.query.next) ? route.query.next : "/";
    window.location.assign(next);
  } catch (e) {
    error.value = (e as Error).message;
    busy.value = false;
    await nextTick();
    errorBox.value?.focus();
  }
}
</script>

<template>
  <div class="grid12">
    <div class="col-7">
      <p class="label">Website accessibility monitor</p>
      <h1>Sign in</h1>
    </div>
    <div class="col-5">
      <form class="form" novalidate @submit.prevent="submit">
        <p v-if="error" ref="errorBox" class="error" role="alert" tabindex="-1">{{ error }}</p>
        <div class="field">
          <label for="email">Email address</label>
          <input id="email" v-model="email" class="inp full" type="email" autocomplete="username" required autocapitalize="none" spellcheck="false" />
        </div>
        <div class="field">
          <label for="password">Password</label>
          <input id="password" v-model="password" class="inp full" type="password" autocomplete="current-password" required />
        </div>
        <div><UButton type="submit" size="lg" :disabled="busy">Sign in</UButton></div>
        <p class="hint">Accounts are made by invitation. If you have forgotten your password, ask an admin for a new invitation.</p>
      </form>
    </div>
  </div>
</template>
