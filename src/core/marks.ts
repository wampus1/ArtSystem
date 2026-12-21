// Marks: fur strokes, feather chevrons, scales, spots, cracks, stipple, distributed the way a
// pixel artist places them rather than stamped on a grid.
//
//   * placement is Poisson-disk (dart throwing with a seed): never a lattice; spacing, glyph
//     variant and length are jittered
//   * orientation follows a flow: along the silhouette (fur lying on the body), across it, or a
//     fixed direction
//   * density follows the light: marks gather at the terminator (where light turns to shadow),
//     thin out in the highlight and merge into the shadow — "detail lives at the edge of light"
//   * colors are relative (a mark is one ramp step darker than the pixel under it by default),
//     so marks follow shading and recolors; marks never land on locked pixels (features, patches)
//   * edge tufts break the silhouette with small notches on the shadow side

import { Layered } from "./effects.js";
import { Palette } from "./palette.js";
import { distanceInside } from "./raster.js";
import { ArtError } from "./errors.js";

export const MARK_GLYPHS = ["fur", "feather", "scale", "spot", "crack", "stipple", "stripe"] as const;
export type MarkGlyph = (typeof MARK_GLYPHS)[number];
export const MARK_ZONES = ["terminator", "shadow", "light", "even"] as const;

export interface MarksOpts {
  glyph: MarkGlyph;
  density: number; // 0..1
  size: number; // glyph size in px (stroke length, chevron width)
  flow: "along" | "across" | [number, number];
  zone: (typeof MARK_ZONES)[number];
  jitter: number; // 0..1
  seed: number;
  tone: number; // relative steps (default -1)
  color: number; // absolute palette index, 0 = relative
  light: [number, number];
  tufts: boolean;
}

