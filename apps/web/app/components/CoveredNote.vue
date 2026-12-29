<script setup lang="ts">
// A page that opened with a box in front of it, the rest switched off (design
// §5.15): said beside every score it bears on, with what to do about it.
import type { PageDetail } from "@a11yblick/db";
// A yes-or-no property that is not given is false in Vue: links are shown unless a page says otherwise.
const props = withDefaults(defineProps<{
  /** for a site: how many of its pages */
  pages?: number;
  /** for one page: what stood in front of it */
  popUp?: PageDetail["popUp"];
  siteId?: number | null;
  link?: boolean;
}>(), { link: true });
const many = computed(() => props.pages ?? 0);
const names = computed(() => (props.popUp?.buttons ?? []).map((b) => `“${b}”`).join(", "));
</script>

<template>
  <div v-if="many" class="standing" data-kind="provisional">
    <p class="standing-h"><span aria-hidden="true">◫ </span>{{ plural(many, "page") }} not fully tested</p>
    <p>
      <strong>{{ many === 1 ? "1 page opens with a box in front of it" : `${fmtInt(many)} pages open with a box in front of them` }}</strong>, such as a welcome message. While the box is open, the rest of the page is switched off, so the tests could not fully read it. This score may be missing problems there, and a problem reported there may be caused by the box.
    </p>
    <p v-if="siteId && link !== false">
      To test {{ many === 1 ? "the whole page" : "the whole pages" }}, <NuxtLink :to="`${sitePath(siteId)}/settings#press`">name the button that closes the box</NuxtLink>, then scan again.
      <NuxtLink :to="{ path: `${sitePath(siteId)}/pages`, query: { status: 'covered' } }">See {{ many === 1 ? "the page" : "the pages" }}</NuxtLink>
    </p>
  </div>
  <div v-else-if="popUp?.behind" class="standing" data-kind="provisional">
    <p class="standing-h"><span aria-hidden="true">◫ </span>Not fully tested</p>
    <p>
      <strong>This page {{ popUp.pressed ? `still had a box in front of it after “${popUp.pressed}” was pressed` : "opens with a box in front of it" }}.</strong>
      While the box is open, the rest of the page ({{ plural(popUp.behind, "element") }}) is switched off, so the tests could not fully read it. Problems there may be missing from this result, and a problem reported there may be caused by the box.
    </p>
    <p v-if="names">{{ popUp.buttons.length === 1 ? "The box has one button" : "The box has these buttons" }}: {{ names }}.</p>
    <p v-if="siteId">To test the whole page, <NuxtLink :to="`${sitePath(siteId)}/settings#press`">name the button that closes the box</NuxtLink>, then scan the page again.</p>
  </div>
  <p v-else-if="popUp?.pressed" class="small muted">This page opened with a box in front of it. As the site’s settings ask, a11yblick pressed “{{ popUp.pressed }}” first and then tested the page. The box itself was not tested.</p>
</template>
