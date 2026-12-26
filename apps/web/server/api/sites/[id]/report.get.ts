import { core } from "../../../utils/core";
import { heavyHandler } from "../../../utils/heavy";
import { fail, record, siteOf } from "../../../utils/http";

// The audit report, to print and sign: the site's record, every success
// criterion with how the site stands on it, and the newest ledger entry about the site,
// which fixes what the record was when the report was made. It leaves the
// app on paper, so it is for those who may change the site, and each one
// made is in the audit log.
export default heavyHandler(async (event) => {
  const { siteId, session } = await siteOf(event, "edit");
  const { db, lib } = await core();
  const { report, criteria, head } = lib.readSite(db, siteId, (read) => ({
    report: lib.siteRecord(db, siteId, new Date(), read),
    criteria: lib.criteriaTable(db, siteId, read),
    // The site's own newest entry: the instance's would tell of scans of sites this person may not see.
    head: lib.ledgerHeadFor(db, siteId),
  }));
  if (!report) return fail(404, "Not found.");
  await record(event, "report.made", `site:${siteId}`, { score: report.score.score, pages: report.pages.length, ledgerSeq: head?.seq ?? null });
  return { ...report, criteria, ledger: head, preparedBy: { name: session.user.name, email: session.user.email } };
});
