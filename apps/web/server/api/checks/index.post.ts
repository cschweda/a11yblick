import { core } from "../../utils/core";
import { attempt, editorOf, record, text } from "../../utils/http";

// Check one page that belongs to no site (design §6.2). The worker does the looking; this only asks.
export default defineEventHandler(async (event) => {
  const session = editorOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { db, lib } = await core();
  const check = await attempt(() => lib.requestPageCheck(db, { url: text(body.url, 2100), by: session.user.email }));
  await record(event, "page-check.requested", null, { url: check.url });
  return { id: check.id };
});
