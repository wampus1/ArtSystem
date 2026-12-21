// Area shapes and silhouette operations. LLMs are weakest at writing organic outlines as
// coordinates, so these primitives take descriptions an LLM is good at and leave the precision
// to the engine:
//   lathe   symmetric profile objects (towers, bottles, vases, bells): a list of half-widths
//   sweep   a spine with widths (trunks, branches, tails, tentacles, rivers, paths)
//   sketch  a small ASCII mask, upscaled into a smooth silhouette
//   edge    carve an edge character into any area shape: crag, scallop, rough, smooth
// Every mask then goes through a contour cleanup: spurs and pinholes removed, edge step lengths
// evened out (the 1-4-1 bumps lint calls jaggies), so silhouettes are clean by construction.

import { THIN_STROKE, strokeMask } from "./strokes.js";
import { featureSize } from "./features.js";
import { ArtNode } from "./document.js";
import { ellipseMask, polygonMask, blobMask, distanceInside, Pt } from "./raster.js";
import { splitList } from "./layout.js";
import { ArtError } from "./errors.js";

export const AREA_KINDS = new Set(["rect", "ellipse", "blob", "blobs", "polygon", "lathe", "sweep", "sketch"]);
export const EDGE_STYLES = ["crag", "scallop", "rough", "smooth"] as const;

function hash2(x: number, y: number, s: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function pairs(src: string, what: string): [number, number][] {
  return splitList(src).map((s) => {
    const m = /^\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)$/.exec(s.trim());
    if (!m) throw new ArtError(`${what}: expected (a,b) pairs, got "${s}"`);
    return [Number(m[1]), Number(m[2])];
  });
}

/** Parse the profile of a lathe: [(y, halfwidth), ...] sorted by y. */
export function latheProfile(n: ArtNode): [number, number][] {
  if (!n.props.profile) throw new ArtError(`lathe ${n.name} needs profile=[(y,halfwidth), ...]`, { hint: "e.g. profile=[(0,4),(30,6),(36,8)]: 4px half-width at the top widening to 8 at the bottom" });
  const p = pairs(n.props.profile, "profile").sort((a, b) => a[0] - b[0]);
  if (p.length < 2) throw new ArtError("profile needs at least 2 points");
  if (p[0][0] !== 0) throw new ArtError("profile must start at y=0 (y is measured from the top of the shape)");
  for (const [, hw] of p) if (hw < 0.5) throw new ArtError("profile half-widths must be ≥ 0.5");
  return p;
}