function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/** Pixels of one mark centered at the origin, for a unit direction (dx, dy) along the flow. */
function glyphPixels(g: MarkGlyph, size: number, dx: number, dy: number, r: () => number): [number, number][] {
  const px: [number, number][] = [];
  const line = (len: number, ox = 0, oy = 0) => {
    // a short pixel-perfect stroke along (dx, dy)
    const m = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
    const sx = dx / m, sy = dy / m;
    const a = -Math.floor((len - 1) / 2);
    let last = "";
    for (let t = a; t < a + len; t++) { const p: [number, number] = [Math.round(ox + sx * t), Math.round(oy + sy * t)]; const k = p.join(); if (k !== last) { px.push(p); last = k; } }
  };
  const nx = -dy, ny = dx; // normal to the flow
  switch (g) {
    case "fur": {
      // a fur clump stroke: a short run along the flow whose tail curls off to one side (a
      // comma), not a straight scratch; at size 2 a plain 2 px dash
      const len = Math.max(2, size + (r() < 0.3 ? 1 : 0) - (r() < 0.3 ? 1 : 0));
      if (len < 3) { line(len); break; }
      const m = Math.max(Math.abs(dx), Math.abs(dy)) || 1, sx = dx / m, sy = dy / m;
      const side = r() < 0.5 ? 1 : -1;
      for (let t = 0; t < len - 1; t++) px.push([Math.round(sx * (t - 1)), Math.round(sy * (t - 1))]);
      const tx = Math.round(sx * (len - 2) + nx * side), ty = Math.round(sy * (len - 2) + ny * side);
      px.push([tx, ty]);
      break;
    }
    case "stripe": line(Math.max(3, size * 2 + Math.round(r() * size))); break;
    case "stipple": px.push([0, 0]); break;
    case "spot": {
      const s = Math.max(1, size - (r() < 0.4 ? 1 : 0));
      if (s === 1) px.push([0, 0]);
      else for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) if (!(s >= 3 && (x === 0 || x === s - 1) && (y === 0 || y === s - 1))) px.push([x - (s >> 1), y - (s >> 1)]);
      break;
    }
    case "feather": case "scale": {
      // a chevron (feather tips) or an arc (scales) opening against the flow
      const w = Math.max(1, Math.floor(size / 2));
      const sign = g === "feather" ? 1 : -1;
      const pts: [number, number][] = [[0, 0]];
      for (let k = 1; k <= w; k++) {
        const back = g === "feather" ? k : (k === w ? 1 : 0); // chevrons slope back, scales curl at the ends
        for (const sd of [-1, 1]) pts.push([nx * k * sd - dx * back * sign, ny * k * sd - dy * back * sign]);
      }
      for (const [x, y] of pts) px.push([Math.round(x), Math.round(y)]);
      break;
    }
    case "crack": {
      let x = 0, y = 0;
      const len = Math.max(3, size * 2);
      for (let t = 0; t < len; t++) { px.push([Math.round(x), Math.round(y)]); x += dx + (r() - 0.5) * 1.2 * Math.abs(dy) + nx * (r() < 0.3 ? 1 : 0) * 0.6; y += dy + (r() - 0.5) * 1.2 * Math.abs(dx) + ny * (r() < 0.3 ? 1 : 0) * 0.6; }
      break;
    }
  }
  // unique
  const seen = new Set<string>();
  return px.filter(([a, b]) => { const k = `${a},${b}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

export function applyMarks(l: Layered, pal: Palette, o: MarksOpts): Layered {
  const R = l.raster, W = R.w, H = R.h, d = R.data;
  if (!W || !H) return l;
  if (!(o.density > 0)) return l;
  const m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = d[i] ? 1 : 0;
  const dist = distanceInside(m, W, H);
  let Rm = 0;
  for (let i = 0; i < dist.length; i++) if (dist[i] > Rm) Rm = dist[i];
  if (Rm < 1.5) return l;
  // inflated height and its gradient: orientation (along / across the form) and light zones
  const z = new Float32Array(W * H);
  for (let i = 0; i < z.length; i++) if (m[i]) { const t = Math.min(dist[i], Rm); z[i] = Math.sqrt(Math.max(0, t * (2 * Rm - t))); }
  const zAt = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : z[y * W + x]);
  const grad = (x: number, y: number): [number, number] => [(zAt(x + 1, y) - zAt(x - 1, y)) / 2, (zAt(x, y + 1) - zAt(x, y - 1)) / 2];
  const [lx, ly] = o.light, ll = Math.hypot(lx, ly) || 1;
  const L = [lx / ll * 0.7071, ly / ll * 0.7071, 0.7071];
  const zoneOf = (x: number, y: number): number => {
    const [gx, gy] = grad(x, y);
    const lam = (-gx * L[0] - gy * L[1] + L[2]) / Math.hypot(gx, gy, 1);
    const f = L[2];
    const band = lam > f + 0.2 ? 0 : lam > f - 0.22 ? 1 : lam > f - 0.55 ? 2 : 3; // light, mid, terminator, shadow
    const W8: Record<string, number[]> = { terminator: [0.12, 0.55, 1, 0.45], shadow: [0, 0.3, 0.8, 1], light: [1, 0.7, 0.2, 0], even: [1, 1, 1, 1] };
    // on a small form the terminator is 1-2 px wide: keep to it strictly and nothing gets placed
    return Rm <= 8 && o.zone !== "even" ? Math.max(W8[o.zone][band], band === 0 && o.zone !== "light" ? 0.25 : 0.65) : W8[o.zone][band];
  };
  const r = rng(o.seed * 2654435761 + 97);
  const out = { raster: { ...R, data: d.slice() }, owner: l.owner.slice(), lock: l.lock.slice() };
  const D = out.raster.data;
  // Poisson-disk: candidates on a jittered grid, accepted with the zone's probability, at least
  // `space` apart
  // spacing ~ glyph size / sqrt(density): halving the density halves the count, for any glyph size
  const space = Math.max(2, (o.size + 1.5) / Math.sqrt(Math.max(0.02, Math.min(1, o.density))));
  const cell = Math.max(1, space * 0.7);
  const placed: [number, number][] = [];
  const grid = new Map<string, [number, number][]>();
  const key = (x: number, y: number) => `${Math.floor(x / space)},${Math.floor(y / space)}`;
  const near = (x: number, y: number, minD: number) => {
    const cx = Math.floor(x / space), cy = Math.floor(y / space);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [px, py] of grid.get(`${cx + a},${cy + b}`) ?? []) if ((px - x) ** 2 + (py - y) ** 2 < minD * minD) return true;
    return false;
  };
  const tries: [number, number][] = [];
  for (let round = 0; round < (Rm <= 8 ? 3 : 1); round++) for (let y = 0; y < H; y += cell) for (let x = 0; x < W; x += cell) tries.push([x + r() * cell, y + r() * cell]);
  for (let i = tries.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [tries[i], tries[j]] = [tries[j], tries[i]]; }
  let marks = 0;
  for (const [fx, fy] of tries) {
    const x = Math.floor(fx), y = Math.floor(fy);
    if (x < 0 || y < 0 || x >= W || y >= H || !m[y * W + x] || dist[y * W + x] < 2) continue;
    if (r() > zoneOf(x, y)) continue;
    const minD = space * (1 - o.jitter * 0.35 * r());
    if (near(fx, fy, minD)) continue;
    // orientation
    let dx: number, dy: number;
    if (Array.isArray(o.flow)) { [dx, dy] = o.flow; }
    else {
      const [gx, gy] = grad(x, y);
      const gl = Math.hypot(gx, gy);
      if (gl < 1e-3) { dx = 1; dy = 0; } else if (o.flow === "across") { dx = -gx / gl; dy = -gy / gl; } else { dx = -gy / gl; dy = gx / gl; if (dy < 0) { dx = -dx; dy = -dy; } }
    }
    // a little angular jitter, then snap to the 8 pixel directions for clean strokes
    const ang = Math.atan2(dy, dx) + (r() - 0.5) * o.jitter * 0.8;
    const snap = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
    dx = Math.round(Math.cos(snap)); dy = Math.round(Math.sin(snap));
    const px = glyphPixels(o.glyph, o.size, dx, dy, r);
    // the whole mark must sit inside the shape, off its outer ring, and off locked pixels
    if (!px.every(([a, b]) => { const X = x + a, Y = y + b; return X >= 0 && Y >= 0 && X < W && Y < H && m[Y * W + X] && dist[Y * W + X] >= 2 && !(l.lock[Y * W + X] & 1); })) continue;
    for (const [a, b] of px) {
      const i = (y + b) * W + (x + a);
      D[i] = o.color || pal.shift(d[i], o.tone);
      out.lock[i] |= 2; // kept through style cleanup, still shaded by figure/scene light (bit 1 = locked)
    }
    placed.push([fx, fy]);
    const k = key(fx, fy); const lst = grid.get(k) ?? []; lst.push([fx, fy]); grid.set(k, lst);
    marks++;
  }
  // edge tufts: small notches out of the silhouette on the shadow side
  if (o.tufts) {
    const step = Math.max(3, Math.round(o.size * 1.5 + 1));
    let run = Math.floor(r() * step);
    const edge: [number, number][] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x] && dist[y * W + x] <= 1) edge.push([x, y]);
    // walk edge pixels in a stable order (by angle around the center) so spacing is even
    let cx = 0, cy = 0; for (const [x, y] of edge) { cx += x; cy += y; } cx /= edge.length || 1; cy /= edge.length || 1;
    edge.sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
    const grow: [number, number, number][] = [];
    for (const [x, y] of edge) {
      const [gx, gy] = grad(x, y);
      const gl = Math.hypot(gx, gy) || 1;
      const nxo = -gx / gl, nyo = -gy / gl; // outward
      if (nxo * lx / ll + nyo * ly / ll > -0.2) continue; // only the side away from the light
      if (nyo > 0.6) continue; // not the underside: tufts along the ground or a belly read as drips
      if (++run < step) continue;
      run = Math.floor(r() * 2);
      // a tuft: a small leaning triangle out of the edge (2 px base, 1 px tip from size 3), not
      // a lone hair, which reads as noise once outlined
      const ox = Math.round(nxo), oy = Math.round(nyo);
      const tx = oy !== 0 ? (ox === 0 ? 1 : 0) : 0, ty = ox !== 0 ? (oy === 0 ? 1 : 0) : 0; // along the edge
      const lean = r() < 0.5 ? 1 : -1;
      grow.push([x + ox, y + oy, d[y * W + x]], [x + ox + tx * lean, y + oy + ty * lean, d[y * W + x]]);
      if (o.size >= 3) grow.push([x + 2 * ox + tx * lean, y + 2 * oy + ty * lean, d[y * W + x]]);
    }
    return withGrowth(out, grow, pal, o);
  }
  void marks;
  return out;
}

/** Add pixels outside the raster bounds (tufts), expanding the raster as needed. */
function withGrowth(l: Layered, grow: [number, number, number][], pal: Palette, o: MarksOpts): Layered {
  if (!grow.length) return l;
  const R = l.raster;
  let x0 = 0, y0 = 0, x1 = R.w, y1 = R.h;
  for (const [x, y] of grow) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1); }
  const W = x1 - x0, H = y1 - y0;
  const data = new Uint8Array(W * H), owner = new Uint16Array(W * H), lock = new Uint8Array(W * H);
  for (let y = 0; y < R.h; y++) for (let x = 0; x < R.w; x++) { const s = y * R.w + x, t = (y - y0) * W + (x - x0); data[t] = R.data[s]; owner[t] = l.owner[s]; lock[t] = l.lock[s]; }
  const own = l.owner.find((v) => v !== 0) ?? 0;
  for (const [x, y, c] of grow) { const t = (y - y0) * W + (x - x0); if (!data[t]) { data[t] = o.color || pal.shift(c, Math.min(0, o.tone)); owner[t] = own; } }
  return { raster: { x: R.x + x0, y: R.y + y0, w: W, h: H, data }, owner, lock };
}

export function parseFlow(v: string): MarksOpts["flow"] {
  if (v === "along" || v === "across") return v;
  const named: Record<string, [number, number]> = { down: [0, 1], up: [0, -1], left: [-1, 0], right: [1, 0], down_right: [1, 1], down_left: [-1, 1] };
  if (named[v]) return named[v];
  const m = /^\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)$/.exec(v);
  if (!m) throw new ArtError(`flow must be along, across, down, up, left, right, down_left, down_right or (dx,dy); got "${v}"`);
  const a = Number(m[1]), b = Number(m[2]), l = Math.hypot(a, b) || 1;
  return [a / l, b / l];
}
