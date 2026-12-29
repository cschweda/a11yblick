import { core } from "../../../utils/core";
import { attempt, fail, num, oneOf, record, siteOf } from "../../../utils/http";

// Content published on another service (design §10.9): whether it is this
// organization's, or a request to test it again now.
export default defineEventHandler(async (event) => {
  const { session, siteId } = await siteOf(event, "edit");
  const { db, lib } = await core();
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const id = num(body.id);
  const say = oneOf(body.say, ["ours", "not-ours", "undecided", "test-again"] as const);
  if (!id || !Number.isInteger(id) || !say) return fail(400, "Say which content, and what about it.");
  await attempt(() => (say === "test-again" ? lib.testElsewhereAgain(db, siteId, id) : lib.decideElsewhere(db, siteId, id, say === "undecided" ? null : say === "ours", session.user.email)));
  await record(event, `elsewhere.${say}`, `site:${siteId}`, { content: id });
  return { ok: true };
});
