// Animated GIF from indexed frames (index 0 = transparent), no dependencies.

function lzw(data: Uint8Array): number[] {
  const out: number[] = [], CLEAR = 256, END = 257;
  let bits = 0, n = 0, size = 9, next = 258, dict = new Map<number, number>();
  const put = (c: number) => { bits |= c << n; n += size; while (n >= 8) { out.push(bits & 255); bits >>>= 8; n -= 8; } };
  put(CLEAR);
  let cur = data[0];
  for (let i = 1; i < data.length; i++) {
    const k = (cur << 8) | data[i], hit = dict.get(k);
    if (hit !== undefined) { cur = hit; continue; }
    put(cur);
    if (next < 4096) { dict.set(k, next++); if (next - 1 === 1 << size && size < 12) size++; }
    else { put(CLEAR); dict = new Map(); next = 258; size = 9; }
    cur = data[i];
  }
  put(cur); put(END); if (n) out.push(bits & 255);
  return out;
}

/** lut = 256 RGBA entries; delay in 1/100 s; loop false = play once. */
export function encodeGIF(w: number, h: number, frames: Uint8Array[], lut: Uint8Array, delay: number, loop = true): Buffer {
  const parts: Buffer[] = [], u16 = (v: number) => [v & 255, v >> 8];
  const pal = Buffer.alloc(768); for (let i = 0; i < 256; i++) for (let c = 0; c < 3; c++) pal[i * 3 + c] = lut[i * 4 + c];
  parts.push(Buffer.from("GIF89a", "ascii"), Buffer.from([...u16(w), ...u16(h), 0xf7, 0, 0]), pal);
  if (loop) parts.push(Buffer.from([0x21, 0xff, 11, ...Buffer.from("NETSCAPE2.0"), 3, 1, 0, 0, 0]));
  for (const f of frames) {
    parts.push(Buffer.from([0x21, 0xf9, 4, (2 << 2) | 1, ...u16(delay), 0, 0, 0x2c, 0, 0, 0, 0, ...u16(w), ...u16(h), 0, 8]));
    const z = lzw(f);
    for (let i = 0; i < z.length; i += 255) { const b = z.slice(i, i + 255); parts.push(Buffer.from([b.length, ...b])); }
    parts.push(Buffer.from([0]));
  }
  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}
