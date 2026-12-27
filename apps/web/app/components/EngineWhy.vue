<script setup lang="ts">
// The engines' answer about one element, with an icon that opens each one's
// own reason: why it failed the element, or why it could not tell. Opens on
// hover, keyboard focus or a tap, stays while the pointer is on it, and Esc
// closes it (WCAG 1.4.13). On paper the reasons are written out.
import type { EngineNote } from "@a11yblick/db";
const props = defineProps<{ agreement: string; check?: string; notes?: EngineNote[]; about: string }>();

const id = useId();
const button = ref<HTMLButtonElement>();
const panel = ref<HTMLElement>();
const open = ref(false);
let openedAt = 0;
let closing: ReturnType<typeof setTimeout> | undefined;
const reasons = computed(() => engineReasons(props.agreement, props.notes ?? [], props.check));

function show() {
  clearTimeout(closing);
  if (open.value || !panel.value || !button.value) return;
  // In the top layer, so a table that scrolls sideways does not cut it off.
  panel.value.showPopover();
  open.value = true;
  const at = button.value.getBoundingClientRect();
  openedAt = at.top;
  const box = panel.value.getBoundingClientRect();
  const gap = 6;
  const below = at.bottom + gap + box.height <= window.innerHeight || at.top < box.height + gap;
  panel.value.style.left = `${Math.max(gap, Math.min(at.left, window.innerWidth - box.width - gap))}px`;
  panel.value.style.top = `${below ? at.bottom + gap : at.top - box.height - gap}px`;
}
function hide() {
  clearTimeout(closing);
  if (open.value) panel.value?.hidePopover();
  open.value = false;
}
const hideSoon = () => {
  clearTimeout(closing);
  closing = setTimeout(hide, 200);
};
const onKey = (event: KeyboardEvent) => event.key === "Escape" && hide();
// It is placed on the screen, not in the page: it closes once its icon has moved away from it.
const onScroll = () => Math.abs((button.value?.getBoundingClientRect().top ?? 0) - openedAt) > 4 && hide();
watch(open, (now) => {
  const change = now ? "addEventListener" : "removeEventListener";
  document[change]("keydown", onKey as EventListener);
  window[change]("scroll", onScroll, true);
});
onBeforeUnmount(hide);
</script>

<template>
  <div class="why">
    <span>{{ agreementWord(agreement) }}</span>
    <button ref="button" type="button" class="why-btn noprint" :aria-label="`Why: ${about}`" :aria-expanded="open" :aria-describedby="id" @mouseenter="show" @mouseleave="hideSoon" @focus="show" @blur="hideSoon" @click="show">
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M8 7v4.5M8 4.2v1.6" stroke="currentColor" stroke-width="1.8" /></svg>
    </button>
    <div :id="id" ref="panel" popover="manual" class="why-panel" @mouseenter="show" @mouseleave="hideSoon">
      <div v-for="r in reasons" :key="r.engine" class="why-one"><strong>{{ r.engine }}<template v-if="r.answer">: {{ r.answer }}</template></strong><span>{{ r.why }}</span></div>
    </div>
    <div class="printonly small"><div v-for="r in reasons" :key="r.engine">{{ [r.engine, r.answer].filter(Boolean).join(": ") }} {{ r.why }}</div></div>
  </div>
</template>
