<script setup lang="ts">
// A page's address wherever one is listed: the address leads to its results
// here, the icon after it to the page itself.
defineProps<{ id: number; url: string; mono?: boolean }>();
</script>

<template>
  <span class="pagelink"><NuxtLink :to="`/pages/${id}`" :class="{ mono }">{{ url }}</NuxtLink> <OpenPage :url="url" /></span>
</template>
