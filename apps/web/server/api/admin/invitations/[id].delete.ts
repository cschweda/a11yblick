import { core } from "../../../utils/core";
import { adminOf, fail, idParam, record } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  adminOf(event);
  const { accounts, auth } = await core();
  const id = idParam(event);
  if (!auth.revokeInvitation(accounts, id)) return fail(400, "That invitation can no longer be revoked.");
  await record(event, "invitation.revoked", `invitation:${id}`);
  return { ok: true };
});
