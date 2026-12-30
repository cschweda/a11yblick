import { core } from "../../utils/core";
import { attempt, clientIp, fail, setSessionCookie, text } from "../../utils/http";

// First run (design §10.3). GET says whether setup is pending and whether
// the token in hand is good; POST creates the first admin and signs them in.
export default defineEventHandler(async (event) => {
  const { accounts, auth } = await core();
  if (event.method === "GET") {
    const token = text(getQuery(event).token, 200);
    return { pending: auth.setupState(accounts) === "pending", valid: auth.setupTokenValid(accounts, token) };
  }
  if (event.method !== "POST") return fail(405, "Not allowed.");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const user = await attempt(() => auth.completeSetup(accounts, text(body.token, 200), { email: text(body.email, 254), name: text(body.name, 120), password: text(body.password, 1000) }, new Date(), clientIp(event)));
  const session = auth.createSession(accounts, user.id, { ip: clientIp(event), userAgent: getRequestHeader(event, "user-agent") ?? null });
  setSessionCookie(event, session.token, session.expiresAt);
  return { ok: true };
});
