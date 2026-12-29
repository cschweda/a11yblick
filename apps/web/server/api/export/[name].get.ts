import { core } from "../../utils/core";
import { sendCsv } from "../../utils/csv";
import { heavyHandler } from "../../utils/heavy";
import { fail, record, sessionOf } from "../../utils/http";

// The report for every site this user may see, in one file: each open issue
// on each page, with its success criterion, what is wrong and how to fix it.
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  // Reports leave the app: not for an auditor, who reads them on screen.
  const { db, lib, accounts, auth, shots } = await core();
  const name = getRouterParam(event, "name") ?? "";
  if (name !== "report.csv" && name !== "third-party-content.csv") return fail(404, "Not found.");
  const mine = auth.visibleSites(accounts, session.user);
  const file = name === "report.csv" ? lib.exportReportAll(db, mine) : lib.exportOthers(db, lib.siteSummaries(db, mine).map((s) => s.id), shots);
  await record(event, "export", null, { file: name.replace(/\.csv$/, ""), sites: "all the user may see" });
  return sendCsv(event, file);
});
