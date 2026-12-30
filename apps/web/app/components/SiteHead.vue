<script setup lang="ts">
import type { SiteLink } from "~/utils/site-nav";
const props = defineProps<{ site: { id: number; name: string; baseUrl: string }; title?: string; /** the screen has a print button of its own */ ownPrint?: boolean; /** the files this screen offers: they stand first */ files?: { to: string; label: string; kind?: "CSV" | "Word" }[] }>();
const route = useRoute();
const names = useState<Record<number, string>>("site-names", () => ({}));
names.value = { ...names.value, [props.site.id]: props.site.name };
const base = computed(() => sitePath(props.site.id));
const nav = computed(() => siteNav(base.value));
const all = computed(() => nav.value.flatMap((entry) => ("links" in entry ? entry.links : [entry])));
const current = (link: SiteLink) => (link.exact ? route.path.replace(/\/$/, "") === link.to : route.path === link.to || route.path.startsWith(`${link.to}/`));
const here = (links: SiteLink[]) => links.find(current)?.label;

// Only one menu is open at a time; Escape, a click elsewhere, leaving it with the keyboard and following a link each close it.
const bar = ref<HTMLElement | null>(null);
const open = () => [...(bar.value?.querySelectorAll<HTMLDetailsElement>("details[open]") ?? [])];
const close = (but?: Node | null) => open().forEach((menu) => (but && menu.contains(but) ? undefined : (menu.open = false)));
function escape() {
  const [menu] = open();
  if (!menu) return;
  menu.open = false;
  menu.querySelector("summary")?.focus();
}
const outside = (event: Event) => close(event.target as Node);
onMounted(() => document.addEventListener("click", outside));
onBeforeUnmount(() => document.removeEventListener("click", outside));
watch(() => route.fullPath, () => close());
useHead({ title: `${props.title ? `${props.title} · ` : ""}${props.site.name} · a11yblick` });
</script>

<template>
  <div>
    <div style="padding: 2.25rem 0 1.5rem">
      <p class="label"><NuxtLink to="/" class="plain">Sites</NuxtLink> / {{ title ? "" : "Site" }}<NuxtLink v-if="title" :to="base" class="plain">{{ site.name }}</NuxtLink></p>
      <h1>{{ title ?? site.name }}</h1>
      <p class="sitehead-url"><span class="sr-only">The website: </span><OpenPage :url="site.baseUrl" whole /></p>
      <p v-if="files?.length" class="actions noprint" style="margin: 1.25rem 0 0; max-width: none"><DownloadButton v-for="f in files" :key="f.to" :to="f.to" :label="f.label" :kind="f.kind" /></p>
      <PrintReport v-if="!ownPrint" :site="site.name" :title="title ?? 'Overview'" style="margin-top: 1rem" />
    </div>
    <nav ref="bar" class="subnav" :aria-label="`${site.name}`" @keydown.esc="escape" @focusin="close($event.target as Node)">
      <ul class="subnav-wide">
        <li v-for="entry in nav" :key="entry.label">
          <details v-if="'links' in entry" class="menu">
            <summary :data-current="here(entry.links) ? '' : undefined">{{ entry.label }}{{ here(entry.links) ? `: ${here(entry.links)}` : "" }}</summary>
            <ul>
              <li v-for="link in entry.links" :key="link.to"><NuxtLink :to="link.to" :aria-current="current(link) ? 'page' : undefined">{{ link.label }}</NuxtLink></li>
            </ul>
          </details>
          <NuxtLink v-else :to="entry.to" :aria-current="current(entry) ? 'page' : undefined">{{ entry.label }}</NuxtLink>
        </li>
      </ul>
      <details class="menu subnav-narrow">
        <summary data-current>Site menu{{ here(all) ? `: ${here(all)}` : "" }}</summary>
        <ul>
          <li v-for="link in all" :key="link.to"><NuxtLink :to="link.to" :aria-current="current(link) ? 'page' : undefined">{{ link.label }}</NuxtLink></li>
        </ul>
      </details>
    </nav>
  </div>
</template>
