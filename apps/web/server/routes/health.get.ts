import { core } from "../utils/core";

// Up or down, and nothing else (design §10.2).
export default defineEventHandler(async (event) => {
  try {
    const { db, accounts } = await core();
    db.prepare("select 1").get();
    accounts.prepare("select 1").get();
    return { ok: true };
  } catch {
    setResponseStatus(event, 503);
    return { ok: false };
  }
});
