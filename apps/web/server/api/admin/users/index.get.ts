import config from "../../../../../../a11yblick.config.ts";
import { core } from "../../../utils/core";
import { adminOf } from "../../../utils/http";

export default defineEventHandler(async (event) => {
  const session = adminOf(event);
  const { db, accounts, auth } = await core();
  const sites = db.prepare("select id, name from sites where deleting_at is null order by name collate nocase").all() as { id: number; name: string }[];
  const now = new Date().toISOString();
  return {
    me: session.user.id,
    isSuper: session.user.role === "superadmin",
    access: { ...auth.ACCESS, setupHours: config.accounts.twoStep.setupHours },
    // Whole days left are counted up: on the last day it says 1, and 0 only once access has ended.
    users: auth.listUsers(accounts).map((u) => {
      const mine = auth.mayManage(session.user.role, u.role);
      const daysLeft = u.access_until === null ? null : Math.max(0, Math.ceil((Date.parse(u.access_until) - Date.parse(now)) / 86_400_000));
      // How an account somebody may not manage signs in is not theirs to know.
      return { ...u, ...(mine ? {} : { two_step: null, two_step_by: null, locked_until: null, sessions: null }), asked: mine ? (auth.passwordAsks(accounts, u.id)[0] ?? null) : null, mine, ended: auth.accessEnded(u), daysLeft };
    }),
    invitations: auth.listInvitations(accounts).map((i) => ({ ...i, site_ids: JSON.parse(i.site_ids) as number[], mine: auth.mayManage(session.user.role, i.role), status: i.accepted_at ? "accepted" : i.revoked_at ? "revoked" : i.expires_at <= now ? "expired" : "waiting" })),
    sites,
    notices: session.user.role === "superadmin" ? auth.notices(accounts, 10) : [],
  };
});
