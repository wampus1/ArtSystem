// Minimal PNG encoder (no dependencies): RGBA truecolor and indexed-color with transparency.
// Indexed output is used for art exports (smallest files, exact palette); RGBA for views.

import { deflateSync } from "node:zlib";

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  Buffer.from(data.buffer, data.byteOffset, data.length).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function ihdr(w: number, h: number, depth: number, colorType: number): Buffer {
  const d = Buffer.alloc(13);
  d.writeUInt32BE(w, 0); d.writeUInt32BE(h, 4);
  d[8] = depth; d[9] = colorType; d[10] = 0; d[11] = 0; d[12] = 0;
  return chunk("IHDR", d);
}

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function encodeRGBA(w: number, h: number, rgba: Uint8Array): Buffer {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  return Buffer.concat([SIG, ihdr(w, h, 8, 6), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array(0))]);
}

/** Indexed PNG; index 0 is fully transparent. `lut` is 256*4 RGBA. */
export function encodeIndexed(w: number, h: number, data: Uint8Array, lut: Uint8Array): Buffer {
  let max = 0;
  for (const v of data) if (v > max) max = v;
  const n = max + 1;
  const plte = new Uint8Array(n * 3), trns = new Uint8Array(n);
  for (let i = 0; i < n; i++) { plte[i * 3] = lut[i * 4]; plte[i * 3 + 1] = lut[i * 4 + 1]; plte[i * 3 + 2] = lut[i * 4 + 2]; trns[i] = i === 0 ? 0 : 255; }
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w + 1)] = 0; Buffer.from(data.buffer, data.byteOffset + y * w, w).copy(raw, y * (w + 1) + 1); }
  return Buffer.concat([SIG, ihdr(w, h, 8, 3), chunk("PLTE", plte), chunk("tRNS", trns), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array(0))]);
}
