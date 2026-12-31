import { core } from "../../../../utils/core";
import { needsConfirmed } from "../../../../utils/confirm";
import { attempt, fail, idParam, record, superOf } from "../../../../utils/http";
import { helpDesk, helpNote, linkBase, linkUntil } from "../../../../utils/help";
import { mailConfigured, sendMail } from "../../../../utils/mail";
import { zoneOf } from "../../../../utils/sign-in-mail";

// A link with which this person chooses a new password. Shown once, to be
// passed on; sent to them as well when the instance has email set up.
export default defineEventHandler(async (event) => {
  const session = superOf(event);
  const userId = idParam(event);
  const { accounts, auth } = await core();
  const user = auth.getUser(accounts, userId);
  if (!user) return fail(404, "Not found.");
  // A stolen session must not change its own password without knowing it.
  if (userId === session.user.id) return fail(400, "Change your own password under Your account (your email address, at the top of the page).");
  needsConfirmed(event);
  const { token, expiresAt } = await attempt(() => auth.resetLink(accounts, { userId, by: session.user.id }));
  const origin = linkBase(getRequestHeader(event, "origin"));
  const link = `${origin}/reset/${token}`;
  // With a help desk, no person is named in the email, and a reply goes to nobody.
  const help = helpDesk();
  const mail = mailConfigured()
    ? await sendMail({
        to: user.email,
        subject: "Choose a new password for a11yblick",
        lines: [
          `${help ? "Here is" : `${session.user.name} has made`} a link for you to choose a new password for a11yblick, the accessibility monitor at ${origin.replace(/^https?:\/\//, "")}.`,
          `It works once, until ${linkUntil(expiresAt, zoneOf(user.time_zone ?? null))}. Your present password works until you use it.`,
          `After that, or if the link does not work, ${help ? `file a ticket with ${help} and ask for a new link. ${helpNote()}` : `ask ${session.user.name} for a new one.`}`,
          help ? `If you did not ask for this, do not use it, and file a ticket with ${help}.` : `If you did not ask for this, do not use it, and write to ${session.user.email}.`,
        ],
        link,
        ...(help ? {} : { replyTo: session.user.email }),
      })
    : { sent: false, why: null };
  // The audit log says whether the email went out, never the link.
  await record(event, "user.password-link", `user:${userId}`, { email: user.email, emailed: mail.sent });
  return { link, email: user.email, expiresAt, emailed: mail.sent, emailWhy: mail.why };
});
