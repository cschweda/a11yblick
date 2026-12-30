<script setup lang="ts">
// Said where a person's access level does not allow something, with where to ask for it.
defineProps<{ can: string; level: "Editor" | "Admin" | "Superadmin" }>();
const help = useHelp();
const note = useHelpNote();
</script>

<template>
  <div class="needslevel small">
    <span class="lock" aria-hidden="true" />
    <p><strong>Locked at your access level.</strong> {{ can }} needs {{ level }} access{{ level === "Editor" ? " to this site" : "" }}. If your work requires it, {{ help ? `file a ticket with ${help}` : "ask whoever manages this a11yblick" }} and ask for {{ level }} access.<template v-if="help"> The change is discussed in the ticket first. {{ note }}</template></p>
  </div>
</template>
