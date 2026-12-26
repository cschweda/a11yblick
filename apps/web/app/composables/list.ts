/** How many rows of a list come before this page of it, so that its numbers go on from the page before. */
export function useListStart(pageSize: () => number) {
  const route = useRoute();
  return computed(() => (Math.max(1, Number(route.query.page ?? 1) || 1) - 1) * pageSize());
}
