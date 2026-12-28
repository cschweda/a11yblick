<script setup lang="ts">
const props = defineProps<{ site: { id: number; name: string }; title?: string; /** the screen has a print button of its own */ ownPrint?: boolean }>();
const route = useRoute();
const names = useState<Record<number, string>>("site-names", () => ({}));
names.value = { ...names.value, [props.site.id]: props.site.name };
const base = computed(() => `/sites/${props.site.id}`);
const links = computed(() => [
  { to: base.value, label: "Overview", exact: true },
  { to: `${base.value}/criteria`, label: "Success criteria" },
  { to: `${base.value}/issues`, label: "Issues" },
  { to: `${base.value}/pages`, label: "Pages" },
  { to: `${base.value}/scans`, label: "Scans" },
  { to: `${base.value}/review`, label: "Needs review" },
  { to: `${base.value}/approvals`, label: "Manual approvals" },
  { to: `${base.value}/images`, label: "Images of text" },
  { to: `${base.value}/others`, label: "Third-party content" },
  { to: `${base.value}/files`, label: "Files" },
  { to: `${base.value}/notes`, label: "Notes" },
  { to: `${base.value}/record`, label: "Record" },
  { to: `${base.value}/evidence`, label: "For auditors" },
  { to: `${base.value}/check`, label: "Check a page" },
  { to: `${base.value}/settings`, label: "Settings" },
]);
const current = (link: { to: string; exact?: boolean }) => (link.exact ? route.path.replace(/\/$/, "") === link.to : route.path.startsWith(link.to));
useHead({ title: `${props.title ? `${props.title} · ` : ""}${props.site.name} · a11yblick` });
</script>

<template>
  <div>
    <div style="padding: 2.25rem 0 1.5rem">
      <p class="label"><NuxtLink to="/" class="plain">Sites</NuxtLink> / {{ title ? "" : "Site" }}<NuxtLink v-if="title" :to="base" class="plain">{{ site.name }}</NuxtLink></p>
      <h1>{{ title ?? site.name }}</h1>
      <PrintReport v-if="!ownPrint" :site="site.name" :title="title ?? 'Overview'" style="margin-top: 1rem" />
    </div>
    <nav class="subnav" :aria-label="`${site.name}`">
      <ul>
        <li v-for="link in links" :key="link.to"><NuxtLink :to="link.to" :aria-current="current(link) ? 'page' : undefined">{{ link.label }}</NuxtLink></li>
      </ul>
    </nav>
  </div>
</template>
