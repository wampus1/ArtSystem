// Pixel-art raster kernels. All operate on flat typed arrays (row-major, index = y*w + x)
// with no allocation in inner loops. They are deliberately pure functions with plain
// numeric signatures so they can be moved to Rust/WASM without API changes.

export interface Raster {
  x: number; // canvas-space origin
  y: number;
  w: number;
  h: number;
  data: Uint8Array; // palette indices, 0 = transparent
}

export type Pt = [number, number];

export function emptyRaster(x: number, y: number, w: number, h: number): Raster {
  return { x, y, w: Math.max(0, w), h: Math.max(0, h), data: new Uint8Array(Math.max(0, w) * Math.max(0, h)) };
}

/**
 * Filled ellipse inscribed in a w×h box, symmetric by construction:
 * the left edge of each row is computed once and mirrored, rows are mirrored top/bottom.
 * Spans are sampled at pixel centers, giving the conventional pixel-art circle shapes
 * (e.g. an 8×8 circle has row widths 4,6,8,8,8,8,6,4).
 */
export function ellipseMask(w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  if (w <= 0 || h <= 0) return m;
  const rx = w / 2, ry = h / 2;
  const half = Math.ceil(h / 2);
  const lefts: number[] = [];
  for (let y = 0; y < half; y++) {
    const dy = (y + 0.5 - ry) / ry;
    const t = 1 - dy * dy;
    const hw = t > 0 ? rx * Math.sqrt(t) : 0;
    let left = Math.round(rx - hw);
    if (left > Math.floor((w - 1) / 2)) left = Math.floor((w - 1) / 2); // never leave a row empty
    lefts.push(left);
  }
  evenArc(lefts);
  for (let y = 0; y < half; y++) {
    const left = lefts[y], right = w - 1 - left;
    const y2 = h - 1 - y;
    m.fill(1, y * w + left, y * w + right + 1);
    m.fill(1, y2 * w + left, y2 * w + right + 1);
  }
  return m;
}

/**
 * Make an arc's left edge (one value per row, top to middle) read as one clean curve: horizontal
 * steps must not grow again on the way down (1 then 2 is a bump), and vertical runs (rows with
 * no step) must not shrink again. Sampling at pixel centers gets this right for most sizes; the
 * few it misses are fixed by swapping neighboring steps, which keeps the top and middle rows.
 */
export function evenArc(lefts: number[]) {
  const n = lefts.length;
  if (n < 3) return;
  const d = lefts.slice(1).map((v, i) => lefts[i] - v);
  for (let pass = 0; pass < n; pass++) {
    let swapped = false;
    for (let i = 1; i < d.length; i++) {
      // a bigger horizontal step below a smaller nonzero one
      if (d[i] > d[i - 1] && d[i - 1] > 0) { [d[i], d[i - 1]] = [d[i - 1], d[i]]; swapped = true; }
    }
    // vertical runs: zero-steps between nonzero steps, lengths must not shrink going down
    const runs: [number, number][] = []; // [start, length]
    let z = -1;
    for (let i = 0; i <= d.length; i++) {
      if (i < d.length && d[i] === 0) { if (z < 0) z = i; }
      else if (z >= 0) { if (i < d.length) runs.push([z, i - z]); z = -1; }
    }
    for (let k = 1; k < runs.length; k++) {
      const [s0, l0] = runs[k - 1], [s1, l1] = runs[k];
      if (l1 < l0) {
        // move one zero from the earlier run to the later one: swap the step that ends run k-1
        const e = s0 + l0; // the nonzero step after run k-1
        if (e < s1) { [d[s0], d[e]] = [d[e], d[s0]]; swapped = true; break; }
      }
    }
    if (!swapped) break;
  }
  for (let i = 0; i < d.length; i++) lefts[i + 1] = lefts[i] - d[i];
}

import { cleanRuns } from "./strokes.js";

/** Bresenham line points (8-connected, no L-corners by construction). */
export function linePoints(x0: number, y0: number, x1: number, y1: number, out: Pt[] = []): Pt[] {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    const last = out[out.length - 1];
    if (!last || last[0] !== x0 || last[1] !== y0) out.push([x0, y0]);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
  return out;
}

