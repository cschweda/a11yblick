import { core } from "../../../utils/core";
import { attempt, fail, num, oneOf, record, siteOf } from "../../../utils/http";
import { noteSite } from "../../../utils/notes";

// Third-party content that the site links to or shows (design §10.9): a pass by
// hand, which always carries a note of why, or a request to test it again now.
export default defineEventHandler(async (event) => {
  const { session, site, siteId } = await siteOf(event, "edit");
  const { db, lib, accounts, auth } = await core();
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const id = num(body.id);
  const say = oneOf(body.say, ["verified", "not-verified", "test-again"] as const);
  if (!id || !Number.isInteger(id) || !say) return fail(400, "Say which content, and what about it.");
  if (say === "verified") {
    // Not cut short: a note that is too long is refused, with the reason.
    const said = typeof body.said === "string" ? body.said : "";
    const item = lib.elsewhereList(db, siteId).find((c) => c.id === id);
    if (!item) return fail(400, "There is no such content on this site.");
    await attempt(() => lib.verifyElsewhere(db, siteId, id, said, session.user.email));
    try {
      // Why it was passed is kept for good, whatever becomes of the item or of the pass (design §10.7).
      const about = { kind: "supplier" as const, id: item.url, what: `${lib.elsewhereName(item)}, ${item.url}`, check: null, pageUrl: null, foundAt: null };
      const note = auth.addNote(accounts, { site: noteSite(site), by: { name: session.user.name, email: session.user.email }, about, outcome: "other", person: "", body: `Passed by hand.\n\n${said.trim()}` });
      await record(event, "note.added", `site:${siteId}`, { note: note.seq, hash: note.hash });
    } catch (error) {
      // No pass without its permanent note: what stood before stands again.
      lib.verifyElsewhere(db, siteId, id, item.verified?.said ?? null, item.verified?.by ?? session.user.email, new Date(item.verified?.at ?? Date.now()));
      return fail(400, (error as Error).message);
    }
    await record(event, "elsewhere.verified", `site:${siteId}`, { content: id, url: item.url });
    return { ok: true };
  }
  if (say === "not-verified") {
    await attempt(() => lib.verifyElsewhere(db, siteId, id, null, session.user.email));
    await record(event, "elsewhere.not-verified", `site:${siteId}`, { content: id });
    return { ok: true };
  }
  await attempt(() => lib.testElsewhereAgain(db, siteId, id));
  await record(event, `elsewhere.${say}`, `site:${siteId}`, { content: id });
  return { ok: true };
});
