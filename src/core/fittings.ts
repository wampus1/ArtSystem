// What is set into a wall or onto an axle: windows, doors, vents, wheels. A box for each of them comes out a little
// different every time, because its edges fall between pixels. Here the frame is laid on whole pixels first and the
// slope of the wall is added after, so ten equal windows are equal.

import { hash3 } from "./surface.js";

export const FITS = ["window", "door", "vent", "wheel", "dial", "tiles"] as const;
export type V = [number, number, number];
export interface FitSpec {
  kind: string; /** half width and half height, or radius and half thickness, in pixels */ a: number; b: number;
  bars: [number, number]; frame: number; form: string; lit: boolean; sill: boolean; n: number; /** dial: hour and minute; tiles: width and length of one, in pixels */ pair?: [number, number]; index: number; seed: number;
  /** letters for its pieces; what is not given takes the letter of the shape */ ink: Record<string, string>; letter: string;
}
/** what a pixel becomes: a letter with a tone relative to its base, or (no letter) the wall under it so many steps lighter */
export type Put = (x: number, y: number, d: number, letter: string, tone: number) => void;

/** `c` middle (x right, y DOWN, depth), `u` and `v` its axes in the picture for one pixel of length, `side` where light comes from (-1 left). */
export function fit(q: FitSpec, c: V, u: V, v: V, side: number, put: Put): void {
  if (q.kind === "wheel") { wheel(q, c, u, v, put); return; }
  if (q.kind === "dial") { dial(q, c, u, v, put); return; }
  if (q.kind === "tiles") { tiles(q, c, u, v, put); return; }
  const lu = Math.hypot(u[0], u[1]), W = Math.max(1, Math.round(2 * q.a * lu)), H = Math.max(1, Math.round(2 * q.b * Math.hypot(v[0], v[1]))), F = W < 5 ? 1 : Math.max(1, Math.round(q.frame));
  const each = (i0: number, i1: number, j0: number, j1: number, fn: (i: number, j: number, x: number, y: number, d: number) => void) => {
    const du = (i: number) => ((i + 0.5) / W) * 2 - 1, dv = (j: number) => 1 - ((j + 0.5) / H) * 2, dep = (i: number, j: number) => c[2] + u[2] * q.a * du(i) + v[2] * q.b * dv(j);
    if (Math.abs(v[0]) < 0.03 && Math.abs(u[0]) > 0.12) { // upright on an upright wall: columns, each on the slope
      const x0 = Math.round(c[0] - W / 2), k = u[1] / u[0], flip = u[0] < 0; for (let i = i0; i < i1; i++) { const x = x0 + i, top = Math.round(c[1] + k * (x + 0.5 - c[0]) - H / 2), I = flip ? W - 1 - i : i; for (let j = j0; j < j1; j++) fn(i, j, x, top + j, dep(I, j)); } return;
    }
    const U = [u[0] * q.a, u[1] * q.a], Q = [v[0] * q.b, v[1] * q.b], det = U[0] * Q[1] - U[1] * Q[0]; if (Math.abs(det) < 0.4) return; const R = Math.ceil(Math.hypot(...U) + Math.hypot(...Q)) + 2;
    for (let y = Math.floor(c[1] - R); y <= c[1] + R; y++) for (let x = Math.floor(c[0] - R); x <= c[0] + R; x++) { const X = x + 0.5 - c[0], Y = y + 0.5 - c[1], s = (X * Q[1] - Y * Q[0]) / det, t = (U[0] * Y - U[1] * X) / det, i = Math.floor(((s + 1) / 2) * W), j = Math.floor(((1 - t) / 2) * H); if (i >= i0 && i < i1 && j >= j0 && j < j1) fn(i, j, x, y, dep(i, j)); }
  };
  const inside = (i: number, j: number): boolean => { if (i < 0 || j < 0 || i >= W || j >= H) return false; if (q.form === "round") return ((i + 0.5) / W - 0.5) ** 2 + ((j + 0.5) / H - 0.5) ** 2 <= 0.25; if (q.form === "arch") { const r = W / 2, x = i + 0.5 - r; return j + 0.5 >= Math.min(r, H / 2) * (1 - Math.sqrt(Math.max(0, 1 - (x / r) ** 2))) - 0.2; } return true; };
  const fr = q.ink.frame || q.letter, door = q.kind === "door", edge = (i: number, j: number) => { for (let k = 1; k <= F; k++) if (!inside(i - k, j) || !inside(i + k, j) || !inside(i, j - k) || (!door && !inside(i, j + k))) return true; return false; };
  const iw = W - 2 * F, ih = H - (door ? F : 2 * F), shade = (i: number, j: number) => (j === F || (side < 0 ? edge(i - 1, j) : edge(i + 1, j)) ? 1 : 0);
  const cut = (n: number, size: number) => Array.from({ length: Math.max(0, n - 1) }, (_, k) => Math.round(((k + 1) * (size - (n - 1))) / n) + k), cx = cut(q.bars[0], iw), cy = cut(q.bars[1], ih);
  // somebody sits behind some of them
  const guest = q.ink.inside && iw >= 4 && hash3(q.index, 3, q.seed) < 0.55 ? (() => { const w = Math.max(2, Math.round(iw * 0.34)), sh = Math.min(iw, w + 2 * Math.max(1, Math.round(w * 0.45))), x = Math.round((iw - w) * (0.25 + 0.5 * hash3(q.index, 5, q.seed))), y = Math.round(ih * (0.36 + 0.2 * hash3(q.index, 7, q.seed))); return { x, y, w, h: Math.max(2, Math.round(w * 1.15)), sh }; })() : null;
  const pane = (a: number, b: number, i: number, j: number): [string, number] => {
    const g = q.ink.glass && door ? q.ink.glass : q.letter;
    if (guest) { const y = b - guest.y, x = a - guest.x, o = (guest.sh - guest.w) / 2, round = guest.w > 3 && (y === 0 || y === guest.h - 1) ? 1 : 0; if ((y >= 0 && y < guest.h && x >= round && x < guest.w - round) || (y >= guest.h && x >= -o + (y === guest.h && guest.sh > 4 ? 1 : 0) && x < guest.w + o - (y === guest.h && guest.sh > 4 ? 1 : 0))) return [q.ink.inside, 0]; }
    if (q.lit) return [g, b < ih * 0.4 ? (shade(i, j) ? 1 : 2) : b < ih * 0.75 ? 1 : 0]; // the lamp hangs under the ceiling
    const d = a * (side < 0 ? 1 : -1) + b + (side < 0 ? 0 : iw), w = Math.max(1, Math.round(iw / 4)), s = Math.round(iw * 0.45); return [g, shade(i, j) ? -2 : d >= s && d < s + w ? 2 : d === s + w + 1 ? 1 : b > ih * 0.7 ? 0 : -1];
  };
  each(0, W, 0, H, (i, j, x, y, d) => {
    if (!inside(i, j)) return;
    if (edge(i, j)) { put(x, y, d, fr, j < F || (side < 0 ? i < F : i >= W - F) ? 1 : j >= H - F && !door ? 1 : 0); return; }
    const a = i - F, b = j - F;
    if (q.kind === "vent") { const m = b % 3; put(x, y, d, q.letter, m === 0 ? 1 : m === 1 ? 0 : -3); return; }
    if (door) {
      const X = [...cx, iw], Y = [...cy, ih], ci = X.findIndex((k) => a < k || k === iw), cj = Y.findIndex((k) => b < k || k === ih), x0 = ci ? X[ci - 1] + 1 : 1, x1 = X[ci] - (ci === X.length - 1 ? 2 : 1), y0 = cj ? Y[cj - 1] + 1 : 1, y1 = Y[cj] - (cj === Y.length - 1 ? 2 : 1), on = a >= x0 && a <= x1 && b >= y0 && b <= y1;
      if (q.ink.knob && a === (side < 0 ? iw - 1 : iw - 1) - (iw > 6 ? 1 : 0) && b === Math.round(ih * 0.56)) { put(x, y, d, q.ink.knob, 2); return; }
      if (on && q.ink.glass && cj === 0) { const [l, t] = pane(a, b, i, j); put(x, y, d, l, t); return; }
      put(x, y, d, q.letter, on && x1 - x0 > 1 && y1 - y0 > 1 ? (b === y0 || a === (side < 0 ? x0 : x1) ? -2 : b === y1 || a === (side < 0 ? x1 : x0) ? 1 : 0) : 0); return;
    }
    if (cx.includes(a) || cy.includes(b)) { put(x, y, d, fr, 0); return; }
    const [l, t] = pane(a, b, i, j); put(x, y, d, l, t);
  });
  if (q.sill && q.form !== "round") each(-1, W + 1, H, H + 2, (i, j, x, y, d) => (j === H ? put(x, y, d, fr, 2) : put(x, y, d, "", -1)));
}

