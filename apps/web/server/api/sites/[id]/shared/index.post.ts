import { core } from "../../../../utils/core";
import { linkBase } from "../../../../utils/help";
import { attempt, fail, oneOf, record, siteOf } from "../../../../utils/http";

// Make a link to one of the site's reports, for people with no account. It is shown once.
export default defineEventHandler(async (event) => {
  const { session, siteId } = await siteOf(event, "edit");
  const { accounts, auth } = await core();
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const report = oneOf(body.report, auth.SHARED_REPORTS);
  if (!report) return fail(400, "There is no such report.");
  const { token, shared } = await attempt(() => auth.shareReport(accounts, { siteId, report, by: session.user.email }));
  // The audit log says that a link was made, never the link.
  await record(event, "report.shared", `site:${siteId}`, { report, link: shared.id, until: shared.expiresAt });
  return { link: `${linkBase(getRequestHeader(event, "origin"))}/shared/${token}`, expiresAt: shared.expiresAt };
});
