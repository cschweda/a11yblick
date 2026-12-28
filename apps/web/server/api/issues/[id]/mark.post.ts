import { core } from "../../../utils/core";
import { mayDecide } from "../../../utils/decisions";
import { heavyHandler } from "../../../utils/heavy";
import { adminOf, attempt, fail, idParam, oneOf, record, sessionOf, siteOf, text } from "../../../utils/http";

// A reviewer's decision about an issue (design §8.3), with a reason. "False
// positive" takes the issue out of the score, is counted beside it, and puts
// a step in the score's history. "Acknowledged" changes no number.
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { db, lib } = await core();
  const issueId = idParam(event);
  const row = db.prepare("select site_id, state from issues where id = ?").get(issueId) as { site_id: number; state: string } | undefined;
  if (!row) return fail(404, "Not found.");
  await siteOf(event, "edit", row.site_id);
  // It can take a failure out of the score: an admin's (design §10.2).
  adminOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const state = oneOf(body.state, ["false-positive", "acknowledged", "open"] as const);
  if (!state) return fail(400, "Choose a decision.");
  const reason = text(body.reason, 1000).trim();
  if (state !== "open" && reason.length < 10) return fail(400, "Give a reason, in a sentence, that someone reading the audit log later will understand.");
  mayDecide(event);
  await attempt(() => lib.markIssue(db, issueId, state, reason, session.user.email));
  await record(event, state === "open" ? "issue.decision-withdrawn" : `issue.${state}`, `issue:${issueId}`, { site: row.site_id, was: row.state, reason: reason || undefined });
  return { ok: true };
});
