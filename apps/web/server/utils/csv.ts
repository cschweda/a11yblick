import type { H3Event } from "h3";
import type { Csv } from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";
import { take } from "./heavy";
import { fail, sessionOf } from "./http";
import { places, TooMany } from "./turns";

const downloads = places(config.instance.downloadsPerAccount, 0);

/**
 * Send a CSV as a download, streamed (design §12.1). Its lines are worked out
 * as they are sent, so each part waits its turn like any other heavy work,
 * and one account has only so many downloads open.
 */
export async function sendCsv(event: H3Event, file: Csv): Promise<ReadableStream<Uint8Array>> {
  const leave = await downloads(sessionOf(event).user.id).catch((error: unknown) => {
    if (error instanceof TooMany) return fail(429, "Too many downloads are running for your account. Wait for one to finish.");
    throw error;
  });
  event.node.res.once("close", leave);
  if (event.node.res.closed || event.node.req.socket.destroyed) leave();
  setResponseHeaders(event, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file.filename}"` });
  const encoder = new TextEncoder();
  const lines = file.lines[Symbol.iterator]();
  return new ReadableStream<Uint8Array>({
    pull: (controller) => take(null, () => {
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
    }),
  });
}
