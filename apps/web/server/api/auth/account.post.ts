import { codeIfOn, confirmPerson } from "../../utils/confirm";
import { core } from "../../utils/core";
import { attempt, clientIp, oneOf, record, sessionOf, text } from "../../utils/http";
import { tellOwners } from "../../utils/sign-in-mail";

// Changes to one's own account: name, theme, time zone, password.
export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { accounts, auth } = await core();
  const theme = oneOf(body.theme, ["dark", "light", "system"] as const);
  if (theme) auth.updateUser(accounts, session.user.id, { theme });
  if (typeof body.timeZone === "string") {
    const timeZone = text(body.timeZone, 64) || null; // empty: the instance's own
    await attempt(() => auth.updateUser(accounts, session.user.id, { timeZone }));
  }
  if (typeof body.name === "string") {
    await attempt(() => auth.updateUser(accounts, session.user.id, { name: text(body.name, 120) }));
    await record(event, "account.name-changed", `user:${session.user.id}`);
  }
  if (typeof body.newPassword === "string") {
    const userId = session.user.id;
    await confirmPerson(event, { password: text(body.currentPassword, 1000), code: await codeIfOn(event, body.code) });
    // Every other session of this account ends; this one stays.
    await attempt(() => auth.setPassword(accounts, userId, text(body.newPassword, 1000), { keepSession: session, ip: clientIp(event) }));
    await record(event, "account.password-changed", `user:${userId}`);
    tellOwners();
  }
  return { ok: true };
});
