import { core } from "../../../utils/core";
import { fail, record, siteOf } from "../../../utils/http";

// The audit report, to print and sign: the site's record, every success
// criterion with how the site stands on it, and the ledger's newest entry,
// which fixes what the record was when the report was made. It leaves the
// app on paper, so it is for those who may change the site, and each one
// made is in the audit log.
export default defineEventHandler(async (event) => {
  const { siteId, session } = await siteOf(event, "edit");
  const { db, lib } = await core();
  const report = lib.siteRecord(db, siteId);
  if (!report) return fail(404, "Not found.");
  const head = lib.ledgerHead(db);
  await record(event, "report.made", `site:${siteId}`, { score: report.score.score, pages: report.pages.length, ledgerSeq: head?.seq ?? null });
  return { ...report, criteria: lib.criteriaTable(db, siteId), ledger: head, preparedBy: { name: session.user.name, email: session.user.email } };
});
