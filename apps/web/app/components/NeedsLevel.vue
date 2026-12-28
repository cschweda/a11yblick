<script setup lang="ts">
// Said where a person's access level does not allow something, with where to ask for it.
defineProps<{ can: string; level: "Editor" | "Admin" | "Superadmin" }>();
const help = useHelp();
</script>

<template>
  <p class="notice-quiet small needslevel">{{ can }} needs {{ level }} access{{ level === "Editor" ? " to this site" : "" }}. If your work requires it, {{ help ? `file a ticket with ${help}` : "ask whoever manages this a11yblick" }} and ask for {{ level }} access.</p>
</template>
