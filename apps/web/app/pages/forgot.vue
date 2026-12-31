<script setup lang="ts">
definePageMeta({ layout: "bare" });
useHead({ title: "Forgot your password? · a11yblick" });
const help = useHelp();
const note = useHelpNote();
const mail = useMailSetUp();
const email = ref("");
const error = ref("");
const busy = ref(false);
const done = ref(false);
const box = ref<HTMLElement | null>(null);

async function submit() {
  error.value = "";
  if (!/^[^\s@]+@[^\s@]+$/.test(email.value.trim())) error.value = "Type the email address you sign in with, such as name@example.org.";
  else {
    busy.value = true;
    try {
      await api("/api/auth/forgot", { method: "POST", body: { email: email.value } });
      done.value = true;
    } catch (e) {
      error.value = (e as Error).message;
    }
    busy.value = false;
  }
  await nextTick();
  box.value?.focus();
}
</script>

<template>
  <div class="grid12">
    <div class="col-7">
      <p class="label">Sign in</p>
      <h1>{{ done ? "Look in your email" : "Forgot your password?" }}</h1>
    </div>
    <div class="col-5">
      <div v-if="done" ref="box" class="stack" tabindex="-1" role="status">
        <p class="lede">If that address has an account, a link to choose a new password is on its way to it. It can take some minutes.</p>
        <p>Nothing has come? Look in the junk folder. No link is sent to an account whose phone was never connected or whose access has ended, or whose password was ended after many wrong codes, and no more than three are sent in a day. {{ help ? `In these cases, file a ticket with ${help}. ${note}` : "In these cases, ask a superadmin." }}</p>
        <p><a href="/login">Back to sign in</a></p>
      </div>
      <form v-else-if="mail" class="form" novalidate @submit.prevent="submit">
        <p>Type the address you sign in with. The link is sent to that address only. Your account stays as it is, your present password works until you choose a new one, and signing in still needs the code from your phone.</p>
        <p v-if="error" ref="box" class="error" role="alert" tabindex="-1">{{ error }}</p>
        <div class="field">
          <label for="email">Email address</label>
          <input id="email" v-model="email" class="inp full" type="email" autocomplete="username" required autocapitalize="none" spellcheck="false" maxlength="254" />
        </div>
        <div><UButton type="submit" size="lg" :disabled="busy">Send the link</UButton></div>
        <p><a href="/login">Back to sign in</a></p>
      </form>
      <div v-else class="stack">
        <p class="lede">{{ help ? `For a link to choose a new password, file a ticket with ${help}. ${note}` : "Ask a superadmin for a link to choose a new password." }}</p>
        <p><a href="/login">Back to sign in</a></p>
      </div>
    </div>
  </div>
</template>
