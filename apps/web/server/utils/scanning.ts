import type { core } from "./core";

type Core = Awaited<ReturnType<typeof core>>;

/** A scan waiting or under way for this site: a page that shows it looks again until it ends. */
export function scanningOf(db: Core["db"], lib: Core["lib"], siteId: number): { state: "running" | "waiting"; scanId: number | null } | null {
  const active = lib.activeScan(db, siteId);
  if (active) return { state: "running", scanId: active.id };
  return lib.queuedRequest(db, siteId) ? { state: "waiting", scanId: null } : null;
}
