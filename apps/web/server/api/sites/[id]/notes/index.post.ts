import { core } from "../../../../utils/core";
import { heavyHandler } from "../../../../utils/heavy";
import { attempt, fail, oneOf, record, siteOf, text } from "../../../../utils/http";
import { noteAbout, noteSite } from "../../../../utils/notes";

// Add a note. The date and time are the server's and the name is that of
// whoever is signed in: neither is taken from the request. There is no way to
// change or remove one.
export default heavyHandler(async (event) => {
  const { session, site, siteId } = await siteOf(event, "edit");
  const { accounts, auth } = await core();
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const about = await noteAbout(siteId, body.about);
  const outcome = oneOf(body.outcome, auth.NOTE_OUTCOMES);
  if (!outcome) return fail(400, "Choose what happened.");
  // Not cut short: a note that is too long is refused, with the reason.
  const words = typeof body.body === "string" ? body.body : "";
  const note = await attempt(() => auth.addNote(accounts, { site: noteSite(site), by: { name: session.user.name, email: session.user.email }, about, outcome, person: text(body.person, 200), body: words }));
  await record(event, "note.added", `site:${siteId}`, { note: note.seq, hash: note.hash });
  return { seq: note.seq, at: note.at };
});
