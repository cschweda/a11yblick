import { core } from "../../utils/core";
import { attempt, clearSessionCookie, clientIp, fail, text } from "../../utils/http";
import { tellOwners } from "../../utils/sign-in-mail";

// Choosing a new password with a link (design §10.2). The link shows whose
// account it is; the form changes the password. Nobody is signed in by it.
export default defineEventHandler(async (event) => {
  const { accounts, auth } = await core();
  if (event.method === "GET") {
    const user = auth.resetFor(accounts, text(getQuery(event).token, 200));
    return user ? { valid: true, email: user.email } : { valid: false };
  }
  if (event.method !== "POST") return fail(405, "Not allowed.");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  await attempt(() => auth.resetPassword(accounts, text(body.token, 200), text(body.password, 1000), new Date(), clientIp(event)));
  tellOwners();
  clearSessionCookie(event);
  return { ok: true };
});
