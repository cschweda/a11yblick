import { describe, expect, it } from "vitest";
import config from "../../../a11yblick.config.ts";
import { forgetSite, openAuthDb, ownPicture, ownPictureAt, reconcileSites, removeOwnPicture, setOwnPicture } from "../src/auth.ts";
import { plainJpeg } from "../src/own-picture.ts";

const { width, height, maxBytes } = config.instance.ownPicture;
const part = (marker: number, body: Buffer) => {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
};
const frame = (w: number, h: number) => part(0xc0, Buffer.from([8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0]));
const SOI = Buffer.from([0xff, 0xd8]);
const EOI = Buffer.from([0xff, 0xd9]);
// Data with an escaped FF and a restart marker in it: neither ends the picture.
const DRAWN = Buffer.concat([part(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd0, 4])]);
const jpeg = (w: number = width, h: number = height, ...more: Buffer[]) => Buffer.concat([SOI, ...more, frame(w, h), DRAWN, EOI]);
// What is kept starts with a plain header of the app's own.
const kept = (picture: Buffer) => Buffer.concat([SOI, Buffer.from("ffe000104a46494600010100000100010000", "hex"), picture.subarray(2)]);
const b64 = (b: Buffer) => b.toString("base64");

describe("the picture an admin supplies for a site (design §5.6)", () => {
  it("is kept, replaced and taken away, each site's by itself", () => {
    const db = openAuthDb(":memory:");
    setOwnPicture(db, 1, b64(jpeg()), "ada@example.org", new Date("2026-12-30T12:00:00Z"));
    expect(ownPicture(db, 1)!.equals(kept(jpeg()))).toBe(true);
    expect(ownPictureAt(db, 1)).toBe(Date.parse("2026-12-30T12:00:00Z"));
    expect([ownPicture(db, 2), ownPictureAt(db, 2)]).toEqual([null, null]);
    setOwnPicture(db, 1, b64(jpeg()), "ada@example.org", new Date("2026-12-31T12:00:00Z"));
    expect(ownPictureAt(db, 1)).toBe(Date.parse("2026-12-31T12:00:00Z"));
    expect([removeOwnPicture(db, 1), removeOwnPicture(db, 1), ownPicture(db, 1)]).toEqual([true, false, null]);
  });

  it("goes with its site, so that a new site given the number does not show it", () => {
    const db = openAuthDb(":memory:");
    setOwnPicture(db, 1, b64(jpeg()), "ada@example.org");
    forgetSite(db, 1);
    expect(ownPicture(db, 1)).toBeNull();
  });

  it("goes at the next start, when the app stopped between deleting the site and forgetting it", () => {
    const db = openAuthDb(":memory:");
    for (const site of [1, 2]) setOwnPicture(db, site, b64(jpeg()), "ada@example.org");
    expect(reconcileSites(db, [2])).toEqual([1]);
    expect(ownPicture(db, 1)).toBeNull();
    expect(ownPicture(db, 2)).not.toBeNull();
  });

  it("leaves out where it was taken, comments, and what follows the end", () => {
    const secret = Buffer.from("Exif: 39.78 N, 89.65 W, Ada Quill");
    const dirty = Buffer.concat([jpeg(width, height, part(0xe1, secret), part(0xfe, secret), part(0xed, secret)), Buffer.from("<script>alert(1)</script>")]);
    expect(plainJpeg(dirty)!.equals(kept(jpeg()))).toBe(true);
    // Nor in the header, which can hold a small picture of its own, nor in a part no picture uses.
    for (const marker of [0xe0, 0x02, 0xbf, 0xf0, 0xc8]) expect(plainJpeg(jpeg(width, height, part(marker, secret)))!.equals(kept(jpeg())), marker.toString(16)).toBe(true);
  });

  it("refuses what is not one whole JPEG of the right size, and keeps the one before", () => {
    const db = openAuthDb(":memory:");
    setOwnPicture(db, 1, b64(jpeg()), "ada@example.org");
    const good = jpeg();
    const bad: [string, Buffer][] = [
      ["another size", jpeg(width + 1, height)],
      ["a size that would fill a browser's memory", jpeg(65_500, 65_500)],
      ["two sizes", jpeg(width, height, frame(width, height))],
      ["no size", Buffer.concat([SOI, DRAWN, EOI])],
      ["nothing drawn", Buffer.concat([SOI, frame(width, height), EOI])],
      ["cut off", good.subarray(0, good.length - 2)],
      ["a part that says it is longer than the file", Buffer.concat([SOI, Buffer.from([0xff, 0xe0, 0xff, 0xff, 1])])],
      ["a part of no length", Buffer.concat([SOI, Buffer.from([0xff, 0xe0, 0, 0]), good.subarray(2)])],
      ["a web page", Buffer.from("<html><script>alert(1)</script></html>")],
      ["an SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')],
      ["a PNG", Buffer.from("89504e470d0a1a0a0000000d", "hex")],
    ];
    for (const [what, bytes] of bad) expect(() => setOwnPicture(db, 1, b64(bytes), "ada@example.org"), what).toThrow("Send a JPEG");
    for (const text of ["", "not base64!", `data:image/jpeg;base64,${b64(good)}`]) expect(() => setOwnPicture(db, 1, text, "ada@example.org"), text.slice(0, 20)).toThrow("Send a JPEG");
    expect(() => setOwnPicture(db, 1, "A".repeat(maxBytes * 2), "ada@example.org")).toThrow("too large");
    expect(ownPicture(db, 1)!.equals(kept(good))).toBe(true);
  });

  it("reads a hostile file in a moment", () => {
    const began = performance.now();
    for (const fill of [Buffer.alloc(maxBytes, 0xff), Buffer.concat([SOI, Buffer.alloc(maxBytes, 0xff)]), Buffer.concat([SOI, frame(width, height), ...Array.from({ length: 20_000 }, () => part(0xda, Buffer.alloc(1)))])]) plainJpeg(fill);
    expect(performance.now() - began).toBeLessThan(500);
  });

  it("fits in a request at its largest", () => {
    expect(Math.ceil(maxBytes / 3) * 4 + 100).toBeLessThan(config.instance.requestBodyKb * 1024);
  });
});
