// 3x5 bitmap font for coordinate labels and palette keys drawn onto views.
// Models read rendered TEXT far more reliably than they localize filled squares, so views
// label rows, columns and (in palette_map) the cells themselves.

const G: Record<string, string> = {
  "0": "111101101101111", "1": "010110010010111", "2": "111001111100111", "3": "111001111001111",
  "4": "101101111001001", "5": "111100111001111", "6": "111100111101111", "7": "111001010010010",
  "8": "111101111101111", "9": "111101111001111",
  a: "010101111101101", b: "110101110101110", c: "011100100100011", d: "110101101101110",
  e: "111100110100111", f: "111100110100100", g: "011100101101011", h: "101101111101101",
  i: "111010010010111", j: "001001001101010", k: "101101110101101", l: "100100100100111",
  m: "101111111101101", n: "110101101101101", o: "010101101101010", p: "110101110100100",
  q: "010101101011001", r: "110101110101101", s: "011100010001110", t: "111010010010010",
  u: "101101101101111", v: "101101101101010", w: "101101111111101", x: "101101010101101",
  y: "101101010010010", z: "111001010100111",
  ".": "000000000000010", "-": "000000111000000", "_": "000000000000111", ":": "000010000010000",
  "(": "010100100100010", ")": "010001001001010", ",": "000000000010100", "=": "000111000111000",
  "+": "000010111010000", "#": "101111101111101", "?": "111001011000010", " ": "000000000000000",
  "/": "001001010100100", ">": "100010001010100", "<": "001010100010001", "%": "101001010100101",
};

export const GLYPH_W = 3, GLYPH_H = 5;

export function textWidth(s: string, scale: number): number {
  return s.length ? (s.length * (GLYPH_W + 1) - 1) * scale : 0;
}

/** Draw text into an RGBA buffer. */
export function drawText(buf: Uint8Array, bw: number, bh: number, x: number, y: number, s: string, scale: number, rgb: [number, number, number]) {
  let cx = x;
  for (const ch of s.toLowerCase()) {
    const g = G[ch] ?? G["?"];
    for (let gy = 0; gy < GLYPH_H; gy++) for (let gx = 0; gx < GLYPH_W; gx++) {
      if (g[gy * GLYPH_W + gx] !== "1") continue;
      for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
        const px = cx + gx * scale + sx, py = y + gy * scale + sy;
        if (px < 0 || py < 0 || px >= bw || py >= bh) continue;
        const i = (py * bw + px) * 4;
        buf[i] = rgb[0]; buf[i + 1] = rgb[1]; buf[i + 2] = rgb[2]; buf[i + 3] = 255;
      }
    }
    cx += (GLYPH_W + 1) * scale;
  }
}
