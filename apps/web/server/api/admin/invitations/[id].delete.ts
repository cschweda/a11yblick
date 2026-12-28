import { core } from "../../../utils/core";
import { adminOf, fail, idParam, record } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const session = adminOf(event);
  const { accounts, auth } = await core();
  const id = idParam(event);
  const invitation = auth.getInvitation(accounts, id);
  if (invitation && !auth.mayManage(session.user.role, invitation.role)) return fail(403, "Only a superadmin can revoke the invitation of an admin or a superadmin.");
  if (!auth.revokeInvitation(accounts, id)) return fail(400, "That invitation can no longer be revoked.");
  await record(event, "invitation.revoked", `invitation:${id}`);
  return { ok: true };
});
