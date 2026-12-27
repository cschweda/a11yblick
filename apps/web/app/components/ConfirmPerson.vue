<script setup lang="ts">
// Asked for before other people's accounts are changed: the password again,
// and a code where two-step sign-in is on. `sure` does the work; when the
// server wants to know who is there first, it asks, and does the work again.
const me = useMe();
const box = useTemplateRef<HTMLDialogElement>("box");
const open = ref(false);
const password = ref("");
const code = ref("");
const error = ref("");
const busy = ref(false);
let answered: ((yes: boolean) => void) | null = null;

async function sure<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    if (!(e instanceof AskAgain)) throw e;
  }
  open.value = true;
  await nextTick();
  box.value?.showModal();
  const yes = await new Promise<boolean>((resolve) => (answered = resolve));
  if (!yes) throw new Error("Your password was not given, so nothing was changed.");
  return work();
}
async function confirm() {
  busy.value = true;
  error.value = "";
  try {
    await api("/api/auth/confirm", { method: "POST", body: { password: password.value, code: code.value } });
    answered?.(true);
    answered = null;
    box.value?.close();
  } catch (e) {
    error.value = (e as Error).message;
    code.value = "";
  } finally {
    busy.value = false;
  }
}
function closed() {
  answered?.(false);
  answered = null;
  open.value = false;
  password.value = code.value = error.value = "";
}
defineExpose({ sure });
</script>

<template>
  <dialog ref="box" class="enlarge" style="width: min(32rem, calc(100vw - 2rem))" aria-labelledby="sure-h" aria-describedby="sure-why" @close="closed">
    <form v-if="open" class="form" @submit.prevent="confirm">
      <h2 id="sure-h">Type your password again</h2>
      <p id="sure-why" class="small muted" style="margin: 0">This changes who can sign in or what they may do. It is asked again only after ten minutes.</p>
      <p v-if="error" class="error" role="alert" style="margin: 0">{{ error }}</p>
      <div class="field"><label for="sure-pass">Your password</label><input id="sure-pass" v-model="password" class="inp full" type="password" autocomplete="current-password" required autofocus /></div>
      <div v-if="me?.user.twoStep" class="field"><label for="sure-code">Code from the app, or a backup code</label><input id="sure-code" v-model="code" class="inp full" autocomplete="one-time-code" autocapitalize="none" spellcheck="false" required maxlength="40" /></div>
      <div style="display: flex; flex-wrap: wrap; gap: 0.75rem">
        <UButton type="submit" :disabled="busy">Continue</UButton>
        <UButton type="button" color="neutral" variant="outline" @click="box?.close()">Cancel</UButton>
      </div>
    </form>
  </dialog>
</template>