/**
 * "Pixel-perfect" filter: removes the corner pixel of every L-shaped triple
 * (prev and next are 4-adjacent to the point in perpendicular directions and
 * diagonal to each other). This is what separates clean 1-px lines from "doubles".
 */
export function pixelPerfect(pts: Pt[]): Pt[] {
  if (pts.length < 3) return pts.slice();
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = out[out.length - 1], c = pts[i], n = pts[i + 1];
    const l = (p[0] === c[0] || p[1] === c[1]) && (n[0] === c[0] || n[1] === c[1]) && p[0] !== n[0] && p[1] !== n[1];
    if (!l) out.push(c);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function polylinePoints(pts: Pt[], closed = false): Pt[] {
  const raw: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) linePoints(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], raw);
  if (closed && pts.length > 2) linePoints(pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1], raw);
  return pixelPerfect(raw);
}

/** Centripetal-ish Catmull-Rom sampled densely, then rasterized as a pixel-perfect polyline. */
export function curvePoints(pts: Pt[], tension = 0.5): Pt[] {
  if (pts.length < 3) return polylinePoints(pts);
  const dense: Pt[] = [];
  const P = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  const s = 1 - Math.max(0, Math.min(1, tension)); // tension 1 = straight segments
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(2, Math.ceil(len * 2));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const m1x = ((p2[0] - p0[0]) / 2) * s, m1y = ((p2[1] - p0[1]) / 2) * s;
      const m2x = ((p3[0] - p1[0]) / 2) * s, m2y = ((p3[1] - p1[1]) / 2) * s;
      const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
      dense.push([h00 * p1[0] + h10 * m1x + h01 * p2[0] + h11 * m2x, h00 * p1[1] + h10 * m1y + h01 * p2[1] + h11 * m2y]);
    }
  }
  dense.push(pts[pts.length - 1]);
  const raw: Pt[] = [];
  for (const [x, y] of dense) {
    const rx = Math.round(x), ry = Math.round(y);
    const last = raw[raw.length - 1];
    if (last && last[0] === rx && last[1] === ry) continue;
    if (last && (Math.abs(last[0] - rx) > 1 || Math.abs(last[1] - ry) > 1)) linePoints(last[0], last[1], rx, ry, raw);
    else raw.push([rx, ry]);
  }
  return cleanRuns(pixelPerfect(raw));
}

/** Even-odd scanline fill sampled at pixel centers. Points are in mask-local coords. */
export function polygonMask(pts: Pt[], w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  const xs: number[] = [];
  for (let y = 0; y < h; y++) {
    const cy = y + 0.5;
    xs.length = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [x1, y1] = pts[j], [x2, y2] = pts[i];
      if ((y1 <= cy && y2 > cy) || (y2 <= cy && y1 > cy)) xs.push(x1 + ((cy - y1) / (y2 - y1)) * (x2 - x1));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.ceil(xs[k] - 0.5)), b = Math.min(w - 1, Math.floor(xs[k + 1] - 0.5));
      if (b >= a) m.fill(1, y * w + a, y * w + b + 1);
    }
  }
  // the edges themselves, so thin polygons don't vanish
  for (const [x, y] of polylinePoints(pts.map(([x, y]) => [Math.round(x), Math.round(y)] as Pt), true)) if (x >= 0 && y >= 0 && x < w && y < h) m[y * w + x] = 1;
  return m;
}

/** Pixels of `mask` that have at least one 4-neighbor outside the mask (thin, 8-connected contour). */
export function innerBoundary(mask: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - w] || !mask[i + w]) out[i] = 1;
    }
  }
  return out;
}

