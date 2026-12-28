import { core } from "../../utils/core";
import { mayDecide } from "../../utils/decisions";
import { heavyHandler } from "../../utils/heavy";
import { shownIn } from "../../utils/shown-in";
import { attempt, fail, idParam, oneOf, record, sessionOf, siteOf, text } from "../../utils/http";

// A person's judgment of an uncertain item. It makes no check fail; a check counts as passed when every question about it is judged a pass (design §7.1).
export default heavyHandler(async (event) => {
  const session = sessionOf(event);
  const { db, lib } = await core();
  const itemId = idParam(event);
  const row = db.prepare("select site_id from review_items where id = ?").get(itemId) as { site_id: number } | undefined;
  if (!row) return fail(404, "Not found.");
  const { isAdmin } = await siteOf(event, "edit", row.site_id);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const verdict = oneOf(body.verdict, ["pass", "fail", "unreviewed"] as const);
  if (!verdict) return fail(400, "Choose pass or fail.");
  // `everywhere`: the same element on every page of the site it is on, in one judgment.
  const everywhere = body.everywhere === true;
  // A pass is for what the person saw: a scan may have found something else there since.
  const shown = verdict === "pass" ? shownIn(body) : undefined;
  mayDecide(event);
  const { items } = await attempt(() => lib.setVerdict(db, itemId, verdict, session.user.email, text(body.note, 1000), { everywhere, shown, ownOnly: !isAdmin }));
  await record(event, "review.verdict", `review:${itemId}`, { site: row.site_id, verdict, ...(everywhere ? { items } : {}) });
  return { ok: true, items };
});
