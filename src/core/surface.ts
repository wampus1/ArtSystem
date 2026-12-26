// Texture as pixel artists draw it: a few small clusters, repeated in uneven groups, laid ON finished tones.
// Two effects only. `d` shifts the border between two tones, so that it becomes ragged the way the material is
// (nothing happens inside a calm area). `m` is a mark of its own, one step darker or lighter; the caller lets
// marks through where light turns to shade, and elsewhere only in patches.
import { Surface } from "./materials.js";

const fr = (v: number) => v - Math.floor(v);
export const hash3 = (a: number, b: number, c = 0) => { let h = Math.imul(a * 374761393 + b * 668265263 + c * 2147483647, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise 0..1: where a texture gathers and where it stays away. */
export function patch(u: number, v: number, size: number, seed: number): number {
  const x = u / size, y = v / size, i = Math.floor(x), j = Math.floor(y), s = (t: number) => t * t * (3 - 2 * t), a = s(fr(x)), b = s(fr(y)), h = (p: number, q: number) => hash3(i + p, j + q, seed);
  return (h(0, 0) * (1 - a) + h(1, 0) * a) * (1 - b) + (h(0, 1) * (1 - a) + h(1, 1) * a) * b;
}
/** Uneven cells: which one, how far to its border (0 = on it), and where in it. */
function cells(u: number, v: number, lu: number, lv: number, seed: number) {
  const x = u / lu, y = v / lv, i = Math.floor(x), j = Math.floor(y); let a = 9, b = 9, id = 0, dx = 0, dy = 0;
  for (let p = -1; p < 2; p++) for (let q = -1; q < 2; q++) { const cx = i + p + 0.18 + 0.64 * hash3(i + p, j + q, seed), cy = j + q + 0.18 + 0.64 * hash3(j + q, i + p, seed + 9), d = Math.hypot(x - cx, y - cy); if (d < a) { b = a; a = d; id = hash3(i + p, j + q, seed + 4); dx = x - cx; dy = y - cy; } else if (d < b) b = d; }
  return { id, edge: (b - a) * Math.min(lu, lv), dx, dy };
}
export interface Texel { d: number; m: number }
/** u runs along the form (the way fur lies, wood grows, a limb points), v around it; both in pixels. */
export function texel(surface: Surface, u: number, v: number, seed: number): Texel {
  switch (surface) {
    case "fur": { // locks: rows of points that overlap the next row, their tips dark; a few catch the light
      const l = 6.2, w = 3.4, r = Math.floor(u / l), j0 = v / w + (r & 1) * 0.5 + 0.25 * hash3(r, 5, seed), j = Math.floor(j0), a = fr(u / l + 0.35 * hash3(j, r, seed)), b = Math.abs(fr(j0) - 0.5) * 2, on = hash3(j, r, seed + 3), e = 0.92 - 0.75 * b; // a: root to tip
      return Math.abs(a - e) < 0.13 ? { d: -0.45, m: on > 0.3 ? -1 : 0 } : { d: a < e ? 0.25 + 0.5 * (a - 0.3) * (1 - b) : -0.2, m: on > 0.72 && b < 0.4 && a > 0.3 && a < 0.7 ? 1 : 0 }; }
    case "feathers": { const l = 6.4, w = 5.6, r = Math.floor(u / l), j = v / w + (r & 1) / 2, a = fr(u / l), b = Math.abs(fr(j) - 0.5) * 2, e = 0.95 - 0.5 * b * b * b; return a > e - 0.17 ? { d: -0.4, m: a <= e ? -1 : 0 } : { d: a > 0.3 && b < 0.6 ? 0.4 : 0, m: a > 0.42 && a < 0.74 && b < 0.18 && hash3(r, Math.floor(j), seed) > 0.5 ? 1 : 0 }; }
    case "scales": { const l = 4.4, w = 5.2, r = Math.floor(u / l), j = v / w + (r & 1) / 2, a = fr(u / l), b = Math.abs(fr(j) - 0.5) * 2, e = 1 - 0.62 * b * b; return a > e - 0.24 ? { d: -0.35, m: a <= e ? -1 : 0 } : { d: a < e ? 0.35 : -0.1, m: a > 0.3 && a < e - 0.3 && b < 0.42 && hash3(r, Math.floor(j), seed) > 0.62 ? 1 : 0 }; }
    case "wood": case "bark": {
      if (surface === "bark") { const c = cells(u, v, 9, 3.6, seed); return c.edge < 0.85 ? { d: -0.5, m: c.id > 0.35 ? -1 : 0 } : { d: 0.7 * (c.id - 0.5) - 0.5 * c.dy, m: c.dy < -0.2 && c.id > 0.7 ? 1 : 0 }; }
      const ki = Math.floor(u / 23), kj = Math.floor(v / 13), kx = (ki + 0.3 + 0.4 * hash3(ki, kj, seed)) * 23, ky = (kj + 0.3 + 0.4 * hash3(kj, ki, seed + 2)) * 13, kr = Math.hypot((u - kx) / 1.9, v - ky), knot = hash3(ki, kj, seed + 5) > 0.45;
      if (knot && kr < 1.1) return { d: -0.4, m: -1 }; const y = v + 0.9 * Math.sin(u / 5.2 + 5 * hash3(Math.floor(v / 9), 1, seed)) + (knot ? ((v > ky ? 1 : -1) * 2.4) / (1 + (kr / 2.4) ** 2) : 0), j = Math.floor(y / 3.1), f = fr(y / 3.1), run = hash3(Math.floor(u / 10 + 7 * hash3(j, 2, seed)), j, seed);
      return f < 0.34 && run > 0.24 ? { d: -0.35, m: -1 } : { d: f < 0.68 ? 0.3 : -0.05, m: f > 0.34 && f < 0.66 && run > 0.82 ? 1 : 0 }; }
    case "stone": { const c = cells(u, v, 6.2, 5.2, seed); return c.edge < 0.8 ? { d: -0.2, m: c.dy > 0 && c.id > 0.3 ? -1 : 0 } : { d: 1.5 * (c.id - 0.5), m: c.edge < 1.7 && c.dy < -0.15 && c.dx < 0.1 && c.id > 0.55 ? 1 : 0 }; }
    case "rough": { const i = Math.floor(u / 3.8), j = Math.floor(v / 3.8), x = fr(u / 3.8) * 3.8 - 1.6 * hash3(i, j, seed), y = fr(v / 3.8) * 3.8 - 1.6 * hash3(j, i, seed), k = hash3(i, j, seed + 7); return k < 0.25 ? { d: 0, m: 0 } : x >= 0 && x < 2.2 && y >= 0 && y < 1.1 ? { d: -0.4, m: -1 } : x >= 0 && x < 2.2 && y >= 1.1 && y < 2.2 ? { d: 0.55, m: k > 0.6 ? 1 : 0 } : { d: 0.05, m: 0 }; }
    case "leather": { const i = Math.floor(u / 7), j = Math.floor(v / 6.5 + 0.5 * hash3(i, 8, seed)), k = hash3(i, j, seed), x = fr(u / 7), y = fr(v / 6.5 + 0.5 * hash3(i, 8, seed)) * 6.5 - 1.6 - 2.4 * hash3(j, i, seed) - 1.2 * Math.sin(3 * x + 6 * k); return k < 0.18 || x > 0.88 ? { d: 0, m: 0 } : y >= 0 && y < 1 ? { d: -0.4, m: -1 } : y >= -1 && y < 0 ? { d: 0.6, m: x > 0.15 && x < 0.7 ? 1 : 0 } : { d: 0.1, m: 0 }; }
    case "hide": { const c = cells(u, v, 6, 4.6, seed); return c.edge < 0.95 ? { d: -0.55, m: -1 } : { d: 0.9 * (0.1 - c.dy), m: c.dy < -0.1 && c.edge > 1.2 && c.id > 0.55 ? 1 : 0 }; }
    case "knit": { const x = fr(v / 4) * 4, y = fr(u / 3 + Math.abs(x - 2) * 0.33); return x < 0.9 ? { d: -0.4, m: -1 } : { d: y < 0.34 ? -0.35 : 0.2, m: y < 0.3 ? -1 : 0 }; }
    case "weave": { const r = Math.floor(u / 2), k = Math.floor(v / 2), over = (r + k) & 1; return over ? { d: 0.35, m: 0 } : { d: -0.45, m: fr(v / 2) > 0.5 && hash3(r, k, seed) > 0.5 ? -1 : 0 }; }
    case "straw": { const r = Math.floor(u / 2.6), y = fr(u / 2.6), x = fr(v / 6 + 0.42 * r + 0.3 * y) * 6; return y < 0.36 ? { d: -0.35, m: -1 } : x < 1 ? { d: -0.4, m: -1 } : { d: x > 2.4 && x < 4.4 ? 0.45 : 0.05, m: x > 2.6 && x < 4 && hash3(r, Math.floor(v / 6), seed) > 0.6 ? 1 : 0 }; }
    case "rib": { const f = fr(v / 3.2); return f < 0.34 ? { d: -0.4, m: -1 } : { d: f < 0.68 ? 0.35 : 0, m: 0 }; }
    case "quilt": { const a = Math.abs(fr((u + v) / 11) - 0.5) * 2, b = Math.abs(fr((u - v) / 11) - 0.5) * 2, e = 1 - Math.max(a, b); return e < 0.16 ? { d: -0.6, m: -1 } : { d: 0.7 * Math.min(1, e * 1.5) - 0.15, m: 0 }; }
    case "leaves": { const c = cells(u, v, 4.6, 4.2, seed), r = Math.hypot(c.dx, c.dy); return c.edge < 0.8 && c.dy > -0.1 ? { d: -0.6, m: -1 } : { d: 0.6 * (0.5 - r) - 0.7 * c.dy, m: c.dy < -0.08 && c.edge > 1 && c.id > 0.6 ? 1 : 0 }; }
    case "bricks": { const r = Math.floor(v / 4), x = fr(u / 9 + (r & 1) / 2) * 9, k = hash3(Math.floor(u / 9 + (r & 1) / 2), r, seed); return fr(v / 4) * 4 < 1 || x < 1 ? { d: -0.2, m: k > 0.35 ? -1 : 0 } : { d: 0.8 * (k - 0.5), m: k > 0.86 ? 1 : 0 }; }
    case "shingle": { const r = Math.floor(v / 3.6), a = fr(v / 3.6), x = u / 5 + (r & 1) / 2, k = hash3(Math.floor(x), r, seed); return a > 0.72 ? { d: -0.4, m: -1 } : fr(x) < 0.2 ? { d: -0.35, m: k > 0.3 ? -1 : 0 } : { d: a > 0.3 ? 0.3 : 0.05, m: k > 0.8 && a > 0.3 ? 1 : 0 }; }
    case "cracks": { const c = cells(u, v, 13, 11, seed); return c.edge < 0.9 ? { d: -0.6, m: c.id > 0.25 ? -2 : 0 } : { d: c.edge < 2 && c.dy > 0 ? 0.4 : 0, m: 0 }; }
    case "marble": { const y = v + 0.5 * u + 3.6 * Math.sin(u / 6 + seed) + 1.4 * Math.sin(u / 2.6 + v / 4), f = Math.abs(fr(y / 12) - 0.5) * 12, k = patch(u, v, 7, seed); return f < 0.62 && k > 0.3 ? { d: -0.5, m: -1 } : f < 1.9 && k > 0.45 ? { d: -0.4, m: 0 } : { d: 0.15, m: 0 }; }
    default: return { d: 0, m: 0 };
  }
}
/**
 * Texture on a tone. `f` is the tone before rounding, `base` the author's color: around it light turns to shade.
 * In deep shade nothing is told; in the light only patches carry marks.
 */
export function textured(surface: Surface, f: number, base: number, u: number, v: number, seed: number, face: number, size: number): { f: number; m: number } {
  const t = texel(surface, u, v, seed), k = Math.max(0, Math.min(1, (face - 0.16) / 0.3)) * Math.max(0, Math.min(1, (size - 1.6) / 2.6)), z = f - base - 0.35, all = surface === "bricks" || surface === "shingle" || surface === "quilt" || surface === "knit" || surface === "straw" || surface === "cracks";
  const few = surface === "marble" || surface === "hide" || surface === "scales", zone = z < -2 ? 0 : z < -1.15 ? 0.45 : z < 0.55 ? 1 : 0.5, p = patch(u, v, 9.5, seed + 31), on = k > 0.45 && (zone === 1 ? p > (all ? 0.12 : surface === "hide" ? 0.42 : few ? 0.22 : 0.3) : p > (all ? 0.4 : surface === "hide" ? 0.62 : few ? 0.5 : 0.6) && zone > 0);
  // in the shade dark marks run together to black: there the pattern is told by what is a little lighter
  const low = f < 1.6 || z < -1.15, d = low && t.d < 0 ? 0 : t.d * (low ? 1.15 : 0.85);
  return { f: f + d * k * (z < -2 ? 0.55 : 1), m: !on || (low && t.m < 0) ? 0 : z > 0.55 && t.m < -1 ? -1 : t.m };
}
