import { health } from "../../utils/health";

// Whether the instance is working: the web app (it is answering), its
// database, the worker that runs the scans, the nightly backup and the disk.
// With a second place for the backups set up, that too; without one it is not mentioned.
// A state for each and one word for the whole, and nothing else; what an
// admin needs beyond that is on Status, signed in, and Admin → System.
export default defineEventHandler(async () => {
  const { level, at, version, parts: { offsite, ...parts }, scanning } = await health();
  return { ok: level === "ok", level, at, version, parts: offsite === "off" ? parts : { ...parts, offsite }, scanning };
});
