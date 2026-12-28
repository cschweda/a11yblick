import { core } from "../../../utils/core";
import { mayDecide, mayTakeAllBack } from "../../../utils/decisions";
import { heavyHandler } from "../../../utils/heavy";
import { shownIn } from "../../../utils/shown-in";
import { attempt, fail, oneOf, record, sessionOf, siteOf, text } from "../../../utils/http";

// One person's pass for every contrast item that measured well enough
// (design §5.9), or all of those taken back. Each check counts as passed once every question about it is judged a pass (design §7.1).
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { siteId } = await siteOf(event, "edit");
  const { db, lib } = await core();
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const verdict = oneOf(body.verdict, ["pass", "unreviewed"] as const);
  if (!verdict) return fail(400, "Say whether to pass them or take the passes back.");
  mayTakeAllBack(event, verdict);
  // `reported`: those an engine called a failure, passed with one written reason.
  const reported = body.reported === true;
  const shown = verdict === "pass" ? shownIn(body) : "";
  mayDecide(event);
  const items = await attempt(() => (verdict === "pass" ? lib.passMeasured(db, siteId, session.user.email, { reported, reason: text(body.reason, 1000), shown }) : lib.withdrawMeasured(db, siteId)));
  await record(event, "review.measured", `site:${siteId}`, { site: siteId, verdict, items, ...(reported ? { reported } : {}) });
  return { ok: true, items };
});
