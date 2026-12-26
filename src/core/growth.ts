// Things that grow: crowns of leaves, moss, grass, hanging strands. Nobody draws them as a smooth form with a
// pattern on it. A few unequal masses give light and shade; then one small bundle is set again and again, so
// that the outline and every border between two tones is made of leaves. Each bundle is tied to a point of
// the form, so it moves with the body and does not swim.

import { hash3 } from "./surface.js";

export const LEAF_FORMS = ["leaf", "needle", "drop"] as const, COVER_FORMS = ["moss", "grass", "hang"] as const;
type V = [number, number, number];
/** A mass of leaves → one flat middle and unequal clumps around it: [dx, dy, dz, rx, ry, rz]. */
export function clumps(r: number, seed: number, form: string): number[][] {
  const h = (k: number) => hash3(seed, k, 17), out: number[][] = [[0, -0.05 * r, 0, 0.66 * r, 0.5 * r, 0.6 * r]], n = r < 5 ? 4 : r < 9 ? 6 : 8, turn = h(0) * 6.28;
  for (let i = 0; i < n; i++) { // a ring seen from the side: wide, low, with one or two that stand up
    const a = turn + ((i + 0.55 * (h(i + 1) - 0.5)) / n) * 6.28, q = (0.34 + 0.24 * h(i + 20)) * r, d = r - q * 0.85, up = form === "needle" ? 0.42 : 0.62;
    out.push([d * Math.cos(a), d * Math.sin(a) * up + (h(i + 40) - 0.35) * 0.16 * r, (h(i + 60) - 0.35) * 0.8 * r, q * 1.12, q * 0.84, q]);
  }
  return out;
}
/** Evenly spread directions. */
export function around(n: number): V[] { return Array.from({ length: n }, (_, j) => { const y = 1 - (2 * (j + 0.5)) / n, w = Math.sqrt(1 - y * y), a = j * 2.39996; return [w * Math.cos(a), y, w * Math.sin(a)]; }); }