export function sketchRows(n: ArtNode): string[] {
  if (!n.props.rows) throw new ArtError(`sketch ${n.name} needs rows=["..##..", ".####.", ...]`);
  const rows = splitList(n.props.rows).map((r) => r.trim().replace(/^["']|["']$/g, ""));
  const w = Math.max(...rows.map((r) => r.length));
  if (!rows.length || !w) throw new ArtError("sketch rows are empty");
  if (rows.some((r) => r.length !== w)) throw new ArtError(`sketch rows must all have the same length (${w})`, { hint: "pad short rows with ." });
  if (rows.some((r) => /[^.#xX@o* _-]/.test(r))) throw new ArtError("sketch rows use # (filled) and . (empty)");
  return rows;
}

/**
 * blobs: circles/ellipses (x,y,r) or (x,y,rx,ry), in the shape's own pixel coordinates, melted
 * together with a smooth union (`blend` px): one organic silhouette with soft necks between the
 * parts. The natural primitive for creature bodies: torso + belly + haunch + head in one form.
 */
export function blobParts(n: ArtNode): { parts: [number, number, number, number][]; x0: number; y0: number; w: number; h: number } {
  if (!n.props.parts) throw new ArtError(`blobs ${n.name} needs parts=[(x,y,r), (x,y,rx,ry), ...]`);
  const src = n.props.parts.trim();
  const parts: [number, number, number, number][] = [];
  for (const m of src.matchAll(/\(([^)]*)\)/g)) {
    const v = m[1].split(",").map((t) => Number(t.trim()));
    if ((v.length !== 3 && v.length !== 4) || v.some((q) => !Number.isFinite(q))) throw new ArtError(`blobs part "(${m[1]})" must be (x,y,r) or (x,y,rx,ry)`);
    const [x, y, rx, ry = rx] = v;
    if (!(rx >= 0.5 && ry >= 0.5 && rx <= 2048 && ry <= 2048)) throw new ArtError("blobs radii must be 0.5..2048");
    parts.push([x, y, rx, ry]);
  }
  if (!parts.length) throw new ArtError(`blobs ${n.name} needs at least one part`);
  const b = Number(n.props.blend ?? 3);
  if (!(b >= 0 && b <= 64)) throw new ArtError("blend must be 0..64 px");
  const pad = Math.ceil(b / 4);
  const x0 = Math.floor(Math.min(...parts.map((p) => p[0] - p[2])) - pad), y0 = Math.floor(Math.min(...parts.map((p) => p[1] - p[3])) - pad);
  const x1 = Math.ceil(Math.max(...parts.map((p) => p[0] + p[2])) + pad), y1 = Math.ceil(Math.max(...parts.map((p) => p[1] + p[3])) + pad);
  return { parts, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function blobsMask(n: ArtNode, w: number, h: number): Uint8Array {
  const { parts, x0, y0, w: bw, h: bh } = blobParts(n);
  const k = Number(n.props.blend ?? 3);
  const sx = bw / w, sy = bh / h; // the shape may be resized with size=
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x0 + (x + 0.5) * sx - 0.5, py = y0 + (y + 0.5) * sy - 0.5;
    let d = Infinity;
    for (const [cx, cy, rx, ry] of parts) {
      const q = (Math.hypot((px - cx) / (rx + 0.5), (py - cy) / (ry + 0.5)) - 1) * Math.min(rx + 0.5, ry + 0.5);
      if (k > 0) { const hh = Math.max(k - Math.abs(d - q), 0) / k; d = Math.min(d, q) - hh * hh * k / 4; }
      else d = Math.min(d, q);
    }
    if (d <= 0) m[y * w + x] = 1;
  }
  return m;
}

/** Size a shape defines by itself (lathe, sketch, blobs), or null when it comes from size=/w=/h=. */
export function intrinsicSize(n: ArtNode): [number, number] | null {
  if (n.kind === "blobs") { const b = blobParts(n); return [b.w, b.h]; }
  if (n.kind === "feature") return featureSize(n);
  if (n.kind === "sprite") { const r = n.props.rows.split("/"); return [r[0].length, r.length]; }
  if (n.kind === "lathe") {
    const p = latheProfile(n);
    const max = Math.max(...p.map((q) => q[1]));
    const odd = n.props.odd === "true";
    return [2 * Math.ceil(max) + (odd ? 1 : 0), p[p.length - 1][0] + 1];
  }
  if (n.kind === "sketch") {
    const rows = sketchRows(n);
    const s = Number(n.props.scale ?? 4);
    if (!(s >= 1 && s <= 64)) throw new ArtError("sketch scale must be 1..64");
    return [rows[0].length * s, rows.length * s];
  }
  return null;
}

/** Widths of a sweep's spine points (one value or one per point). */
export function sweepWidths(n: ArtNode, count: number): number[] {
  const src = n.props.width ?? "3";
  const v = src.trim().startsWith("[") ? splitList(src).map(Number) : [Number(src)];
  if (v.some((x) => !(x >= 0.5 && x <= 256))) throw new ArtError("sweep widths must be 0.5..256");
  if (v.length === 1) return new Array(count).fill(v[0]);
  if (v.length !== count) throw new ArtError(`sweep has ${count} spine points but ${v.length} widths`, { hint: "give one width, or one per point" });
  return v;
}

export function maxSweepWidth(n: ArtNode): number {
  const src = n.props.width ?? "3";
  return Math.max(...(src.trim().startsWith("[") ? splitList(src).map(Number) : [Number(src)]));
}

/** Raw mask of an area shape (before edge modifiers and cleanup). Points are canvas coordinates. */
export function baseMask(n: ArtNode, x: number, y: number, w: number, h: number, pts: Pt[] | undefined, seed: number): Uint8Array {
  switch (n.kind) {
    case "rect": return new Uint8Array(w * h).fill(1);
    case "ellipse": return ellipseMask(w, h);
    case "blob": return blobMask(w, h, Number(n.props.seed ?? seed), Number(n.props.lumps ?? Math.min(5, Math.max(2, Math.round(w / 6)))), n.props.flat === "true");
    case "polygon": return polygonMask(pts!.map(([px, py]) => [px - x + 0.5, py - y + 0.5] as Pt), w, h);
    case "lathe": return latheMask(n, w, h);
    case "sweep": return sweepMask(n, x, y, w, h, pts!);
    case "sketch": return sketchMask(n, w, h);
    case "blobs": return blobsMask(n, w, h);
  }
  return new Uint8Array(w * h);
}

/** Complete silhouette: base mask, carved edge character, contour cleanup. */
export function shapeMask(n: ArtNode, x: number, y: number, w: number, h: number, pts: Pt[] | undefined, seed: number): Uint8Array {
  let m = baseMask(n, x, y, w, h, pts, seed);
  const edge = n.props.edge;
  if (edge) m = edgeModifier(m, w, h, edge as (typeof EDGE_STYLES)[number], Number(n.props.edge_amount ?? 2), Number(n.props.edge_scale ?? 6), Number(n.props.seed ?? seed));
  // thin sweeps are already clean strokes; contour cleanup would eat their 1 px parts
  const thinSweep = n.kind === "sweep" && maxSweepWidth(n) <= THIN_STROKE;
  const clean = n.props.clean ?? (thinSweep || n.kind === "rect" || n.kind === "ellipse" || n.kind === "lathe" ? "false" : n.kind === "polygon" ? "spurs" : "true");
  if (clean !== "false") m = cleanContour(m, w, h, clean === "spurs");
  return m;
}

// --------------------------------------------------------------------------------------- lathe
function latheMask(n: ArtNode, w: number, h: number): Uint8Array {
  const p = latheProfile(n);
  const odd = n.props.odd === "true";
  const smooth = n.props.smooth === "true";
  const m = new Uint8Array(w * h);
  const c = odd ? (w - 1) / 2 : w / 2;
  for (let yy = 0; yy < h; yy++) {
    let k = 0;
    while (k < p.length - 2 && p[k + 1][0] < yy) k++;
    const [y0, a] = p[k], [y1, b] = p[k + 1];
    let t = y1 === y0 ? 0 : Math.max(0, Math.min(1, (yy - y0) / (y1 - y0)));
    if (smooth) t = t * t * (3 - 2 * t);
    // rounding a linear interpolation spreads the steps evenly (Bresenham), and both sides use
    // the same value: symmetric, regular taper
    const hw = Math.max(odd ? 0 : 1, Math.round(a + (b - a) * t));
    const x0 = odd ? c - hw : c - hw, x1 = odd ? c + hw : c + hw - 1;
    for (let xx = Math.max(0, x0); xx <= Math.min(w - 1, x1); xx++) m[yy * w + xx] = 1;
  }
  return m;
}

// --------------------------------------------------------------------------------------- sweep
function sweepMask(n: ArtNode, x: number, y: number, w: number, h: number, pts: Pt[]): Uint8Array {
  const m = new Uint8Array(w * h);
  const P = pts.map(([px, py]) => [px - x + 0.5, py - y + 0.5]);
  const W = sweepWidths(n, P.length);
  const stamp = (cx: number, cy: number, r: number) => {
    const rr = Math.max(0.5, r);
    for (let yy = Math.floor(cy - rr - 1); yy <= cy + rr + 1; yy++) for (let xx = Math.floor(cx - rr - 1); xx <= cx + rr + 1; xx++) {
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const dx = xx + 0.5 - cx, dy = yy + 0.5 - cy;
      if (dx * dx + dy * dy <= rr * rr + 0.25) m[yy * w + xx] = 1;
    }
  };
  if (P.length === 1) { stamp(P[0][0], P[0][1], W[0] / 2); return m; }
  const thin = Math.max(...W) <= THIN_STROKE && n.props.clean !== "false";
  const samples: { x: number; y: number; w: number }[] = [];
  for (let i = 0; i < P.length - 1; i++) {
    // Catmull-Rom through the spine points
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(2, Math.ceil(len * 3));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const cx = 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const cy = 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      const u = t * t * (3 - 2 * t);
      if (thin) samples.push({ x: cx, y: cy, w: W[i] + (W[i + 1] - W[i]) * u });
      else stamp(cx, cy, (W[i] + (W[i + 1] - W[i]) * u) / 2);
    }
  }
  // thin sweeps are strokes: a clean centerline thickened across its direction
  if (thin) return strokeMask(samples, w, h);
  return m;
}

// -------------------------------------------------------------------------------------- sketch
function sketchMask(n: ArtNode, w: number, h: number): Uint8Array {
  const rows = sketchRows(n);
  const s = Number(n.props.scale ?? 4);
  const cw = rows[0].length, ch = rows.length;
  const L = (cx: number, cy: number) => (cx < 0 || cy < 0 || cx >= cw || cy >= ch ? 0 : /[.\s_-]/.test(rows[cy][cx]) ? 0 : 1);
  // bilinear interpolation of the cell grid, then a blur scaled to the cell size: corners round
  // off, 1-cell strokes survive (blur radius < cell size)
  const f = new Float32Array(w * h);
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    const u = (xx + 0.5) / s - 0.5, v = (yy + 0.5) / s - 0.5;
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    f[yy * w + xx] = L(i, j) * (1 - fu) * (1 - fv) + L(i + 1, j) * fu * (1 - fv) + L(i, j + 1) * (1 - fu) * fv + L(i + 1, j + 1) * fu * fv;
  }
  const r = Math.max(0, Math.round(s * 0.3));
  const g = r ? boxBlur(f, w, h, r, 2) : f;
  const m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = g[i] >= 0.5 ? 1 : 0;
  return m;
}

export function boxBlur(src: Float32Array, w: number, h: number, r: number, passes: number): Float32Array {
  let cur = Float32Array.from(src);
  const tmp = new Float32Array(w * h), pre = new Float64Array(Math.max(w, h) + 1);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      const o = y * w;
      for (let x = 0; x < w; x++) pre[x + 1] = pre[x] + cur[o + x];
      for (let x = 0; x < w; x++) { const a = Math.max(0, x - r), b = Math.min(w, x + r + 1); tmp[o + x] = (pre[b] - pre[a]) / (2 * r + 1); }
    }
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) pre[y + 1] = pre[y] + tmp[y * w + x];
      for (let y = 0; y < h; y++) { const a = Math.max(0, y - r), b = Math.min(h, y + r + 1); cur[y * w + x] = (pre[b] - pre[a]) / (2 * r + 1); }
    }
  }
  return cur;
}

