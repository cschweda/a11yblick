import { isIP } from "node:net";
import type { Mail, Sent } from "./mail.ts";

// The email to an account's owner when it is signed in to from a network it
// has not used lately (design §10.2). Somebody who has learned the password
// and got hold of a code is then seen by the one person who knows better.
//
// It carries nothing that whoever signed in could have written (the browser's
// name is such a thing), and no link: a false one would be made to look like it.

export interface SignedIn { to: string; ip: string; at: Date; timeZone: string; help: string | null }

export function signInMail({ to, ip, at, timeZone, help }: SignedIn): Mail {
  const when = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeStyle: "short", timeZone }).format(at);
  return {
    to,
    subject: "Your a11yblick account was signed in to from a new network",
    lines: [
      `Your account on a11yblick, the accessibility monitor, was signed in to on ${when} (${timeZone.replaceAll("_", " ")} time)${isIP(ip) ? `, from the network address ${ip}` : ""}. The account has not been used from that network lately.`,
      "If this was you, there is nothing to do. A phone, a home connection or a trip often has a network address of its own.",
      `If it was not you, open a11yblick as you usually do and change your password under “Your account”. That signs out everyone else who is using your account. Then ${help ? `file a ticket with ${help}` : "tell a superadmin"}.`,
      "This message has no link in it, and no message of this kind ever will.",
    ],
  };
}

/** Never throws, and nothing waits for it: the sign-in stands whether or not the email goes out. */
export async function tellOfSignIn(who: SignedIn, { send, note }: { send: (mail: Mail) => Promise<Sent>; note: (sent: boolean) => void }): Promise<void> {
  let sent = false;
  try {
    sent = (await send(signInMail(who))).sent;
  } catch {
    // Not sent.
  }
  try {
    note(sent);
  } catch {
    // The database may be closing.
  }
}
