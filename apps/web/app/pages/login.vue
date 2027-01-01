<script setup lang="ts">
definePageMeta({ layout: "bare" });
useHead({ title: "Sign in · a11yblick" });
const route = useRoute();
const email = ref("");
const password = ref("");
// Asked for once the password was right. Everyone has it; someone who has not set it up yet is led to their account page.
const code = ref("");
const asked = ref(false);
const backup = ref(false);
const codeBox = ref<{ focus(): void } | null>(null);
const help = useHelp();
const mail = useMailSetUp();
const error = ref("");
const busy = ref(false);
// The code was right: said until the next page is there.
const accepted = ref(false);
const errorBox = ref<HTMLElement | null>(null);

async function submit() {
  // The sixth digit sends the code; Enter pressed right after it must not send it again.
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const { codeNeeded } = await api<{ codeNeeded?: boolean }>("/api/auth/login", { method: "POST", body: { email: email.value, password: password.value, ...(asked.value ? { code: code.value } : {}) } });
    if (codeNeeded) {
      asked.value = true;
      busy.value = false;
      return focusCode();
    }
    accepted.value = asked.value;
    window.location.assign(safeNext(route.query.next, window.location.origin));
  } catch (e) {
    error.value = (e as Error).message;
    code.value = "";
    busy.value = false;
    // A wrong code is said aloud by the alert, and the next one can be typed at once.
    if (asked.value) return focusCode();
    await nextTick();
    errorBox.value?.focus();
  }
}
async function focusCode() {
  await nextTick();
  codeBox.value?.focus();
}
function other() {
  backup.value = !backup.value;
  code.value = "";
  void focusCode();
}
function startAgain() {
  asked.value = false;
  backup.value = false;
  code.value = "";
  password.value = "";
  error.value = "";
}
</script>

<template>
  <div class="grid12">
    <div class="col-7">
      <h1>Sign in</h1>
    </div>
    <div class="col-5">
      <form class="form" novalidate @submit.prevent="submit">
        <p v-if="error" ref="errorBox" class="error" role="alert" tabindex="-1">{{ error }}</p>
        <template v-if="!asked">
        <div class="field">
          <label for="email">Email address</label>
          <input id="email" v-model="email" class="inp full" type="email" autocomplete="username" required autocapitalize="none" spellcheck="false" />
        </div>
        <div class="field">
          <label for="password">Password</label>
          <input id="password" v-model="password" class="inp full" type="password" autocomplete="current-password" required />
        </div>
        <div><UButton type="submit" size="lg" :disabled="busy">Sign in</UButton></div>
        <p v-if="mail"><a href="/forgot">Forgot your password?</a></p>
        </template>
        <template v-else>
          <div class="field">
            <label for="code">{{ backup ? "Backup code" : "Code from your authenticator app" }}</label>
            <input v-if="backup" id="code" ref="codeBox" key="backup" v-model="code" class="inp full" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="40" aria-describedby="code-hint" />
            <CodeBoxes v-else id="code" ref="codeBox" key="app" v-model="code" describedby="code-hint" :busy="busy" :accepted="accepted" @full="submit" />
            <p id="code-hint" class="hint">{{ backup ? "One of the codes you kept when you set up two-step sign-in. Each works once." : "The 6 digits the app shows for a11yblick now. They change every 30 seconds. The code is sent as soon as the sixth digit is typed." }}</p>
          </div>
          <div><UButton type="submit" size="lg" :disabled="busy">Sign in</UButton></div>
          <div style="display: flex; flex-wrap: wrap; gap: 1.25rem">
            <button type="button" class="linkbutton" @click="other">{{ backup ? "Use the app’s code" : "Use a backup code" }}</button>
            <button type="button" class="linkbutton" @click="startAgain">Start again</button>
          </div>
          <p class="hint">Lost your phone and the backup codes? {{ help ? `File a ticket with ${help}.` : "Ask a superadmin to turn off two-step sign-in for you." }}</p>
        </template>
        <p v-if="!asked" class="hint">Accounts are made by invitation. {{ help ? `To ask for access${mail ? "" : ", or for a new password"}, file a ticket with ${help}.` : mail ? "" : "If you have forgotten your password, ask a superadmin for a link to choose a new one." }}</p>
      </form>
    </div>
  </div>
</template>
