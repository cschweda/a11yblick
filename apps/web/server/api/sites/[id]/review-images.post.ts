import { core } from "../../../utils/core";
import { mayDecide, mayTakeAllBack } from "../../../utils/decisions";
import { heavyHandler } from "../../../utils/heavy";
import { shownIn } from "../../../utils/shown-in";
import { attempt, fail, oneOf, record, sessionOf, siteOf } from "../../../utils/http";

// One person's pass for the unread images shown together, each with its
// picture (design §5.12), or all of those taken back.
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { siteId } = await siteOf(event, "edit");
  const { db, lib, shots } = await core();
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const verdict = oneOf(body.verdict, ["pass", "unreviewed"] as const);
  if (!verdict) return fail(400, "Say whether to pass them or take the passes back.");
  mayTakeAllBack(event, verdict);
  const shown = verdict === "pass" ? shownIn(body) : "";
  mayDecide(event);
  const items = await attempt(() => (verdict === "pass" ? lib.passUnread(db, siteId, shots, session.user.email, shown) : lib.withdrawUnread(db, siteId)));
  await record(event, "review.images", `site:${siteId}`, { site: siteId, verdict, items });
  return { ok: true, items };
});
