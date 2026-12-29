import type { Db } from "./open.ts";
import { transaction } from "./open.ts";

// Rebuilding a site before it is scanned (design §17.3). A site built ahead
// of time shows new content only after a build. Whoever holds the address of
// a build hook can start one: it is a secret, kept in the accounts database,
// which the worker cannot open, and is never sent to a browser.

const HOOK = "rebuild-hook:";
const STATE = "rebuild:";
// A build still running on Netlify when its site was deleted.
const LEFT = "rebuild-left:";

export interface RebuildHook {
  /** the secret address that starts a build */
  hook: string;
  /** Netlify's id of the project, which its public status badge goes by */
  project: string;
}
export interface Rebuild {
  /** `waiting`: asked for, and it starts by itself when there is room */
  state: "waiting" | "building" | "done" | "failed" | "cancelled";
  /** who asked: their email address, name and role at the time */
  by: string;
  byName: string;
  byRole: "superadmin" | "admin" | "editor" | "viewer";
  askedAt: string;
  /** when Netlify was asked to build; absent while it waits, and on one kept before rebuilds waited */
  startedAt?: string;
  /** Netlify has answered the request, or it is not known whether it did; false from the claim until then */
  posted?: boolean;
  /** the project being built, as it was when the build started: a change of the settings meanwhile does not hide the build */
  project?: string;
  /** the scan that follows; absent on one kept before there was a choice, which was followed by an incremental one */
  scan?: "full" | "incremental";
  /** the build has been seen under way */
  seen: boolean;
  endedAt: string | null;
  /** why it ended without a scan */
  why: string | null;
  /** the site after a rebuild that ended without a scan: as it was, perhaps as it was, or rebuilt and only the scan is missing */
  site: "unchanged" | "unknown" | "rebuilt" | null;
}

