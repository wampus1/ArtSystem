// Architecture as geometry. A wall is not a flat box with a pattern on it: its stones stand out by different amounts,
// have rounded edges and joints that lie deeper, and its openings are holes with a depth. All of it is answered by one
// distance function per wall, so a wall of four hundred bricks costs as much as one box.
// Local axes: a along the wall, b up (or across a floor), c through it. All lengths in pixels.

import { hash3 } from "./surface.js";

export const BUILDS = ["stone", "brick", "boards", "logs", "panels", "plain"] as const;
export const HOLES = ["square", "arch", "pointed", "round"] as const;
export type P2 = [number, number];
export interface Hole { a: number; /** its lower edge, from the lower edge of the wall */ b: number; w: number; /** full height */ h: number; form: (typeof HOLES)[number] }
export interface Mason { build: (typeof BUILDS)[number]; /** half sizes along a, b, c */ r: [number, number, number]; /** which of the box's own axes are a, b, c */ to: [number, number, number]; rows: number[]; cells: number[][]; /** the same for the two ends, when the wall is as thick as a building */ ends?: number[][]; gap: number; rough: number; round: number; holes: Hole[]; /** a floor: worn smooth, its joints are lines and not trenches */ flat: boolean; /** width of the stones around the openings */ ring: number; seed: number; /** bars of its windows, which throw their shadow into the room */ panes?: [number, number] }
export interface Brick { id: number; /** 0 on the face of a block, 1 in the joint */ joint: boolean; ring: boolean }

