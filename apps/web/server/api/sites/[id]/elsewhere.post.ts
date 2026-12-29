import { core } from "../../../utils/core";
import { attempt, fail, num, oneOf, record, siteOf, text } from "../../../utils/http";
import { noteSite } from "../../../utils/notes";

// Content published on another service (design §10.9): whether it is this
// organization's, that it passes on its author's word, or a request to test it again now.
export default defineEventHandler(async (event) => {
  const { session, site, siteId } = await siteOf(event, "edit");
  const { db, lib, accounts, auth } = await core();
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const id = num(body.id);
  const say = oneOf(body.say, ["ours", "not-ours", "undecided", "verified", "not-verified", "test-again"] as const);
  if (!id || !Number.isInteger(id) || !say) return fail(400, "Say which content, and what about it.");
  if (say === "verified") {
    // Not cut short: a note that is too long is refused, with the reason.
    const word = { author: text(body.author, 300), said: typeof body.said === "string" ? body.said : "" };
    const item = lib.elsewhereList(db, siteId).find((c) => c.id === id);
    if (!item) return fail(400, "There is no such content on this site.");
    await attempt(() => lib.verifyElsewhere(db, siteId, id, word, session.user.email));
    try {
      // What the author answered is kept for good, whatever becomes of the item or of the pass (design §10.7).
      const about = { kind: "supplier" as const, id: item.url, what: `${lib.elsewhereName(item)}, ${item.url}`, check: null, pageUrl: null, foundAt: null };
      const note = auth.addNote(accounts, { site: noteSite(site), by: { name: session.user.name, email: session.user.email }, about, outcome: "other", person: word.author.trim(), body: `Passed by hand: its author confirmed that it meets WCAG 2.1 A and AA.\n\n${word.said.trim()}` });
      await record(event, "note.added", `site:${siteId}`, { note: note.seq, hash: note.hash });
    } catch (error) {
      // No pass without its permanent note: what stood before stands again.
      lib.verifyElsewhere(db, siteId, id, item.verified, item.verified?.by ?? session.user.email, new Date(item.verified?.at ?? Date.now()));
      return fail(400, (error as Error).message);
    }
    await record(event, "elsewhere.verified", `site:${siteId}`, { content: id, url: item.url, author: word.author.trim() });
    return { ok: true };
  }
  if (say === "not-verified") {
    await attempt(() => lib.verifyElsewhere(db, siteId, id, null, session.user.email));
    await record(event, "elsewhere.not-verified", `site:${siteId}`, { content: id });
    return { ok: true };
  }
  await attempt(() => (say === "test-again" ? lib.testElsewhereAgain(db, siteId, id) : lib.decideElsewhere(db, siteId, id, say === "undecided" ? null : say === "ours", session.user.email)));
  await record(event, `elsewhere.${say}`, `site:${siteId}`, { content: id });
  return { ok: true };
});
