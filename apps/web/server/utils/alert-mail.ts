import config from "../../../../a11yblick.config.ts";
import type { Mail, Sent } from "./mail.ts";

// New alerts, by email to the people who run the instance (design §6.4). The
// web app sends them, because the worker holds no keys.
//
// The worker runs other people's JavaScript and writes the alerts table, so
// nothing in that table is trusted here. A message says what kind of alert it
// is, in the words below, and links to the list; no text from the table, not
// even a site's name, is put in it. The worker's alerts can send only so many
// messages a day. The web app's own alerts (the backup, the memory, a scanner
// gone quiet) are queued in the accounts database, which the worker cannot
// open: whatever it does to its table, those are still sent. A worker that
// was taken over can of course keep quiet about its own troubles.

const { retryMinutes, atMostADay } = config.mail.alerts;
const DAY = 86_400_000;

export interface MailerOptions {
  /** alerts in the shared table with a higher number than this, oldest first */
  after: (id: number) => { id: number; kind: string }[];
  newest: () => number;
  through: () => number | null;
  setThrough: (id: number) => void;
  /** the kinds of the web app's own alerts still to be sent, oldest first */
  own: () => string[];
  /** the first `n` of those were sent */
  clearOwn: (n: number) => void;
  recipients: () => string[];
  send: (mail: Mail) => Promise<Sent>;
  link: string | null;
  /** told when a message could not be sent */
  failed?: (why: string | null) => void;
}

/** The kinds the web app raises. In the shared table they are for the screen only. */
export const OWN_KINDS: ReadonlySet<string> = new Set(["database-changed", "backup-failed", "offsite-failed", "worker-silent", "memory-low", "memory-very-low"]);

const WORDS = new Map([
  ["scan-failed", "a scan failed"],
  ["stalled", "a scan has stalled"],
  ["paused-blocked", "a scan is paused: the site is blocking it"],
  ["paused-password", "a scan is paused: the site could not be opened with its password"],
  ["paused-slow", "a scan is paused: the site’s pages take too long"],
  ["unmapped-rules", "an engine used a rule the map does not know"],
  ["database-changed", "the scan database was changed by something other than a11yblick, or cannot be read"],
  ["backup-failed", "the nightly backup failed"],
  ["offsite-failed", "the weekly copy of the backups in a second place failed"],
  ["worker-silent", "the scanner is not answering"],
  ["memory-low", "the server is low on memory"],
  ["memory-very-low", "the server is very low on memory"],
  ["alerts-unreadable", "the list of alerts cannot be read"],
  ["alerts-reset", "the list of alerts went backwards. That is expected after restoring a backup; otherwise find out why"],
]);
const wordsFor = (kind: string) => WORDS.get(kind) ?? "another kind of alert";

export class AlertMailer {
  private busy = false;
  private notBefore = 0;
  /** when messages about the worker's alerts went out, within the last day */
  private recent: number[] = [];
  private toldUnreadable = false;
  private readonly options: MailerOptions;

  constructor(options: MailerOptions) {
    this.options = options;
  }

  async look(now: Date = new Date()): Promise<void> {
    const { after, newest, through, setThrough, own, clearOwn, recipients, send, link, failed } = this.options;
    const time = now.getTime();
    if (this.busy || time < this.notBefore) return;
    this.busy = true;
    try {
      // Our own first, and nothing the shared table does may stop them.
      const mine = [...own()];
      const last = through();
      this.recent = this.recent.filter((at) => time - at < DAY);
      let theirs: string[] = [];
      let upTo = last;
      let unreadable = false;
      try {
        const top = newest();
        if (last === null) setThrough(top); // the first time: begin from here
        else if (this.recent.length < atMostADay) {
          theirs = last > top ? ["alerts-reset"] : after(last).map((a) => a.kind).filter((kind) => !OWN_KINDS.has(kind));
          upTo = top;
        }
        this.toldUnreadable = false;
      } catch {
        unreadable = true;
        upTo = last;
        theirs = this.toldUnreadable || this.recent.length >= atMostADay ? [] : ["alerts-unreadable"];
      }
      const people = recipients();
      const count = mine.length + theirs.length;
      if (!count) {
        if (upTo !== null && upTo !== last) setThrough(upTo);
        return;
      }
      if (!people.length) return;
      const tally = new Map<string, number>();
      for (const kind of [...mine, ...theirs]) tally.set(wordsFor(kind), (tally.get(wordsFor(kind)) ?? 0) + 1);
      const lines = [
        ...[...tally].map(([words, n]) => `${words[0]!.toUpperCase()}${words.slice(1)}${n > 1 ? `: ${n}` : ""}.`),
        "",
        "What happened, and on which site, is under Admin, System. You get this because you are a superadmin of this a11yblick.",
      ];
      const subject = `a11yblick: ${count === 1 ? wordsFor([...mine, ...theirs][0]!).split(/[.:]/)[0] : `${count} alerts`}`;
      const outcomes: Sent[] = [];
      for (const to of people) outcomes.push(await send({ to, subject, lines, ...(link ? { link } : {}) }));
      // Once anyone has it, it is not sent again: trying again for one would repeat it to the others.
      if (outcomes.some((o) => o.sent)) {
        clearOwn(mine.length);
        if (theirs.length) this.recent.push(time);
        if (unreadable) this.toldUnreadable = true;
        if (upTo !== null && upTo !== last) setThrough(upTo);
      } else this.notBefore = time + retryMinutes * 60_000;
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

/** Notices a scan database that holds something no migration made, or that cannot be looked at. It never throws: what comes after it has to run. */
export class ChangeWatch {
  private told = false;

  look(foreign: () => string[]): { kind: string; message: string } | null {
    let changed = true;
    try {
      changed = foreign().length > 0;
    } catch {
      // One that cannot be read is not in order either.
    }
    const tell = changed && !this.told;
    this.told = changed;
    return tell ? { kind: "database-changed", message: "The scan database was changed by something other than a11yblick, or cannot be read." } : null;
  }
}
