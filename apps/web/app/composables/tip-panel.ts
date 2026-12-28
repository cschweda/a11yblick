/**
 * A short explanation that opens beside its button: on hover, keyboard focus
 * or a tap. It stays while the pointer is on it, and Esc closes it (WCAG
 * 1.4.13). The component binds `button` and `panel` (a popover) and the events.
 */
export function useTipPanel() {
  const button = ref<HTMLButtonElement>();
  const panel = ref<HTMLElement>();
  const open = ref(false);
  let openedAt = 0;
  let closing: ReturnType<typeof setTimeout> | undefined;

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
  return { button, panel, open, show, hideSoon };
}
