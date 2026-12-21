import { core } from "../../utils/core";
import { clearSessionCookie, record, sessionOf } from "../../utils/http";

// Sign out here, or everywhere (design §10.2).
export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const body = (await readBody(event).catch(() => null)) as { everywhere?: boolean } | null;
  const { accounts, auth } = await core();
  if (body?.everywhere) {
    const ended = auth.endAllSessions(accounts, session.user.id);
    await record(event, "sign-out.everywhere", `user:${session.user.id}`, { sessions: ended });
  } else {
    auth.endSession(accounts, session.id);
    await record(event, "sign-out", `user:${session.user.id}`);
  }
  clearSessionCookie(event);
  return { ok: true };
});