// -------------------------------------------------------------------------------- edge character
/**
 * Carve an edge character into a silhouette (inward only, so the box never changes):
 *   rough   smooth low-frequency wobble (eroded earth, bark, worn stone)
 *   crag    angular, faceted bites from Voronoi cells (rock, cliffs, ice)
 *   scallop round bumps with notches between them every `scale` px (clouds, foliage, bushes)
 *   smooth  rounds corners and removes kinks (pebbles, soft forms)
 */
export function edgeModifier(m: Uint8Array, w: number, h: number, style: (typeof EDGE_STYLES)[number], amount: number, scale: number, seed: number): Uint8Array {
  if (amount <= 0) return m;
  if (style === "smooth") {
    const f = new Float32Array(w * h);
    for (let i = 0; i < f.length; i++) f[i] = m[i];
    const g = boxBlur(f, w, h, Math.max(1, Math.round(amount)), 2);
    const o = new Uint8Array(w * h);
    for (let i = 0; i < o.length; i++) o[i] = m[i] && g[i] >= 0.5 ? 1 : 0;
    return o;
  }
  const din = distanceInside(m, w, h); // distance to the edge for inside pixels
  const s = Math.max(2, scale);
  const out = new Uint8Array(w * h);
  let seeds: [number, number][] = [];
  if (style === "scallop") {
    // bump centers spaced along the contour
    const cell = new Map<number, [number, number][]>();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!m[i] || din[i] > 1.01) continue;
      const cx = Math.floor(x / s), cy = Math.floor(y / s);
      let ok = true;
      for (let dy = -1; dy <= 1 && ok; dy++) for (let dx = -1; dx <= 1 && ok; dx++) for (const [px, py] of cell.get((cy + dy) * 65536 + cx + dx) ?? []) if ((px - x) ** 2 + (py - y) ** 2 < s * s) { ok = false; break; }
      if (!ok) continue;
      const k = cy * 65536 + cx;
      if (!cell.has(k)) cell.set(k, []);
      cell.get(k)!.push([x, y]);
      seeds.push([x, y]);
    }
  }
  const noise = (x: number, y: number) => {
    const gx = x / s, gy = y / s, i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash2(i, j, seed), b = hash2(i + 1, j, seed), c = hash2(i, j + 1, seed), d = hash2(i + 1, j + 1, seed);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const cellv = (x: number, y: number) => {
    const ci = Math.floor(x / s), cj = Math.floor(y / s);
    let best = Infinity, v = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const px = (ci + di + hash2(ci + di, cj + dj, seed + 1)) * s, py = (cj + dj + hash2(ci + di, cj + dj, seed + 2)) * s;
      const d = (px - x) ** 2 + (py - y) ** 2;
      if (d < best) { best = d; v = hash2(ci + di, cj + dj, seed + 3); }
    }
    return v;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!m[i]) continue;
    const d = din[i];
    if (d > amount + 1.5) { out[i] = 1; continue; }
    let cut: number;
    if (style === "rough") cut = amount * noise(x + 0.5, y + 0.5);
    else if (style === "crag") cut = amount * (cellv(x + 0.5, y + 0.5) * 0.85 + 0.15 * noise(x + 0.5, y + 0.5));
    else {
      let nd = Infinity;
      for (const [px, py] of seeds) { const q = (px - x) ** 2 + (py - y) ** 2; if (q < nd) nd = q; }
      const t = Math.min(1, Math.sqrt(nd) / (s * 0.55));
      cut = amount * t * t;
    }
    out[i] = d > cut ? 1 : 0;
  }
  return out;
}

