import { needsConfirmed } from "../../utils/confirm";
import { core } from "../../utils/core";
import { fail, oneOf, record, superOf } from "../../utils/http";

// Who must use two-step sign-in (design §10.2). A stolen session must not be
// able to take the second step away from everyone: the person says again who they are.
export default defineEventHandler(async (event) => {
  superOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { accounts, auth } = await core();
  const required = oneOf(body.required, auth.TWO_STEP_REQUIRED);
  if (!required) return fail(400, "Say who must use two-step sign-in.");
  needsConfirmed(event);
  const before = auth.twoStepRequired(accounts);
  if (auth.setTwoStepRequired(accounts, required)) await record(event, "two-step.required", null, { required: `${before} → ${required}` });
  return { ok: true, required };
});
