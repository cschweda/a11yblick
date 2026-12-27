import config from "../../../../../a11yblick.config.ts";
import { codeIfOn, confirmPerson, rememberConfirmed } from "../../utils/confirm";
import { sessionOf, text } from "../../utils/http";

// Saying again who one is (design §10.2): the password, and a code where
// two-step sign-in is on. For some minutes this session may then change other
// people's accounts.
export default defineEventHandler(async (event) => {
  sessionOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  await confirmPerson(event, { password: text(body.password, 1000), code: await codeIfOn(event, body.code) });
  rememberConfirmed(event);
  return { ok: true, minutes: config.accounts.confirmedMinutes };
});
