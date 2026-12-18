import { core } from "../../utils/core";
import { attempt, fail, oneOf, record, sessionOf, text } from "../../utils/http";

// Changes to one's own account: name, theme, password.
export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { accounts, auth } = await core();
  const theme = oneOf(body.theme, ["dark", "light", "system"] as const);
  if (theme) auth.updateUser(accounts, session.user.id, { theme });
  if (typeof body.name === "string") {
    await attempt(() => auth.updateUser(accounts, session.user.id, { name: text(body.name, 120) }));
    await record(event, "account.name-changed", `user:${session.user.id}`);
  }
  if (typeof body.newPassword === "string") {
    if (!(await auth.checkPassword(accounts, session.user.id, text(body.currentPassword, 1000)))) return fail(400, "The current password is not right.");
    // Every other session of this account ends; this one stays.
    await attempt(() => auth.setPassword(accounts, session.user.id, text(body.newPassword, 1000), { keepSession: session.id }));
    await record(event, "account.password-changed", `user:${session.user.id}`);
  }
  return { ok: true };
});
