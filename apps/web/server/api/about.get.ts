import { core } from "../utils/core";
import { sessionOf } from "../utils/http";

export default defineEventHandler(async (event) => {
  const session = sessionOf(event);
  const { db, accounts, auth } = await core();
  // The newest scan among the sites this person may see, not of the instance.
  const visible = auth.visibleSites(accounts, session.user);
  const where = visible === null ? "" : `and site_id in (${visible.map(() => "?").join(",") || "null"})`;
  const last = db.prepare(`select versions, finished_at from scans where state = 'completed' ${where} order by id desc limit 1`).get(...(visible ?? [])) as { versions: string; finished_at: string } | undefined;
  return { version: process.env.A11YBLICK_VERSION ?? "development", lastScan: last ? { versions: JSON.parse(last.versions) as Record<string, unknown>, at: last.finished_at } : null };
});
