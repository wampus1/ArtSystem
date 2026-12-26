// The ink map: what a shader needs to light a model the way a sprite is lit. Not a color per texel, but which material
// it is, how the full model slopes there, how open the place is, and what the pattern adds. The shader works out how much
// light arrives and looks the color up in the ramp of that material, so shadows are colors the author chose.
//
// One picture with everything in it, one texture unit, three reads per pixel:
//   left half    slope across, slope along (128 = as the mesh), openness
//   right half   ramp, what the pattern adds to the light (128 = nothing), kind of material
//   below        one row of 64 colors per ramp, from dark to full light
//   last row     width and height of the halves and number of ramps, two bytes each; blue of the first: 255 if its light may
//                turn with who looks, 0 for a place, where that would be seen

import { INK } from "./bake.js";
import { V3 } from "../core/sculpt.js";
import { dot, mul, sub, unit, add } from "./forms.js";

export const TONES = 64;
export interface Ink { w: number; h: number; px: Uint8Array; /** size of one half */ W: number; H: number; rows: number; /** the color group of each row */ groups: string[]; /** step of the ramp for every tone of every row, not yet rounded */ steps: Float32Array }
export const rampStep = (k: Ink, row: number, x: number): number => k.steps[row * TONES + x];
export interface InkCell { row: number; n: V3; /** the course of the mesh here */ N: V3; T: V3; ao: number; dv: number; ds: number; cls: number }
export interface InkRamp { /** RGB of each step */ colors: number[][]; base: number; fixed: boolean; group: string; /** brightest step it may reach */ most: number; /** hair and cloth: a lit side, no glints */ soft: boolean; glow: boolean }

/** How much light a place takes, 0..1: the same sum the sprite is shaded with. `lit`: 1 in the sun, 0 where something stands in its way. */
export function inkLight(n: V3, L: V3, V: V3, ao: number, lit: number, cls: number, ambient = 1, sun = 1): number {
  let nl = dot(n, L); if (cls === INK.thin) nl = 0.28 + 0.72 * Math.max(nl, -0.6 * nl); // light falls through feathers, cloth and skin
  const nv = Math.max(0, dot(n, V)), key = Math.max(0, nl), wrap = Math.max(0, (nl + 0.45) / 1.45), back = cls === INK.cloth || cls === INK.thin ? 0 : 0.5 * Math.max(0, -nl - 0.1) * Math.max(0, 0.75 - nv);
  let v = 0.05 + ambient * ao * (0.2 * wrap + 0.1 * Math.max(0, n[1]) + back) + sun * (0.35 + 0.65 * ao) * (0.3 + 0.7 * lit) * 0.62 * key; const sp = Math.max(0, dot(n, unit(add(L, V)))), g = sun * lit;
  v += 0.14 * ambient * ao * nv * nv * (1 - (0.3 + 0.7 * lit) * Math.min(1, 1.6 * key)); // a little light from who looks: a side in the shade keeps its form
  if (cls === INK.metal) { const up = 2 * nv * n[1] - V[1]; v = 0.45 * v + ambient * ao * (up > 0.12 ? 0.42 : up > -0.12 ? 0.08 : 0.2) + 0.6 * g * sp ** 18; } else if (cls === INK.blade) v = 0.12 + ambient * 0.3 * (0.5 + 0.5 * n[1]) * ao + 0.6 * g * key + 0.25 * g * sp ** 24; else if (cls === INK.wet) v += 0.55 * g * sp ** 24; else if (cls === INK.bead) v = 0.2 + 0.7 * v + 0.35 * g * sp ** 60; else if (cls === INK.glow) v = 0.55 + 0.45 * nv; else if (cls === INK.skin) v = 0.18 + 0.82 * v; else if (cls === INK.flat) v = 0.5;
  return v;
}
/** Where the light comes from in a sprite, turned to somebody who looks from V: high, from the left, from the front. */
export const stage = (V: V3): V3 => { const h = Math.hypot(V[0], V[2]) || 1, f: V3 = [V[0] / h, 0, V[2] / h]; return unit([f[2] * -0.54 + f[0] * 0.59, 0.62, -f[0] * -0.54 + f[2] * 0.59]); };

