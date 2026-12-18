<script setup lang="ts">
const props = defineProps<{ error: { statusCode?: number; statusMessage?: string; message?: string } }>();
const notFound = computed(() => props.error.statusCode === 404);
useHead({ title: notFound.value ? "Not found · a11yblick" : "Something went wrong · a11yblick" });
</script>

<template>
    <div class="page">
      <header class="mast"><a class="brand" href="/">a11yblick</a></header>
      <main id="main" style="padding: 4rem 0">
        <p class="label">{{ error.statusCode ?? "Error" }}</p>
        <h1>{{ notFound ? "There is nothing at this address." : "Something went wrong." }}</h1>
        <p class="lede" style="margin-top: 1.5rem">
          {{ notFound ? "The page may have been removed, or you may not have access to it." : "The page could not be shown. Try again; if it keeps happening, tell an admin what you were doing." }}
        </p>
        <p><a href="/">Go to Sites</a></p>
      </main>
    </div>
</template>
