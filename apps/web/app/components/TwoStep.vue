<script setup lang="ts">
// Two-step sign-in, on one's own account: setting it up, the backup codes, and another phone. Nobody turns it off.
const me = useMe();
// Any app that follows the open standard (TOTP) will do. These are the common ones, with their makers' own pages.
const APPS = [
  { name: "Google Authenticator", link: "https://support.google.com/accounts/answer/1066447", what: "for iPhone and Android. Tap the plus sign, then “Scan a QR code”." },
  { name: "Microsoft Authenticator", link: "https://support.microsoft.com/en-us/authenticator/download-microsoft-authenticator", what: "for iPhone and Android. Add an account, choose “Other account”, then scan. You may have it already for work email." },
  { name: "Passwords", link: "https://support.apple.com/guide/iphone/automatically-fill-in-verification-codes-ipha6173c19f/ios", what: "Apple’s own app, already on newer iPhones. Point the camera at the QR code." },
  { name: "Bitwarden Authenticator", link: "https://bitwarden.com/products/authenticator/", what: "for iPhone and Android, free and open source. No Bitwarden account is needed." },
];
const asked = me.value?.held === true;
const { data: state, refresh } = await useFetch<{ on: boolean; since: string | null; codesLeft: number }>("/api/auth/two-step");
const password = ref("");
const code = ref("");
const app = ref<{ key: string; picture: string } | null>(null);
const codes = ref<string[]>([]);
const said = ref("");
const error = ref("");
const busy = ref(false);
const copied = ref(false);
const shown = ref<HTMLElement | null>(null);
const boxes = ref<{ focus(): void } | null>(null);

async function ask<T>(what: string, body: Record<string, unknown>): Promise<T | null> {
  busy.value = true;
  error.value = "";
  said.value = "";
  try {
    return await api<T>("/api/auth/two-step", { method: "POST", body: { do: what, ...body } });
  } catch (e) {
    error.value = (e as Error).message;
    return null;
  } finally {
    code.value = "";
    busy.value = false;
  }
}
// What comes next takes the place of the form that was used: the reader is taken to it.
async function show() {
  password.value = "";
  await nextTick();
  shown.value?.focus();
}
async function begin() {
  const made = await ask<{ key: string; picture: string }>("begin", { password: password.value, code: code.value });
  if (!made) return;
  app.value = made;
  await show();
}
async function gotCodes(what: "confirm" | "codes") {
  // The sixth digit sends the code; Enter pressed right after it must not send it again.
  if (busy.value) return;
  const made = await ask<{ codes: string[]; csrf?: string }>(what, { password: password.value, code: code.value });
  if (!made) {
    // A wrong code: the message is said aloud, and the empty boxes are ready for the next one.
    await nextTick();
    if (what === "confirm") boxes.value?.focus();
    return;
  }
  app.value = null;
  codes.value = made.codes;
  copied.value = false;
  if (me.value) {
    me.value.user.twoStep = true;
    me.value.held = false;
    // The session was replaced by a new one, with a token of its own.
    if (made.csrf) me.value.csrf = made.csrf;
  }
  await refresh();
  await show();
}
async function copy() {
  await navigator.clipboard.writeText(codes.value.join("\n"));
  copied.value = true;
}
</script>

