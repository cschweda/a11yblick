import { core } from "../../../utils/core";
import { needsConfirmed } from "../../../utils/confirm";
import { adminOf, attempt, fail, oneOf, record, text } from "../../../utils/http";
import { helpDesk, helpNote, linkBase, linkUntil } from "../../../utils/help";
import { mailConfigured, sendMail } from "../../../utils/mail";
import { zoneOf } from "../../../utils/sign-in-mail";

/** With a title, the level is said by what it opens. */
const GETS = { viewer: "You can read every site and download its reports, as CSV and Word files.", editor: "You can read and work on the sites you are given.", admin: "You have the access of an admin.", superadmin: "You have the access of a superadmin." };

// Make an invitation. The link is shown once, to be copied and passed on; when
// the instance has email set up it is also sent to the person. It works once,
// for seven days.
export default defineEventHandler(async (event) => {
  const session = adminOf(event);
  needsConfirmed(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { db, lib, accounts, auth } = await core();
  const role = oneOf(body.role, ["superadmin", "admin", "editor", "viewer"] as const) ?? "viewer";
  if (!auth.mayManage(session.user.role, role)) return fail(403, "Only a superadmin can invite an admin or a superadmin.");
  const days = body.accessDays === null || typeof body.accessDays === "number" ? body.accessDays : auth.ACCESS.defaultDays;
  if (session.user.role !== "superadmin" && days !== auth.ACCESS.defaultDays) return fail(403, `An admin invites for ${auth.ACCESS.defaultDays} days. Only a superadmin can choose another time.`);
  const real = new Set(lib.liveSiteIds(db));
  const siteIds = Array.isArray(body.siteIds) ? body.siteIds.filter((id): id is number => Number.isInteger(id) && real.has(id as number)) : [];
  const { token, invitation } = await attempt(() => auth.invite(accounts, { email: text(body.email, 254), role, siteIds, createdBy: session.user.id, accessDays: days, title: text(body.title, 200) }));
  const origin = linkBase(getRequestHeader(event, "origin"));
  const link = `${origin}/invite/${token}`;
  const said = { viewer: "an auditor", editor: "an editor", admin: "an admin", superadmin: "a superadmin" }[role];
  // With a help desk, no person is named in the email, and a reply goes to nobody.
  const help = helpDesk();
  const mail = mailConfigured()
    ? await sendMail({
        to: invitation.email,
        subject: "Your invitation to a11yblick",
        lines: [
          `${help ? "You have been invited" : `${session.user.name} has invited you`} to a11yblick, the accessibility monitor at ${origin.replace(/^https?:\/\//, "")}, ${invitation.title ? `as ${invitation.title}. ${GETS[role]}` : `as ${said}.`}`,
          `Open this link to choose a password. It works once, until ${linkUntil(invitation.expires_at, zoneOf(null))}.`,
          "Have your phone at hand: the next page connects it to your account, with a free app such as Google Authenticator or Microsoft Authenticator. Without that there is no access, at any level and without exception.",
          ...(invitation.access_days === null ? [] : [`Your access lasts ${invitation.access_days} days from the day you accept.`]),
          `After that, or if the link does not work, ${help ? `file a ticket with ${help} and ask for a new invitation. ${helpNote()}` : `ask ${session.user.name} for a new invitation.`}`,
          help ? `If you were not expecting this, ignore it. For any question, file a ticket with ${help}.` : `If you were not expecting this, ignore it, or write to ${session.user.email}.`,
        ],
        link,
        ...(help ? {} : { replyTo: session.user.email }),
      })
    : { sent: false, why: null };
  // The audit log says whether the email went out, never the link.
  await record(event, "invitation.created", `invitation:${invitation.id}`, { email: invitation.email, role, ...(invitation.title ? { title: invitation.title } : {}), sites: siteIds, accessDays: invitation.access_days ?? "no end", emailed: mail.sent });
  return { link, email: invitation.email, expiresAt: invitation.expires_at, emailed: mail.sent, emailWhy: mail.why };
});
