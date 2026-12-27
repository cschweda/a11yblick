<script setup lang="ts">
definePageMeta({ layout: "bare" });
useHead({ title: "Choose a new password · a11yblick" });
const token = String(useRoute().params.token ?? "");
const { data: reset } = await useFetch<{ valid: boolean; email?: string }>("/api/auth/reset", { query: { token } });
const help = useHelp();
const password = ref("");
const error = ref("");
const busy = ref(false);
const done = ref(false);
const box = ref<HTMLElement | null>(null);

async function submit() {
  busy.value = true;
  error.value = "";
  try {
    await api("/api/auth/reset", { method: "POST", body: { token, password: password.value } });
    done.value = true;
  } catch (e) {
    error.value = (e as Error).message;
  }
  busy.value = false;
  await nextTick();
  box.value?.focus();
}
</script>

<template>
  <div class="grid12">
    <div class="col-7">
      <p class="label">Forgotten password</p>
      <h1>{{ done ? "Your password is changed" : reset?.valid ? "Choose a new password" : "This link cannot be used" }}</h1>
    </div>
    <div class="col-5">
      <div v-if="done" ref="box" class="stack" tabindex="-1" role="status">
        <p class="lede">You were signed out everywhere. Sign in with the new password.</p>
        <p><a href="/login">Sign in</a></p>
      </div>
      <form v-else-if="reset?.valid" class="form" novalidate @submit.prevent="submit">
        <p>For the account <strong>{{ reset.email }}</strong>.</p>
        <p v-if="error" ref="box" class="error" role="alert" tabindex="-1">{{ error }}</p>
        <input type="text" name="username" autocomplete="username" :value="reset.email" hidden readonly />
        <PasswordFields id="password" v-model="password" label="New password" />
        <div><UButton type="submit" size="lg" :disabled="busy">Change the password</UButton></div>
      </form>
      <div v-else class="stack">
        <p class="lede">It may have been used already, be more than a day old, or have been replaced by a newer one. {{ help ? `For a new link, file a ticket with ${help}.` : "Ask a superadmin for a new link." }}</p>
        <p><a href="/login">Sign in</a></p>
      </div>
    </div>
  </div>
</template>
