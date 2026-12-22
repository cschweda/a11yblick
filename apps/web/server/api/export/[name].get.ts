import { core } from "../../utils/core";
import { sendCsv } from "../../utils/csv";
import { heavyHandler } from "../../utils/heavy";
import { fail, record, sessionOf } from "../../utils/http";

// The report for every site this user may see, in one file: each open issue
// on each page, with its success criterion, what is wrong and how to fix it.
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  // Reports leave the app: not for an auditor, who reads them on screen.
  if (session.user.role === "viewer") return fail(403, "An auditor reads the results here; ask an administrator for a downloaded report.");
  const { db, lib, accounts, auth } = await core();
  if ((getRouterParam(event, "name") ?? "") !== "report.csv") return fail(404, "Not found.");
  const file = lib.exportReportAll(db, auth.visibleSites(accounts, session.user));
  await record(event, "export", null, { file: "report", sites: "all the user may see" });
  return sendCsv(event, file);
});
