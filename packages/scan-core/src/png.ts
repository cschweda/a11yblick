import { crc32, deflateSync, inflateSync } from "node:zlib";

// Just enough PNG to read the pixels of a screenshot: 8 bits a channel, RGB
// or RGBA, not interlaced, which is what the browser writes. Anything else is
// refused, and the caller goes without a measurement.

export interface Pixels {
  width: number;
  height: number;
  /** red, green, blue of the pixel at (x, y) */
  at(x: number, y: number): [number, number, number];
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function decodePng(file: Buffer): Pixels {
  if (file.length < 8 || !file.subarray(0, 8).equals(SIGNATURE)) throw new Error("not a PNG");
  let width = 0;
  let height = 0;
  let channels = 0;
  const data: Buffer[] = [];
  for (let offset = 8; offset + 8 <= file.length; ) {
    const length = file.readUInt32BE(offset);
    const type = file.toString("latin1", offset + 4, offset + 8);
    const body = file.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const depth = body[8];
      const colour = body[9];
      if (depth !== 8 || (colour !== 2 && colour !== 6) || body[12] !== 0) throw new Error("a PNG of a kind this reader does not read");
      channels = colour === 6 ? 4 : 3;
    } else if (type === "IDAT") data.push(body);
    else if (type === "IEND") break;
    offset += 12 + length;
  }
  if (!width || !height || !channels) throw new Error("a PNG with no header");
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  if (raw.length < (stride + 1) * height) throw new Error("a PNG that ends early");
  const out = Buffer.alloc(stride * height);
  // Undo each row's filter (PNG specification, section 9).
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const row = y * (stride + 1) + 1;
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? out[y * stride + x - channels]! : 0;
      const up = y > 0 ? out[(y - 1) * stride + x]! : 0;
      const corner = x >= channels && y > 0 ? out[(y - 1) * stride + x - channels]! : 0;
      let add = 0;
      if (filter === 1) add = left;
      else if (filter === 2) add = up;
      else if (filter === 3) add = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const a = Math.abs(p - left);
        const b = Math.abs(p - up);
        const c = Math.abs(p - corner);
        add = a <= b && a <= c ? left : b <= c ? up : corner;
      } else if (filter !== 0) throw new Error("a PNG row with an unknown filter");
      out[y * stride + x] = (raw[row + x]! + add) & 0xff;
    }
  }
  return {
    width,
    height,
    at(x, y) {
      const i = (Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))) * channels;
      return [out[i]!, out[i + 1]!, out[i + 2]!];
    },
  };
}

/** Pixels as a PNG file: 8 bits a channel, RGB, each row stored as its difference from the one above. */
export function encodePng(width: number, height: number, rgb: Uint8Array): Buffer {
  if (rgb.length !== width * height * 3) throw new Error("pixels that do not fill the picture");
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 2;
    for (let x = 0; x < stride; x++) raw[y * (stride + 1) + 1 + x] = (rgb[y * stride + x]! - (y > 0 ? rgb[(y - 1) * stride + x]! : 0)) & 0xff;
  }
  const chunk = (type: string, body: Buffer) => {
    const named = Buffer.concat([Buffer.from(type, "latin1"), body]);
    const out = Buffer.alloc(named.length + 8);
    out.writeUInt32BE(body.length, 0);
    named.copy(out, 4);
    out.writeUInt32BE(crc32(named), named.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([SIGNATURE, chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

/** A picture as one row of bytes: red, green, blue of each pixel, line by line. */
export interface Raster {
  width: number;
  height: number;
  rgb: Uint8Array;
}
export function raster(png: Buffer): Raster {
  const pixels = decodePng(png);
  const rgb = new Uint8Array(pixels.width * pixels.height * 3);
  for (let y = 0, i = 0; y < pixels.height; y++) for (let x = 0; x < pixels.width; x++, i += 3) rgb.set(pixels.at(x, y), i);
  return { width: pixels.width, height: pixels.height, rgb };
}