const cutUp = (from: number, to: number, size: number, vary: number, key: number, seed: number): number[] => {
  const n = Math.max(1, Math.round((to - from) / size)), w = Array.from({ length: n }, (_, i) => 1 + vary * (hash3(i, key, seed) - 0.5) * 2), all = w.reduce((x, y) => x + y, 0), out = [from]; let s = 0; for (const q of w) { s += q; out.push(from + ((to - from) * s) / all); } return out;
};
export function mason(build: Mason["build"], r: [number, number, number], to: [number, number, number], size: P2, o: { gap: number; rough: number; round: number; holes: Hole[]; ring: number; seed: number; up: boolean; panes?: [number, number] }): Mason {
  const [A, B, C] = r, wild = build === "stone" ? 0.32 : 0, rows = build === "plain" ? [-B, B] : build === "boards" && o.up ? [-B, B] : cutUp(-B, B, size[1], build === "stone" ? 0.22 : 0, 91, o.seed), lay = (A: number) => rows.slice(1).map((_, j) => {
    if (build === "plain" || build === "logs") return [-A, A]; if (build === "boards") return o.up ? cutUp(-A, A, size[1], 0.12, j, o.seed) : (() => { const c = [-A]; let x = -A + size[0] * (0.25 + 0.75 * hash3(j, 3, o.seed)); while (x < A - size[0] * 0.2) { c.push(x); x += size[0] * (0.8 + 0.4 * hash3(j, c.length, o.seed)); } c.push(A); return c; })();
    if (build === "panels") return cutUp(-A, A, size[0], 0, j, o.seed);
    const c = cutUp(-A, A, size[0], wild, j, o.seed); if (j & 1) { const m = c.slice(1).map((v, i) => (v + c[i]) / 2); return [-A, ...m, A]; } return c; }), cells = lay(A), ends = C > size[0] * 0.75 && ["stone", "brick", "boards", "panels"].includes(build) ? lay(C) : undefined;
  return { build, r, to, rows, cells, ends, gap: o.gap, flat: to[2] === 1, rough: o.rough * (to[2] === 1 ? 0.25 : 1), round: o.round, holes: o.holes, ring: o.ring, seed: o.seed, ...(o.panes ? { panes: o.panes } : {}) };
}
const find = (l: number[], v: number): number => { let lo = 0, hi = l.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (l[m] <= v) lo = m; else hi = m - 1; } return lo; };
const box2 = (x: number, y: number) => { const X = x > 0 ? x : 0, Y = y > 0 ? y : 0; return Math.sqrt(X * X + Y * Y) + Math.min(0, Math.max(x, y)); };
/** How far a point of the wall is from the edge of an opening, negative inside it. */
export function holeDist(q: Hole, a: number, b: number): number {
  const x = Math.abs(a - q.a), y = b - q.b; if (q.form === "round") return Math.hypot(x, y - q.h / 2) - Math.min(q.w, q.h / 2);
  if (q.form === "square") return box2(x - q.w, Math.abs(y - q.h / 2) - q.h / 2);
  const rise = q.form === "arch" ? Math.min(q.w, q.h) : Math.min(q.w * 1.55, q.h), spring = q.h - rise; if (y <= spring) return box2(x - q.w, -y);
  if (q.form === "arch") return Math.hypot(x, ((y - spring) * q.w) / rise) - q.w; const R = (q.w * q.w + rise * rise) / (2 * q.w); return Math.hypot(x + R - q.w, y - spring) - R; // two arcs that meet in a point
}
/** Where along the edge of an opening: up one side, over, down the other. */
const around = (q: Hole, a: number, b: number) => { const y = b - q.b, mid = q.form === "square" ? q.h : q.form === "round" ? q.h / 2 : Math.max(0, q.h - q.w); return y < mid && q.form !== "round" ? (a > q.a ? 1000 : 0) + y : 400 + Math.atan2(y - mid, a - q.a) * (q.form === "square" ? 0 : q.w) + (q.form === "square" ? a : 0); };
export function masonDist(m: Mason, u: number, v: number, w: number): number {
  const to = m.to, B = m.r[1], b = to[1] === 0 ? u : to[1] === 1 ? v : w; let a = to[0] === 0 ? u : to[0] === 1 ? v : w, c = to[2] === 0 ? u : to[2] === 1 ? v : w, A = m.r[0], C = m.r[2], cells = m.cells, end = false;
  if (m.ends && Math.abs(a) - A > Math.abs(c) - C) { const t = a, T = A; a = c; c = t; A = C; C = T; cells = m.ends; end = true; }
  const out = Math.max(Math.abs(a) - A, Math.abs(b) - B, Math.abs(c) - C); if (out > 6) return box3(a, b, c, A, B, C) - 1.2;
  let d: number;
  if (m.build === "plain") d = box3(a, b, c, A, B, C);
  else {
    const j = find(m.rows, b), b0 = m.rows[j], b1 = m.rows[j + 1], row = cells[j], i = find(row, a), a0 = row[i], a1 = row[i + 1], k = hash3(i, j, m.seed + 5), g = m.gap / 2;
    if (m.build === "logs") { const R = (b1 - b0) / 2; d = Math.max(Math.hypot(b - (b0 + b1) / 2, Math.max(0, Math.abs(c) - Math.max(0, C - R))) - R, Math.abs(a) - A + 1.4 * hash3(j, 8, m.seed)); d = Math.min(d, box3(a, b, c, A - 1, B - 0.5, Math.max(0.3, C - R * 0.75))); }
    else if (m.build === "panels") { const e = Math.min(a - a0, a1 - a, b - b0, b1 - b), rail = Math.max(1.6, 0.14 * Math.min(a1 - a0, b1 - b0)); d = Math.max(box3(a, b, c, A, B, C), Math.min(1.1, e - rail) > 0 ? Math.abs(c) - C + Math.min(1.5, (e - rail) * 1.2) : -9); }
    else {
      const deep = m.flat ? 0.3 : m.build === "boards" ? 0.9 : m.build === "brick" ? 0.9 : 1.5, h = C + m.rough * (k - 0.6), e = m.flat ? Math.min(0.3, m.round) : m.round, soft = m.build === "boards" ? 0.35 * m.gap : g;
      d = Math.min(box3(a, b, c, A - 0.6, B - 0.4, Math.max(0.4, C - deep)), box3(a - (a0 + a1) / 2, b - (b0 + b1) / 2, c, Math.max(0.4, (a1 - a0) / 2 - soft - e), Math.max(0.4, (b1 - b0) / 2 - soft - e), Math.max(0.3, h - e)) - e);
    }
  }
  if (!end) for (const q of m.holes) { const h = holeDist(q, a, b + B); if (m.ring && h < m.ring + 4) { const s = around(q, a, b + B), L = m.ring * 1.25, f = s / L - Math.floor(s / L), n = Math.min(f, 1 - f) * L; d = Math.min(d, Math.max(h - m.ring - 0.7 * (hash3(Math.floor(s / L), 7, m.seed) - 0.5), Math.abs(c) - C - 1 + (n < 0.6 ? 1 : 0), -B - b, b - B - 2)); } d = Math.max(d, -h); }
  return d;
}
function box3(a: number, b: number, c: number, A: number, B: number, C: number): number { const x = Math.abs(a) - A, y = Math.abs(b) - B, z = Math.abs(c) - C, X = x > 0 ? x : 0, Y = y > 0 ? y : 0, Z = z > 0 ? z : 0; return Math.sqrt(X * X + Y * Y + Z * Z) + Math.min(0, Math.max(x, y, z)); }
/** Which block of the wall a point of its surface belongs to. */
export function brickAt(m: Mason, u: number, v: number, w: number, thin = 1): Brick {
  const p = [u, v, w], B = m.r[1]; let a = p[m.to[0]], b = p[m.to[1]], c = p[m.to[2]], C = m.r[2], cells = m.cells; const end = !!m.ends && Math.abs(a) - m.r[0] > Math.abs(c) - C; if (end) { [a, c, C, cells] = [c, a, m.r[0], m.ends!]; }
  if (m.ring && !end) for (const q of m.holes) { const h = holeDist(q, a, b + B); if (h > -0.6 && h < m.ring + 0.4 && Math.abs(c) > m.r[2] - 0.8) { const s = around(q, a, b + B), L = m.ring * 1.25, f = s / L - Math.floor(s / L); return { id: Math.floor(s / L) * 31 + 7, joint: Math.min(f, 1 - f) * L < 0.6, ring: true }; } }
  if (m.build === "plain") return { id: 0, joint: false, ring: false };
  const j = find(m.rows, b), row = cells[j], i = find(row, a), e = Math.min(a - row[i], row[i + 1] - a, (b - m.rows[j]) / (m.flat ? thin : 1), (m.rows[j + 1] - b) / (m.flat ? thin : 1));
  return { id: j * 97 + i + (end ? 5003 : 0), joint: m.build !== "logs" && m.build !== "panels" && e < m.gap / 2 && Math.abs(c) > C - 1.8 && Math.abs(c) < C + m.rough, ring: false };
}

