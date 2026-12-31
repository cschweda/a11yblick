<script setup lang="ts">
definePageMeta({ layout: "bare" });
useHead({ title: "Accept an invitation · a11yblick" });
const token = String(useRoute().params.token ?? "");
const { data: invitation, refresh } = await useFetch<{ valid: boolean; why?: "used" | "expired" | "ended"; until?: string; email?: string; role?: string; title?: string | null; accessDays?: number | null }>("/api/auth/invitation", { query: { token } });
const form = reactive({ name: "", password: "" });
const error = ref("");
const busy = ref(false);
const errorBox = ref<HTMLElement | null>(null);

async function submit() {
  busy.value = true;
  error.value = "";
  try {
    await api("/api/auth/invitation", { method: "POST", body: { token, ...form } });
    window.location.assign("/");
  } catch (e) {
    error.value = (e as Error).message;
    // It may have stopped working while the form was open: the page then says so, and what to do.
    await refresh();
    busy.value = false;
    await nextTick();
    errorBox.value?.focus();
  }
}
</script>

<template>
  <div class="grid12">
    <div class="col-7">
      <p class="label">Invitation</p>
      <h1>{{ invitation?.valid ? "Create your account" : invitation?.why === "used" ? "You have an account already" : invitation?.why === "expired" ? "This invitation has expired" : "This invitation no longer works" }}</h1>
    </div>
    <div class="col-5">
      <form v-if="invitation?.valid" class="form" novalidate @submit.prevent="submit">
        <p>You have been invited as <strong>{{ invitation.email }}</strong>, <template v-if="invitation.title">as <strong>{{ invitation.title }}</strong>. Access: {{ accessWord(invitation.role ?? "") }}.</template><template v-else>with the role <strong>{{ roleWord(invitation.role ?? "") }}</strong>.</template><template v-if="invitation.accessDays"> Your access lasts {{ plural(invitation.accessDays, "day") }} from today.</template></p>
        <p v-if="invitation.until">This link works once, until <AppTime :at="invitation.until" />.</p>
        <p><strong>Have your phone at hand.</strong> The next page connects it to the account, with a free app such as Google Authenticator or Microsoft Authenticator. Without that there is no access, at any level and without exception.</p>
        <p v-if="error" ref="errorBox" class="error" role="alert" tabindex="-1">{{ error }}</p>
        <div class="field">
          <label for="name">Your name</label>
          <input id="name" v-model="form.name" class="inp full" autocomplete="name" required maxlength="120" aria-describedby="name-hint" />
          <p id="name-hint" class="hint">Your first and last name, not your email address. It stands beside what you record, and notes keep it for good.</p>
        </div>
        <PasswordFields id="password" v-model="form.password" />
        <div><UButton type="submit" size="lg" :disabled="busy">Create the account</UButton></div>
      </form>
      <LinkEnded v-else kind="invitation" :why="invitation?.why" :until="invitation?.until" />
    </div>
  </div>
</template>
