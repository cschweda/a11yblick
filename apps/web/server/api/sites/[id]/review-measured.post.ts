import { core } from "../../../utils/core";
import { attempt, fail, oneOf, record, sessionOf, siteOf } from "../../../utils/http";

// One person's pass for every contrast item that measured well enough
// (design §5.9), or all of those taken back. Beside the score, never in it.
export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const { siteId } = await siteOf(event, "edit");
  const { db, lib } = await core();
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const verdict = oneOf(body.verdict, ["pass", "unreviewed"] as const);
  if (!verdict) return fail(400, "Say whether to pass them or take the passes back.");
  const items = await attempt(() => (verdict === "pass" ? lib.passMeasured(db, siteId, session.user.email) : lib.withdrawMeasured(db, siteId)));
  await record(event, "review.measured", `site:${siteId}`, { site: siteId, verdict, items });
  return { ok: true, items };
});
