<script setup lang="ts">
// Which audit a part of the Security page belongs to, and when it was done:
// the day it bears, and the time its fixes were committed.
defineProps<{ audit: string; date: string; at?: string }>();
</script>

<template>
  <p class="stamp small muted">{{ audit }}, <AppTime v-if="at" :at="at" /><template v-else>{{ date }}</template></p>
</template>
