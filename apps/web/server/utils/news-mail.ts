import type { SiteNews } from "@a11yblick/db";
import config from "../../../../a11yblick.config.ts";
import type { Mail, Sent } from "./mail.ts";

// What scans found that is new, by email to the superadmins (design §6.4).
// The scan database is written by the worker, which runs other people's
// JavaScript, so nothing in it is trusted here: a message holds numbers and
// the names of sites, a name with nothing left in it that could be an address,
// a link or a telephone number. No page's address, title or text is in it.

const { waitMinutes, atMostADay, sites: SITES } = config.mail.news;
const { retryMinutes } = config.mail.alerts;
const DAY = 86_400_000;
/** A scan's end is written as it is saved: one that was being saved is left for the next look. */
const SETTLED = 30_000;

export interface NewsOptions {
  between: (after: string, upTo: string) => SiteNews[];
  firstEndedAfter: (after: string) => string | null;
  scansGoOn: () => boolean;
  through: () => string | null;
  setThrough: (at: string) => void;
  recipients: () => string[];
  send: (mail: Mail) => Promise<Sent>;
  link: string;
  failed?: (why: string | null) => void;
}

const count = (n: unknown): number => (typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : 0);
const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;

/** A site's name with letters, short numbers and plain punctuation only. */
export function plainName(name: unknown): string {
  const text = String(name ?? "").normalize("NFKC").replace(/[^\p{L}\p{M}\p{N} '’&-]+/gu, " ").replace(/\p{N}[\p{N} -]{4,}/gu, " ").replace(/\s+/g, " ").trim();
  return [...text].slice(0, 60).join("").trim() || "A site";
}

export function newsLine(site: SiteNews): string {
  const [failures, pages, questions, content] = [count(site.failures), count(site.failurePages), count(site.questions), count(site.content)];
  const said = [
    ...(failures ? [`${many(failures, "new failure")} of WCAG 2.1 A or AA, on ${many(pages, "page")}`] : []),
    ...(questions ? [`${many(questions, "new item")} for a person to review`] : []),
    ...(content ? [`${many(content, "new piece", "new pieces")} of third-party content to fix or pass`] : []),
  ];
  return `${plainName(site.name)}: ${said.join("; ")}.`;
}

export class NewsMailer {
  private busy = false;
  private notBefore = 0;
  private recent: number[] = [];
  private readonly options: NewsOptions;

  constructor(options: NewsOptions) {
    this.options = options;
  }

  async look(now: Date = new Date()): Promise<void> {
    const { between, firstEndedAfter, scansGoOn, through, setThrough, recipients, send, link, failed } = this.options;
    const time = now.getTime();
    if (this.busy || time < this.notBefore) return;
    this.busy = true;
    try {
      const upTo = new Date(time - SETTLED).toISOString();
      const after = through();
      // The first time, or after the clock was set back: begin from here.
      if (after === null || after > now.toISOString()) return setThrough(upTo);
      const first = firstEndedAfter(after);
      if (first === null || first > upTo) return;
      if (scansGoOn() && time - Date.parse(first) < waitMinutes * 60_000) return;
      this.recent = this.recent.filter((at) => time - at < DAY);
      if (this.recent.length >= atMostADay) return;
      const news = between(after, upTo);
      if (!news.length) return setThrough(upTo);
      const people = recipients();
      if (!people.length) return;
      const lines = [
        ...news.slice(0, SITES).map(newsLine),
        ...(news.length > SITES ? [`And ${many(news.length - SITES, "more site")}.`] : []),
        "",
        "Which pages, what is wrong and how to fix it are on each site’s own screens: Issues, Needs review and Third-party content. Automated tests find some accessibility problems, not all of them.",
        "You get this because you are a superadmin of this a11yblick. No message is sent when scans find nothing new.",
      ];
      const failures = news.reduce((n, s) => n + count(s.failures), 0);
      const where = news.length === 1 ? plainName(news[0]!.name) : many(news.length, "site");
      const subject = `a11yblick: ${failures ? many(failures, "new failure") : "new items to review"}, ${where}`;
      const outcomes: Sent[] = [];
      for (const to of people) outcomes.push(await send({ to, subject, lines, link }));
      // Once anyone has it, it is not sent again: trying again for one would repeat it to the others.
      if (outcomes.some((o) => o.sent)) {
        this.recent.push(time);
        setThrough(upTo);
      } else this.notBefore = time + retryMinutes * 60_000;
      const refused = outcomes.find((o) => !o.sent);
      if (refused) failed?.(refused.why);
    } finally {
      this.busy = false;
    }
  }
}
