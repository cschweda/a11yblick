/**
 * Read again every so often, for as long as there is something to wait for.
 * One read at a time: the next is counted from the end of the last. A read
 * that fails is made again next time. Returns what stops it.
 */
export function keepFresh(everyMs: () => number, wanted: () => boolean, read: () => Promise<unknown>): () => void {
  let timer: ReturnType<typeof setTimeout>;
  let stopped = false;
  const next = () => {
    if (stopped) return;
    timer = setTimeout(async () => {
      if (wanted()) await read().catch(() => undefined);
      next();
    }, everyMs());
  };
  next();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