/** Pixels outside `mask` adjacent to it (4- or 8-adjacency). Caller must leave a 1px margin. */
export function outerRing(mask: Uint8Array, w: number, h: number, diagonal: boolean): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mask[i]) continue;
      const l = x > 0 && mask[i - 1], r = x < w - 1 && mask[i + 1], u = y > 0 && mask[i - w], d = y < h - 1 && mask[i + w];
      let hit = l || r || u || d;
      if (!hit && diagonal) hit = (x > 0 && y > 0 && mask[i - w - 1]) || (x < w - 1 && y > 0 && mask[i - w + 1]) || (x > 0 && y < h - 1 && mask[i + w - 1]) || (x < w - 1 && y < h - 1 && mask[i + w + 1]);
      if (hit) out[i] = 1;
    }
  }
  return out;
}

/** 4-connected flood fill of the region sharing data[start]'s value. Returns filled indices. */
export function floodRegion(data: Uint8Array, w: number, h: number, sx: number, sy: number): Int32Array {
  const target = data[sy * w + sx];
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  const out: number[] = [];
  let sp = 0;
  stack[sp++] = sy * w + sx; seen[sy * w + sx] = 1;
  while (sp) {
    const i = stack[--sp];
    out.push(i);
    const x = i % w, y = (i - x) / w;
    if (x > 0 && !seen[i - 1] && data[i - 1] === target) { seen[i - 1] = 1; stack[sp++] = i - 1; }
    if (x < w - 1 && !seen[i + 1] && data[i + 1] === target) { seen[i + 1] = 1; stack[sp++] = i + 1; }
    if (y > 0 && !seen[i - w] && data[i - w] === target) { seen[i - w] = 1; stack[sp++] = i - w; }
    if (y < h - 1 && !seen[i + w] && data[i + w] === target) { seen[i + w] = 1; stack[sp++] = i + w; }
  }
  return Int32Array.from(out);
}

/** Two-pass chamfer (3-4) distance to the nearest pixel outside the mask, in pixel units. */
/**
 * Exact Euclidean distance (pixel centers) from each inside pixel to the nearest outside pixel,
 * with everything beyond the raster counting as outside; edge pixels get 1. Felzenszwalb &
 * Huttenlocher's separable lower-envelope algorithm: O(w*h). Chamfer approximations leave
 * straight diagonal creases that show up as polygonal shading bands on large forms.
 */
export function distanceInside(mask: Uint8Array, w: number, h: number): Float32Array {
  const W = w + 2, H = h + 2, INF = 1e20;
  const f = new Float64Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f[(y + 1) * W + x + 1] = mask[y * w + x] ? INF : 0;
  const n = Math.max(W, H);
  const z = new Float64Array(n + 1), v = new Int32Array(n), g = new Float64Array(n), out = new Float64Array(n);
  const pass1d = (len: number) => { // squared distance transform of g[0..len) into out
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    const meet = (q: number, p: number) => ((g[q] + q * q) - (g[p] + p * p)) / (2 * q - 2 * p);
    for (let q = 1; q < len; q++) {
      let sq = meet(q, v[k]);
      while (sq <= z[k]) { k--; sq = meet(q, v[k]); } // z[0] = -INF stops this at k = 0
      k++; v[k] = q; z[k] = sq; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; const p = v[k]; out[q] = (q - p) * (q - p) + g[p]; }
  };
  for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) g[y] = f[y * W + x]; pass1d(H); for (let y = 0; y < H; y++) f[y * W + x] = out[y]; }
  for (let y = 0; y < H; y++) { const r = y * W; for (let x = 0; x < W; x++) g[x] = f[r + x]; pass1d(W); for (let x = 0; x < W; x++) f[r + x] = out[x]; }
  const d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (mask[i]) d[i] = Math.sqrt(f[(y + 1) * W + x + 1]); }
  return d;
}

