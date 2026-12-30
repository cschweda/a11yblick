import { isIP } from "node:net";
import type { auth as Auth } from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";
import { type Mail, mailConfigured, type Sent } from "./mail.ts";

// The emails to an account's owner (design §10.2): it was signed in to from a
// network it has not used lately, another phone or a password was set, or
// somebody typed its right password and no right code. Whoever has got hold of
// the password is then seen by the one person who knows better.
//
// They carry nothing that whoever signed in could have written (the browser's
// name is such a thing), and no link: a false one would be made to look like it.

type Due = ReturnType<typeof Auth.ownerMailDue>[number];

/** The first of these that is a time zone: a person's own, the server's, the instance's. A name the program does not know must not stop a message. */
export function zoneOf(own: string | null, env: NodeJS.ProcessEnv = process.env): string {
  for (const zone of [own, env.TZ]) {
    try {
      if (zone) return new Intl.DateTimeFormat("en-US", { timeZone: zone }).resolvedOptions().timeZone;
    } catch {
      // Not one.
    }
  }
  return config.instance.timeZone;
}

const WORDS: Record<Due["kind"], { subject: string; happened: string; after: string; yours: string }> = {
  "sign-in": {
    subject: "Your a11yblick account was signed in to from a new network",
    happened: "was signed in to",
    after: ` It is the first sign-in from that network in ${config.accounts.signIn.networkKnownDays} days, or since the password was changed.`,
    yours: "If this was you, there is nothing to do. A phone, a home connection or a trip often has a network address of its own.",
  },
  account: {
    subject: "An a11yblick account was made with your email address",
    happened: "was made",
    after: " It was made with the invitation that was sent to this address.",
    yours: "If this was you, there is nothing to do.",
  },
  phone: {
    subject: "An authenticator app was set up for your a11yblick account",
    happened: "was given an authenticator app",
    after: " Its codes are needed to sign in from now on, and those of an earlier app no longer work.",
    yours: "If this was you, there is nothing to do.",
  },
  password: {
    subject: "The password of your a11yblick account was changed",
    happened: "was given a new password",
    after: "",
    yours: "If this was you, there is nothing to do.",
  },
  codes: {
    subject: "New backup codes were made for your a11yblick account",
    happened: "was given new backup codes",
    after: " The earlier ones no longer work.",
    yours: "If this was you, there is nothing to do.",
  },
  "password-typed": {
    subject: "Somebody typed the password of your a11yblick account",
    happened: "",
    after: " No right code was given with it.",
    yours: "If this was you, there is nothing to do.",
  },
};

export function ownerMail({ kind, to, ip, at, timeZone, last, help }: Omit<Due, "id" | "timeZone" | "key"> & { timeZone: string; help: string | null }): Mail {
  const words = WORDS[kind];
  const when = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeStyle: "short", timeZone }).format(new Date(at));
  const ask = help ? `file a ticket with ${help}` : "tell a superadmin";
  // An IPv6 address may carry a name after "%", which can be anything.
  const from = ip && !ip.includes("%") && isIP(ip) ? `, from the network address ${ip}` : "";
  return {
    to,
    subject: words.subject,
    lines: [
      `${words.happened ? `Your account on a11yblick, the accessibility monitor, ${words.happened}` : "Somebody typed the right password of your account on a11yblick, the accessibility monitor,"} on ${when} (${timeZone.replaceAll("_", " ")} time)${from}.${words.after}`,
      words.yours,
      kind === "account"
        ? `If it was not you, somebody else has used your invitation and has the account. ${ask[0]!.toUpperCase()}${ask.slice(1)} at once, so that it is closed.`
        : `If it was not you, ${kind === "password-typed" ? "somebody knows your password. O" : "o"}pen a11yblick as you usually do and change your password under “Your account”. That signs out everyone else who is using your account. Make new backup codes there as well. Then ${ask}. If you cannot sign in any more, ${ask} at once.`,
      ...(last ? [`No more than ${kind === "password-typed" ? config.accounts.ownerMail.typedADay : config.accounts.ownerMail.aDay} messages of this kind are sent in 24 hours, and this is the last of them for now. The audit log has everything.`] : []),
      "This message has no link in it, and no message of this kind ever will.",
    ],
  };
}

export interface OwnerMailerOptions {
  due: () => Due[];
  done: (id: number, sent: boolean) => void;
  send: (mail: Mail) => Promise<Sent>;
  help: () => string | null;
}

/** Sends what waits, one after another. Never throws: what was done stands whether or not an email goes out, and one that does not is tried again. */
export class OwnerMailer {
  private busy = false;
  private again = false;
  private readonly options: OwnerMailerOptions;

  constructor(options: OwnerMailerOptions) {
    this.options = options;
  }

  async look(): Promise<void> {
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    const { due, done, send, help } = this.options;
    try {
      do {
        this.again = false;
        for (const mail of due()) {
          let sent = false;
          try {
            sent = (await send({ ...ownerMail({ ...mail, timeZone: zoneOf(mail.timeZone), help: help() }), key: mail.key })).sent;
          } catch {
            // Not sent.
          }
          done(mail.id, sent);
        }
      } while (this.again);
    } catch {
      // The database may be busy or closing: the next look comes in a minute.
    } finally {
      this.busy = false;
    }
  }
}

let mailer: OwnerMailer | null = null;
export const setOwnerMailer = (made: OwnerMailer) => void (mailer = made);
/** Send what waits, now. Nobody waits for it. Without email set up there is nothing to do. */
export const tellOwners = (): void => {
  if (mailConfigured()) void mailer?.look();
};
