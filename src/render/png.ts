// Minimal PNG encoder (no dependencies): RGBA truecolor and indexed-color with transparency.
// Indexed output is used for art exports (smallest files, exact palette); RGBA for views.

import { deflateSync, inflateSync } from "node:zlib";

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

export interface DecodedImage { w: number; h: number; rgba: Uint8Array }

/**
 * PNG decoder (no dependencies): every color type (gray, RGB, palette, gray+alpha, RGBA), bit
 * depths 1–16, tRNS transparency and Adam7 interlacing. Output is 8-bit RGBA. Gamma/ICC chunks
 * are ignored: pixel art is authored and compared in raw sRGB values.
 */
export function decodePNG(buf: Uint8Array): DecodedImage {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.length);
  if (b.length < 8 || !b.subarray(0, 8).equals(SIG)) throw new Error("not a PNG file");
  let p = 8, w = 0, h = 0, depth = 0, ct = 0, interlace = 0;
  let plte: Uint8Array | null = null, trns: Uint8Array | null = null;
  const idat: Buffer[] = [];
  while (p + 8 <= b.length) {
    const len = b.readUInt32BE(p), type = b.toString("ascii", p + 4, p + 8), data = b.subarray(p + 8, p + 8 + len);
    p += 12 + len;
    if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; ct = data[9]; interlace = data[12]; }
    else if (type === "PLTE") plte = data;
    else if (type === "tRNS") trns = data;
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
  }
  if (!w || !h) throw new Error("PNG has no IHDR");
  if (w * h > 4096 * 4096) throw new Error(`PNG is ${w}x${h}; the limit is 4096x4096`);
  const raw = inflateSync(Buffer.concat(idat));
  const chans = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[ct];
  if (!chans) throw new Error(`unsupported PNG color type ${ct}`);
  const bpp = Math.max(1, (chans * depth) >> 3); // bytes per pixel for filtering
  const out = new Uint8Array(w * h * 4);
  const maxv = (1 << depth) - 1;
  const sample = (row: Uint8Array, idx: number): number => { // idx-th sample in a scanline
    if (depth === 8) return row[idx];
    if (depth === 16) return (row[idx * 2] << 8) | row[idx * 2 + 1];
    const bit = idx * depth, byte = row[bit >> 3];
    return (byte >> (8 - depth - (bit & 7))) & maxv;
  };
  const to8 = (v: number) => (depth === 16 ? v >> 8 : depth === 8 ? v : Math.round((v * 255) / maxv));
  const tGray = trns && ct === 0 ? (trns[0] << 8) | trns[1] : -1;
  const tRGB = trns && ct === 2 ? [(trns[0] << 8) | trns[1], (trns[2] << 8) | trns[3], (trns[4] << 8) | trns[5]] : null;
  let off = 0;
  const pass = (x0: number, y0: number, dx: number, dy: number) => {
    const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy);
    if (pw <= 0 || ph <= 0) return;
    const stride = Math.ceil((pw * chans * depth) / 8);
    let prev = new Uint8Array(stride), cur = new Uint8Array(stride);
    for (let y = 0; y < ph; y++) {
      const f = raw[off++];
      for (let i = 0; i < stride; i++) {
        const x = raw[off + i], a = i >= bpp ? cur[i - bpp] : 0, up = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
        let v: number;
        switch (f) {
          case 0: v = x; break;
          case 1: v = x + a; break;
          case 2: v = x + up; break;
          case 3: v = x + ((a + up) >> 1); break;
          case 4: { const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c); break; }
          default: throw new Error(`bad PNG filter ${f}`);
        }
        cur[i] = v & 255;
      }
      off += stride;
      for (let x = 0; x < pw; x++) {
        const o = (((y0 + y * dy) * w) + x0 + x * dx) * 4;
        let r: number, g: number, bl: number, al = 255;
        if (ct === 3) {
          const k = sample(cur, x);
          r = plte ? plte[k * 3] : 0; g = plte ? plte[k * 3 + 1] : 0; bl = plte ? plte[k * 3 + 2] : 0;
          al = trns && k < trns.length ? trns[k] : 255;
        } else if (ct === 0 || ct === 4) {
          const v = sample(cur, x * chans);
          r = g = bl = to8(v);
          if (ct === 4) al = to8(sample(cur, x * chans + 1)); else if (v === tGray) al = 0;
        } else {
          const R = sample(cur, x * chans), G = sample(cur, x * chans + 1), B = sample(cur, x * chans + 2);
          r = to8(R); g = to8(G); bl = to8(B);
          if (ct === 6) al = to8(sample(cur, x * chans + 3)); else if (tRGB && R === tRGB[0] && G === tRGB[1] && B === tRGB[2]) al = 0;
        }
        out[o] = r; out[o + 1] = g; out[o + 2] = bl; out[o + 3] = al;
      }
      [prev, cur] = [cur, prev];
    }
  };
  if (interlace) for (const [x0, y0, dx, dy] of [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]) pass(x0, y0, dx, dy);
  else pass(0, 0, 1, 1);
  return { w, h, rgba: out };
}
