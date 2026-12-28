import { core } from "../../../utils/core";
import { mayDecide, mayTakeAllBack } from "../../../utils/decisions";
import { heavyHandler } from "../../../utils/heavy";
import { shownIn } from "../../../utils/shown-in";
import { attempt, fail, oneOf, record, sessionOf, siteOf } from "../../../utils/http";

// One person's pass for every element seen to change clearly when it got
// keyboard focus, or for one group built the same way (design §5.10), or all
// of those taken back.
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { siteId } = await siteOf(event, "edit");
  const { db, lib } = await core();
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const verdict = oneOf(body.verdict, ["pass", "unreviewed"] as const);
  if (!verdict) return fail(400, "Say whether to pass them or take the passes back.");
  mayTakeAllBack(event, verdict);
  const shown = verdict === "pass" ? shownIn(body) : "";
  let group: string | undefined;
  if (body.group !== undefined) {
    if (verdict !== "pass" || typeof body.group !== "string" || !/^[0-9a-f]{16}$/.test(body.group)) return fail(400, "Say which group.");
    group = body.group;
  }
  mayDecide(event);
  const items = await attempt(() => (verdict === "pass" ? lib.passFocus(db, siteId, session.user.email, { shown, ...(group ? { key: group } : {}) }) : lib.withdrawFocus(db, siteId)));
  await record(event, "review.focus", `site:${siteId}`, { site: siteId, verdict, items, ...(group ? { group } : {}) });
  return { ok: true, items };
});