/** Chamfer 3-4 approximation of distanceInside (kept for comparison/tests). */
export function distanceInsideChamfer(mask: Uint8Array, w: number, h: number): Float32Array {
  // chamfer 3-4 on a 1px zero-padded buffer (no bounds checks in the hot loops)
  const INF = 1 << 29, W = w + 2;
  const p = new Int32Array(W * (h + 2));
  for (let y = 0; y < h; y++) { const r = (y + 1) * W + 1, m = y * w; for (let x = 0; x < w; x++) if (mask[m + x]) p[r + x] = INF; }
  for (let y = 1; y <= h; y++) for (let x = 1, i = y * W + 1; x <= w; x++, i++) {
    let v = p[i];
    if (!v) continue;
    let t = p[i - 1] + 3; if (t < v) v = t;
    t = p[i - W] + 3; if (t < v) v = t;
    t = p[i - W - 1] + 4; if (t < v) v = t;
    t = p[i - W + 1] + 4; if (t < v) v = t;
    p[i] = v;
  }
  for (let y = h; y >= 1; y--) for (let x = w, i = y * W + w; x >= 1; x--, i--) {
    let v = p[i];
    if (!v) continue;
    let t = p[i + 1] + 3; if (t < v) v = t;
    t = p[i + W] + 3; if (t < v) v = t;
    t = p[i + W + 1] + 4; if (t < v) v = t;
    t = p[i + W - 1] + 4; if (t < v) v = t;
    p[i] = v;
  }
  const d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { const r = (y + 1) * W + 1, m = y * w; for (let x = 0; x < w; x++) d[m + x] = p[r + x] / 3; }
  return d;
}

/** Composite `src` over `dst` (both canvas-positioned rasters). Optionally record owners. */
export function compositeOver(dst: Raster, src: Raster, owner?: Uint16Array, ownerId = 0) {
  const x0 = Math.max(dst.x, src.x), y0 = Math.max(dst.y, src.y);
  const x1 = Math.min(dst.x + dst.w, src.x + src.w), y1 = Math.min(dst.y + dst.h, src.y + src.h);
  for (let y = y0; y < y1; y++) {
    let si = (y - src.y) * src.w + (x0 - src.x);
    let di = (y - dst.y) * dst.w + (x0 - dst.x);
    for (let x = x0; x < x1; x++, si++, di++) {
      const v = src.data[si];
      if (v) { dst.data[di] = v; if (owner) owner[di] = ownerId; }
    }
  }
}

export function flipRaster(r: Raster, horizontal: boolean): Raster {
  const out = emptyRaster(r.x, r.y, r.w, r.h);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    const sx = horizontal ? r.w - 1 - x : x, sy = horizontal ? y : r.h - 1 - y;
    out.data[y * r.w + x] = r.data[sy * r.w + sx];
  }
  return out;
}

/** Organic silhouette: a body ellipse plus seeded lumps around its upper rim (bushes, canopies,
 *  clouds, boulders). flat=true cuts the bottom flat (clouds, mounds sitting on the ground). */
export function blobMask(w: number, h: number, seed: number, lumps: number, flat: boolean): Uint8Array {
  const m = new Uint8Array(w * h);
  if (w <= 0 || h <= 0) return m;
  let a = seed >>> 0;
  const R = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const circles: [number, number, number, number][] = []; // cx, cy, rx, ry
  const bx = w / 2, by = h * (flat ? 0.68 : 0.6), brx = w * 0.42, bry = h * (flat ? 0.32 : 0.36);
  circles.push([bx, by, brx, bry]);
  const n = Math.max(2, lumps);
  for (let k = 0; k < n; k++) {
    const t = n === 1 ? 0.5 : k / (n - 1);
    const ang = Math.PI * (1.05 + 0.9 * t) + (R() - 0.5) * 0.35; // across the upper rim, left to right
    let r = Math.min(w, h) * (0.2 + 0.18 * R()) * (1 + 0.5 * Math.sin(Math.PI * t)); // bigger in the middle
    const cx = bx + Math.cos(ang) * brx * 0.8;
    let cy = by + Math.sin(ang) * bry * 0.9;
    // keep every lump inside the box, so the silhouette is never cut flat by the frame
    r = Math.min(r, cx - 0.5, w - 0.5 - cx);
    if (cy - r * 0.9 < 0.5) cy = 0.5 + r * 0.9;
    if (r > 1) circles.push([cx, cy, r, r * 0.9]);
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x + 0.5, py = y + 0.5;
    if (flat && py > h * 0.9) continue;
    for (const [cx, cy, rx, ry] of circles) if (((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1) { m[y * w + x] = 1; break; }
  }
  return m;
}
