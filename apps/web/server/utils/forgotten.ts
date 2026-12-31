import type { auth as Auth } from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";
import { helpDesk, helpNote, linkUntil } from "./help.ts";
import type { Mail, Sent } from "./mail.ts";
import { zoneOf } from "./sign-in-mail.ts";

// "Forgot your password?" on the sign-in page (design §10.2). Whoever asks is
// told the same whatever they typed, and at once: the work is done afterwards,
// so neither the answer nor its time tells whether there is such an account.
// The link goes to the account's own address and nowhere else.

type Asked = NonNullable<ReturnType<typeof Auth.askReset>>;

/** The email with the link. It names nobody, and says nothing that whoever asked could have written. */
export function forgottenMail(asked: Pick<Asked, "email" | "token" | "expiresAt" | "timeZone" | "last">, base: string, env: NodeJS.ProcessEnv = process.env): Mail {
  const help = helpDesk(env);
  const ticket = help ? `file a ticket with ${help}. ${helpNote(env)}` : "ask a superadmin.";
  return {
    to: asked.email,
    subject: "Choose a new password for a11yblick",
    lines: [
      `Somebody asked for a new password for your account at ${base.replace(/^https?:\/\//, "")}, the accessibility monitor. If it was you, open this link and choose one.`,
      `It works once, until ${linkUntil(asked.expiresAt, zoneOf(asked.timeZone, env))}. After that, ask for another on the sign-in page. Signing in still needs the code from your phone.`,
      "If it was not you, do nothing: your password stays as it is, and whoever asked was sent nothing and told nothing.",
      ...(asked.last ? ["This is the last such email for this account today: no more are sent until a day has passed. Your account page shows how often a new password was asked for."] : []),
      `If this happens again and again, or you have lost your phone, ${ticket}`,
    ],
    link: `${base}/reset/${asked.token}`,
  };
}

export interface ForgottenOptions {
  ask: (email: string) => Asked | null;
  /** what became of the message, for the audit log */
  done: (asked: Asked, sent: Sent) => void;
  send: (mail: Mail) => Promise<Sent>;
  base: string;
  /** the network an address belongs to, held only while the request waits and never written down: one person may hold a great many IPv6 addresses */
  network?: (ip: string) => string;
  /** milliseconds before the work is begun */
  wait?: () => number;
}

/** Takes requests, and does each a moment after it was answered. Past `waitingMost` they are dropped: the answer is the same. */
export class Forgotten {
  private waiting = 0;
  private readonly from = new Map<string, number>();
  private readonly options: ForgottenOptions;

  constructor(options: ForgottenOptions) {
    this.options = options;
  }

  take(email: string, ip: string): void {
    const network = this.options.network?.(ip) ?? ip;
    const { waitingMost, waitingFromOne, waitingFromWide } = config.accounts.forgotten;
    // One customer may hold a whole IPv6 /48, which is 65,536 of the networks counted first.
    const shares: [string, number][] = [[network, waitingFromOne], ...(network.endsWith("::/64") ? [[`${network.split(":").slice(0, 3).join(":")}::/48`, waitingFromWide] as [string, number]] : [])];
    if (this.waiting >= waitingMost || shares.some(([key, most]) => (this.from.get(key) ?? 0) >= most)) return;
    this.waiting++;
    for (const [key] of shares) this.from.set(key, (this.from.get(key) ?? 0) + 1);
    const over = () => {
      this.waiting--;
      for (const [key] of shares) {
        const left = this.from.get(key)! - 1;
        if (left) this.from.set(key, left);
        else this.from.delete(key);
      }
    };
    setTimeout(() => void this.work(email).finally(over), this.options.wait?.() ?? 500 + Math.random() * 1500).unref();
  }

  private async work(email: string): Promise<void> {
    try {
      const asked = this.options.ask(email);
      if (asked) this.options.done(asked, await this.options.send(forgottenMail(asked, this.options.base)));
    } catch (error) {
      console.log(JSON.stringify({ at: new Date().toISOString(), event: "forgotten-password-failed", why: error instanceof Error ? error.message : "unknown" }));
    }
  }
}
