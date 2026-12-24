import config from "../../../../a11yblick.config.ts";
import type { Mail, Sent } from "./mail.ts";

// New alerts, by email to the people who run the instance (design §6.4). They
// are listed on Admin → System whether or not this works. The web app sends
// them: the worker raises most of them, but it holds no keys. How far the
// sending has come is kept in the accounts database, which the worker cannot
// open, so nothing a page does to the worker can silence or repeat them.

const { retryMinutes, atMost } = config.mail.alerts;

export interface NewAlert {
  id: number;
  kind: string;
  message: string;
  site: string | null;
}

export interface MailerOptions {
  /** alerts with a higher number than this, oldest first */
  after: (id: number) => NewAlert[];
  newest: () => number;
  through: () => number | null;
  setThrough: (id: number) => void;
  recipients: () => string[];
  send: (mail: Mail) => Promise<Sent>;
  link: string | null;
  /** told when a message could not be sent */
  failed?: (why: string | null) => void;
}

const SUBJECT: Record<string, string> = {
  "scan-failed": "a scan failed",
  stalled: "a scan has stalled",
  "paused-blocked": "a scan is paused, the site is blocking it",
  "unmapped-rules": "an engine used a rule the map does not know",
  "backup-failed": "the nightly backup failed",
  "worker-silent": "the scanner is not answering",
  "memory-low": "the server is low on memory",
  "memory-very-low": "the server is very low on memory",
};

export class AlertMailer {
  private busy = false;
  private notBefore = 0;
  private readonly options: MailerOptions;

  constructor(options: MailerOptions) {
    this.options = options;
  }

  async look(now: Date = new Date()): Promise<void> {
    const { after, newest, through, setThrough, recipients, send, link, failed } = this.options;
    if (this.busy || now.getTime() < this.notBefore) return;
    this.busy = true;
    try {
      const last = through();
      const top = newest();
      // The first time, or after a restore brought back lower numbers: begin from here.
      if (last === null || last > top) return setThrough(top);
      const alerts = after(last);
      const people = recipients();
      if (!alerts.length || !people.length) return;
      const lines = [
        ...alerts.slice(0, atMost).map((a) => `${a.site ? `${a.site}: ` : ""}${a.message}`),
        ...(alerts.length > atMost ? [`…and ${alerts.length - atMost} more.`] : []),
        "",
        "Every alert is listed under Admin, System. You get this because you are a superadmin of this a11yblick.",
      ];
      const subject = `a11yblick: ${alerts.length === 1 ? (SUBJECT[alerts[0]!.kind] ?? "an alert") : `${alerts.length} alerts`}`;
      const outcomes: Sent[] = [];
      for (const to of people) outcomes.push(await send({ to, subject, lines, ...(link ? { link } : {}) }));
      // Once anyone has it, it is not sent again: trying again for one would repeat it to the others.
      if (outcomes.some((o) => o.sent)) setThrough(alerts.at(-1)!.id);
      else this.notBefore = now.getTime() + retryMinutes * 60_000;
      const refused = outcomes.find((o) => !o.sent);
      if (refused) failed?.(refused.why);
    } finally {
      this.busy = false;
    }
  }
}

/** Notices a scanner that has stopped reporting. Nothing else can: the worker cannot raise an alert about itself. */
export class SilenceWatch {
  private told = false;
  private readonly startedAt: Date;

  constructor(startedAt: Date = new Date()) {
    this.startedAt = startedAt;
  }

  look(heardAt: string | null, now: Date = new Date()): { kind: string; message: string } | null {
    const minutes = config.crawl.workerSilentMinutes;
    // Both start together after an update: its silence counts from then at the earliest.
    const since = Math.max(heardAt ? new Date(heardAt).getTime() : 0, this.startedAt.getTime());
    if (now.getTime() - since < minutes * 60_000) {
      if (heardAt && now.getTime() - new Date(heardAt).getTime() < minutes * 60_000) this.told = false;
      return null;
    }
    if (this.told) return null;
    this.told = true;
    return { kind: "worker-silent", message: `The scanner has not reported for over ${minutes} minutes. No scan runs until it is back.` };
  }
}
