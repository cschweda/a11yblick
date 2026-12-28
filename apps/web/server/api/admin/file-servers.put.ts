import { core } from "../../utils/core";
import { fail, record, superOf } from "../../utils/http";

// The servers that hold the organization's own files (design §17.2). It
// changes how files are marked, and nothing about scans, grades or scores.
export default defineEventHandler(async (event) => {
  superOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { accounts, auth } = await core();
  const servers = body.servers;
  if (!Array.isArray(servers) || !servers.every((s): s is string => typeof s === "string")) return fail(400, "Give a list of servers.");
  let changed: ReturnType<typeof auth.setOwnFileServers>;
  try {
    changed = auth.setOwnFileServers(accounts, servers);
  } catch (e) {
    return fail(400, (e as Error).message);
  }
  if (changed) await record(event, "files.own-servers", null, { servers: `${changed.before.join(", ") || "none"} → ${changed.after.join(", ") || "none"}` });
  return { ok: true, servers: auth.ownFileServers(accounts) };
});