// ------------------------------------------------------------------------------ contour cleanup
/**
 * Clean a silhouette the way a pixel artist would:
 *  1. remove spurs (pixels attached by at most one side) and fill pinholes/notches (gaps
 *     enclosed on three sides) — the rogue single pixels at corners and tips
 *  2. even out edge steps: along each chain of rows with one span, the left and right edges are
 *     smoothed ([1,2,1]) and re-rounded, changing any edge by at most 1px; then the same on columns.
 *     This turns 1-4-1 step bumps into regular 2-2-2 runs.
 */
export function cleanContour(m0: Uint8Array, w: number, h: number, spursOnly = false): Uint8Array {
  if (w < 4 || h < 4) return m0;
  const m = m0.slice();
  const area0 = m.reduce((a, v) => a + v, 0);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x]);
  for (let pass = 0; pass < 2; pass++) {
    let changed = false;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const n4 = at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1);
      if (m[i] && n4 <= 1) { m[i] = 0; changed = true; }
      else if (!m[i] && n4 >= 3 && x > 0 && y > 0 && x < w - 1 && y < h - 1) { m[i] = 1; changed = true; }
    }
    if (!changed) break;
  }
  if (spursOnly) return m.reduce((a, v) => a + v, 0) > area0 * 0.8 ? m : m0;
  smoothSpans(m, w, h, false);
  smoothSpans(m, w, h, true);
  return m.reduce((a, v) => a + v, 0) > area0 * 0.8 ? m : m0;
}