<template>
  <section id="two-step" class="section grid12" aria-labelledby="a-two">
    <div class="col-4">
      <h2 id="a-two">Two-step sign-in</h2>
      <p class="small muted">Everyone must use it. After your password, you type a code from an app on your phone. Someone who learns your password still cannot sign in.</p>
      <div v-if="!state?.on" class="small" style="margin-top: 1.5rem">
        <h3 id="a-apps" style="margin-bottom: 0.5rem">Apps you can use</h3>
        <p>Any one of these, on your phone. If you have one already, use that one. Each link opens its maker’s page in a new tab.</p>
        <ul aria-labelledby="a-apps" class="stack" style="list-style: disc; padding-left: 1.25rem; margin-top: 0.75rem">
          <li v-for="a in APPS" :key="a.name"><a :href="a.link" target="_blank" rel="noopener noreferrer">{{ a.name }}<span class="sr-only"> (opens in a new tab)</span></a>: {{ a.what }}</li>
        </ul>
      </div>
    </div>
    <div class="col-8 stack">
      <p v-if="said" class="notice-quiet" role="status">{{ said }}</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>

      <div v-if="codes.length" ref="shown" class="notice" tabindex="-1" style="max-width: none">
        <h3>Keep these backup codes now</h3>
        <p>Your phone is connected. From now on, signing in asks for your password and then for a code from the app. If you lose your phone, type one of these in place of the app’s code. Each works once. <strong>They are shown only now:</strong> put them in your password manager, or print them.</p>
        <pre class="snippet" tabindex="0" aria-label="Backup codes" style="user-select: all">{{ codes.join("\n") }}</pre>
        <div style="display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.75rem">
          <UButton color="neutral" variant="outline" @click="copy">{{ copied ? "Copied" : "Copy the codes" }}</UButton>
          <UButton @click="codes = []">I have kept them</UButton>
          <UButton v-if="asked" to="/" color="neutral" variant="outline">Go to the sites</UButton>
        </div>
      </div>

      <div v-else-if="app" ref="shown" class="stack" tabindex="-1">
        <ol class="stack" style="list-style: decimal; padding-left: 1.25rem">
          <li>
            <p>Open your authenticator app, choose to add an account, and scan this QR code. In Google Authenticator: the plus sign, then “Scan a QR code”.</p>
            <img :src="app.picture" width="220" height="220" alt="QR code for your authenticator app. The key below does the same." style="background: #fff" />
            <p class="small">No camera, or this is the phone itself? In the app choose to enter a setup key. Account: <strong>{{ me?.user.email }}</strong>. Type of key: time-based. Key:</p>
            <pre class="snippet" tabindex="0" aria-label="Setup key" style="user-select: all; white-space: pre-wrap">{{ app.key }}</pre>
          </li>
          <li>
            <form class="form" @submit.prevent="gotCodes('confirm')">
              <div class="field">
                <label for="two-first">The 6-digit code the app shows now</label>
                <CodeBoxes id="two-first" ref="boxes" v-model="code" describedby="two-first-hint" :busy="busy" @full="gotCodes('confirm')" />
                <p id="two-first-hint" class="hint">It changes every 30 seconds, and is sent as soon as the sixth digit is typed. {{ state?.on ? "Your old phone’s codes work until then, and stop after it." : "" }} Your other sessions are signed out.</p>
              </div>
              <div style="display: flex; flex-wrap: wrap; gap: 0.75rem">
                <UButton type="submit" :disabled="busy">{{ state?.on ? "Use this phone from now on" : "Connect this phone" }}</UButton>
                <UButton type="button" color="neutral" variant="outline" @click="app = null">Cancel</UButton>
              </div>
            </form>
          </li>
        </ol>
      </div>

      <form v-else-if="state?.on" class="form" @submit.prevent="gotCodes('codes')">
        <p><strong>On</strong> since <AppTime :at="state.since" />. {{ plural(state.codesLeft, "backup code") }} left.</p>
        <p class="small muted">Both of these need your password and a code. With a new phone, set it up here: the old one works until the new one has shown a code. No old phone any more? Use a backup code.</p>
        <div class="field"><label for="two-pass">Current password</label><input id="two-pass" v-model="password" class="inp full" type="password" autocomplete="current-password" required /></div>
        <div class="field"><label for="two-code">Code from the app, or a backup code</label><input id="two-code" v-model="code" class="inp full" autocomplete="one-time-code" autocapitalize="none" spellcheck="false" required maxlength="40" /></div>
        <div style="display: flex; flex-wrap: wrap; gap: 0.75rem">
          <UButton type="submit" :disabled="busy">Make new backup codes</UButton>
          <UButton type="button" color="neutral" variant="outline" :disabled="busy" @click="begin">Set up another phone</UButton>
        </div>
      </form>

      <form v-else class="form" @submit.prevent="begin">
        <p><strong>Without it there is no access to a11yblick: not for anyone, at any level, and without exception.</strong> Your phone must be connected to each account once, so that its app can show the codes for it. <strong>There is no code to type yet:</strong> the QR code and the box for the code come after your password.</p>
        <ol style="list-style: decimal; padding-left: 1.25rem">
          <li>Type the password of this account below, once more, and press “Show the QR code”.</li>
          <li>Scan the QR code with an authenticator app on your phone. If the app already has a11yblick for another account, add this one as well.</li>
          <li>Type the 6 digits that the app then shows. When they are right, a11yblick opens.</li>
        </ol>
        <p class="small muted">No text message is sent, and there is nothing to pay.</p>
        <div class="field"><label for="two-pass">Password of {{ me?.user.email }}</label><input id="two-pass" v-model="password" class="inp full" type="password" autocomplete="current-password" required /></div>
        <div><UButton type="submit" :disabled="busy">Show the QR code</UButton></div>
      </form>
    </div>
  </section>
</template>