const Q = [0.05, 0.2, 0.5, 0.84, 0.97];
/** cells: per texel, or nothing. place: a room keeps its levels, a creature uses its ramps from end to end. */
export function inkMap(W: number, H: number, cells: (InkCell | undefined)[], ramps: InkRamp[], place: boolean): Ink {
  const PLAIN = place ? [0.02, 0.13, 0.36, 0.64, 0.9] : [0.08, 0.26, 0.46, 0.7, 0.92]; // walls have no light that turns with who looks, so their shade must not sink to black
  // how bright the darkest creases, the shade, the middle, the lit side and the glints of each material are
  const by = new Map<string, number[]>(), eyes: V3[] = [35, 90, 145, 215, 270, 325].map((a) => unit([Math.cos((a * Math.PI) / 180), 0.2, Math.sin((a * Math.PI) / 180)])), suns = eyes.map(stage); let turn = 0;
  for (const c of cells) if (c && !ramps[c.row].fixed && turn++ % 3 === 0) { const g = ramps[c.row].group; let l = by.get(g); if (!l) by.set(g, (l = [])); for (let k = (turn % 2); k < 6; k += 2) if (dot(c.n, eyes[k]) > 0.12) l.push(inkLight(c.n, suns[k], eyes[k], c.ao, 0.85, c.cls) + c.dv); }
  const levels = new Map<string, number[]>(); for (const [g, l] of by) { const a = Float64Array.from(l).sort(), n = a.length; if (!n) { levels.set(g, PLAIN); continue; } const wide = a[Math.floor(n * 0.97)] - a[Math.floor(n * 0.05)], t = Math.min(1, n / 70) * (place ? 0.3 : 0.8) * Math.min(1, wide / 0.45), q = Q.map((k, i) => a[Math.min(n - 1, Math.floor(n * k))] * t + PLAIN[i] * (1 - t)); for (let i = 1; i < 5; i++) q[i] = Math.max(q[i], q[i - 1] + 0.02); levels.set(g, q); }
  const steps = new Float32Array(ramps.length * TONES), rows = ramps.length, w = Math.max(TONES, W * 2), h = H + rows + 1, px = new Uint8Array(w * h * 4), at = (x: number, y: number, r: number, g: number, b: number) => { const i = (y * w + x) * 4; px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = 255; }, slope: number[] = [];
  ramps.forEach((R, y) => { const top = R.colors.length - 1, A = levels.get(R.group) ?? PLAIN, lit = Math.max(0, Math.min(top, R.most)), out = [0.5, Math.max(0.6, R.base * 0.55 + 0.2), R.base + 0.35, Math.max(R.base + 0.6, (R.base + top) / 2 + 0.55), top + 0.1]; if (lit < top) { out[4] = lit + 0.6; out[3] = Math.min(out[3], R.soft && lit > R.base ? R.base + 0.95 : lit + 0.1); }
    slope.push(R.fixed ? 0 : (A[3] - A[1]) / Math.max(0.5, out[3] - out[1])); for (let x = 0; x < TONES; x++) { const v = (x + 0.5) / TONES; let k = 0; while (k < 3 && v > A[k + 1]) k++; const f = out[k] + ((v - A[k]) / (A[k + 1] - A[k])) * (out[k + 1] - out[k]), c = R.colors[(steps[y * TONES + x] = f, R.fixed) ? 0 : Math.max(0, Math.min(lit, Math.floor(f)))]; at(x, H + y, c[0], c[1], c[2]); } });
  for (let i = 0; i < W * H; i++) { const c = cells[i], x = i % W, y = (i / W) | 0; if (!c) { at(x, y, 128, 128, 255); at(W + x, y, 0, 128, 0); continue; }
    const T = unit(sub(c.T, mul(c.N, dot(c.T, c.N)))), B: V3 = [c.N[1] * T[2] - c.N[2] * T[1], c.N[2] * T[0] - c.N[0] * T[2], c.N[0] * T[1] - c.N[1] * T[0]]; let a = dot(c.n, T), b = dot(c.n, B); const z = Math.max(0.2, dot(c.n, c.N)), l = Math.hypot(a, b, z); a /= l; b /= l;
    at(x, y, Math.round(128 + 127 * a), Math.round(128 + 127 * b), Math.round(255 * Math.max(0, Math.min(1, c.ao)))); const R = ramps[c.row]; at(W + x, y, c.row, Math.max(0, Math.min(255, Math.round(128 + 255 * (c.dv + c.ds * slope[c.row])))), R.fixed ? 0 : c.cls); }
  at(0, h - 1, W >> 8, W & 255, place ? 0 : 255); at(1, h - 1, H >> 8, H & 255, 0); at(2, h - 1, rows >> 8, rows & 255, 0); return { w, h, px, W, H, rows, groups: ramps.map((r) => r.group), steps };
}
