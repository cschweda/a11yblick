<script setup lang="ts">
// Where to ask, on every screen of an instance that names a help desk: never a person.
const help = useHelp();
</script>

<template>
  <p v-if="help" class="helpdesk"><strong>Questions, concerns, bugs, or access:</strong> file a ticket with {{ help }}. Please do not email the administrator.</p>
</template>