const read = (accounts: Db, key: string): Record<string, unknown> | null => {
  const row = accounts.prepare("select value from settings where key = ?").get(key) as { value: string } | undefined;
  try {
    const value = JSON.parse(row?.value ?? "null") as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};
const write = (accounts: Db, key: string, value: unknown): void =>
  void accounts.prepare("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value").run(key, JSON.stringify(value));

/** A Netlify build hook's address, without anything after it; null when it is not one. No other address is ever asked. */
export const hookAddress = (input: string): string | null => /^https:\/\/api\.netlify\.com\/build_hooks\/[A-Za-z0-9]{10,64}(?=$|\?)/.exec(input.trim())?.[0] ?? null;
export const projectId = (input: string): string | null => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.exec(input.trim().toLowerCase())?.[0] ?? null;

/** What starts a site's build; null when nothing was entered. */
export function rebuildHook(accounts: Db, siteId: number): RebuildHook | null {
  const kept = read(accounts, HOOK + siteId);
  const hook = hookAddress(String(kept?.hook ?? ""));
  const project = projectId(String(kept?.project ?? ""));
  return hook && project ? { hook, project } : null;
}

/** The project, also where only its ID was entered: the ID is no secret, and alone it starts nothing. */
export const rebuildProject = (accounts: Db, siteId: number): string | null => projectId(String(read(accounts, HOOK + siteId)?.project ?? ""));

/** Enter it. An empty hook keeps the one already there, or keeps the project's ID alone. */
export function setRebuildHook(accounts: Db, siteId: number, input: { hook: string; project: string }): void {
  const hook = input.hook.trim() ? hookAddress(input.hook) : (rebuildHook(accounts, siteId)?.hook ?? null);
  // The address is not repeated: it may be a true one with a slip in it.
  if (!hook && input.hook.trim()) throw new Error("That is not the address of a Netlify build hook. It starts with https://api.netlify.com/build_hooks/.");
  const project = projectId(input.project);
  if (!project) throw new Error("That is not a Netlify project ID. It has 36 characters, in five groups with dashes between them.");
  // One project's hook pasted into two sites would make one of their buttons rebuild the other site.
  if (input.hook.trim() && hooksKept(accounts).some((k) => k.siteId !== siteId && k.hook === hook && k.project !== project)) throw new Error("Another site here already has this webhook, with a different project ID. Each Netlify project has its own: copy the one from this site’s project. If this is the right one, correct the other site first.");
  write(accounts, HOOK + siteId, { hook, project });
}

/** Every site's hook, with the project it is said to build. */
const hooksKept = (accounts: Db) =>
  (accounts.prepare("select key from settings where key glob ?").all(`${HOOK}*`) as { key: string }[]).map(({ key }) => ({ siteId: Number(key.slice(HOOK.length)), hook: rebuildHook(accounts, Number(key.slice(HOOK.length)))?.hook ?? null, project: rebuildProject(accounts, Number(key.slice(HOOK.length))) }));

/**
 * Take the hook away, and keep the project's ID, so that a new hook is all
 * there is to enter. A rebuild that waits goes with it. One under way goes on
 * at Netlify whatever is entered here, so it is still followed to its end and
 * keeps its place: otherwise taking hooks away would make room for more
 * builds than may run at once.
 */
export function removeRebuildHook(accounts: Db, siteId: number): void {
  const project = rebuildProject(accounts, siteId);
  const last = rebuildOf(accounts, siteId);
  forgetRebuilds(accounts, siteId);
  if (last?.state === "building") keepRebuild(accounts, siteId, last);
  if (project) write(accounts, HOOK + siteId, { hook: null, project });
}

/** Forget all of it. */
export function forgetRebuilds(accounts: Db, siteId: number): void {
  accounts.prepare("delete from settings where key in (?, ?)").run(HOOK + siteId, STATE + siteId);
}

/** The last rebuild asked for here; null when there was none. */
export const rebuildOf = (accounts: Db, siteId: number): Rebuild | null => read(accounts, STATE + siteId) as Rebuild | null;
export const keepRebuild = (accounts: Db, siteId: number, rebuild: Rebuild): void => write(accounts, STATE + siteId, rebuild);

/** The sites whose rebuild has not ended: kept, so that a restart of the web app loses none. */
export const rebuildsUnderWay = (accounts: Db): { siteId: number; rebuild: Rebuild }[] => rebuildsThat(accounts, "building");

/** The sites whose rebuild waits to start, the one asked for first at the front. */
export const rebuildsWaiting = (accounts: Db): { siteId: number; rebuild: Rebuild }[] => rebuildsThat(accounts, "waiting").sort((a, b) => a.rebuild.askedAt.localeCompare(b.rebuild.askedAt) || a.siteId - b.siteId);

/** Places taken: the rebuilds under way, and builds whose site was deleted meanwhile. */
export const rebuildPlaces = (accounts: Db): number => rebuildsUnderWay(accounts).length + buildsLeft(accounts).length;

/**
 * Give a waiting rebuild one of the places, in one transaction, and return
 * the hook to start it with. Null when it no longer waits, no place is free,
 * or its webhook is gone.
 */
export function beginRebuild(accounts: Db, siteId: number, askedAt: string, most: number, at: Date = new Date()): RebuildHook | null {
  return transaction(accounts, () => {
    const kept = rebuildOf(accounts, siteId);
    const hook = rebuildHook(accounts, siteId);
    if (!hook || kept?.state !== "waiting" || kept.askedAt !== askedAt || rebuildPlaces(accounts) >= most) return null;
    keepRebuild(accounts, siteId, { ...kept, state: "building", startedAt: at.toISOString(), project: hook.project, posted: false });
    return hook;
  });
}

export interface BuildLeft { key: string; project: string; startedAt: string }
/** Builds that go on although their site was deleted: each keeps its place until it ends. */
export const buildsLeft = (accounts: Db): BuildLeft[] =>
  (accounts.prepare("select key from settings where key glob ?").all(`${LEFT}*`) as { key: string }[]).map(({ key }) => ({ key, project: String(read(accounts, key)?.project ?? ""), startedAt: String(read(accounts, key)?.startedAt ?? "") }));
export const buildEnded = (accounts: Db, left: BuildLeft): void => void (left.key.startsWith(LEFT) && accounts.prepare("delete from settings where key = ?").run(left.key));

/** The site is deleted: all of it is forgotten, but a build under way keeps its place, under no site's number. */
export function leaveRebuilds(accounts: Db, siteId: number): void {
  const last = rebuildOf(accounts, siteId);
  const project = last?.project ?? rebuildProject(accounts, siteId);
  forgetRebuilds(accounts, siteId);
  if (last?.state === "building" && project) write(accounts, `${LEFT}${last.askedAt}:${siteId}`, { project, startedAt: last.startedAt ?? last.askedAt });
}

/** Cancel a rebuild that waits. False when none did: one that has started runs to its end on Netlify. */
export function cancelRebuild(accounts: Db, siteId: number, at: Date = new Date()): boolean {
  return transaction(accounts, () => {
    const kept = rebuildOf(accounts, siteId);
    if (kept?.state !== "waiting") return false;
    keepRebuild(accounts, siteId, { ...kept, state: "cancelled", endedAt: at.toISOString() });
    return true;
  });
}

function rebuildsThat(accounts: Db, state: Rebuild["state"]): { siteId: number; rebuild: Rebuild }[] {
  return (accounts.prepare("select key from settings where key glob ?").all(`${STATE}*`) as { key: string }[])
    .map(({ key }) => ({ siteId: Number(key.slice(STATE.length)), rebuild: read(accounts, key) as Rebuild | null }))
    .filter((r): r is { siteId: number; rebuild: Rebuild } => r.rebuild?.state === state);
}