function wheel(q: FitSpec, c: V, u: V, v: V, put: Put) {
  const R = q.a, det = u[0] * v[1] - u[1] * v[0]; if (Math.abs(det) < 0.12) return;
  const tire = Math.max(1.15, R * 0.17) / R, rim = tire + Math.max(1, R * 0.09) / R, hub = Math.max(0.2, 1.25 / R), n = q.n, B = Math.ceil(R) + 1, stretch = 1 / Math.max(0.35, Math.abs(det));
  for (let y = Math.floor(c[1] - B); y <= c[1] + B; y++) for (let x = Math.floor(c[0] - B); x <= c[0] + B; x++) {
    const X = x + 0.5 - c[0], Y = y + 0.5 - c[1], a = (X * v[1] - Y * v[0]) / det, b = (u[0] * Y - u[1] * X) / det, r = Math.hypot(a, b) / R; if (r > 1.02) continue;
    const d = c[2] + u[2] * a + v[2] * b, up = -Y / R, l = q.letter;
    if (r > 1 - tire) { put(x, y, d, q.ink.rim || l, up > 0.45 ? 1 : up < -0.5 ? -1 : 0); continue; }
    if (r > 1 - rim) { put(x, y, d, l, up > 0.2 ? 0 : 2); continue; } // the inner lip catches light below
    if (r < hub) { put(x, y, d, q.ink.hub || l, r * R < 0.8 && R >= 7 ? -2 : up > -0.05 ? 2 : 1); continue; }
    if (n > 1) { const g = Math.atan2(b, a), k = ((((g * n) / (2 * Math.PI)) % 1) + 1) % 1, off = Math.min(k, 1 - k) * ((2 * Math.PI) / n) * r * R; put(x, y, d, off < 0.62 * Math.max(1, stretch * 0.8) * Math.max(1, R / 12) ? l : q.ink.gap || l, off < 0.62 * Math.max(1, stretch * 0.8) * Math.max(1, R / 12) ? (up > 0 ? 1 : 0) : q.ink.gap ? 0 : -3); continue; }
    put(x, y, d, l, r > 0.62 - 1.1 / R && r < 0.62 ? -2 : up > 0.3 ? 1 : up < -0.35 ? -1 : 0);
  }
}

