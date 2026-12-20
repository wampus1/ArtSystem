// Pixel-perfect strokes: thin lines the way a pixel artist draws them.
//
//  * A clean line has step runs that are constant (2-2-2) or change gradually (3-3-2-2-1); a run
//    that is much shorter or longer than both neighbors (3-1-3, 1-4-1) reads as a bump ("jaggy").
//    `cleanRuns` evens such bumps out while keeping every endpoint where it was.
//  * Thin sweeps (width <= 3: spars, bones, whiskers, twigs, beak lines) are drawn as a clean
//    centerline thickened ACROSS its dominant direction (a 2 px diagonal is two pixels side by side
//    in every row), and width changes happen only where a run ends, so tapers step cleanly instead
//    of shedding random pixels as a disc-stamped sweep does.

import { Pt, linePoints, pixelPerfect } from "./raster.js";

/** Widths above this are drawn as areas (stamped discs), at or below it as clean strokes. */
export const THIN_STROKE = 3;

/** Even out bumps in the step runs of an 8-connected, pixel-perfect path. Endpoints are kept. */
export function cleanRuns(path: Pt[]): Pt[] {
  if (path.length < 6) return path;
  const out: Pt[] = [path[0]];
  let i = 0;
  while (i < path.length - 1) {
    // an octant segment: steps are all one axial step A or one diagonal step D
    let A: Pt | null = null, D: Pt | null = null;
    let j = i;
    while (j < path.length - 1) {
      const s: Pt = [path[j + 1][0] - path[j][0], path[j + 1][1] - path[j][1]];
      const diag = s[0] !== 0 && s[1] !== 0;
      if (diag) { if (D && (D[0] !== s[0] || D[1] !== s[1])) break; if (A && (A[0] && A[0] !== s[0] || A[1] && A[1] !== s[1])) break; D = s; }
      else { if (A && (A[0] !== s[0] || A[1] !== s[1])) break; if (D && (s[0] && s[0] !== D[0] || s[1] && s[1] !== D[1])) break; A = s; }
      j++;
    }
    if (j === i) j = i + 1; // a lone step that starts nothing (should not happen in a valid path)
    const seg = path.slice(i, j + 1);
    const fixed = A && D ? evenSegment(seg, A, D) : seg;
    for (let k = 1; k < fixed.length; k++) out.push(fixed[k]);
    i = j;
  }
  return out;
}

function evenSegment(seg: Pt[], A: Pt, D: Pt): Pt[] {
  // runs: pixels between diagonal steps
  const runs: number[] = [1];
  for (let k = 1; k < seg.length; k++) {
    const dx = seg[k][0] - seg[k - 1][0], dy = seg[k][1] - seg[k - 1][1];
    if (dx !== 0 && dy !== 0) runs.push(1); else runs[runs.length - 1]++;
  }
  if (runs.length < 3) return seg;
  let changed = false;
  for (let pass = 0; pass < 3; pass++) {
    let any = false;
    for (let k = 1; k < runs.length - 1; k++) {
      const a = runs[k - 1], b = runs[k], c = runs[k + 1];
      if (b + 2 <= Math.min(a, c) || b >= Math.max(a, c) + 2) {
        // the end runs of a segment are cut by its endpoints: never lengthen them, so the triple
        // is rebalanced only among interior runs when an end run is involved
        const lo = k - 1 === 0 ? k : k - 1, hi = k + 1 === runs.length - 1 ? k : k + 1;
        if (hi - lo < 1) continue;
        const idx: number[] = [];
        for (let q = lo; q <= hi; q++) idx.push(q);
        const total = idx.reduce((s, q) => s + runs[q], 0);
        const base = Math.floor(total / idx.length), extra = total - base * idx.length;
        const vals = idx.map((_, q) => base + (q < extra ? 1 : 0));
        // follow the trend of the outer neighbors: longer runs toward the longer side
        const left = runs[Math.max(0, lo - 1)], right = runs[Math.min(runs.length - 1, hi + 1)];
        if (right > left) vals.reverse();
        let diff = false;
        idx.forEach((q, n) => { if (runs[q] !== vals[n]) diff = true; runs[q] = vals[n]; });
        if (diff) { any = true; changed = true; }
      }
    }
    if (!any) break;
  }
  if (!changed) return seg;
  const out: Pt[] = [seg[0]];
  let [x, y] = seg[0];
  runs.forEach((r, k) => {
    if (k > 0) { x += D[0]; y += D[1]; out.push([x, y]); }
    for (let q = 1; q < r; q++) { x += A[0]; y += A[1]; out.push([x, y]); }
  });
  return out;
}

/** Rasterize sampled spine points (with a width per sample) as a clean thin stroke into a mask. */
export function strokeMask(samples: { x: number; y: number; w: number }[], w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  if (!samples.length) return m;
  // 1. centerline: rounded samples joined by Bresenham, L-corners removed, runs evened
  const raw: Pt[] = [];
  const widthAt: number[] = [];
  for (const s of samples) {
    const p: Pt = [Math.floor(s.x), Math.floor(s.y)];
    const last = raw[raw.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1]) continue;
    if (last) { const seg = linePoints(last[0], last[1], p[0], p[1]); for (let k = 1; k < seg.length; k++) { raw.push(seg[k]); widthAt.push(s.w); } }
    else { raw.push(p); widthAt.push(s.w); }
  }
  const pp = pixelPerfect(raw);
  const path = cleanRuns(pp);
  // widths follow arc length (the cleaned path has a similar length to the raw one)
  const W = path.map((_, k) => widthAt[Math.min(widthAt.length - 1, Math.round((k / Math.max(1, path.length - 1)) * (widthAt.length - 1)))]);
  // 2. runs: a width change waits until the current run ends, so tapers step at run boundaries
  const qw = (v: number) => (v <= 1.5 ? 1 : v <= 2.5 ? 2 : 3);
  let cur = qw(W[0]);
  const put = (x: number, y: number) => { if (x >= 0 && y >= 0 && x < w && y < h) m[y * w + x] = 1; };
  for (let k = 0; k < path.length; k++) {
    const [x, y] = path[k];
    if (k > 0) {
      const dx = x - path[k - 1][0], dy = y - path[k - 1][1];
      if (dx !== 0 && dy !== 0) cur = qw(W[k]); // a diagonal step ends a run
      else if (k + 1 < path.length && qw(W[k]) !== cur) {
        // a straight run (vertical/horizontal stretch): change where the direction itself changes
        const nx = path[k + 1][0] - x, ny = path[k + 1][1] - y;
        if (nx !== dx || ny !== dy) cur = qw(W[k]);
      }
    }
    // thicken across the local dominant direction
    const a = path[Math.max(0, k - 2)], b = path[Math.min(path.length - 1, k + 2)];
    const horiz = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
    put(x, y);
    if (cur >= 2) horiz ? put(x, y + 1) : put(x + 1, y);
    if (cur >= 3) horiz ? put(x, y - 1) : put(x - 1, y);
  }
  return m;
}
