<script setup lang="ts">
// Says, beside a score, whether it is the site's score or a provisional one
// (design §7.3): in words first, in colour second. Pages an admin set aside
// are in neither: they are counted here, so the figure is never read as
// covering them.
// A yes-or-no property that is not given is false in Vue: links are shown unless a page says otherwise.
const props = withDefaults(defineProps<{ score: number | null; provisional: boolean; pagesNotRead: number; pagesSetAside?: number; /** what the figure covers, and what nobody tried to read */ wholeSite: boolean; pagesBeyond: number; robotsLeftOut: number; partsLeftOut: number; onlyParts: number; /** pages with a box in front, not fully tested; never given on a public page */ pagesCovered?: number; pagesIncluded: number; siteId?: number; link?: boolean; /** no test failed and it is not 100: why */ held?: "unread" | "part" | "limits" | "aside" | "covered" | "review" | "tests" | "third" | null; /** checks that wait for a person, each in the score as not yet passed */ waiting?: number; /** what a check is called: "test" on the public summary */ unit?: string; /** what a page is called: "web page" where readers may think of files */ noun?: string }>(), { link: true, unit: "check" });
const page = computed(() => props.noun ?? "page");
const pages = computed(() => `${page.value}s`);
const all = computed(() => props.pagesIncluded + props.pagesNotRead);
const aside = computed(() => props.pagesSetAside ?? 0);
const covers = computed(() => ({ ...props, pagesSetAside: aside.value }));
const part = computed(() => notWhole(covers.value, page.value));
const out = computed(() => leftOut(covers.value));
const asideWords = computed(() => `${fmtInt(aside.value)} ${aside.value === 1 ? `${page.value} was` : `${pages.value} were`} set aside by an admin`);
</script>

<template>
  <div v-if="score !== null && provisional" class="standing" data-kind="provisional">
    <p class="standing-h"><span aria-hidden="true">◔ </span>Provisional score</p>
    <p>
      <strong>{{ fmtInt(pagesNotRead) }} of {{ fmtInt(all) }} {{ all === 1 ? page : pages }} could not be read</strong>, so this figure covers only the {{ fmtInt(pagesIncluded) }} that {{ pagesIncluded === 1 ? "was" : "were" }}.
      It is not the score of the whole site: the {{ pages }} that were not read may pass or fail, and nothing is assumed about them. It becomes final when every {{ page }} has been read.
    </p>
    <p v-if="siteId && link !== false"><NuxtLink :to="{ path: `${sitePath(siteId)}/pages`, query: { status: 'unread' } }">See {{ pagesNotRead === 1 ? "the page that was not read, and why" : `the ${fmtInt(pagesNotRead)} pages that were not read, and why each was not` }}</NuxtLink></p>
    <p v-if="aside">{{ asideWords }} besides, and {{ aside === 1 ? "is" : "are" }} not counted among the site’s {{ pages }}. <NuxtLink v-if="siteId && link !== false" :to="{ path: `${sitePath(siteId)}/pages`, query: { status: 'set-aside' } }">See {{ aside === 1 ? "it" : "them" }}</NuxtLink></p>
  </div>
  <div v-else-if="score !== null && aside" class="standing" data-kind="aside">
    <p class="standing-h"><span aria-hidden="true">– </span>{{ fmtInt(aside) }} {{ aside === 1 ? page : pages }} set aside</p>
    <p>
      <strong>This score covers {{ fmtInt(pagesIncluded) }} {{ pagesIncluded === 1 ? page : pages }}. {{ asideWords }}.</strong>
      No scan could read {{ aside === 1 ? "it" : "them" }}, so {{ aside === 1 ? "it is" : "they are" }} in no figure and nothing is assumed about {{ aside === 1 ? "it" : "them" }}.<template v-if="!part"> Every other {{ page }} of the site was read.</template>
    </p>
    <p v-if="siteId && link !== false"><NuxtLink :to="{ path: `${sitePath(siteId)}/pages`, query: { status: 'set-aside' } }">See {{ aside === 1 ? "the page that was set aside, and why" : `the ${fmtInt(aside)} pages that were set aside, and why each was` }}</NuxtLink></p>
  </div>
  <p v-else-if="score !== null && everyPageRead(covers)" class="standing" data-kind="complete"><span aria-hidden="true">✓ </span><strong>Every {{ page }} in scope was read.</strong> All {{ fmtInt(pagesIncluded) }} {{ pagesIncluded === 1 ? `${page} is` : `${pages} are` }} in this score.</p>
  <p v-if="score !== null && part" class="standing" data-kind="provisional"><strong>The site has not been read whole.</strong> {{ part }}</p>
  <CoveredNote v-if="score !== null && pagesCovered" :pages="pagesCovered" :site-id="siteId" :link="link" />
  <WhyNot100 v-if="score !== null && !(held === 'covered' && pagesCovered)" :held="held ?? null" :waiting="waiting" :unit="unit" :site-id="siteId" :link="link" />
  <p v-if="score !== null && waiting && held !== 'review'" class="standing" data-kind="held"><strong>{{ plural(waiting, `${unit} is`, `${unit}s are`) }} waiting for a person.</strong> {{ waiting === 1 ? "It is" : "They are" }} not counted as failed. {{ waiting === 1 ? "It counts" : "Each counts" }} as not yet passed, which lowers the score until every question about it is judged a pass.<template v-if="siteId && link !== false">{{ " " }}<NuxtLink :to="`${sitePath(siteId)}/review`">See what is waiting</NuxtLink></template></p>
  <template v-if="score !== null">
    <p v-for="line in out" :key="line.lead" class="standing-out"><strong>{{ line.lead }}</strong> {{ line.rest }}</p>
    <p v-if="(partsLeftOut || onlyParts) && siteId && link !== false" class="standing-out"><NuxtLink :to="`${sitePath(siteId)}/settings`">See which parts</NuxtLink></p>
  </template>
</template>
