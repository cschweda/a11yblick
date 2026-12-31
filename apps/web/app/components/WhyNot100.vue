<script setup lang="ts">
// Why a score with no failed test is not 100 (design §7.2): 100 is kept for
// a site with nothing left to do. Says what kind of thing is left, in words.
// A yes-or-no property that is not given is false in Vue: links are shown unless a page says otherwise.
withDefaults(defineProps<{ held: "unread" | "part" | "limits" | "aside" | "covered" | "review" | "tests" | "third" | null; /** checks that wait for a person */ waiting?: number; /** what a check is called: "test" on the public summary */ unit?: string; siteId?: number; link?: boolean }>(), { link: true, unit: "check" });
</script>

<template>
  <p v-if="held" class="standing" data-kind="held">
    <strong>Why this is not 100:</strong> no test failed, but
    <template v-if="held === 'review' && waiting"><strong>{{ plural(waiting, `${unit} is`, `${unit}s are`) }} waiting for a person</strong>: a question about {{ waiting === 1 ? "it" : "each" }} is not answered yet, or a person answered that it is a failure. {{ waiting === 1 ? "It counts" : "Each counts" }} as not yet passed, so the score rises when {{ waiting === 1 ? "it is" : "they are" }} settled as passed.</template>
    <template v-else-if="held === 'review'">at least one question about Level A or AA is waiting for a person to decide, or a person decided that it is a failure. A test that waits for a person counts as not yet passed.</template>
    <template v-else-if="held === 'tests'">on at least one page a test did not finish: large images were not read for text, the third engine gave no answer, or content shown in a frame did not load. That is not a failure. Every scan that reads the page tries it again.</template>
    <template v-else-if="held === 'covered'">at least one page opened with a box in front of it that switched off the rest of the page, so that page was not fully tested.</template>
    <template v-else-if="held === 'third'">the site links to or shows third-party content, such as a video or a map, that no person has passed yet and that fails the automated test, was not tested, or leaves a question only a person can answer.</template>
    <template v-else-if="held === 'part'">no scan of the whole site has come to its end yet.</template>
    <template v-else-if="held === 'limits'">the last scan of the whole site found addresses that it did not read, because of the limits set on a scan.</template>
    <template v-else>not every page could be read.</template>
    A score of 100 is shown only when nothing remains unresolved.
    <NuxtLink v-if="held === 'review' && siteId && link !== false" :to="`${sitePath(siteId)}/review`">See what is waiting</NuxtLink>
    <NuxtLink v-if="held === 'third' && siteId && link !== false" :to="`${sitePath(siteId)}/others#else-h`">See which</NuxtLink>
    <NuxtLink v-if="held === 'tests' && siteId && link" :to="{ path: `${sitePath(siteId)}/pages`, query: { status: 'unfinished' } }">See which pages</NuxtLink>
  </p>
</template>
