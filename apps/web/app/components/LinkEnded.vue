<script setup lang="ts">
// A link that no longer works, an invitation or one for a new password: why, and what to do now.
const props = defineProps<{ kind: "invitation" | "reset"; why?: "used" | "expired" | "ended"; until?: string }>();
const help = useHelp();
const note = useHelpNote();
const mail = useMailSetUp();
const what = computed(() => (props.kind === "invitation" ? "a new invitation" : "a new link"));
</script>

<template>
  <div class="stack">
    <p v-if="why === 'used'" class="lede">Your account has been made already, and an invitation works once. Sign in with your email address and the password you chose.</p>
    <p v-else-if="why === 'expired' && until" class="lede">It worked until <AppTime :at="until" />. Links stop working after a time, so that an old email cannot be used to get in.</p>
    <p v-else-if="why === 'ended'" class="lede">{{ kind === "invitation" ? "It was withdrawn, or a newer one has taken its place. If you have a newer email, use the link in that one." : "It has been used, or a newer one has taken its place. If you have a newer email, use the link in that one." }}</p>
    <p v-else class="lede">It may be too old, or part of the address may be missing. Copy the whole link from the newest email and try once more.</p>
    <p v-if="kind === 'reset' && mail"><a href="/forgot">Ask for a new link</a>: it is sent to the address of your account.</p>
    <p v-if="help"><strong>{{ why === "used" ? "Cannot sign in?" : `To get ${what}` }}</strong>{{ why === "used" ? " File" : ", file" }} a ticket with <strong>{{ help }}</strong>{{ why === "used" ? "" : ` and ask for ${what}${kind === "invitation" ? " to a11yblick" : " to choose a password"}` }}. {{ note }}</p>
    <p v-else>{{ why === "used" ? "If you cannot sign in, ask" : "Ask" }} the person who gave you the link{{ why === "used" ? "" : ` for ${what}` }}.</p>
    <p><a href="/login">Sign in</a></p>
  </div>
</template>
