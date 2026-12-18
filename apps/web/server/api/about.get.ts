import { core } from "../utils/core";
import { sessionOf } from "../utils/http";

export default defineEventHandler(async (event) => {
  sessionOf(event);
  const { db } = await core();
  const last = db.prepare("select versions, finished_at from scans where state = 'completed' order by id desc limit 1").get() as { versions: string; finished_at: string } | undefined;
  return { version: process.env.A11YBLICK_VERSION ?? "development", lastScan: last ? { versions: JSON.parse(last.versions) as Record<string, unknown>, at: last.finished_at } : null };
});
