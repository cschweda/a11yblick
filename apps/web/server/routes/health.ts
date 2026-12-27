import { health } from "../utils/health";

// For an uptime monitor, Docker and rebuild.sh (design §10.2). Open to
// anyone, whatever the settings. 503 when scores cannot be read; 200
// otherwise, with "ok" or "degraded" in the body, so that a silent scanner or
// a late backup can be noticed without being called an outage.
//
// The file's name carries no method: named health.get.ts it answered 404 to
// HEAD, which several monitors send, and they would have reported a working
// app as down.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "X-Robots-Tag", "noindex, nofollow");
  if (event.method !== "GET" && event.method !== "HEAD") {
    setResponseStatus(event, 405);
    setResponseHeader(event, "Allow", "GET, HEAD");
    return { error: "Method not allowed" };
  }
  const { level, degraded, at, version, parts } = await health();
  setResponseStatus(event, level === "down" ? 503 : 200);
  // While the database cannot be read, whether the scanner works is not known.
  const scanner = parts.database === "down" ? "unknown" : parts.worker;
  const system = (id: string, label: string, state: string) => ({ id, label, ok: state === "working" ? true : (state === "unknown" && id === "scanner") || (state === "unknown" && id === "disk") || state === "none" ? null : false, state });
  return {
    status: level,
    ...(level === "degraded" ? { degraded } : {}),
    version,
    checked_at: at,
    systems: [system("web", "Web app", parts.web), system("database", "Database", parts.database), system("scanner", "Scanner", scanner), system("backup", "Nightly backup", parts.backup), ...(parts.offsite === "off" ? [] : [system("offsite", "Off-site copy", parts.offsite)]), system("disk", "Disk space", parts.disk)],
  };
});
