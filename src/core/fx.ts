// Effects that move by themselves: fire, smoke, sparks, lightning, bursts, falling weather. Each is a
// function of time that meets itself after one loop, drawn in the few flat tones a pixel artist would
// use: cells carry a step of ONE ramp, 0 = darkest, and nothing is ever half transparent.

import { ArtError } from "./errors.js";
import { loopNoise } from "./motion.js";

export const FX_KINDS = ["fire", "jet", "smoke", "sparks", "bolt", "burst", "fall"] as const;
export type FxKind = (typeof FX_KINDS)[number];
export interface Fx { kind: FxKind; w: number; h: number; steps: number; frames: number; seed: number; /** how many tongues, puffs, sparks, branches, drops */ n: number; /** degrees: 90 = up, 0 = right, 180 = left */ dir: number; /** sideways restlessness, 0..2 */ sway: number; /** drop length, line width */ size: number; /** how often the picture repeats inside the loop */ speed: number;
  /** a sprite and its joint that carry it: "hero.hand", and the offset in pixels */ follow?: string; /** inside another animation: the frames at which it begins and is turned off */ start?: number; stop?: number; dx: number; dy: number }

const TAU = 2 * Math.PI, clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), fr = (v: number) => v - Math.floor(v);
const rnd = (a: number, b: number, c = 0) => { let h = Math.imul(a * 374761393 + b * 668265263 + c * 69069 + 12345, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Where the effect is born, inside its box: the edge it comes out of. */
export function fxOrigin(q: Fx): [number, number] {
  if (q.kind === "burst") return [q.w / 2, q.h / 2]; if (q.kind === "fall") return [0, 0];
  const a = (q.dir * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), m = q.kind === "fire" ? 0.12 : q.kind === "jet" ? 0.03 : 0.06;
  return [q.w * (0.5 - 0.5 * clamp(c * 1.45, -1, 1)) + c * m * q.w, q.h * (0.5 + 0.5 * clamp(s * 1.45, -1, 1)) - s * m * q.h];
}
/** One letter per cell: "." empty, else the ramp step (0-9). t runs from 0 to 1 over the loop. What has
 *  an age (clouds, puffs, sparks) shows only between `young` and `old`: a stream that has just begun
 *  has no far end yet, one that was turned off has no near end any more. */
export function fxRows(q: Fx, t: number, young = 0, old = 1): string[] {
  const gone = (p: number) => p < young - 1e-6 || p > old + 1e-6;
  const { w, h, steps } = q, out = new Int8Array(w * h).fill(-1), T = q.steps - 1, a = (q.dir * Math.PI) / 180, C = Math.cos(a), S = Math.sin(a), [ox, oy] = fxOrigin(q);
  // u runs along the direction, v across it; both in pixels from the origin
  const long = Math.abs(C) * w + Math.abs(S) * h, wide = Math.abs(S) * w + Math.abs(C) * h, uv = (x: number, y: number): [number, number] => { const X = x + 0.5 - ox, Y = oy - y - 0.5; return [X * C + Y * S, X * S - Y * C]; }, xy = (u: number, v: number): [number, number] => [ox + u * C + v * S, oy - (u * S - v * C)];
  const put = (x: number, y: number, k: number, over = true) => { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= w || y >= h) return; const i = y * w + x; if (over || out[i] < k) out[i] = clamp(Math.round(k), 0, T); };
  if (q.kind === "fire") {
    // tongues: each tapers to a point, bends in a wave that climbs it, and lets go of a lick at its tip
    const n = q.n, H = long * 0.9 * Math.max(0.05, old - young), half = wide * 0.5, tongue = Array.from({ length: n }, (_, i) => {
      const side = n > 2 ? (i / (n - 1)) * 2 - 1 : n > 1 ? i - 0.5 : 0, mid = 1 - 0.5 * side * side, beat = Math.round(q.speed * (1 + (i % 2))), ph = rnd(i, q.seed);
      return { x: side * half * 0.5, w: half * (n > 1 ? 0.5 : 0.72) * (0.7 + 0.5 * mid), h: H * mid * (0.78 + 0.13 * Math.sin(TAU * (beat * t + ph)) + 0.08 * loopNoise(t, q.speed * 2, q.seed + i)), ph, beat, bend: q.sway * half * 0.42 };
    });
    const licks = Array.from({ length: Math.max(2, n) }, (_, i) => { const k = tongue[i % n], p = fr(t * q.speed + rnd(i, q.seed, 5)); return { u: H * (0.5 + 0.5 * p) * (0.8 + 0.2 * rnd(i, q.seed, 6)), v: k.x * 0.8 + k.bend * Math.sin(TAU * (p + k.ph)), r: half * 0.24 * (1 - p) * Math.min(1, p * 5) }; });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const [u, v] = uv(x, y); let heat = 0;
      for (const k of tongue) { const s = u / k.h; if (s < -0.12 || s > 1) continue; const c = k.x * (1 - 0.35 * clamp(s)) + k.bend * clamp(s) ** 1.3 * Math.sin(TAU * (k.beat * t - s * 0.85 + k.ph)), W = k.w * (s < 0.18 ? Math.sqrt(clamp(1 - ((0.18 - s) / 0.3) ** 2)) : (1 - ((s - 0.18) / 0.82) ** 1.25)); if (W < 0.35) continue; const d = 1 - Math.abs(v - c) / W; if (d > 0) heat = Math.max(heat, 0.16 + 1.15 * d * (1 - 0.62 * clamp(s))); else heat = Math.max(heat, 0); }
      for (const k of licks) { const e = Math.hypot((u - k.u) / 1.7, v - k.v); if (k.r > 0.6 && e < k.r) heat = Math.max(heat, 0.16 + 0.5 * (1 - e / k.r)); }
      if (heat > 0.16) put(x, y, clamp((heat - 0.16) / 0.86) * (steps - 0.4) - 0.2);
    }
  } else if (q.kind === "jet") {
    // breath, a flamethrower, steam: clouds that leave a narrow mouth, open into a cone and cool
    const half = wide * 0.5, heat = new Float32Array(w * h).fill(-1);
    for (let i = 0; i < q.n; i++) {
      const p = fr(t * q.speed + i / q.n + 0.5 * rnd(i, q.seed) / q.n); if (gone(p)) continue; const u = long * 0.86 * p ** 0.85, r = half * (0.2 + 0.45 * p) * (p > 0.72 ? Math.sqrt(1 - (p - 0.72) / 0.28) : 1), v = (half - r) * 0.9 * (rnd(i, q.seed, 1) * 2 - 1) * p * Math.min(1, 0.5 + q.sway * 0.5) + q.sway * half * 0.12 * Math.sin(TAU * (p * 1.5 - t * q.speed)), [mx, my] = xy(u, v), R = r * 1.5; // drawn out along the stream
      const fit = (m: number, e: number, L: number) => m + (clamp(m, Math.min(e, L / 2), Math.max(L - e, L / 2)) - m) * Math.min(1, p * 3), cx = fit(mx, r * (1.4 * Math.abs(C) + 0.5 * Math.abs(S)) + 1, w), cy = fit(my, r * (1.4 * Math.abs(S) + Math.abs(C)) + 1, h); // never cut flat by its box
      for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(h - 1, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(w - 1, cx + R); x++) { const X = x + 0.5 - cx, Y = cy - y - 0.5, e = Math.hypot((X * C + Y * S) / 1.4, X * S - Y * C) / Math.max(0.8, r); if (e < 1) { const j = y * w + x; heat[j] = Math.max(heat[j], (1 - e * e * 0.85) * (1.22 - 0.85 * p) + 0.02); } }
    }
    for (let i = 0; i < w * h; i++) if (heat[i] >= 0.1) out[i] = clamp(Math.round((heat[i] - 0.1) * 1.05 * T), 0, T);
  } else if (q.kind === "smoke") {
    // puffs lit from the top left, small and dense where they are born, torn open before they vanish
    const R = wide * 0.36, L = [-0.52, 0.62, 0.59], z = new Float32Array(w * h).fill(-1e9);
    for (let i = 0; i < q.n; i++) {
      const p = fr(t * q.speed + i / q.n + 0.3 * rnd(i, q.seed) / q.n); if (gone(p)) continue; const u = long * (0.08 + 0.78 * p ** 0.85), v = q.sway * wide * 0.2 * p * Math.sin(TAU * (p * 1.1 + rnd(i, q.seed, 1))) + (rnd(i, q.seed, 2) - 0.5) * wide * 0.55 * Math.sqrt(p), r = R * (0.7 + 0.5 * rnd(i, q.seed, 3)) * (0.3 + 0.75 * Math.sqrt(p)) * (p > 0.6 ? 1 - ((p - 0.6) / 0.4) ** 1.6 : 1), [cx, cy] = xy(u, v); if (r < 0.8) continue;
      for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h) continue; const X = (x + 0.5 - cx) / r, Y = (cy - y - 0.5) / r, lump = 1 - 0.13 * (0.5 + 0.5 * Math.sin(5 * Math.atan2(Y, X) + i * 2)), e = Math.hypot(X, Y) / lump; if (e > 1) continue;
        const Z = Math.sqrt(1 - e * e), D = Z * r + 5 * rnd(i, q.seed, 4), j = y * w + x; if (D < z[j]) continue; z[j] = D; const l = X * L[0] + Y * L[1] + Z * L[2]; out[j] = clamp(Math.round((0.12 + 0.75 * clamp(l) + 0.12 * p) * T), 0, T);
      }
    }
  } else if (q.kind === "sparks") {
    for (let i = 0; i < q.n; i++) {
      const p = fr(t * q.speed + rnd(i, q.seed)), sp = 0.55 + 0.75 * rnd(i, q.seed, 1), an = (rnd(i, q.seed, 2) - 0.5) * 1.5 * Math.max(0.2, q.sway), at = (g: number): [number, number] => { const U = long * sp * g * Math.cos(an), V = long * sp * g * Math.sin(an) * 0.7, [X, Y] = xy(U, V); return [X, Y + 0.75 * h * g * g * (S > -0.5 ? 0.55 : 0)]; };
      if (p > 0.94 || gone(p)) continue; const k = clamp((1 - p) * 1.25) * T, len = Math.max(1, q.size * (1 - p)), [x, y] = at(p), [x0, y0] = at(Math.max(0, p - 0.05 * len)), m = Math.ceil(Math.max(Math.abs(x - x0), Math.abs(y - y0))), M = Math.min(m, Math.ceil(len));
      for (let g = M; g >= 0; g--) put(x + ((x0 - x) * g) / Math.max(1, m), y + ((y0 - y) * g) / Math.max(1, m), k - g * 1.2, g === 0);
    }
  } else if (q.kind === "bolt") {
    // strikes, holds for a frame, breaks up: a new path every strike
    const f = Math.floor(fr(t) * q.frames + 1e-6), beat = Math.max(2, Math.round(q.frames / Math.max(1, q.speed))), strike = Math.floor(f / beat), age = (f % beat) / beat, sd = q.seed + strike * 17;
    const path = (A: [number, number], B: [number, number], rough: number, key: number): [number, number][] => { let l = [A, B]; for (let d = 0, r = rough; d < 5; d++, r *= 0.55) l = l.flatMap((p, i) => { const e = l[i + 1]; if (!e) return [p]; const k = (rnd(i, d, sd + key) - 0.5) * 2 * r, L = Math.hypot(e[0] - p[0], e[1] - p[1]) || 1; return [p, [(p[0] + e[0]) / 2 - ((e[1] - p[1]) / L) * k, (p[1] + e[1]) / 2 + ((e[0] - p[0]) / L) * k] as [number, number]]; }); return l; };
    const line = (l: [number, number][], wd: number, k: number, gap: number) => l.forEach((p, i) => { const e = l[i + 1]; if (!e || rnd(i, 9, sd) < gap) return; const m = Math.max(1, Math.ceil(Math.max(Math.abs(e[0] - p[0]), Math.abs(e[1] - p[1])))); for (let g = 0; g <= m; g++) for (let b = 0; b < wd; b++) { const x = p[0] + ((e[0] - p[0]) * g) / m, y = p[1] + ((e[1] - p[1]) * g) / m; put(x + (Math.abs(S) >= 0.7 ? b - (wd - 1) / 2 : 0), y + (Math.abs(S) >= 0.7 ? 0 : b - (wd - 1) / 2), k, false); } });
    if (age < 0.75) {
      const main = path(xy(0, 0), xy(long * 0.96, (rnd(1, 2, sd) - 0.5) * wide * 0.3), wide * 0.26 * q.sway, 0), gap = age < 0.4 ? 0 : 0.45, wd = Math.max(1, Math.round(q.size * (age < 0.2 ? 1.4 : 1)));
      const arms = Array.from({ length: q.n }, (_, i) => { const at = Math.floor(main.length * (0.15 + 0.6 * rnd(i, 3, sd))), p = main[at], s = rnd(i, 4, sd) < 0.5 ? -1 : 1, L = long * (0.16 + 0.2 * rnd(i, 5, sd)); return path(p, [p[0] + (C + s * S * 0.8) * L, p[1] - (S - s * C * 0.8) * L], L * 0.22, 40 + i); });
      for (const l of [main, ...arms]) line(l, wd + 2, age < 0.4 ? T * 0.35 : 0, gap); for (const l of arms) line(l, 1, T * 0.75, gap); line(main, wd, age < 0.4 ? T : T * 0.6, gap);
    }
  } else if (q.kind === "burst") {
    // a flash, balls of fire that open into a ring, then dark smoke with holes
    const R = Math.min(w, h) / 2 - 0.5, p = clamp(t * (q.frames / Math.max(1, q.frames - 1))), open = 1 - (1 - p) ** 2.4;
    const balls = Array.from({ length: q.n }, (_, i) => { const an = (i / q.n) * TAU + rnd(i, q.seed) * 0.9, far = R * open * (0.42 + 0.3 * rnd(i, q.seed, 1)), late = 0.16 * rnd(i, q.seed, 2), g = clamp((p - late) / (1 - late)); return { x: ox + Math.cos(an) * far, y: oy - Math.sin(an) * far - 0.1 * h * p * p, r: R * 0.52 * Math.min(1, g * 5) * (1 - g ** 1.7) * (0.7 + 0.5 * rnd(i, q.seed, 3)), g }; });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d0 = Math.hypot(x + 0.5 - ox, y + 0.5 - oy); let heat = p < 0.16 && d0 < R * (0.35 + 2.6 * p) ? 1.15 - 0.4 * (d0 / R) : -1; let cover = false;
      for (const b of balls) { const e = b.r > 0.7 ? Math.hypot(x + 0.5 - b.x, y + 0.5 - b.y) / b.r : 2; if (e < 1) { cover = true; heat = Math.max(heat, (1 - 0.75 * e * e) * (1.25 - 1.55 * b.g) + 0.12 * (1 - e)); } }
      if (heat < 0 && !cover) continue; if (d0 < R * 1.05 * clamp((p - 0.42) / 0.58) ** 0.9 * 0.8) continue; // it is hollow by then
      put(x, y, clamp(heat) * T);
    }
  } else { // fall: rain, snow, leaves, ash, dust; the picture tiles in both directions
    const vx = C, vy = -S, turns = Math.max(1, Math.round(q.speed));
    for (let i = 0; i < q.n; i++) {
      const near = rnd(i, q.seed, 3), k = near < 0.4 ? 0.3 * T : near < 0.8 ? 0.65 * T : T, y0 = rnd(i, q.seed, 1) * h, x0 = rnd(i, q.seed, 2) * w, run = turns * (near < 0.4 ? 1 : 2), wobble = q.sway * 3 * Math.sin(TAU * (t + rnd(i, q.seed, 4)));
      // it moves whole pictures per loop; a slant becomes whole pictures too, so the loop closes
      const dy = Math.sign(vy || 1) * (Math.abs(vy) > 0.2 ? run : 0) * h * t, dx = Math.round((Math.abs(vy) > 0.2 ? (vx / Math.abs(vy)) * run * h : Math.sign(vx) * run * w) / w) * w * t, L = Math.max(1, Math.round(q.size * (0.6 + 0.6 * near)));
      const sl = Math.hypot(dx, dy) || 1, ux = t ? dx / sl : vx, uy = t ? dy / sl : vy; for (let g = 0; g < L; g++) { const X = x0 + dx + wobble - ux * g, Y = y0 + dy - uy * g; put(((X % w) + w) % w, ((Y % h) + h) % h, k - (g > L * 0.6 ? 1 : 0), false); }
    }
  }
  // no lone cells at the edges of flames and clouds
  if (q.kind === "fire" || q.kind === "jet" || q.kind === "smoke" || q.kind === "burst") for (let i = 0; i < w * h; i++) { const x = i % w, nb = [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w].filter((j) => j >= 0 && j < w * h).map((j) => out[j]); const full = nb.filter((v) => v >= 0).length; if (out[i] >= 0 && !full) out[i] = -1; else if (out[i] < 0 && full === 4) out[i] = Math.min(...nb); else if (out[i] >= 0 && nb.length === 4 && !nb.includes(out[i]) && full === 4) out[i] = nb.sort((a, b) => a - b)[1]; }
  return Array.from({ length: h }, (_, y) => Array.from(out.subarray(y * w, (y + 1) * w), (v) => (v < 0 ? "." : String(v))).join(""));
}
/** How bright the effect is right now, about 1: lamps and glows that take it as source breathe with it. */
export const fxPower = (q: Fx, t: number, on = 1): number => on * (q.kind === "bolt" ? (fr((Math.floor(t * q.frames + 1e-6) / Math.max(2, Math.round(q.frames / Math.max(1, q.speed))))) < 0.4 ? 1.25 : 0.35) : q.kind === "burst" ? 1.3 * (1 - t) : 1 + 0.16 * loopNoise(t, q.speed * 2, q.seed));
export const readFx = (props: Record<string, string>): Fx | null => (props.fx ? (JSON.parse(props.fx) as Fx) : null);
export function checkFx(q: Fx): void { if (q.w < 4 || q.h < 4 || q.w > 512 || q.h > 512) throw new ArtError(`an effect is 4x4 to 512x512, not ${q.w}x${q.h}`, { hint: "size=WxH" }); }
