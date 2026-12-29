import type { auth as Auth } from "@a11yblick/db";
import { core } from "./core";
import { fail, oneOf } from "./http";

const KINDS = ["site", "page", "issue", "review", "supplier"] as const;

interface SiteOnFile { id: number; name: string; base_url: string; created_at: string }
export const noteSite = (site: SiteOnFile): Auth.NoteSite => ({ id: site.id, name: site.name, address: site.base_url, createdAt: site.created_at });

/** What "page:12" and the like stand for on this site. */
export async function noteAbout(siteId: number, value: unknown) {
  const { db, lib, shots } = await core();
  const [, kind, id] = /^([a-z]+):(.{0,2000})$/.exec(typeof value === "string" ? value : "") ?? [];
  const known = oneOf(kind, KINDS);
  return (known && lib.noteSubject(db, siteId, known, id ?? "", shots)) || fail(404, "Not found.");
}
