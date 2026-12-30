import { timingSafeEqual } from "node:crypto";
import type { H3Event } from "h3";
import type { auth as Auth } from "@a11yblick/db";
import { core } from "./core";
import { helpDesk, helpNote } from "./help";

const SECURE = process.env.A11YBLICK_INSECURE_COOKIE !== "1";
/**
 * With `__Host-` before its name, a browser takes this cookie only from this
 * very host, over TLS: another site under the same domain cannot plant one.
 */
export const COOKIE = `${SECURE ? "__Host-" : ""}a11yblick_session`;

export type Session = Auth.Session;
export type User = Auth.User;

export const fail = (statusCode: number, message: string, data?: Record<string, unknown>): never => {
  // What was sent can be in the message: the status line stays a line.
  const words = message.length > 1000 ? `${message.slice(0, 1000)}…` : message;
  throw createError({ statusCode, statusMessage: words.slice(0, 200), message: words, data: { message: words, ...data } });
};

/** A refusal because of a person's level, with where to ask for more: never a person. */
const beyond = (message: string): never => {
  const help = helpDesk();
  return fail(403, `${message}${help ? ` If your work requires it, file a ticket with ${help}. ${helpNote()}` : ""}`);
};

/**
 * The address the request came from. The app listens on this machine only,
 * behind Caddy or Nginx, which adds the client's address as the last entry
 * of X-Forwarded-For; anything before it was written by the client and is
 * not believed.
 */
export function clientIp(event: H3Event): string {
  const peer = event.node.req.socket.remoteAddress ?? "unknown";
  const local = /^(127\.|::1$|::ffff:127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::ffff:(10|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/.test(peer);
  const forwarded = getRequestHeader(event, "x-forwarded-for");
  if (local && forwarded) return forwarded.split(",").at(-1)!.trim() || peer;
  return peer;
}

export const sameText = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function setSessionCookie(event: H3Event, token: string, expiresAt: string): void {
  setCookie(event, COOKIE, token, {
    httpOnly: true,
    // Browsers accept a Secure cookie from localhost; in production the app is only reached over TLS.
    secure: SECURE,
    sameSite: "lax",
    path: "/",
    expires: new Date(expiresAt),
  });
}

export function clearSessionCookie(event: H3Event): void {
  deleteCookie(event, COOKIE, { path: "/", secure: SECURE });
}

export function sessionOf(event: H3Event): Session {
  const session = event.context.session as Session | null | undefined;
  if (!session) return fail(401, "Sign in to continue.");
  return session;
}

const ADMINS = new Set(["admin", "superadmin"]);

/** An admin or a superadmin: every site, its settings and the admin screens. */
export function adminOf(event: H3Event): Session {
  const session = sessionOf(event);
  if (!ADMINS.has(session.user.role)) return beyond("Only an admin can do this.");
  return session;
}

/** Who may read the evidence of every site: an admin, or an auditor. Never for a route that changes anything. */
export function readerOf(event: H3Event): Session {
  const session = sessionOf(event);
  if (session.user.role !== "viewer" && !ADMINS.has(session.user.role)) return beyond("Only an auditor or an admin can read this.");
  return session;
}

/** Someone who may change at least what they are given: an editor or an admin. Not an Auditor login. */
export function editorOf(event: H3Event): Session {
  const session = sessionOf(event);
  if (session.user.role !== "editor" && !ADMINS.has(session.user.role)) return beyond("Checking a page needs the editor role.");
  return session;
}

/** A superadmin only: people and their access, the public summary, sign-in locks, deleting a site. */
export function superOf(event: H3Event): Session {
  const session = sessionOf(event);
  if (session.user.role !== "superadmin") return beyond("Only a superadmin can do this.");
  return session;
}

export const idParam = (event: H3Event, name = "id"): number => {
  const value = Number(getRouterParam(event, name));
  if (!Number.isInteger(value) || value <= 0) return fail(404, "Not found.");
  return value;
};

/**
 * The site in the address, if this user may see it. A site the user has no
 * access to answers exactly like one that does not exist.
 */
export async function siteOf(event: H3Event, need: "see" | "edit" = "see", id?: number) {
  const session = sessionOf(event);
  const { db, lib, accounts, auth } = await core();
  const siteId = id ?? idParam(event);
  const site = lib.getSite(db, siteId);
  if (!site || !auth.canSee(accounts, session.user, siteId)) return fail(404, "Not found.");
  if (need === "edit" && !auth.canEdit(accounts, session.user, siteId)) return beyond("You can view this site but not change it.");
  return { session, site, siteId, canEdit: auth.canEdit(accounts, session.user, siteId), isAdmin: ADMINS.has(session.user.role), isSuper: session.user.role === "superadmin" };
}

/**
 * The site an issue, a page or a scan belongs to, if this user may see it.
 * Asked before anything about it is worked out, so that one the user may not
 * see takes no longer to refuse than one that does not exist.
 */
export async function siteOfRow(event: H3Event, table: "issues" | "pages" | "scans", need: "see" | "edit" = "see") {
  sessionOf(event);
  const { db, lib } = await core();
  const id = idParam(event);
  const row = db.prepare(`select site_id from ${table} where id = ?`).get(id) as { site_id: number } | undefined;
  if (!row) return fail(404, "Not found.");
  const found = { id, ...(await siteOf(event, need, row.site_id)) };
  // Outside WCAG 2.1 A and AA, and the site is not set to show such results: not even by its address (design §7.7).
  if (table === "issues" && !lib.issueShown(db, id)) return fail(404, "This is outside WCAG 2.1 A and AA. It is not a failure of the standard this site is checked against, so it is not shown here.");
  return found;
}

export async function record(event: H3Event, action: string, target: string | null, detail: Record<string, unknown> = {}): Promise<void> {
  const { accounts, auth } = await core();
  const session = event.context.session as Session | null | undefined;
  auth.audit(accounts, { userId: session?.user.id ?? null, actor: session?.user.email ?? "anonymous", action, target, detail, ip: clientIp(event) });
}

/** A handler's own errors (a bad name, a refused password) are the user's to read: 400 with the message. */
export async function attempt<T>(work: () => T | Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error && typeof error === "object" && "statusCode" in error) throw error;
    return fail(400, error instanceof Error ? error.message : "That did not work.");
  }
}

export const text = (value: unknown, max = 500): string => (typeof value === "string" ? value.slice(0, max) : "");
export const list = (value: unknown, max = 100): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string").slice(0, max) : []);
export const num = (value: unknown): number | undefined => {
  const n = typeof value === "string" && value !== "" ? Number(value) : typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(n) ? n : undefined;
};
/** A list's page number, from the address: 1 when it is not one, and never so large that the database refuses it. */
export const pageNum = (value: unknown): number => Math.min(1_000_000, Math.max(1, Math.floor(num(value) ?? 1)));
export const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined => (allowed.includes(value as T) ? (value as T) : undefined);