function smoothSpans(m: Uint8Array, w: number, h: number, transpose: boolean) {
  const W = transpose ? h : w, H = transpose ? w : h;
  const get = (x: number, y: number) => (transpose ? m[x * w + y] : m[y * w + x]);
  const set = (x: number, y: number, v: number) => { if (transpose) m[x * w + y] = v; else m[y * w + x] = v; };
  const span = (y: number): [number, number] | null => {
    let a = -1, b = -1, runs = 0;
    for (let x = 0; x < W; x++) if (get(x, y) && (x === 0 || !get(x - 1, y))) { runs++; if (runs > 1) return null; a = x; }
    if (a < 0) return null;
    b = a; while (b + 1 < W && get(b + 1, y)) b++;
    return [a, b];
  };
  let y = 0;
  while (y < H) {
    const chain: { y: number; s: [number, number] }[] = [];
    while (y < H) {
      const s = span(y);
      if (!s) break;
      const prev = chain[chain.length - 1];
      if (prev && (s[0] > prev.s[1] + 1 || s[1] < prev.s[0] - 1)) break;
      chain.push({ y, s });
      y++;
    }
    if (chain.length >= 4) {
      for (const side of [0, 1] as const) {
        const e = chain.map((c) => c.s[side]);
        const sm = e.slice();
        for (let i = 1; i < e.length - 1; i++) sm[i] = Math.round((e[i - 1] + 2 * e[i] + e[i + 1]) / 4);
        for (let i = 1; i < e.length - 1; i++) {
          const v = Math.max(e[i] - 1, Math.min(e[i] + 1, sm[i]));
          if (v === e[i]) continue;
          const c = chain[i];
          if (side === 0) { if (v > c.s[1]) continue; if (v < e[i]) set(v, c.y, 1); else set(e[i], c.y, 0); c.s[0] = v; }
          else { if (v < c.s[0]) continue; if (v > e[i]) set(v, c.y, 1); else set(e[i], c.y, 0); c.s[1] = v; }
        }
      }
    }
    if (!chain.length) y++;
  }
}
