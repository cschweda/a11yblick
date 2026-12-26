import { stored } from "./stored.ts";
import config from "../../../a11yblick.config.ts";
import { isIP } from "node:net";
import { inScope, isPrivateAddress, normalizeUrl } from "@a11yblick/scan-core/light";
import type { Db } from "./open.ts";

// Spot checks (design §6.2): one address, checked at once, outside the
// queue. "Did my fix work?" The result lives in its own table for
// `retention.spotCheckDays` and
// never touches a site's score, history or issue states.

const iso = (date: Date = new Date()) => date.toISOString();

export interface SpotCheck {
  id: number;
  siteId: number | null;
  url: string;
  requestedBy: string;
  state: "queued" | "running" | "done" | "failed";
  result: unknown;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

interface Row {
  id: number;
  site_id: number | null;
  url: string;
  requested_by: string;
  state: SpotCheck["state"];
  result: string | null;
  error: string | null;
  created_at: string;
  finished_at: string | null;
}

const shape = (row: Row): SpotCheck => ({ id: row.id, siteId: row.site_id, url: row.url, requestedBy: row.requested_by, state: row.state, result: stored(row.result), error: row.error, createdAt: row.created_at, finishedAt: row.finished_at });

/** At most this many waiting or running for one person: a spot check is a quick look, not a second queue. */
export const SPOT_CHECKS_AT_ONCE: number = config.crawl.spotChecksAtOnce;

export function requestSpotCheck(db: Db, input: { siteId: number; url: string; by: string }): SpotCheck {
  // Only pages of the site itself: a spot check is not a way to point the scanner somewhere else.
  const site = db.prepare("select base_url, hash_routing from sites where id = ? and deleting_at is null").get(input.siteId) as { base_url: string; hash_routing: number } | undefined;
  if (!site) throw new Error("No such site.");
  const url = normalizeUrl(input.url.trim(), { base: site.base_url, ...(site.hash_routing ? { hashRouting: true } : {}) });
  if (!url || !inScope(url, site.base_url)) throw new Error(`That address is not part of this site (${site.base_url}).`);
  input = { ...input, url };
  if (url.length > 2000) throw new Error("That address is too long.");
  notTooMany(db, input.by);
  const id = Number(db.prepare("insert into spot_checks (site_id, url, requested_by, state, created_at) values (?, ?, ?, 'queued', ?)").run(input.siteId, input.url, input.by, iso()).lastInsertRowid);
  return getSpotCheck(db, id)!;
}

function notTooMany(db: Db, by: string): void {
  const waiting = (db.prepare("select count(*) as n from spot_checks where requested_by = ? and state in ('queued', 'running')").get(by) as { n: number }).n;
  if (waiting >= SPOT_CHECKS_AT_ONCE) throw new Error(`You already have ${waiting} spot checks in progress. Wait for one to finish.`);
}

/** Checks of pages that belong to no site: at most this many an hour for one person. */
export const PAGE_CHECKS_PER_HOUR: number = config.crawl.pageChecksPerHour;

/** Names that are never a public website: this machine, and names only a private network knows. */
const privateName = (host: string) => !host.includes(".") || /\.(?:localhost|local|internal|lan|home\.arpa)$/.test(host);

/**
 * Check one page that belongs to no site (design §6.2): any public web
 * address. What may be reached is decided by the egress proxy, on every
 * connection the page makes; what is refused here is refused sooner, and in
 * words. `privateHosts` is for tests, whose pages are on this machine.
 */
export function requestPageCheck(db: Db, input: { url: string; by: string }, options: { privateHosts?: boolean } = {}): SpotCheck {
  const typed = input.url.trim();
  const url = normalizeUrl(typed);
  if (!url) throw new Error("That is not a web address. It starts with https:// or http://.");
  if (url.length > 2000) throw new Error("That address is too long.");
  const given = new URL(typed);
  if (given.username || given.password) throw new Error("That address has a name or password in it. Give it without.");
  const at = new URL(url);
  if (!options.privateHosts) {
    const host = at.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
    if (isIP(host) ? isPrivateAddress(host) : privateName(host)) throw new Error("Only a page on the public web can be checked. That address is on a private network or this server.");
    const port = Number(at.port || (at.protocol === "https:" ? 443 : 80));
    if (!config.egressAllowedPorts.includes(port)) throw new Error(`Only pages on the usual web ports can be checked, not port ${port}.`);
  }
  notTooMany(db, input.by);
  const hourAgo = iso(new Date(Date.now() - 3_600_000));
  const lately = (db.prepare("select count(*) as n from spot_checks where requested_by = ? and site_id is null and created_at > ?").get(input.by, hourAgo) as { n: number }).n;
  if (lately >= PAGE_CHECKS_PER_HOUR) throw new Error(`You have checked ${lately} pages in the last hour, which is the most allowed. Try again later, or add the site and scan it.`);
  const id = Number(db.prepare("insert into spot_checks (site_id, url, requested_by, state, created_at) values (null, ?, ?, 'queued', ?)").run(url, input.by, iso()).lastInsertRowid);
  return getSpotCheck(db, id)!;
}

/** One person's own checks of pages that belong to no site, newest first. */
export function recentPageChecks(db: Db, by: string, limit = 10): SpotCheck[] {
  return (db.prepare("select id, site_id, url, requested_by, state, null as result, error, created_at, finished_at from spot_checks where site_id is null and requested_by = ? order by id desc limit ?").all(by, limit) as unknown as Row[]).map(shape);
}

export function getSpotCheck(db: Db, id: number): SpotCheck | null {
  const row = db.prepare("select * from spot_checks where id = ?").get(id) as Row | undefined;
  return row ? shape(row) : null;
}

export function recentSpotChecks(db: Db, siteId: number, limit = 10): SpotCheck[] {
  return (db.prepare("select id, site_id, url, requested_by, state, null as result, error, created_at, finished_at from spot_checks where site_id = ? order by id desc limit ?").all(siteId, limit) as unknown as Row[]).map(shape);
}

/** For the worker: take the oldest waiting check. Checks left `running` by a worker that died are taken again. */
export function claimSpotCheck(db: Db, now: Date = new Date()): SpotCheck | null {
  db.prepare("delete from spot_checks where created_at < ?").run(iso(new Date(now.getTime() - config.retention.spotCheckDays * 86_400_000)));
  // Left behind by a scanner that went down. Taken up again, but not for ever: this page may be why.
  const left = iso(new Date(now.getTime() - 5 * 60_000));
  db.prepare("update spot_checks set state = 'failed', error = 'The scanner stopped each time it opened this page.', finished_at = ? where state = 'running' and created_at < ? and lost >= ?").run(iso(now), left, config.crawl.lostAtMost - 1);
  db.prepare("update spot_checks set state = 'queued', lost = lost + 1 where state = 'running' and created_at < ?").run(left);
  const row = db.prepare("update spot_checks set state = 'running' where id = (select id from spot_checks where state = 'queued' order by id limit 1) returning *").get() as Row | undefined;
  return row ? shape(row) : null;
}

/**
 * Write the outcome onto the check that was claimed, and only that one: it
 * must still be running, for the same address. A check that has been
 * removed meanwhile (with its site) is simply gone; false is returned.
 */
export function finishSpotCheck(db: Db, claimed: Pick<SpotCheck, "id" | "url">, outcome: { result: unknown } | { error: string }): boolean {
  const done = "error" in outcome
    ? db.prepare("update spot_checks set state = 'failed', error = ?, finished_at = ? where id = ? and state = 'running' and url = ?").run(outcome.error.slice(0, 500), iso(), claimed.id, claimed.url)
    : db.prepare("update spot_checks set state = 'done', result = ?, finished_at = ? where id = ? and state = 'running' and url = ?").run(JSON.stringify(outcome.result), iso(), claimed.id, claimed.url);
  return done.changes > 0;
}
