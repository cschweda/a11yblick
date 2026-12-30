// What is folded on a public page can be opened all at once, opens for a link
// that leads into it, and is on paper whatever is open.
export function usePubFolds() {
  const root = useTemplateRef<HTMLElement>("root");
  const folds = () => [...(root.value?.querySelectorAll<HTMLDetailsElement>("details.pub-fold") ?? [])];
  const every = ref(false);
  const openAll = () => {
    every.value = !every.value;
    for (const fold of folds()) fold.open = every.value;
  };
  const openTo = () => {
    const target = location.hash ? document.getElementById(location.hash.slice(1)) : null;
    const fold = target?.closest<HTMLDetailsElement>("details.pub-fold");
    if (!fold || fold.open) return;
    fold.open = true;
    target!.scrollIntoView();
  };
  let forPaper: HTMLDetailsElement[] = [];
  const beforePrint = () => {
    forPaper = folds().filter((fold) => !fold.open);
    for (const fold of forPaper) fold.open = true;
  };
  const afterPrint = () => {
    for (const fold of forPaper.splice(0)) fold.open = false;
  };
  onMounted(() => {
    openTo();
    window.addEventListener("hashchange", openTo);
    window.addEventListener("beforeprint", beforePrint);
    window.addEventListener("afterprint", afterPrint);
  });
  onBeforeUnmount(() => {
    window.removeEventListener("hashchange", openTo);
    window.removeEventListener("beforeprint", beforePrint);
    window.removeEventListener("afterprint", afterPrint);
  });
  return { root, every, openAll, openTo };
}
