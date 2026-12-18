<script setup lang="ts">
// A new password, typed once, with a way to see it. The rules are stated before the field, not after a failure.
const model = defineModel<string>({ required: true });
defineProps<{ id: string; label?: string }>();
const show = ref(false);
</script>

<template>
  <div class="field">
    <label :for="id">{{ label ?? "Password" }}</label>
    <input :id="id" v-model="model" class="inp full" :type="show ? 'text' : 'password'" autocomplete="new-password" required minlength="12" maxlength="200" :aria-describedby="`${id}-hint`" />
    <p :id="`${id}-hint`" class="hint">At least 12 characters. A few unrelated words work well. Passwords known from breaches are refused.</p>
    <label class="check small" style="margin-top: 0.4rem; text-transform: none; letter-spacing: 0; color: inherit; font-weight: 400"><input v-model="show" type="checkbox" /> Show the password</label>
  </div>
</template>
