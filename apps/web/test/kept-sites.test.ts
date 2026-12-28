import { afterEach, expect, it, vi } from "vitest";
import { openDb, upsertSite } from "@a11yblick/db";
import config from "../../../a11yblick.config.ts";
import { keptSites } from "../server/utils/kept-sites.ts";

afterEach(() => vi.useRealTimers());

it("works a site out again only when something was written, and at once when its score moved", () => {
  vi.useFakeTimers({ now: new Date("2026-12-28T12:00:00Z") });
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const kept = keptSites();
  let made = 0;
  // Each takes a second to work out.
  const make = () => (vi.advanceTimersByTime(1000), ++made);
  const ask = (key = "a") => kept(db, site, key, make);
  const write = () => db.prepare("update sites set name = name || '.' where id = ?").run(site);

  expect(ask()).toBe(1);
  // Nothing written: it stands, however long.
  vi.advanceTimersByTime(3_600_000);
  expect(ask()).toBe(1);
  // Something was, long after the last time: again.
  write();
  expect(ask()).toBe(2);
  // Something else at once: it waits, and then it is seen.
  write();
  expect(ask()).toBe(2);
  vi.advanceTimersByTime(1000 * config.publicSummary.restTimes);
  expect(ask()).toBe(3);
  // The score moved: no waiting.
  db.prepare("insert into score_history (site_id, cause, at, score, passed, failed, needs_review, pages_included, pages_excluded, false_positives) values (?, 'review', '2026-12-28', 90, 9, 1, 0, 1, 0, 0)").run(site);
  expect(ask()).toBe(4);
  // Nor when what may be shown changed.
  expect(ask("b")).toBe(5);
});

it("does not work a failing site out again and again", () => {
  vi.useFakeTimers();
  const db = openDb(":memory:");
  const site = upsertSite(db, { name: "One", baseUrl: "https://one.test/" }).id;
  const kept = keptSites();
  let tries = 0;
  const fails = () => {
    tries++;
    throw new Error("damaged");
  };
  for (let i = 0; i < 3; i++) expect(() => kept(db, site, "a", fails)).toThrow("damaged");
  expect(tries).toBe(1);
});
