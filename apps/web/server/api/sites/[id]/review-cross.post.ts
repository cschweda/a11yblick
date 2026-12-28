import { core } from "../../../utils/core";
import { mayDecide, mayTakeAllBack } from "../../../utils/decisions";
import { heavyHandler } from "../../../utils/heavy";
import { shownIn } from "../../../utils/shown-in";
import { attempt, fail, oneOf, record, sessionOf, siteOf } from "../../../utils/http";

// One person's pass for a group of elements built the same way that only the
// third engine asked about (design §5.14), or all of those taken back.
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { siteId } = await siteOf(event, "edit");
  const { db, lib } = await core();
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const verdict = oneOf(body.verdict, ["pass", "unreviewed"] as const);
  if (!verdict) return fail(400, "Say whether to pass them or take the passes back.");
  mayTakeAllBack(event, verdict);
  const shown = verdict === "pass" ? shownIn(body) : "";
  const group = typeof body.group === "string" && /^[0-9a-f]{16}$/.test(body.group) ? body.group : "";
  if (verdict === "pass" && !group) return fail(400, "Say which group.");
  mayDecide(event);
  const items = await attempt(() => (verdict === "pass" ? lib.passCross(db, siteId, session.user.email, group, shown) : lib.withdrawCross(db, siteId)));
  await record(event, "review.cross", `site:${siteId}`, { site: siteId, verdict, items, ...(group ? { group } : {}) });
  return { ok: true, items };
});
