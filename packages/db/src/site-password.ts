import type { Db } from "./open.ts";

// The one password a site stands behind (design §17.4), such as Netlify's
// site password. Kept in the accounts database, which the worker cannot open,
// with the address it was entered for: it is never sent to another one. It is
// never sent to a browser.

const KEY = "site-password:";
// When a password was removed: a picture a scan took before that is not made public.
const ENDED = "site-password-ended:";
export const SITE_PASSWORD_LONGEST = 200;

export interface SitePassword { password: string; /** where it is sent, and nowhere else */ origin: string }

export function sitePassword(accounts: Db, siteId: number): SitePassword | null {
  const row = accounts.prepare("select value from settings where key = ?").get(KEY + siteId) as { value: string } | undefined;
  try {
    const kept = JSON.parse(row?.value ?? "null") as Partial<SitePassword> | null;
    return kept && typeof kept.password === "string" && kept.password && typeof kept.origin === "string" ? { password: kept.password, origin: kept.origin } : null;
  } catch {
    return null;
  }
}

/** In the database only: `setSitePassword` in auth.ts also ends the links to what is now behind it. */
export function keepSitePassword(accounts: Db, siteId: number, input: SitePassword): void {
  if (!input.password || input.password.length > SITE_PASSWORD_LONGEST) throw new Error(`Enter the site’s password, ${SITE_PASSWORD_LONGEST} characters at most.`);
  accounts.prepare("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value").run(KEY + siteId, JSON.stringify({ password: input.password, origin: new URL(input.origin).origin }));
}

/** All that is kept of it: for a site that is deleted. */
export const removeSitePassword = (accounts: Db, siteId: number): void => void accounts.prepare("delete from settings where key in (?, ?)").run(KEY + siteId, ENDED + siteId);

/** Remove the password of a site that stays, and remember when. `endSitePassword` in auth.ts keeps back what was behind it. */
export function dropSitePassword(accounts: Db, siteId: number, now: Date): void {
  accounts.prepare("delete from settings where key = ?").run(KEY + siteId);
  accounts.prepare("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value").run(ENDED + siteId, String(now.getTime()));
}

/** May the picture a scan took of a site's home page at this time (in milliseconds) be public? Not while the site has a password, nor when it was taken while it had one. */
export function scanPictureIsPublic(accounts: Db, siteId: number, takenAt: number): boolean {
  if (accounts.prepare("select 1 from settings where key = ?").get(KEY + siteId)) return false;
  const ended = accounts.prepare("select value from settings where key = ?").get(ENDED + siteId) as { value: string } | undefined;
  return !ended || takenAt > Number(ended.value);
}

/** The sites that have one. Nothing of what is behind it is public (`publicSettings`). */
export const sitesWithPassword = (accounts: Db): number[] =>
  (accounts.prepare("select key from settings where key glob ?").all(`${KEY}*`) as { key: string }[]).map(({ key }) => Number(key.slice(KEY.length))).filter((id) => Number.isInteger(id) && id > 0).sort((a, b) => a - b);
