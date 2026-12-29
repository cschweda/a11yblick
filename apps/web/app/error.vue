<script setup lang="ts">
const props = defineProps<{ error: { statusCode?: number; statusMessage?: string; message?: string } }>();
const help = useHelp();
const notFound = computed(() => props.error.statusCode === 404);
// An issue the site's settings leave out (design §7.7): its old link says so, not that it is gone.
const beyond = computed(() => (notFound.value && props.error.statusMessage?.startsWith("This is outside WCAG") ? props.error.statusMessage : null));
useHead({ title: notFound.value ? "Not found · a11yblick" : "Something went wrong · a11yblick" });
</script>

<template>
    <div class="page">
      <header class="mast"><a class="brand" href="/">a11yblick</a></header>
      <main id="main" tabindex="-1" style="outline: none; padding: 4rem 0">
        <p class="label">{{ error.statusCode ?? "Error" }}</p>
        <h1>{{ beyond ? "Not part of WCAG 2.1 AA." : notFound ? "There is nothing at this address." : "Something went wrong." }}</h1>
        <p class="lede" style="margin-top: 1.5rem">
          {{ beyond ?? (notFound ? "The page may have been removed, or you may not have access to it." : `The page could not be shown. Try again; if it keeps happening, ${help ? `file a ticket with ${help} and say` : "tell an admin"} what you were doing.`) }}
        </p>
        <p><a href="/">Go to Sites</a></p>
        <HelpDesk />
      </main>
      <BackToTop />
    </div>
</template>
