import { renderSVG } from "uqr";
import { confirmCode, confirmPerson } from "../../utils/confirm";
import { core } from "../../utils/core";
import { attempt, clientIp, fail, record, sessionOf, setSessionCookie, text } from "../../utils/http";
import { tellOwners } from "../../utils/sign-in-mail";

// One's own two-step sign-in (design §10.2). GET says how it stands. POST:
//   begin   the password; answers with the QR code for the app, once. For
//           another phone in place of the one there is, a code from that one
//           as well: it goes on working until the new one has shown a code
//   confirm a first code from the app: turns it on, answers with the backup codes, once
//   codes   the password and a code: new backup codes in place of the old
// Nobody turns their own off: everyone must use it. For a lost phone there
// are the backup codes, and after them a superadmin (Admin → People).
export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const { accounts, auth } = await core();
  const { id, email } = session.user;
  if (event.method === "GET") return auth.twoStepState(accounts, id);
  if (event.method !== "POST") return fail(405, "Not allowed.");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const password = text(body.password, 1000);
  const code = text(body.code, 100);

  if (body.do === "begin") {
    const { on } = auth.twoStepState(accounts, id);
    await confirmPerson(event, { password, ...(on ? { code } : {}) });
    const { secret } = await attempt(() => auth.beginTwoStep(accounts, id, new Date(), { anotherPhone: on }));
    // Drawn here: the secret goes to this person's browser, and to no service that makes pictures.
    const svg = renderSVG(auth.twoStepAddress(secret, email, "a11yblick"), { ecc: "M", border: 4 });
    return { key: secret.match(/.{4}/g)!.join(" "), picture: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}` };
  }
  if (body.do === "confirm") {
    const before = auth.twoStepState(accounts, id).on;
    // Counted as every other code is: somebody else in this session must not guess it and be given the backup codes.
    const codes = await confirmCode(event, () => auth.confirmTwoStep(accounts, id, code, new Date(), clientIp(event)), "That code is not right. Type the one your app shows now. If it is refused again, check that your phone sets its time by itself, or begin again.");
    // Every session there was ends, this one too, and a new one takes its place: a cookie that was
    // copied while the password alone had been given must not become good for everything now.
    const ended = auth.endAllSessions(accounts, id);
    const fresh = auth.createSession(accounts, id, { ip: clientIp(event), userAgent: getRequestHeader(event, "user-agent") ?? null });
    setSessionCookie(event, fresh.token, fresh.expiresAt);
    await record(event, before ? "two-step.another-phone" : "two-step.on", `user:${id}`, { otherSessionsEnded: ended - 1 });
    tellOwners();
    return { codes, csrf: fresh.csrf };
  }
  if (body.do === "codes") {
    if (!auth.twoStepState(accounts, id).on) return fail(400, "Two-step sign-in is not on.");
    await confirmPerson(event, { password, code });
    const codes = auth.newBackupCodes(accounts, id, clientIp(event));
    await record(event, "two-step.new-backup-codes", `user:${id}`);
    tellOwners();
    return { codes };
  }
  return fail(400, "Say what to do.");
});
