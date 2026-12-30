import { core } from "../../utils/core";
import { fail, record, superOf } from "../../utils/http";

// The servers that hold the organization's own files, or (`archives`) its
// archive (design §17.2): one list in a request. It changes how files are
// marked, and nothing about scans, grades or scores.
export default defineEventHandler(async (event) => {
  superOf(event);
  const body = ((await readBody(event)) ?? {}) as Record<string, unknown>;
  const { accounts, auth } = await core();
  const archive = body.archives !== undefined;
  const servers = archive ? body.archives : body.servers;
  if (archive && body.servers !== undefined) return fail(400, "Give one list at a time.");
  if (!Array.isArray(servers) || !servers.every((s): s is string => typeof s === "string")) return fail(400, "Give a list of servers.");
  let changed: ReturnType<typeof auth.setOwnFileServers>;
  try {
    changed = archive ? auth.setArchiveServers(accounts, servers) : auth.setOwnFileServers(accounts, servers);
  } catch (e) {
    return fail(400, (e as Error).message);
  }
  if (changed) await record(event, archive ? "files.archive-servers" : "files.own-servers", null, { servers: `${changed.before.join(", ") || "none"} → ${changed.after.join(", ") || "none"}` });
  return { ok: true, servers: archive ? auth.archiveServers(accounts) : auth.ownFileServers(accounts) };
});
