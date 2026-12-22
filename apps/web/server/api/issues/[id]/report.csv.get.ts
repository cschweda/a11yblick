import { core } from "../../../utils/core";
import { sendCsv } from "../../../utils/csv";
import { heavyHandler } from "../../../utils/heavy";
import { fail, record, siteOfRow } from "../../../utils/http";

// One issue as a list to work through: every element still to fix, on every
// page, with the rows and columns of the site's full report.
export default heavyHandler(async (event) => {
  const { id, siteId } = await siteOfRow(event, "issues", "edit");
  const { db, lib } = await core();
  const file = lib.exportIssueReport(db, id);
  if (!file) return fail(404, "Not found.");
  await record(event, "export", `site:${siteId}`, { file: "issue", issue: id });
  return sendCsv(event, file);
});
