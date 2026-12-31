import config from "../../../a11yblick.config.ts";
import type { Db } from "./open.ts";

// A picture an admin supplies for a site (design §5.6), shown on its card and
// on the public summary in place of the one a scan takes, and said to be
// supplied wherever it stands. No picture that is evidence is ever replaced.

const { width: WIDTH, height: HEIGHT, maxBytes: MAX_BYTES } = config.instance.ownPicture;
const WRONG = `Send a JPEG of ${WIDTH} by ${HEIGHT} pixels.`;

/** The parts a JPEG is drawn from, besides its frame and its codes: tables, the restart interval, and the picture itself. */
const PICTURE = new Set([0xda, 0xdb, 0xdc, 0xdd]);
/** The plain JFIF header, without a small picture: the one that was sent could hold anything. */
const HEADER = Buffer.from("ffe000104a46494600010100000100010000", "hex");

/**
 * The picture and nothing else: what a camera or a program adds (place, time,
 * names), comments, and anything after the end are left out, because it can be
 * shown to anyone. Null when it is not one whole JPEG of the right size.
 */
export function plainJpeg(bytes: Buffer): Buffer | null {
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8) return null;
  const kept: Buffer[] = [bytes.subarray(0, 2), HEADER];
  let sized = false;
  let scanned = false;
  for (let at = 2; at + 2 <= bytes.length; ) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1]!;
    if (marker === 0xd9) return sized && scanned ? Buffer.concat([...kept, bytes.subarray(at, at + 2)]) : null;
    if (at + 4 > bytes.length) return null;
    const end = at + 2 + bytes.readUInt16BE(at + 2);
    if (end < at + 4 || end > bytes.length) return null;
    // The frame says how large the picture is: C0 to CF, but for the three that are something else.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (sized || end < at + 9 || bytes.readUInt16BE(at + 5) !== HEIGHT || bytes.readUInt16BE(at + 7) !== WIDTH) return null;
      sized = true;
    }
    let next = end;
    if (marker === 0xda) {
      scanned = true;
      // The picture's own data, up to the next marker that is not part of it.
      while (next + 1 < bytes.length && !(bytes[next] === 0xff && bytes[next + 1] !== 0 && !(bytes[next + 1]! >= 0xd0 && bytes[next + 1]! <= 0xd7))) next++;
    }
    if (PICTURE.has(marker) || (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc8)) kept.push(bytes.subarray(at, next));
    at = next;
  }
  return null;
}

/** Keep it, in place of the one before. */
export function setOwnPicture(accounts: Db, siteId: number, base64: string, by: string, now: Date = new Date()): void {
  if (base64.length > Math.ceil(MAX_BYTES / 3) * 4) throw new Error(`The picture is too large: ${Math.floor(MAX_BYTES / 1024)} KB at most.`);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) throw new Error(WRONG);
  const jpeg = plainJpeg(Buffer.from(base64, "base64"));
  if (!jpeg) throw new Error(WRONG);
  accounts.prepare("insert into own_pictures (site_id, jpeg, by, at) values (?, ?, ?, ?) on conflict (site_id) do update set jpeg = excluded.jpeg, by = excluded.by, at = excluded.at").run(siteId, jpeg, by, now.toISOString());
}

/** Take it away: the last scan's picture shows again. False when there was none. */
export const removeOwnPicture = (accounts: Db, siteId: number): boolean => Number(accounts.prepare("delete from own_pictures where site_id = ?").run(siteId).changes) > 0;

/** When it was supplied, in milliseconds; null when there is none. */
export function ownPictureAt(accounts: Db, siteId: number): number | null {
  const row = accounts.prepare("select at from own_pictures where site_id = ?").get(siteId) as { at: string } | undefined;
  return row ? Date.parse(row.at) : null;
}

export function ownPicture(accounts: Db, siteId: number): Buffer | null {
  const row = accounts.prepare("select jpeg from own_pictures where site_id = ?").get(siteId) as { jpeg: Uint8Array } | undefined;
  return row ? Buffer.from(row.jpeg) : null;
}

/** Every supplied picture, by site and time: changes when one is supplied, replaced or removed. */
export const ownPicturesAt = (accounts: Db): { site_id: number; at: string }[] => accounts.prepare("select site_id, at from own_pictures order by site_id").all() as { site_id: number; at: string }[];