/** Cloth that hangs: folds run down from the rail, start narrow and open toward the hem, and it can be gathered to one side. */
export interface Drape { r: [number, number, number]; folds: number; tie: number; side: number; seed: number; thick: number }
function fold(q: Drape, u: number, v: number) {
  const [A, B, C] = q.r, t = Math.max(0, Math.min(1, (B - v) / (2 * B))), waist = q.tie ? 1 - 0.62 * q.tie * Math.exp(-(((t - 0.62) / 0.2) ** 2)) : 1, wide = A * waist, mid = q.side * (A - wide), x = (u - mid) / wide, X = Math.max(-1, Math.min(1, x)), a = Math.PI * q.folds * X + q.seed + 0.5 * Math.sin(2.1 * X + q.seed) + 0.35 * Math.sin(3 * t + 4 * X), deep = C * (0.35 + 0.65 * t) / Math.sqrt(waist), s = Math.sin(a), z = deep * (s * (0.75 + 0.25 * Math.sin(X * 5 + q.seed))), hem = 0.7 * Math.sin(a + 0.6), slope = (deep * Math.PI * q.folds) / wide;
  return { x, wide, s, z, hem, slope, B };
}
/** Where on its fold a point of the cloth lies: 1 on the crest, -1 in the valley. */
export const drapeFold = (q: Drape, u: number, v: number): number => fold(q, u, v).s;
export function drapeDist(q: Drape, u: number, v: number, w: number): number {
  const { x, wide, z, hem, slope, B } = fold(q, u, v);
  return Math.max((Math.abs(w - z) - q.thick) / Math.sqrt(1 + 0.6 * slope * slope), (Math.abs(x) - 1) * wide, v - B, -B + hem - v);
}
/** A cushion, a mattress, a sack: thick in the middle, its corners pulled out to points. */
export function cushionDist(r: [number, number, number], u: number, v: number, w: number): number {
  const [A, B, C] = r, x = Math.min(1, Math.abs(u) / A), y = Math.min(1, Math.abs(w) / C), full = B * Math.sqrt(Math.max(0, (1 - x ** 4) * (1 - y ** 4))) + 0.35, pull = 1 - 0.07 * (1 - Math.max(x ** 2 * (1 - y) + y ** 2 * (1 - x), 0));
  return Math.max((Math.abs(v) - full) * 0.62, box2(Math.abs(u) - A * pull, Math.abs(w) - C * pull) * 0.8);
}