/** A clock face or a gauge: rim, marks, two hands. The hands are drawn as pixel lines, not as thin forms. */
function dial(q: FitSpec, c: V, u: V, v: V, put: Put) {
  const R = q.a, det = u[0] * v[1] - u[1] * v[0]; if (Math.abs(det) < 0.2) return; const cx = Math.floor(c[0]) + 0.5, cy = Math.floor(c[1]) + 0.5, B = Math.ceil(R) + 1, ink = q.ink.hand || q.letter, dark = q.ink.hand ? 0 : -3, rim = q.ink.rim;
  const at = (x: number, y: number) => { const X = x + 0.5 - cx, Y = y + 0.5 - cy; return [(X * v[1] - Y * v[0]) / det, (u[0] * Y - u[1] * X) / det]; };
  for (let y = Math.floor(cy - B); y <= cy + B; y++) for (let x = Math.floor(cx - B); x <= cx + B; x++) { const [a, b] = at(x, y), r = Math.hypot(a, b); if (r > R + 0.05) continue; const up = cy - y - 0.5; if (rim && r > R - Math.max(1.1, R * 0.14)) put(x, y, c[2], rim, up > R * 0.3 ? 2 : up < -R * 0.4 ? -1 : 0); else put(x, y, c[2], q.letter, r > R - Math.max(1.1, R * 0.14) - (rim ? 1 : 0) && up > 0 ? -1 : 0); }
  const P = (g: number, r: number): [number, number] => { const a = Math.sin(g) * r, b = Math.cos(g) * r; return [Math.floor(cx + u[0] * a + v[0] * b), Math.floor(cy + u[1] * a + v[1] * b)]; }, inner = R - (rim ? Math.max(1.1, R * 0.14) : 0.4), n = q.n || (R >= 9 ? 12 : R >= 5 ? 4 : 0);
  for (let k = 0; k < n; k++) { const [x, y] = P((2 * Math.PI * k) / n, inner - (R >= 9 ? 1.6 : 1.1)); put(x, y, c[2], ink, n > 4 && k % (n / 4) ? dark + 1 : dark); if (R >= 11 && !(k % (n / 4))) { const [X, Y] = P((2 * Math.PI * k) / n, inner - 2.6); put(X, Y, c[2], ink, dark); } }
  const [h, m] = q.pair ?? [Math.floor(hash3(q.index, 11, q.seed) * 12), Math.floor(hash3(q.index, 13, q.seed) * 12) * 5];
  for (const [g, l] of [[((h + m / 60) / 12) * 2 * Math.PI, 0.5], [(m / 60) * 2 * Math.PI, 0.78]]) { const [x1, y1] = P(g, inner * l), x0 = Math.floor(cx), y0 = Math.floor(cy), k = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= k; i++) put(Math.round(x0 + ((x1 - x0) * i) / (k || 1)), Math.round(y0 + ((y1 - y0) * i) / (k || 1)), c[2], ink, dark); }
}

