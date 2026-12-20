import config from "../../../../../a11yblick.config.ts";
import { core } from "../../utils/core";

// Whether the instance is working: the web app (it is answering), its
// database, and the worker that runs the scans. Up or down and nothing else
// (the level is those three in one word: ok, degraded when only the scanner
// is silent, down when the database cannot be read);
// what an admin needs beyond that is on Admin → System.
export default defineEventHandler(async () => {
  const at = new Date();
  let database: "working" | "down" = "down";
  let worker: "working" | "down" = "down";
  let scanning = false;
  try {
    const { db } = await core();
    db.prepare("select 1").get();
    database = "working";
    const beat = db.prepare("select heartbeat_at from worker_state where id = 1").get() as { heartbeat_at: string } | undefined;
    if (beat && at.getTime() - new Date(beat.heartbeat_at).getTime() < config.instance.workerSilentSeconds * 1000) worker = "working";
    scanning = !!db.prepare("select 1 from scans where state in ('discovering', 'scanning', 'finalizing') limit 1").get();
  } catch {
    database = "down";
  }
  const parts = { web: "working" as const, database, worker };
  const level = database !== "working" ? "down" : worker !== "working" ? "degraded" : "ok";
  return { ok: level === "ok", level, at: at.toISOString(), version: process.env.A11YBLICK_VERSION ?? "development", parts, scanning };
});
