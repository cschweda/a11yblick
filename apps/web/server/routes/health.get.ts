import { core } from "../utils/core";
import { start } from "../utils/start";

// Up or down, and nothing else (design §10.2).
export default defineEventHandler(async (event) => {
  try {
    // Answering is not enough: an app whose start broke off runs without its backups and checkpoints.
    if (!start.done) throw new Error("not started");
    const { db, accounts } = await core();
    db.prepare("select 1").get();
    accounts.prepare("select 1").get();
    return { ok: true };
  } catch {
    setResponseStatus(event, 503);
    return { ok: false };
  }
});