/** Boards, tiles, bricks, cobbles laid on a face. They only shift the tones that are there, so the light on the face stays. */
function tiles(q: FitSpec, c: V, u: V, v: V, put: Put) {
  const det = u[0] * v[1] - u[1] * v[0]; if (Math.abs(det) < 0.03) return; const [A, B] = q.pair ?? [6, 6], X0 = Math.abs(u[0]) * q.a + Math.abs(v[0]) * q.b + 1, Y0 = Math.abs(u[1]) * q.a + Math.abs(v[1]) * q.b + 1, wide = (A * Math.abs(det)) / Math.hypot(v[0], v[1]), tall = (B * Math.abs(det)) / Math.hypot(u[0], u[1]), flatA = Math.abs(v[0]) > Math.abs(v[1]), flatB = Math.abs(u[0]) > Math.abs(u[1]);
  const seeA = wide >= 2.8, seeB = tall >= 2.4, loc = (x: number, y: number) => { const X = x + 0.5 - c[0], Y = y + 0.5 - c[1]; return [(X * v[1] - Y * v[0]) / det + q.a, q.b - (u[0] * Y - u[1] * X) / det]; };
  const cell = (x: number, y: number): [number, number, boolean] => { const [a, b] = loc(x, y), out = a < 0 || b < 0 || a > 2 * q.a || b > 2 * q.b; if (q.form === "boards") { const i = Math.floor(a / A); return [i, Math.floor(b / B + hash3(i, 1, q.seed)), out]; } const j = Math.floor(b / B), f = q.form === "bricks" ? (j & 1) / 2 : q.form === "cobble" ? (j & 1) / 2 + 0.35 * hash3(j, 2, q.seed) : 0; let i = Math.floor(a / A + f); if (q.form === "cobble") { const t = a / A + f - i; if (t < 0.32 * (hash3(i, j, q.seed) - 0.5)) i--; else if (t > 1 + 0.32 * (hash3(i + 1, j, q.seed) - 0.5)) i++; } return [i, j, out]; };
  for (let y = Math.floor(c[1] - Y0); y <= c[1] + Y0; y++) for (let x = Math.floor(c[0] - X0); x <= c[0] + X0; x++) {
    const [i, j, out] = cell(x, y); if (out) continue; const [a, b] = loc(x, y), d = c[2] + u[2] * (a - q.a) + v[2] * (q.b - b), R = cell(x + 1, y), D = cell(x, y + 1), L = cell(x - 1, y), T = cell(x, y - 1), k = hash3(i, j, q.seed + 5);
    const ra = seeA && (flatA ? D : R)[0] !== i, rb = seeB && (flatB ? D : R)[1] !== j, up = (seeB && flatB && T[1] !== j) || (seeA && flatA && T[0] !== i), alt = q.ink.alt && (i + j) & 1;
    let g = k < 0.24 ? -1 : k > 0.93 ? 1 : 0; if (q.form === "square" || q.form === "checker") g = k < 0.12 ? -1 : 0; if (q.form === "checker" && !q.ink.alt && (i + j) & 1) g -= 2;
    if ((ra || rb) && q.form !== "checker") g = -2; else if (q.form !== "checker" && (up || (q.form === "boards" && seeA && wide >= 5 && L[0] !== i && k > 0.4)) && g >= 0 && tall >= 4) g = 1;
    else if (q.form === "boards" && g === 0 && hash3(Math.floor(a / 1.3), Math.floor((b + 31 * i) / (A * 1.6)), q.seed) < 0.09) g = -1;
    if (g || alt) put(x, y, d, alt ? q.ink.alt : "", g);
  }
}
