// Pixels of two sizes in one picture ("mixels"). Two ways to get there: art enlarged 2x or more next
// to art that is not, and shading set in small rectangles inside a drawing whose lines are 1 px wide.

import type { Raster } from "../core/raster.js";

/** The size of the grid all color changes fall on: 1 for normal art, 2 or more for enlarged art. */
export function gridOf(r: Raster): number {
  const { w, h, data: d } = r, xs = new Uint32Array(12), ys = new Uint32Array(12); let nx = 0, ny = 0;
  for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) if (d[y * w + x] !== d[y * w + x - 1]) { xs[x % 12]++; nx++; }
  for (let y = 1; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x] !== d[(y - 1) * w + x]) { ys[y % 12]++; ny++; }
  if (nx < 24 || ny < 24) return 1; // too plain to tell
  const on = (t: Uint32Array, n: number, k: number) => { for (let p = 0; p < k; p++) { let s = 0; for (let q = p; q < 12; q += k) s += t[q]; if (s === n) return true; } return false; };
  for (const k of [4, 3, 2]) if (on(xs, nx, k) && on(ys, ny, k)) return k;
  return 1;
}

/** Areas of one tone that fill a rectangle of 2x2 up to 4x4 and lie against another tone of the same
 *  material: number, and share of the pixels that are not outline. `ramp` gives 0 for colors without one. */
export function toneBlocks(r: Raster, ramp: (c: number) => number): { n: number; share: number; at: [number, number] } {
  const { w, h, data: d } = r, seen = new Uint8Array(w * h); let n = 0, cells = 0, inner = 0, at: [number, number] = [0, 0];
  const edge = (i: number) => { const x = i % w; return x === 0 || x === w - 1 || i < w || i >= w * (h - 1) || !d[i - 1] || !d[i + 1] || !d[i - w] || !d[i + w]; };
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || !d[s] || edge(s)) continue; const set = [s]; seen[s] = 1; let x0 = w, x1 = 0, y0 = h, y1 = 0, kin = 0;
    for (let k = 0; k < set.length; k++) { const i = set[k], x = i % w, y = (i - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const j of [i - 1, i + 1, i - w, i + w]) { if (d[j] !== d[i]) { if (ramp(d[j]) && ramp(d[j]) === ramp(d[i])) kin++; } else if (!seen[j] && !edge(j)) { seen[j] = 1; set.push(j); } } }
    inner += set.length; const W = x1 - x0 + 1, H = y1 - y0 + 1;
    if (W >= 2 && H >= 2 && W <= 4 && H <= 4 && set.length === W * H && kin >= 2) { if (!n) at = [r.x + x0, r.y + y0]; n++; cells += set.length; }
  }
  return { n, share: inner ? cells / inner : 0, at };
}
