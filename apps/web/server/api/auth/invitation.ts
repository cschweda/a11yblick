import { core } from "../../utils/core";
import { attempt, clientIp, fail, setSessionCookie, text } from "../../utils/http";
import { tellOwners } from "../../utils/sign-in-mail";

// Accepting an invitation: the link's token shows who it is for; the form creates the account.
export default defineEventHandler(async (event) => {
  const { accounts, auth } = await core();
  if (event.method === "GET") {
    const token = text(getQuery(event).token, 200);
    const invitation = auth.invitationFor(accounts, token);
    return invitation ? { valid: true, email: invitation.email, role: invitation.role, title: invitation.title, accessDays: invitation.access_days, until: invitation.expires_at } : { valid: false, ...auth.linkEnd(accounts, "invitation", token) };
  }
  if (event.method !== "POST") return fail(405, "Not allowed.");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const user = await attempt(() => auth.acceptInvitation(accounts, text(body.token, 200), { name: text(body.name, 120), password: text(body.password, 1000) }, new Date(), clientIp(event)));
  const session = auth.createSession(accounts, user.id, { ip: clientIp(event), userAgent: getRequestHeader(event, "user-agent") ?? null });
  setSessionCookie(event, session.token, session.expiresAt);
  tellOwners();
  return { ok: true };
});
