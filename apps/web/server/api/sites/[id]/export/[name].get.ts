import { core } from "../../../../utils/core";
import { issueFilter, pageFilter } from "../../../../utils/filters";
import { fail, record, siteOf } from "../../../../utils/http";

// CSV downloads (design §12.1): the table as it is filtered and sorted on
// screen, UTF-8 with a byte-order mark, streamed.
export default defineEventHandler(async (event) => {
  const { siteId } = await siteOf(event);
  const { db, lib } = await core();
  const name = (getRouterParam(event, "name") ?? "").replace(/\.csv$/, "");
  const file =
    name === "issues"
      ? lib.exportIssues(db, siteId, issueFilter(event))
      : name === "occurrences"
        ? lib.exportOccurrences(db, siteId, issueFilter(event))
        : name === "pages"
          ? lib.exportPages(db, siteId, pageFilter(event))
          : name === "success-criteria"
            ? lib.exportCriteria(db, siteId)
            : null;
  if (!file) return fail(404, "Not found.");
  await record(event, "export", `site:${siteId}`, { file: name });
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
});
