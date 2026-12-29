import { ownFileReport } from "../../../../utils/file-grades";
import { ownReport } from "../../../../utils/voicecap";
import { core } from "../../../../utils/core";
import { sendCsv } from "../../../../utils/csv";
import { approvalFilter, fileFilter, issueFilter, pageFilter, reviewFilter } from "../../../../utils/filters";
import { heavyHandler } from "../../../../utils/heavy";
import { fail, record, siteOf } from "../../../../utils/http";
import { noteSite } from "../../../../utils/notes";

// CSV downloads (design §12.1): the table as it is filtered and sorted on
// screen, UTF-8 with a byte-order mark, streamed.
export default heavyHandler(async (event) => {
  // A report is taken away from the app: for those who may change the site, not for an auditor who reads it.
  const { site, siteId } = await siteOf(event);
  const { db, lib, accounts, auth, shots } = await core();
  const name = (getRouterParam(event, "name") ?? "").replace(/\.csv$/, "");
  const review = name === "needs-review" ? reviewFilter(event) : null;
  const file = review
    ? lib.exportReview(db, siteId, review.filter, review.grouped)
    :
    name === "report"
      ? lib.exportReport(db, siteId, issueFilter(event))
      : name === "issues"
      ? lib.exportIssues(db, siteId, issueFilter(event))
      : name === "occurrences"
        ? lib.exportOccurrences(db, siteId, issueFilter(event))
        : name === "pages"
          ? lib.exportPages(db, siteId, pageFilter(event))
          : name === "success-criteria"
            ? lib.exportCriteria(db, siteId)
            : name === "images-to-fix"
              ? lib.exportImages(db, siteId)
              : name === "third-party-content"
                ? lib.exportOthers(db, [siteId], shots, site.name)
              : name === "files"
                ? lib.exportFiles(db, siteId, fileFilter(event), new Date(), (address) => ownFileReport(address), lib.externalTo(db, auth.ownFileServers(accounts)))
              : name === "manual-approvals"
                ? lib.exportApprovals(db, siteId, approvalFilter(event))
              : name === "screen-reader"
                ? lib.exportReadings(db, siteId, new Date(), (address) => ownReport(address))
                : name === "notes"
                  ? auth.exportNotes(auth.siteNotes(accounts, noteSite(site)), site.name)
                  : null;
  if (!file) return fail(404, "Not found.");
  await record(event, "export", `site:${siteId}`, { file: name });
  return sendCsv(event, file);
});
