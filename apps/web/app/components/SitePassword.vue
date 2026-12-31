<script setup lang="ts">
const props = defineProps<{ siteId: number; origin: string; on: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const password = ref("");
const error = ref("");
const said = ref("");
const busy = ref(false);
async function save(remove = false) {
  busy.value = true;
  error.value = "";
  said.value = "";
  try {
    await api(`/api/sites/${props.siteId}/password`, { method: "PUT", body: remove ? { remove } : { password: password.value, origin: props.origin } });
    password.value = "";
    said.value = remove ? "The password was removed. The site’s files stay unnamed on the public summary until you tick that box again, and its picture is shown there after the next scan." : "Saved. a11yblick signed in to the site with it, so the site can be scanned.";
    emit("changed");
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="section panel grid12" aria-labelledby="s-password">
    <div class="col-4">
      <h2 id="s-password">Site password</h2>
      <p class="small muted">For a site that asks every visitor for one shared password before it opens, as Netlify’s “Password protection” does. It is not for a site where each person has a sign-in of their own.</p>
    </div>
    <form class="col-8 form" @submit.prevent="save()">
      <!-- A text field, masked by style: a browser would fill a password field with the reader's own sign-in. -->
      <div class="field">
        <label for="site-password">The site’s password</label>
        <input id="site-password" v-model="password" type="text" name="site-shared-password" class="inp full mono masked" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="200" required data-1p-ignore data-lpignore="true" data-bwignore="true" :placeholder="on ? '•'.repeat(12) : undefined" aria-describedby="site-password-h" />
        <p id="site-password-h" class="hint">{{ on ? "✓ A password is saved: the dots stand for it. Type a new one to replace it." : "No password is saved." }} It is tried before it is saved, sent only to <strong class="mono" style="overflow-wrap: anywhere">{{ origin }}</strong>, and never shown again. Check that address before you enter it.</p>
      </div>
      <p class="hint">While a password is saved, the public summary does not show a scan’s picture of this site’s home page or name its files, none of its pages is on the Proof page, and its reports cannot be shared by a link. Links that were made before stop working for good. If the site is on the summary, its name, address and score still are.</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="said" class="notice-quiet" role="status">{{ said }}</p>
      <div style="display: flex; flex-wrap: wrap; gap: 0.75rem">
        <UButton type="submit" :disabled="busy">{{ busy ? "Trying it…" : "Try it and save" }}</UButton>
        <UButton v-if="on" type="button" color="neutral" variant="outline" :disabled="busy" @click="save(true)">Remove the password</UButton>
      </div>
    </form>
  </section>
</template>
