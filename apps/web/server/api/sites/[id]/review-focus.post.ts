import { core } from "../../../utils/core";
import { mayDecide } from "../../../utils/decisions";
import { heavyHandler } from "../../../utils/heavy";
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
  let group: { key: string; items: number } | undefined;
  if (body.group !== undefined) {
    const asked = (body.group ?? {}) as Record<string, unknown>;
    if (verdict !== "pass" || typeof asked.key !== "string" || !/^[0-9a-f]{16}$/.test(asked.key) || !Number.isInteger(asked.items)) return fail(400, "Say which group, and how many items it had.");
    group = { key: asked.key, items: asked.items as number };
  }
  mayDecide(event);
  const items = await attempt(() => (verdict === "pass" ? lib.passFocus(db, siteId, session.user.email, group) : lib.withdrawFocus(db, siteId)));
  await record(event, "review.focus", `site:${siteId}`, { site: siteId, verdict, items, ...(group ? { group: group.key } : {}) });
  return { ok: true, items };
});
