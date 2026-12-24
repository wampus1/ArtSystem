// Cloth, leather and plate as relief: heights that the lamp of the portrait lights, not strokes painted on.
// Coordinates are those of the shoulders (help portrait).

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const hash = (a: number, b: number, c = 0) => { let h = Math.imul(a * 374761393 + b * 668265263 + c * 1274126177, 1103515245); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
interface Fold { x: number; y: number; dx: number; dy: number; len: number; w: number; h: number; bend: number }
const made = new Map<string, Fold[]>();
/** Cloth is held at the shoulder and pinched at the armpit; from there folds fan out, widen and flatten. */
function foldsOf(seed: number, side: number, weight: number): Fold[] {
  const key = `${seed},${side},${weight}`, old = made.get(key); if (old) return old; const r = (k: number) => hash(seed, k, side), out: Fold[] = [];
  const add = (x: number, y: number, a: number, len: number, w: number, h: number, bend: number) => out.push({ x, y, dx: Math.sin(a), dy: -Math.cos(a), len, w, h, bend });
  for (let k = 0; k < 3; k++) add(3.4 + 1.1 * k, -11.4 - 1.5 * k - 0.5 * r(k), 1.15 - 0.2 * k + 0.25 * (r(k + 10) - 0.5), 4.5 + 4 * r(k + 20), (0.5 + 0.25 * r(k + 30)) * weight, 0.8 + 0.3 * r(k + 40), 0.045); // from the neck over the shoulder
  for (let k = 0; k < 4; k++) add(9.9 - 0.25 * k, -19.2 - 0.45 * k + 0.5 * r(k + 50), -(2.3 - 0.52 * k + 0.24 * r(k + 60)), 5 + 4 * r(k + 70), (0.55 + 0.3 * r(k + 80)) * weight, 0.9 + 0.3 * r(k + 90), -0.03 + 0.05 * r(k + 100)); // pinched at the armpit, running out over the chest
  for (let k = 0; k < 3; k++) add(10.6, -18.6 - 1.1 * k, 1.9 - 0.45 * k + 0.2 * r(k + 170), 2.6 + 1.8 * r(k + 180), (0.5 + 0.2 * r(k + 190)) * weight, 0.8, 0.05); // and out over the sleeve
  for (let k = 0; k < 2; k++) add(3.4 + 2.9 * k + r(k + 110), -15 - 2.2 * r(k + 120), 0.1 * (r(k + 130) - 0.5), 8 + 5 * r(k + 140), (0.7 + 0.4 * r(k + 150)) * weight, 0.6 + 0.25 * r(k + 160), 0.02); // hanging free
  if (made.size > 200) made.clear(); made.set(key, out); return out;
}
/** Height of the folds: a sharp valley with a soft ridge beside it. */
export function drape(x0: number, y: number, seed: number, weight: number): number {
  const s = x0 < 0 ? -1 : 1, x = Math.abs(x0); let v = 0;
  for (const f of foldsOf(seed, s, weight)) { const ex = x - f.x, ey = y - f.y, t = ex * f.dx + ey * f.dy; if (t < 0 || t > f.len) continue; const u = t / f.len, d = ex * f.dy - ey * f.dx - f.bend * t * t, w = f.w * (0.7 + 0.5 * u), q = d / w; if (q < -1.4 || q > 2.6) continue; const k = Math.min(1, u * 5) * Math.min(1, (1 - u) * 2.2) * f.h; v += k * w * -0.55 * Math.exp(-((q / 0.5) ** 2)) + k * w * 0.8 * Math.exp(-(((q - 0.95) / 0.62) ** 2)); }
  return v;
}
/** How deep in a crease a point lies, 0..1: creases are dark lines that swell and run out. */
export function crease(x0: number, y: number, seed: number, weight: number): number {
  const s = x0 < 0 ? -1 : 1, x = Math.abs(x0); let v = 0; for (const f of foldsOf(seed, s, weight)) { const ex = x - f.x, ey = y - f.y, t = ex * f.dx + ey * f.dy; if (t < 0 || t > f.len) continue; const u = t / f.len, d = ex * f.dy - ey * f.dx - f.bend * t * t; v = Math.max(v, 1 - Math.abs(d) / (0.36 * f.w * Math.sin(Math.PI * Math.min(1, u * 0.7 + 0.28)) * (1.15 - 0.55 * u) + 0.05)); } return v;
}
/** Light that relief adds: how much the surface leans toward the lamp. */
export function relit(h: (x: number, y: number) => number, x: number, y: number, L: number[], e = 0.16): number {
  const l = Math.hypot(L[0], L[1]) || 1, a = (L[0] / l) * e, b = (L[1] / l) * e; return ((h(x - a, y - b) - h(x + a, y + b)) / (2 * e)) * 0.62;
}
/** The rim of a piece, d units in from its edge: turned hem and seam, worn leather, rolled plate. Light to add. */
export function border(kind: "cloth" | "leather" | "metal", d: number, U: number, along: number, seed: number): number {
  if (d < 0 || U < 2) return 0; const px = d * U;
  if (kind === "cloth") { const at = Math.max(2.2, 0.95 * U); return U >= 2.6 && px > at && px < at + 1 ? -0.3 : px < at ? 0.07 : 0; }
  const worn = hash(Math.floor(along * 1.1), seed, 3); if (kind === "leather") return px < 1.1 && worn > 0.35 ? 0.34 : px > 2 && px < 3 ? -0.2 : 0;
  const roll = Math.max(1.4, 0.62 * U); return px < roll ? 0.26 : px < roll + 1 ? -0.4 : 0;
}
/** What a hand dots in, and where: along the turn of the light, hardly ever in the middle of an area. turn = how near the next tone is (-1..1, sign = which way). */
export function grain(surface: string, x: number, y: number, turn: number): number {
  const near = Math.abs(turn), to = Math.sign(turn);
  switch (surface) {
    case "weave": return near > 0.82 && (x + y) % 3 === 0 && (y & 1) === 0 ? to : 0;
    case "rough": return near > 0.7 && hash((x + (y >> 1)) >> 1, y >> 1, 5) > 0.7 ? to : hash(x >> 1, y, 9) > 0.99 ? -1 : 0;
    case "leather": { const a = Math.floor((x + y * 0.5) / 6), b = Math.floor(y / 5), v = y - b * 5, u = (x + y * 0.5) / 6 - a; return near > 0.72 && hash(x >> 1, y, 21) > 0.6 ? to : hash(a, b, 22) > 0.8 && v === ((hash(a, b, 23) * 5) | 0) && u < 0.6 ? -1 : 0; }
    default: return 0;
  }
}
