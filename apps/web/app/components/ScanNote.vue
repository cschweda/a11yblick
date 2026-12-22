<script setup lang="ts">
import type { Scanning } from "../composables/scan";

// Says that a scan of the site is waiting or under way, and, once it has
// ended, that what is on the page is the new result.
defineProps<{ scanning: Scanning | null | undefined; done?: boolean; what: string }>();
</script>

<template>
  <p v-if="scanning" role="status" class="small scan-note">
    <template v-if="scanning.rescan">
      <span class="state" data-mark="◔">{{ scanning.rescan.scanId ? "Pages are being scanned again now." : "Pages are waiting to be scanned again." }}</span>
      <NuxtLink v-if="scanning.rescan.scanId" :to="`/scans/${scanning.rescan.scanId}`">See it</NuxtLink>
    </template>
    <template v-else>
      <span class="state" data-mark="◔">{{ scanning.state === "running" ? "A scan of this site is under way." : "A scan is waiting to start." }}</span>
      <NuxtLink v-if="scanning.scanId" :to="`/scans/${scanning.scanId}`">See it</NuxtLink>
    </template>
    {{ what }} shows the new result when it ends.
  </p>
  <p v-else-if="done" role="status" class="small scan-note">Scanned again. What is here is the new result, and the score has moved with it.</p>
</template>