export interface Bundle { x: number; y: number; /** the way it points in the picture, y down */ dx: number; dy: number; z: number; tone: number; rim: boolean; /** at the border of a cover */ edge?: boolean; key: number; seed: number }
/** Pixels of a bundle: place, tone against its own, and whether it may leave the form. */
export type Dab = [x: number, y: number, t: number];
const G: Record<string, string[][]> = {
  up: [[".X.", "XXX"], ["X.", "XX"], [".XX", "XX."]], down: [["XX", ".X"], ["XXX", ".X."], ["XX.", ".XX"]],
  left: [["XX.", ".XX"], ["XX", ".X"], [".X", "XX", ".X"]], right: [[".XX", "XX."], ["XX", "X."], ["X.", "XX", "X."]],
};
export function leafDabs(b: Bundle, form: string, len: number): Dab[] {
  const h = (k: number) => hash3(b.key, k, b.seed), out: Dab[] = [], side = Math.abs(b.dx) > Math.abs(b.dy) * 0.9 ? (b.dx < 0 ? "left" : "right") : b.dy < 0 ? "up" : "down";
  if (form === "needle") { const s = b.dx < 0 ? -1 : 1, l = 3 + Math.floor(h(1) * 2); for (let i = 0; i < l; i++) out.push([s * (i - 1), Math.floor((i + 1) / 2.4), i === l - 1 ? 0 : i === 0 ? -1 : 0]); return out; }
  if (form === "drop" && b.dy > -0.25) { const l = Math.max(2, Math.round(len * (0.45 + 0.75 * h(1)))); for (let i = 0; i < l; i++) { const s = i > l * 0.6 && h(2) > 0.5 ? (b.dx < 0 ? -1 : 1) : 0; out.push([s, i, i % 3 === 2 ? -1 : 0]); if (i % 3 === 1) out.push([s + (h(3 + i) > 0.5 ? 1 : -1), i, 0]); } return out; }
  const g = G[side][Math.floor(h(1) * 3)], w = g[0].length, H = g.length, ox = side === "left" ? w - 1 : side === "right" ? 0 : w >> 1, oy = side === "up" ? H - 1 : side === "down" ? 0 : H >> 1;
  g.forEach((r, y) => [...r].forEach((c, x) => { if (c === "X") out.push([x - ox, y - oy, 0]); })); // the leaf, and the gap under it
  if (h(2) > 0.35) { const low = out.reduce((a, q) => (q[1] > a[1] || (q[1] === a[1] && q[0] > a[0]) ? q : a)); out.push([low[0], low[1] + 1, -1]); }
  return out;
}
export function coverDabs(b: Bundle, form: string, len: number): Dab[] {
  const h = (k: number) => hash3(b.key, k, b.seed), out: Dab[] = [];
  if (b.edge && form !== "hang" && !(b.dy < (form === "grass" ? -0.8 : 0) && (b.rim || form === "grass"))) { const l = h(1) > 0.55 ? 2 + Math.floor(h(2) * 3) : 1; const d: Dab[] = [[0, 0, 0], [1, 0, 0], [-1, 0, 0]]; for (let i = 1; i <= l; i++) d.push([0, i, i === l && l > 1 ? 1 : i === 1 ? -1 : 0]); if (l > 2) d.push([1, 1, -1]); return d; } // it creeps down in drips
  if (form === "grass") { // a tuft: two or three blades from one foot, leaning apart, light at the tip
    const n = h(1) > 0.45 ? 3 : 2; for (let k = 0; k < n; k++) { const lean = (k - (n - 1) / 2) * 0.55 + (h(k + 2) - 0.5) * 0.5 + 0.25 * b.dx, l = Math.max(2, Math.round(len * (0.55 + 0.6 * h(k + 6)))); for (let i = 0; i < l; i++) out.push([Math.round(lean * i * (0.5 + i / l / 1.6)) + k - (n >> 1), -i, i === 0 ? -1 : i >= l - 1 ? 1 : 0]); } return out; }
  if (form === "hang") { const l = Math.max(2, Math.round(len * (0.4 + 0.8 * h(1)))), s = h(2) > 0.5 ? 1 : -1; for (let i = 0; i < l; i++) out.push([i > l * 0.55 ? s : 0, i, i === l - 1 ? 1 : i % 3 === 2 ? -1 : 0]); out.push([-s, 0, 0], [s, 0, 0], [0, -1, 1]); if (h(3) > 0.4) out.push([-s, 1, -1]); return out; }
  // moss: low cushions; on the outline a hump, at its lower border a drip
  if (b.rim && b.dy < 0) return h(1) > 0.5 ? [[0, 0, 0], [1, 0, 0], [0, -1, 1], [1, -1, 0]] : [[-1, 0, 0], [0, 0, 0], [1, 0, 0], [0, -1, 1]];
  return h(1) > 0.62 ? [[0, 0, 1], [1, 0, 1], [1, 1, 0], [0, 1, -1]] : h(1) > 0.3 ? [[0, 0, 0], [1, 0, 0], [2, 0, 0], [1, 1, -1]] : [[0, 0, -1], [1, 0, -1]];
}
/** Uneven all over, -1..1: for borders and outlines that no ruler made. x, y, z stick to the form. */
export function rag3(x: number, y: number, z: number, size: number, seed: number): number {
  const at = (s: number, k: number) => { const X = x / s, Y = y / s, Z = z / s, i = Math.floor(X), j = Math.floor(Y), q = Math.floor(Z), e = (t: number) => t * t * (3 - 2 * t), a = e(X - i), b = e(Y - j), c = e(Z - q); let v = 0; for (let n = 0; n < 8; n++) { const p = n & 1, r = (n >> 1) & 1, t = n >> 2; v += hash3((i + p) * 31 + (q + t) * 57, j + r, seed + k) * (p ? a : 1 - a) * (r ? b : 1 - b) * (t ? c : 1 - c); } return v * 2 - 1; };
  return Math.max(-1.15, Math.min(1.15, 1.35 * at(size, 0) + 0.6 * at(size * 0.45, 5)));
}
