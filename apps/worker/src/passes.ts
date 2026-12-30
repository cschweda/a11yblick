import config from "../../../a11yblick.config.ts";
import { leavePass, passNeeded, takePass, wantPass } from "@a11yblick/db";
import type { Db } from "@a11yblick/db";
import type { SitePass } from "@a11yblick/scan-core";

// How the scanner gets into a site that stands behind one password (design
// §17.4). It never has the password: it asks the web app, which signs in, and
// is given the cookie a visitor would have. That is kept in memory only, sent
// to that site only, and forgotten when the site's scan is over.

/** The site cannot be opened, and why, for a person to read. */
export class PassRefused extends Error {}
/** Whoever asked no longer waits. */
export class PassStopped extends Error {}

type Site = { id: number; base_url: string };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class Passes {
  private readonly held = new Map<number, { pass: SitePass; at: number }>();
  private readonly asking = new Map<number, Promise<SitePass>>();
  private readonly db: Db;
  private readonly times: { renewMs: number; waitMs: number; lookMs: number };

  constructor(db: Db, times: Partial<{ renewMs: number; waitMs: number; lookMs: number }> = {}) {
    this.db = db;
    this.times = { renewMs: config.sitePassword.renewMinutes * 60_000, waitMs: config.sitePassword.waitMs, lookMs: config.sitePassword.lookMs, ...times };
  }

  /** What opens the site; null when it stands behind no password. */
  async get(site: Site, stop: () => boolean = () => false): Promise<SitePass | null> {
    if (!passNeeded(this.db, site.id)) {
      this.held.delete(site.id);
      return null;
    }
    const kept = this.held.get(site.id);
    if (kept && Date.now() - kept.at < this.times.renewMs) return kept.pass;
    let asked = this.asking.get(site.id);
    if (!asked) {
      asked = this.ask(site).finally(() => this.asking.delete(site.id));
      this.asking.set(site.id, asked);
    }
    let over = false;
    const stopped = (async (): Promise<never> => {
      while (!over) {
        if (stop()) throw new PassStopped("stopped");
        await sleep(this.times.lookMs);
      }
      return new Promise<never>(() => {});
    })();
    try {
      return await Promise.race([asked, stopped]);
    } finally {
      over = true;
    }
  }

  private async ask(site: Site): Promise<SitePass> {
    wantPass(this.db, site.id);
    for (const until = Date.now() + this.times.waitMs; Date.now() < until; ) {
      const answer = takePass(this.db, site.id);
      if (answer && "problem" in answer) throw new PassRefused(answer.problem);
      if (answer) {
        const pass = { origin: new URL(site.base_url).origin, cookies: answer.cookies };
        this.held.set(site.id, { pass, at: Date.now() });
        return pass;
      }
      await sleep(this.times.lookMs);
    }
    leavePass(this.db, site.id);
    throw new PassRefused("The web app did not sign in to this site in time.");
  }

  forget(siteId: number): void {
    this.held.delete(siteId);
  }

  /** Those that are too old to be used. */
  tidy(): void {
    for (const [id, { at }] of this.held) if (Date.now() - at >= this.times.renewMs) this.held.delete(id);
  }
}
