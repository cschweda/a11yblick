<script setup lang="ts">
// Above a list of sites: a link for each tag in use, and, when one is chosen,
// a notice that the list is not the whole of it. The list itself is the page's.
const props = defineProps<{ sites: { tags: string[] }[]; one: string; many: string }>();
const route = useRoute();
const tag = computed(() => tagOf(route.query.tag));
const counts = computed(() => tagCounts(props.sites));
const shown = computed(() => withTag(props.sites, tag.value).length);
const to = (id?: string) => ({ query: { ...route.query, tag: id } });
// A tag can be clicked on any card, far down the page: the reader is taken to what it did.
const notice = ref<HTMLElement | null>(null);
const all = ref<{ $el: HTMLElement } | null>(null);
watch(tag, async (now) => {
  await nextTick();
  (now ? notice.value : all.value?.$el)?.focus();
});
</script>

<template>
  <div v-if="counts.length || tag" class="tagfilter">
    <nav aria-label="Show by tag">
      <p class="label" aria-hidden="true">Show by tag</p>
      <ul class="taglist">
        <li><NuxtLink ref="all" :to="to()" class="sitetag" :aria-current="tag ? undefined : 'true'">All <span class="muted">{{ fmtInt(sites.length) }}</span></NuxtLink></li>
        <li v-for="t in counts" :key="t.id"><NuxtLink :to="to(t.id)" class="sitetag" :aria-current="tag === t.id ? 'true' : undefined">{{ t.label }} <span class="muted">{{ fmtInt(t.n) }}</span></NuxtLink></li>
      </ul>
    </nav>
    <p v-if="tag" ref="notice" class="tagnotice" tabindex="-1"><strong>{{ partlyShown(shown, sites.length, tag, one, many) }}</strong> <NuxtLink :to="to()">Show all {{ fmtInt(sites.length) }}</NuxtLink></p>
  </div>
</template>
