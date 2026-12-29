import type * as Library from "@a11yblick/db";

/** What waits to be scanned, the next one first, on the sites this person may see (`null`: all of them). */
export const waitingFor = (on: { lib: typeof Library; db: Library.Db }, visible: number[] | null): Library.WaitingScan[] => on.lib.waitingInOrder(on.db).filter((s) => visible === null || visible.includes(s.siteId));

/** A site's scan status, and the rebuild under way before its scan, if there is one: since when and what follows it, never who asked. */
export function statusWithRebuild(on: { lib: typeof Library; auth: (typeof Library)["auth"]; accounts: Library.Db; db: Library.Db }, siteId: number): Library.SiteStatus {
  const last = on.auth.rebuildOf(on.accounts, siteId);
  return { ...on.lib.siteStatus(on.db, siteId), rebuild: last?.state === "building" || last?.state === "waiting" ? { waiting: last.state === "waiting", askedAt: last.askedAt, startedAt: last.startedAt ?? last.askedAt, seen: last.seen, scan: last.scan ?? "incremental" } : null };
}
