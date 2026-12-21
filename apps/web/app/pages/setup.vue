<script setup lang="ts">
definePageMeta({ layout: "bare" });
useHead({ title: "Set up · a11yblick" });
const route = useRoute();
const token = typeof route.query.token === "string" ? route.query.token : "";
const { data: state } = await useFetch<{ pending: boolean; valid: boolean }>("/api/auth/setup", { query: { token } });
const form = reactive({ name: "", email: "", password: "" });
const error = ref("");
const busy = ref(false);
const errorBox = ref<HTMLElement | null>(null);

async function submit() {
  busy.value = true;
  error.value = "";
  try {
    await api("/api/auth/setup", { method: "POST", body: { token, ...form } });
    window.location.assign("/");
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
      <p class="label">First run</p>
      <h1>Create the first admin</h1>
    </div>
    <div class="col-5">
      <form v-if="state?.valid" class="form" novalidate @submit.prevent="submit">
        <p v-if="error" ref="errorBox" class="error" role="alert" tabindex="-1">{{ error }}</p>
        <div class="field">
          <label for="name">Your name</label>
          <input id="name" v-model="form.name" class="inp full" autocomplete="name" required maxlength="120" />
        </div>
        <div class="field">
          <label for="email">Email address</label>
          <input id="email" v-model="form.email" class="inp full" type="email" autocomplete="username" required autocapitalize="none" spellcheck="false" />
        </div>
        <PasswordFields id="password" v-model="form.password" />
        <div><UButton type="submit" size="lg" :disabled="busy">Create the account</UButton></div>
      </form>
      <div v-else class="stack">
        <p class="lede">{{ state?.pending ? "This instance has no accounts yet. Setting it up needs the one-time link." : "This instance is already set up." }}</p>
        <p v-if="state?.pending">The link is printed in the web container's log when it starts, and works for 60 minutes. To get a new one, restart the web container and read its log:</p>
        <pre v-if="state?.pending" class="snippet">docker compose restart web
docker compose logs web</pre>
        <p v-else><a href="/login">Sign in</a></p>
      </div>
    </div>
  </div>
</template>
