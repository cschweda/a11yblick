import config from "../../../../../a11yblick.config.ts";
import { core } from "../../utils/core";
import { helpDesk } from "../../utils/help";
import { mailConfigured, sendMail } from "../../utils/mail";
import { tellOfSignIn } from "../../utils/sign-in-mail";
import { clientIp, fail, setSessionCookie, text } from "../../utils/http";

export default defineEventHandler(async (event) => {
  const body = (await readBody(event)) as Record<string, unknown> | null;
  const { accounts, auth } = await core();
  const result = await auth.login(accounts, { email: text(body?.email, 254), password: text(body?.password, 1000), code: text(body?.code, 100), ip: clientIp(event), userAgent: getRequestHeader(event, "user-agent") ?? null });
  if (!result.ok) {
    // The password was right. Nobody is signed in yet: the page asks for the code, and sends all three.
    if (result.reason === "code-needed") return { ok: false, codeNeeded: true };
    if (result.reason === "wrong-code") return fail(401, "That code is not right, or was used already. Wait for the next one in your app, and type that.");
    if (result.reason === "ended") return fail(401, `Your access has ended. To have it renewed, ${helpDesk() ? `file a ticket with ${helpDesk()}` : "ask the person who invited you"}.`);
    if (result.reason === "setup-over") return fail(401, `The time to set up two-step sign-in for this account is over, so the password alone no longer signs in. ${helpDesk() ? `File a ticket with ${helpDesk()}` : "Ask a superadmin"} for a link to choose a new password. You can set it up after that.`);
    if (result.reason === "invalid") return fail(401, "That email address and password do not match an account.");
    if (result.reason === "busy") {
      setResponseHeader(event, "Retry-After", 5);
      return fail(503, "Too many people are signing in at this moment. Try again in a few seconds.");
    }
    const minutes = Math.max(1, Math.ceil((result.retryAfterSeconds ?? 60) / 60));
    setResponseHeader(event, "Retry-After", result.retryAfterSeconds ?? 60);
    return fail(429, result.reason === "locked" ? `Too many failed sign-ins for this address. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` : `Too many sign-in attempts from this network. Try again in ${minutes} minutes.`);
  }
  setSessionCookie(event, result.token, result.expiresAt);
  if (result.newNetwork && mailConfigured()) {
    const { user } = result;
    const ip = clientIp(event);
    // Nobody waits for it. The audit log says whether it went out.
    void tellOfSignIn(
      { to: user.email, ip, at: new Date(), timeZone: user.time_zone ?? process.env.TZ ?? config.instance.timeZone, help: helpDesk() },
      { send: (mail) => sendMail(mail), note: (emailed) => auth.audit(accounts, { userId: user.id, actor: user.email, action: "sign-in.new-network", target: `user:${user.id}`, detail: { emailed }, ip }) },
    );
  }
  return { ok: true };
});
