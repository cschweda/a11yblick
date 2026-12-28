import { core } from "../../../utils/core";
import { superOf } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const session = superOf(event);
  const { db, accounts, auth } = await core();
  const sites = db.prepare("select id, name from sites where deleting_at is null order by name collate nocase").all() as { id: number; name: string }[];
  const now = new Date().toISOString();
  return {
    me: session.user.id,
    twoStepRequired: auth.twoStepRequired(accounts),
    users: auth.listUsers(accounts),
    invitations: auth.listInvitations(accounts).map((i) => ({ ...i, site_ids: JSON.parse(i.site_ids) as number[], status: i.accepted_at ? "accepted" : i.revoked_at ? "revoked" : i.expires_at <= now ? "expired" : "waiting" })),
    sites,
    notices: auth.notices(accounts, 10),
  };
});
