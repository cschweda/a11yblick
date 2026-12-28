import { renderSVG } from "uqr";
import { confirmCode, confirmPerson } from "../../utils/confirm";
import { core } from "../../utils/core";
import { attempt, fail, record, sessionOf, text } from "../../utils/http";

// One's own two-step sign-in (design §10.2). GET says how it stands. POST:
//   begin   the password; answers with the QR code for the app, once
//   confirm a first code from the app: turns it on, answers with the backup codes, once
//   codes   the password and a code: new backup codes in place of the old
//   off     the password and a code
export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const { accounts, auth } = await core();
  const { id, email } = session.user;
  if (event.method === "GET") return { ...auth.twoStepState(accounts, id), required: auth.mustSetUpTwoStep(accounts, { role: session.user.role, two_step: 0 }) };
  if (event.method !== "POST") return fail(405, "Not allowed.");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const password = text(body.password, 1000);
  const code = text(body.code, 100);

  if (body.do === "begin") {
    if (auth.twoStepState(accounts, id).on) return fail(400, "Two-step sign-in is already on.");
    await confirmPerson(event, { password });
    const { secret } = await attempt(() => auth.beginTwoStep(accounts, id));
    // Drawn here: the secret goes to this person's browser, and to no service that makes pictures.
    const svg = renderSVG(auth.twoStepAddress(secret, email, "a11yblick"), { ecc: "M", border: 4 });
    return { key: secret.match(/.{4}/g)!.join(" "), picture: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}` };
  }
  if (body.do === "confirm") {
    // Counted as every other code is: somebody else in this session must not guess it and be given the backup codes.
    const codes = await confirmCode(event, () => auth.confirmTwoStep(accounts, id, code), "That code is not right. Type the one your app shows now. If it is refused again, check that your phone sets its time by itself, or begin again.");
    // Sessions opened with the password alone end; this one stays.
    const ended = auth.endAllSessions(accounts, id, { except: session.id });
    await record(event, "two-step.on", `user:${id}`, { otherSessionsEnded: ended });
    return { codes };
  }
  if (body.do === "codes" || body.do === "off") {
    if (!auth.twoStepState(accounts, id).on) return fail(400, "Two-step sign-in is not on.");
    await confirmPerson(event, { password, code });
    if (body.do === "off") {
      auth.endTwoStep(accounts, id);
      await record(event, "two-step.off", `user:${id}`);
      return { ok: true };
    }
    const codes = auth.newBackupCodes(accounts, id);
    await record(event, "two-step.new-backup-codes", `user:${id}`);
    return { codes };
  }
  return fail(400, "Say what to do.");
});
