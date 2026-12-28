<script setup lang="ts">
import config from "../../../../a11yblick.config.ts";

// How full the queue is, beside the buttons that add to it. When the person
// has as many waiting as one may have, it says so before a button is pressed,
// and to come back; it stays until there is room, as a message that vanished
// by itself could be missed.
const props = defineProps<{ /** rebuilds can be asked for here too */ rebuilds?: boolean; /** changes when something was asked for or cancelled */ after?: unknown }>();
interface Line { running: number; waiting: number; yours: number }
const queue = ref<{ scans: Line; rebuilds: Line } | null>(null);
const read = async () => void (queue.value = await api("/api/queue"));
watch(() => props.after, () => void read().catch(() => undefined));
let stop: (() => void) | undefined;
onMounted(() => {
  void read().catch(() => undefined);
  stop = keepFresh(() => 10_000, () => !document.hidden, read);
});
onBeforeUnmount(() => stop?.());
const full = computed(() => {
  const q = queue.value;
  if (!q) return [];
  return [
    ...(q.scans.yours >= config.crawl.waitingPerPerson ? [`${fmtInt(q.scans.yours)} scans`] : []),
    ...(props.rebuilds && q.rebuilds.yours >= config.rebuild.waitingPerPerson ? [`${fmtInt(q.rebuilds.yours)} rebuilds`] : []),
  ];
});
const line = (what: string, l: Line, most: number) => `${fmtInt(l.running)} of ${most} ${what} running, ${fmtInt(l.waiting)} waiting`;
</script>

<template>
  <div class="queue-note">
    <p v-if="queue" class="small">Queue, over all sites: <span class="num">{{ line("scans", queue.scans, config.crawl.scansAtOnce) }}</span><template v-if="rebuilds">; <span class="num">{{ line("rebuilds", queue.rebuilds, config.rebuild.atOnce) }}</span></template>.<template v-if="!full.length && queue.scans.running >= config.crawl.scansAtOnce"> A scan asked for now waits its turn and starts by itself.</template></p>
    <div role="status">
      <div v-if="full.length" class="queue-full">
        <p><strong><span aria-hidden="true">■ </span>Your queue is full</strong></p>
        <p class="small">You have {{ full.join(" and ") }} waiting, the most one person may have. Come back when some of them have run: this box goes away by itself when there is room. Nothing that waits is lost. <NuxtLink to="/status#st-scans">See what is waiting</NuxtLink></p>
      </div>
    </div>
  </div>
</template>
