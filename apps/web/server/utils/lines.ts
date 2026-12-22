/**
 * Lines as a stream, a few hundred at a time, so a large file never sits in
 * memory whole. `turn` runs each part when its turn comes. `ended` is called
 * once, when no more lines will be worked out: all sent, failed, or stopped.
 * `stop` is for a visitor who has left: nothing is read after it.
 */
export function lineStream(source: Iterable<string>, turn: (work: () => void) => Promise<void>, ended: () => void): { stream: ReadableStream<Uint8Array>; stop: () => void } {
  const encoder = new TextEncoder();
  const lines = source[Symbol.iterator]();
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    try {
      lines.return?.();
    } finally {
      ended();
    }
  };
  let out: ReadableStreamDefaultController<Uint8Array> | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      out = controller;
    },
    pull: (controller) =>
      turn(() => {
        if (over) return;
        try {
          let chunk = "";
          for (let i = 0; i < 500; i++) {
            const next = lines.next();
            if (next.done) {
              if (chunk) controller.enqueue(encoder.encode(chunk));
              controller.close();
              return end();
            }
            chunk += next.value;
          }
          controller.enqueue(encoder.encode(chunk));
        } catch (error) {
          end();
          throw error;
        }
      }),
    cancel: end,
  });
  const stop = () => {
    if (over) return;
    end();
    out?.error(new Error("The visitor left."));
  };
  return { stream, stop };
}
