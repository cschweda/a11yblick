import type { H3Event } from "h3";
import type { Csv } from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";
import { withTop } from "./csv-top";
import { csvNote, helpDesk, helpNote } from "./help";
import { take } from "./heavy";
import { fail, sessionOf } from "./http";
import { lineStream } from "./lines";
import { zoneOf } from "./sign-in-mail";
import { places, TooMany } from "./turns";

const downloads = places(config.instance.downloadsPerAccount, 0);

/**
 * Send a CSV as a download, streamed (design §12.1). Its lines are worked out
 * as they are sent, so each part waits its turn like any other heavy work,
 * and one account has only so many downloads open.
 */
export async function sendCsv(event: H3Event, table: Csv): Promise<ReadableStream<Uint8Array>> {
  const { user } = sessionOf(event);
  const file = withTop(table, { now: new Date(), timeZone: zoneOf(user.time_zone), help: helpDesk(), helpNote: helpNote(), note: csvNote() });
  const leave = await downloads(user.id).catch((error: unknown) => {
    if (error instanceof TooMany) return fail(429, "Too many downloads are running for your account. Wait for one to finish.");
    throw error;
  });
  // The place is given back when the work has ended, not merely the visit.
  const { stream, stop } = lineStream(file.lines, (work) => take(null, work), leave);
  event.node.res.once("close", stop);
  if (event.node.res.closed || event.node.req.socket.destroyed) stop();
  setResponseHeaders(event, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file.filename}"` });
  return stream;
}
