import type { H3Event } from "h3";
import type { Csv } from "@a11yblick/db";

/** Send a CSV as a download, streamed (design §12.1). */
export function sendCsv(event: H3Event, file: Csv): ReadableStream<Uint8Array> {
  setResponseHeaders(event, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file.filename}"` });
  const encoder = new TextEncoder();
  const lines = file.lines[Symbol.iterator]();
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      // A few hundred lines at a time, so a large export never sits in memory whole.
      let chunk = "";
      for (let i = 0; i < 500; i++) {
        const next = lines.next();
        if (next.done) {
          if (chunk) controller.enqueue(encoder.encode(chunk));
          controller.close();
          return;
        }
        chunk += next.value;
      }
      controller.enqueue(encoder.encode(chunk));
    },
  });
}
