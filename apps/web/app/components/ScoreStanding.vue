<script setup lang="ts">
// Says, beside a score, whether it is the site's score or a provisional one
// (design §7.3): in words first, in colour second. Pages an admin set aside
// are in neither: they are counted here, so the figure is never read as
// covering them.
// A yes-or-no property that is not given is false in Vue: links are shown unless a page says otherwise.
const props = withDefaults(defineProps<{ score: number | null; provisional: boolean; pagesNotRead: number; pagesSetAside?: number; /** parts of the address the settings leave out */ partsLeftOut?: number; /** pages with a box in front, not fully tested; never given on a public page */ pagesCovered?: number; pagesIncluded: number; siteId?: number; link?: boolean; /** no test failed and it is not 100: why */ held?: "unread" | "aside" | "covered" | "review" | "tests" | null; /** checks that wait for a person, each in the score as not yet passed */ waiting?: number; /** what a check is called: "test" on the public summary */ unit?: string; /** what a page is called: "web page" where readers may think of files */ noun?: string }>(), { link: true, unit: "check" });
const page = computed(() => props.noun ?? "page");
const pages = computed(() => `${page.value}s`);
const all = computed(() => props.pagesIncluded + props.pagesNotRead);
const aside = computed(() => props.pagesSetAside ?? 0);
const out = computed(() => props.partsLeftOut ?? 0);
const asideWords = computed(() => `${fmtInt(aside.value)} ${aside.value === 1 ? `${page.value} was` : `${pages.value} were`} set aside by an admin`);
</script>

<template>
  <div v-if="score !== null && provisional" class="standing" data-kind="provisional">
    <p class="standing-h"><span aria-hidden="true">◔ </span>Provisional score</p>
    <p>
      <strong>{{ fmtInt(pagesNotRead) }} of {{ fmtInt(all) }} {{ all === 1 ? page : pages }} could not be read</strong>, so this figure covers only the {{ fmtInt(pagesIncluded) }} that {{ pagesIncluded === 1 ? "was" : "were" }}.
      It is not the score of the whole site: the {{ pages }} that were not read may pass or fail, and nothing is assumed about them. It becomes final when every {{ page }} has been read.
    </p>
    <p v-if="siteId && link !== false"><NuxtLink :to="{ path: `/sites/${siteId}/pages`, query: { status: 'unread' } }">See {{ pagesNotRead === 1 ? "the page that was not read, and why" : `the ${fmtInt(pagesNotRead)} pages that were not read, and why each was not` }}</NuxtLink></p>
    <p v-if="aside">{{ asideWords }} besides, and {{ aside === 1 ? "is" : "are" }} not counted among the site’s {{ pages }}. <NuxtLink v-if="siteId && link !== false" :to="{ path: `/sites/${siteId}/pages`, query: { status: 'set-aside' } }">See {{ aside === 1 ? "it" : "them" }}</NuxtLink></p>
  </div>
  <div v-else-if="score !== null && aside" class="standing" data-kind="aside">
    <p class="standing-h"><span aria-hidden="true">– </span>{{ fmtInt(aside) }} {{ aside === 1 ? page : pages }} set aside</p>
    <p>
      <strong>This score covers {{ fmtInt(pagesIncluded) }} {{ pagesIncluded === 1 ? page : pages }}. {{ asideWords }}.</strong>
      No scan could read {{ aside === 1 ? "it" : "them" }}, so {{ aside === 1 ? "it is" : "they are" }} in no figure and nothing is assumed about {{ aside === 1 ? "it" : "them" }}. Every other {{ page }} of the site was read.
    </p>
    <p v-if="siteId && link !== false"><NuxtLink :to="{ path: `/sites/${siteId}/pages`, query: { status: 'set-aside' } }">See {{ aside === 1 ? "the page that was set aside, and why" : `the ${fmtInt(aside)} pages that were set aside, and why each was` }}</NuxtLink></p>
  </div>
  <p v-else-if="score !== null" class="standing" data-kind="complete"><span aria-hidden="true">✓ </span><strong>Every {{ page }} in scope was read.</strong> All {{ fmtInt(pagesIncluded) }} {{ pagesIncluded === 1 ? `${page} is` : `${pages} are` }} in this score.</p>
  <CoveredNote v-if="score !== null && pagesCovered" :pages="pagesCovered" :site-id="siteId" :link="link" />
  <WhyNot100 v-if="score !== null && !(held === 'covered' && pagesCovered)" :held="held ?? null" :waiting="waiting" :unit="unit" :site-id="siteId" :link="link" />
  <p v-if="score !== null && waiting && held !== 'review'" class="standing" data-kind="held"><strong>{{ plural(waiting, `${unit} is`, `${unit}s are`) }} waiting for a person.</strong> {{ waiting === 1 ? "It is" : "They are" }} not counted as failed. {{ waiting === 1 ? "It counts" : "Each counts" }} as not yet passed, which lowers the score until every question about it is judged a pass.<template v-if="siteId && link !== false">{{ " " }}<NuxtLink :to="`/sites/${siteId}/review`">See what is waiting</NuxtLink></template></p>
  <p v-if="score !== null && out" class="standing-out"><strong>Left out: {{ fmtInt(out) }} {{ out === 1 ? "part" : "parts" }} of this address.</strong> The site’s settings exclude {{ out === 1 ? "it" : "them" }} from every scan, so no figure here covers {{ out === 1 ? "it" : "them" }}.<template v-if="siteId && link !== false">{{ " " }}<NuxtLink :to="`/sites/${siteId}/settings`">See which</NuxtLink></template></p>
</template>
