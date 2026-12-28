import type { Db } from "./open.ts";

// Whose server a file is on (design §17.2). A content system often keeps an
// organization's files on another server than its website, so the address of
// the site alone cannot tell. An admin names the servers that hold the
// organization's own files. They are kept in the accounts database.

const KEY = "own-file-servers";
const MOST = 50;

/** A server's name, from a name or an address as a person gives it; null when it is neither. */
export function serverName(input: string): string | null {
  const typed = input.trim();
  const url = URL.parse(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`);
  const host = url?.hostname.replace(/\.$/, "") ?? "";
  // A whole ending, such as "gov", would make the files of countless others the organization's.
  return /^https?:$/.test(url?.protocol ?? "") && /^([a-z0-9_]([a-z0-9_-]*[a-z0-9_])?\.)+[a-z0-9-]*[a-z][a-z0-9-]*$/.test(host) ? host : null;
}

/** The servers named as holding the organization's own files, each with every server under it. Empty until someone names one. */
export function ownFileServers(accounts: Db): string[] {
  const row = accounts.prepare("select value from settings where key = ?").get(KEY) as { value: string } | undefined;
  try {
    const list = JSON.parse(row?.value ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((s): s is string => typeof s === "string" && serverName(s) === s) : [];
  } catch {
    return [];
  }
}

/** Name them. Returns the list before and after, or null when nothing changed. */
export function setOwnFileServers(accounts: Db, input: string[]): { before: string[]; after: string[] } | null {
  const names = input.map((s) => s.trim()).filter(Boolean).map((s) => {
    const name = serverName(s);
    if (!name) throw new Error(`“${s.slice(0, 80)}” is not the name of a server. Give one such as files.example.org.`);
    return name;
  });
  const after = [...new Set(names)].sort();
  if (after.length > MOST) throw new Error(`${MOST} servers at most.`);
  const before = ownFileServers(accounts);
  if (before.join() === after.join()) return null;
  accounts.prepare("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value").run(KEY, JSON.stringify(after));
  return { before, after };
}

/** Is the file at this address external: on a server that is not the organization's? */
export type IsExternal = (url: string) => boolean;

/**
 * External is every server but the address of a monitored site, the servers
 * named, and those under them. Null while none is named: then nobody has said
 * which are the organization's, and no file is called external.
 */
export function externalTo(db: Db, servers: string[]): IsExternal | null {
  if (servers.length === 0) return null;
  const bare = (host: string) => host.replace(/^www\./, "");
  const sites = new Set((db.prepare("select base_url from sites where deleting_at is null").all() as { base_url: string }[]).map((s) => bare(URL.parse(s.base_url)?.hostname ?? "")));
  return (url) => {
    const host = (URL.parse(url)?.hostname ?? "").replace(/\.$/, "");
    return !sites.has(bare(host)) && !servers.some((s) => host === s || host.endsWith(`.${s}`));
  };
}
