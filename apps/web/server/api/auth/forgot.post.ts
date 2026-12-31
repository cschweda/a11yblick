import { core } from "../../utils/core";
import { Forgotten } from "../../utils/forgotten";
import { appAddress } from "../../utils/help";
import { clientIp, fail, text } from "../../utils/http";
import { mailConfigured, sendMail } from "../../utils/mail";

let forgotten: Forgotten | undefined;

// Somebody on the sign-in page asks for a link to choose a new password. The
// answer is always the same; see server/utils/forgotten.ts.
export default defineEventHandler(async (event) => {
  if (!mailConfigured()) return fail(404, "Not found.");
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { accounts, auth } = await core();
  // The link is made from the instance's own address, never from what the request says of itself.
  forgotten ??= new Forgotten({
    ask: (email, ip) => auth.askReset(accounts, { email, ip }),
    done: (asked, sent) => auth.audit(accounts, { userId: asked.userId, actor: "anonymous", action: "account.password-link-asked", target: `user:${asked.userId}`, detail: { emailed: sent.sent }, ip: asked.ip }),
    send: sendMail,
    base: appAddress(),
    network: auth.networkOf,
  });
  forgotten.take(text(body.email, 254), clientIp(event));
  return { ok: true };
});
