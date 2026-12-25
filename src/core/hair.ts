// Hair as a sculptor builds it: one mass over the skull, then clumps carved along the way it is combed, in
// tiers that overlap and end in points. Coordinates are those of the head (help portrait).

type Field = (x: number, y: number, z: number) => number;
export interface Carved { field: Field; /** light added at a point of the surface */ tone: Field; /** which clump: a line is drawn where this changes; /8 = the tier */ part: Field; lo: number; hi: number }
export interface HairPlan { part: number; len: number; fringe?: number; back: number; volume: number; w: number; wave: number; curl: number; rough: number; line: number; side: number; seed: number; brim: number; /** pixels per unit */ U: number; /** pointed ears need more room */ point?: number; /** behind which ear: -1 left in the picture, 1 right, 2 both, 0 none */ tuck: number }
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v), lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hash = (a: number, b: number, c = 0) => { let h = Math.imul(a * 374761393 + b * 668265263 + c * 1274126177, 1103515245); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

/** Clumps across c (units), tiers along t. ends: where each tier stops; the last one is the hem of the whole. */
function clumps(o: { w: number; ends: number[]; tooth: number; rough: number; seed: number; U: number; wave: number; flick: number }) {
  interface Cell { k: number; id: number; u: number; end: number; w: number }
  const at = (c0: number, t: number): Cell => {
    const c = c0 + o.wave * 0.75 * Math.sin(t * 0.62 + c0 * 0.25) * clamp((t - (o.wave > 0.8 ? 2 : 5)) / 6, 0, 1); let r: Cell | undefined;
    for (let k = 0; k < o.ends.length; k++) { const w = o.w * (1 + 0.12 * k), s = c / w + 0.5 * (k % 2) + 0.16 * Math.sin(c * 1.1 + o.seed + k * 2), id = Math.floor(s), u = (s - id) * 2 - 1, lean = 0.45 * (hash(id, k, o.seed) - 0.5), v = Math.min(1, Math.abs(u - lean) / (1 + Math.abs(lean))), end = o.ends[k] + o.tooth * (0.55 + 0.45 * o.rough) * (1 - v ** 1.25) * (0.65 + 0.7 * hash(id, k + 9, o.seed)) + (hash(id, k + 5, o.seed) - 0.5) * (2.4 * o.rough + (k < o.ends.length - 1 ? 4 : 0.6)); r = { k, id, u, end, w }; if (t < end || k === o.ends.length - 1) return r; }
    return r!;
  };
  const K = o.ends.length;
  return { at,
    high: (q: Cell, t: number) => (K - 1 - q.k) * 0.26 * clamp((q.end - t) / 1.6, 0.25, 1) + 0.36 * Math.min(1.3, q.w / 2) * (1 - q.u * q.u) * clamp(0.35 + t / 7, 0, 1) + o.flick * (0.25 + hash(q.id, 21 + q.k, o.seed)) * clamp((t - q.end + 3.4) / 3.4, 0, 1) ** 1.6 * (1 - Math.abs(q.u) ** 2),
    tone: (q: Cell, t: number, shine: number) => { // grooves run with the hair and thin out; the shine is one band, stepped from strand to strand
      const W = (q.w / 2) * o.U, n = W > 6 ? 3 : W > 3.2 ? 2 : W > 2 ? 1 : 0; let v = 0, strand = 0;
      for (let i = 0; i < n; i++) { const a = -0.6 + (1.2 * (i + 0.5)) / n + 0.24 * (hash(q.id, i, o.seed + q.k) - 0.5); if (q.u > a) strand = i + 1; const s0 = q.k ? o.ends[q.k - 1] - 1 : 1.2, L = q.end - s0, t0 = s0 + L * 0.35 * hash(q.id, i + 3, o.seed), t1 = t0 + L * (0.35 + 0.4 * hash(q.id, i + 6, o.seed)); if (t > t0 && t < t1 && Math.abs(q.u - a) * W < 0.62) v -= 0.26; }
      const from = shine + 0.5 * hash(q.id, 2, o.seed) + (strand % 2 ? 0.75 : 0) + 0.35 * hash(q.id * 7 + strand, 2, o.seed), to = from + 1.5 + 0.7 * hash(q.id * 7 + strand, 3, o.seed); if (v === 0 && t > from && t < to && Math.abs(q.u) < 0.86 && hash(q.id, 4, o.seed) > 0.14) v += t > from + 0.5 && t < to - 0.6 ? 0.42 : 0.26;
      return v + (hash(q.id, 11 + q.k, o.seed) - 0.5) * 0.1 - 0.14 * clamp(1 - (q.end - t) / 1.2, 0, 1); } };
}

const inPoly = (P: number[][], x: number, y: number) => { let d = 1e9, s = 1; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const ax = P[i][0], ay = P[i][1], ex = P[j][0] - ax, ey = P[j][1] - ay, wx = x - ax, wy = y - ay, t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1), 0, 1), bx = wx - ex * t, by = wy - ey * t; d = Math.min(d, bx * bx + by * by); const c1 = y >= ay, c2 = y < P[j][1], c3 = ex * wy > ey * wx; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s; } return s * Math.sqrt(d); };

export function carveHair(p: HairPlan, cranium: Field, head: Field, body: Field): Carved {
  const R = 6.8, back = p.back > 0.45, fringed = p.fringe !== undefined && !back, curly = p.curl >= 0.65, yEnd = 3.6 - p.len * 0.98, hang = yEnd < -2.6 && !curly && !back, px = back ? 0 : p.part * 4.2, zb = -4, zf = fringed ? 0.4 : 4.2, w = 2.7 * p.w, tEnd = R * (Math.PI / 2) + (3.1 - yEnd), hem = (t: number) => t;
  const lift = 0.35 + p.volume * (curly ? 1.5 : 1.15), ends = back ? [30] : [tEnd - (hang && p.len > 14 ? 3.5 : 2.6)]; // a lock runs unbroken from root to tip: tiers read as stacked blocks
  const C = clumps({ w, ends, tooth: back ? 4 : hang ? 6 : 3.4, rough: p.rough, seed: p.seed, U: p.U, wave: p.wave + (curly ? 0 : p.curl * 1.3), flick: back ? 0 : 0.35 + 1.5 * p.rough });
  // the face stays free: an opening with pointed locks along its edge
  const O: number[][] = [], jag = (i: number) => (hash(i, 31, p.seed) - 0.35) * (0.5 + 1.1 * p.rough), low = Math.min(yEnd - 6, -12), tall = p.line;
  { const top: number[][] = []; if (fringed) { const n = Math.max(3, Math.round(4.6 / p.w)), g = 9.6 / n; for (let i = 0; i <= n; i++) { const x = -4.8 + i * g; if (i) { const len = 1.15 + jag(i) + 0.4 * p.rough; top.push([x - g * (0.5 + 0.22 * Math.sign(x - g / 2 - px || 1)) + 0.25, p.fringe! - len * 0.75], [x - 0.03, p.fringe! + 0.75 + 0.3 * hash(i, 5, p.seed)]); } else top.push([x - 0.35, p.fringe! - 1.2]); } top.push([5.1, p.fringe! - 1.4]); }
    else if (back) top.push([-5.4, 1.2], [-4.9, p.line - 1.6], [-3, p.line - 0.2], [0, p.line - 0.55], [3, p.line - 0.2], [4.9, p.line - 1.6], [5.4, 1.2]);
    else { const X = clamp(px, -3.4, 3.4), h = tall + 0.5; const side = (g: number) => { const far = g > 0 ? 5.15 - X : 5.15 + X, S: number[][] = []; for (const [a, b] of [[0.18, 0.55], [0.42, 1.15], [0.66, 2.25], [0.86, 4.1]]) S.push([X + g * far * a, h - b * (h - 1.6) * 0.235]); S.splice(3, 0, [X + g * far * 0.74, h - 3.05 * (h - 1.6) * 0.235 - 0.55 * (0.4 + p.rough)], [X + g * far * 0.75, h - 2.2 * (h - 1.6) * 0.235]); return S; }; top.push(...side(-1).reverse(), [X, h], ...side(1)); }
    const cheek = curly || !hang ? 5.6 : 5.0; O.push(...top, [cheek, 0.4], [cheek - 0.1, -2.4], [cheek + 0.25, -5], [cheek + 0.1, low], [-cheek - 0.1, low], [-cheek - 0.25, -5], [-cheek + 0.1, -2.4], [-cheek, 0.4]); }
  const flow = (x: number, y: number, z: number): [number, number] => {
    if (back) return [Math.atan2(x, Math.max(0.2, y + 1.5)) * 6.4, Math.max(0, 5.5 - z) + Math.max(0, 3 - y) * 0.6];
    const k = clamp((y - 3) / 5, 0, 1), X = x - px * k, zc = clamp(z, zb, zf), low1 = hang ? clamp((-1 - y) / 8, 0, 1) : 0, Z = z - zc, az = Math.atan2(X, Z || 1e-6), s = X < 0 ? -1 : 1, r = Math.hypot(X, y - 3.1, Z + (1 - k) * 0), th = Math.acos(clamp((y - 3.1) / (r || 1), -1, 1));
    const tucked = p.tuck === 2 || p.tuck * s > 0; // tucked hair is combed back over the ear
    return [lerp(az * 4.6 + s * (zf - zc), s * (7.2 + (Math.abs(x) - 5) * 1.9), low1) - (tucked ? s * 0.75 * clamp(6.5 - y, 0, 8) : 0), y > 3.1 ? th * R : R * (Math.PI / 2) + 3.1 - y];
  };
  const ball = (x: number, y: number, z: number) => { // curls: rounds packed over the head, larger where W is
    const g = 2.7 * p.w; let best = 9, id = 0, vx = 0, vy = 0; const i0 = Math.round(x / g), j0 = Math.round(y / g), k0 = Math.round(z / g); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const i = i0 + a, j = j0 + b, k = k0 + c, n = i * 73 + j * 179 + k * 283, X = x - (i + (hash(n, 1, p.seed) - 0.5) * 0.7) * g, Y = y - (j + (hash(n, 2, p.seed) - 0.5) * 0.7) * g, Z = z - (k + (hash(n, 3, p.seed) - 0.5) * 0.7) * g, d = Math.hypot(X, Y, Z) / g; if (d < best) { best = d; id = n; vx = X / g; vy = Y / g; } } return { d: best, id, vx, vy }; };
  const base = (x: number, y: number, z: number) => { let d = Math.min(cranium(x, y, z), 9); if (hang && y < 5) { const f = clamp((3.4 - y) / 14, 0, 1), rx = 6.0 + (p.len > 14 ? 1.1 : -0.5) * f, rz = 5.9 - 0.6 * f, tube = (Math.hypot(x / rx, (z + 2.7) / rz) - 1) * rz * 0.95; d = smin(d, Math.max(tube, y - 3.4), 1.2 + 2.4 * clamp((1 - y) / 4, 0, 1)); } if (hang && yEnd < -9 && y < -8 && z > -4) { const f = clamp((-8 - y) / 9, 0, 1), a = Math.abs(x) - 5.9 - 0.8 * f; d = smin(d, Math.max(body(x, y, z) - 0.55 * clamp((-8 - y) / 4, 0, 1), Math.abs(a) - 1.8 * Math.sqrt(1 - clamp((yEnd + 5 - y) / 6.5, 0, 0.99)) * clamp(0.45 + (-8 - y) / 6, 0, 1)), 1.6); } if (y < 3 && d > -1 && d < 2.5) d = Math.min(d, head(x, y, z)); return d; };
  const field: Field = (x, y, z) => {
    const b = base(x, y, z); if (b > 4.5) return b - 2.2; const zc = 0.2 - 3.4 * clamp((-1.5 - y) / (hang ? 8 : 3), 0, 1), cut = z > zc ? -inPoly(O, x, y) : -9; if (cut > 2) return Math.max(b - 1.8, cut * 0.8);
    const [c, t] = flow(x, y, z), under = y > p.brim - 0.5, soft = clamp(0.35 - cut * 0.4, 0.3, 1), q = C.at(c, t); let h: number;
    if (curly) h = lift * soft * (under ? 0.15 : 1) + (under ? 0 : 1.35 * p.w * Math.sqrt(Math.max(0, 1 - (ball(x, y, z).d / 0.8) ** 2)) * (0.4 + 0.6 * soft)); else h = (lift * (y > 3 ? 1 : 0.8) + C.high(q, t)) * (under ? 0.2 : 1) * soft + 0.08;
    if (hang) h -= (0.5 + 0.5 * lift) * clamp(1 - (q.end - t) / 3.6, 0, 1) ** 1.5; let d = b - h; if (z > zc) d = smax(d, Math.min(cut, (z - zc) * 1.2), 0.18); if (p.tuck && x * p.tuck > 0 || p.tuck === 2) { const X = Math.abs(x); d = smax(d, Math.min(z + 2.1 + (1.7 + 1.8 * (p.point ?? 0)) * Math.max(0, 1 - ((y + 0.9 - 0.8 * (p.point ?? 0)) / (2.9 + 0.9 * (p.point ?? 0))) ** 2) - 0.35 * Math.max(0, -2 - y), 1.2 + 2 * (p.point ?? 0) * clamp((1 - z) / 2.5, 0, 1) + 0.5 * Math.max(0, z + 1) - y, X - 3.6), 0.35); } const over = back ? -3.6 - y : curly ? Math.min(yEnd, z < -0.5 ? -2.6 : 99) + 0.4 - y - 1.6 * (1 - ball(x, y, z).d / 0.8)  : Math.max(hem(t) - q.end, yEnd > -9 && z < 0 ? yEnd + 1.4 - y - 1.6 * Math.max(0, Math.abs(x) - 3.6) : -99); /* the nape is cut a little shorter, or single tips show behind the jaw */ if (over > -2) d = smax(d, over * (curly ? 0.7 : 0.4), 0.25); return d * 0.72;
  };
  return { field, lo: Math.min(yEnd - 4, back ? -5 : 0), hi: 12.5,
    tone: (x, y, z) => { if (curly) { const b = ball(x, y, z), r = Math.hypot(b.vx, b.vy), a = Math.atan2(b.vy, b.vx) / 6.283 + r * 1.6; return (b.vy < -0.08 && b.d > 0.4 ? -0.5 : b.d > 0.62 ? -0.2 : 0) + 0.3 * b.vy - 0.1 * b.vx + (p.w * 2.7 * p.U > 12 && r > 0.16 && ((a % 1) + 1) % 1 < 0.16 ? -0.18 : 0) + (b.vy > 0.08 && b.vy < 0.36 && b.vx < 0.05 && b.vx > -0.32 ? 0.26 : 0) + (hash(b.id, 8, 1) - 0.5) * 0.16; } const [c, t] = flow(x, y, z), q = C.at(c, t); return C.tone(q, t, back ? 3 : fringed ? 5.2 : 4.6); },
    part: (x, y, z) => { if (curly) return 0; const [c, t] = flow(x, y, z), q = C.at(c, t); return q.k * 8 + (((q.id % 7) + 7) % 7) + (!back && t < 2.5 + 5.5 * hash(q.id, 41, p.seed) ? 64 : 0); } };
}

/** A beard hangs from the jaw: thin along the cheeks, a mass of pointed clumps at the chin. */
export function carveBeard(o: { len: number; full: number; w: number; rough: number; wave: number; seed: number; U: number; open: number; flat?: number }, skin: Field, inside: Field): Carved {
  const C = clumps({ w: 2.1 * o.w, ends: o.len > 3 ? [6, 7.8 + o.len * 0.75] : [7.6 + o.len * 0.8], tooth: 1.3 + 0.12 * o.len, rough: o.rough, seed: o.seed, U: o.U, wave: o.wave, flick: 0 }), yb = -8.4 - o.open * 1.5;
  const flow = (x: number, y: number, z: number): [number, number] => [Math.atan2(x, Math.max(0.6, z + 1.5)) * 5.6 * (1 + 0.05 * Math.max(0, yb - y)), Math.abs(x) * 0.55 - y - 1.2];
  const field: Field = (x, y, z) => { const s = skin(x, y, z); if (s > 4 + o.len) return s - 2 - o.len; const [c, t] = flow(x, y, z), q = C.at(c, t), k = clamp((-4.5 - y) / 3, 0, 1), th = 0.22 + 0.3 * o.full + k * (0.25 + 0.05 * o.len) + C.high(q, t) * (0.35 + 0.65 * k) * (o.flat ?? 1); let d = s - th;
    const f = clamp((yb + 2.5 - y) / (o.len + 2.5), 0, 1), rx = lerp(3.9, 1.5, f ** 1.4), hangs = Math.max((Math.hypot(x / rx, (z - 2.6 + f * 0.9) / (rx * 0.8)) - 1) * rx * 0.75 - 0.3 * C.high(q, t), y - yb - 2.5); d = smin(d, hangs, 1.6); d = smax(d, inside(x, y, z) * 0.7, 0.35); return smax(d, (t - q.end) * 0.7, 0.3) * 0.75; };
  return { field, lo: yb - o.len - 2, hi: 2, tone: (x, y, z) => { const [c, t] = flow(x, y, z), q = C.at(c, t); return C.tone(q, t, 6.2) * 0.9; }, part: (x, y, z) => { const [c, t] = flow(x, y, z), q = C.at(c, t); return q.k * 8 + (((q.id % 7) + 7) % 7); } };
}

/** A tail or a braid of hair along a curve: bound at the root, full in the middle, ending in points. */
export function carveTail(o: { pts: number[][]; r: number; taper: number; n: number; seed: number; U: number; rough: number; bold?: number }): Carved {
  const P = o.pts, S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2])); const L = S[S.length - 1];
  const C = clumps({ w: Math.max(1.1, (o.r * 2) / 2.4) * (o.bold ?? 1), ends: [L - Math.min(2.4, 0.2 * L)], tooth: 2.6, rough: o.rough, seed: o.seed, U: o.U, wave: 0.12, flick: 0.4 });
  const near = (x: number, y: number, z: number) => { let d = 1e9, t = 0, c = 0; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], l2 = ex * ex + ey * ey + ez * ez || 1, k = clamp(((x - a[0]) * ex + (y - a[1]) * ey + (z - a[2]) * ez) / l2, 0, 1), dx = x - a[0] - ex * k, dy = y - a[1] - ey * k, dz = z - a[2] - ez * k, q = Math.hypot(dx, dy, dz); if (q < d) { d = q; t = S[i] + k * Math.sqrt(l2); const l = Math.hypot(ex, ey) || 1; c = Math.atan2((dx * ey - dy * ex) / l, dz) * o.r; } } return { d, t, c }; };
  const rad = (t: number) => { const f = t / L; return o.r * (0.62 + 0.38 * Math.sin(Math.min(1, f * 2.2) * 1.571)) * (f < o.taper ? 1 : Math.max(0.08, 1 - 0.8 * ((f - o.taper) / (1 - o.taper)) ** 1.4)); };
  const field: Field = (x, y, z) => { const n = near(x, y, z); if (n.d > o.r + 3) return n.d - o.r - 1; const q = C.at(n.c, n.t), r = rad(n.t); return smax(n.d - r - C.high(q, n.t) * 0.8, (n.t - q.end) * 0.7, 0.2) * 0.75; };
  return { field, lo: 0, hi: 0, tone: (x, y, z) => { const n = near(x, y, z), q = C.at(n.c, n.t); return C.tone(q, n.t, L * 0.2); }, part: (x, y, z) => { const n = near(x, y, z), q = C.at(n.c, n.t); return q.k * 8 + (((q.id % 7) + 7) % 7); } };
}

/** Loose strands: they cross the edge of the face and break the outline, which is what keeps a mass of hair from looking like a helmet. Points in head coordinates; z is found on the surface. */
export function strayLocks(p: HairPlan, amount: number): { p: number[][]; w: number; free?: boolean }[] {
  const out: { p: number[][]; w: number; free?: boolean }[] = [], r = (k: number) => hash(k, 57, p.seed), yEnd = 3.6 - p.len * 0.98, W = 0.42 + 0.3 * p.w, dir = p.part > 0 ? -1 : 1, hat = p.brim < 90; if (p.curl >= 0.65 || amount <= 0) return out;
  // in front of a free ear one thin lock hangs down; it stays clear of the eye
  if (p.back < 0.45) for (const g of [1, -1]) if (!hat && (p.tuck === 2 || p.tuck === g)) { const a = r(g + 2), tip = Math.max(yEnd - 1, -3.0 - 2.4 * r(g + 40)); out.push({ p: [[g * 4.9, 3.0], [g * 5.45, 1.4], [g * 5.4, (tip + 1.4) / 2], [g * (4.9 + 0.5 * a), tip]], w: W * 0.8 }); }
  // a lock over the forehead only when it is asked for
  if (p.back < 0.45 && !hat && p.fringe === undefined && amount > 0.7) { const X = Math.max(-3.2, Math.min(3.2, p.part * 4.2)); out.push({ p: [[X - dir * 0.2, p.line + 0.9], [X + dir * 1.2, p.line - 0.6], [X + dir * 1.9, p.line - 2.3], [X + dir * (1.5 + 0.8 * r(3)), 2.5 - 0.9 * r(4)]], w: W * 0.85 }); }
  const tufts = Math.round((1 + 4 * p.rough) * amount * 1.6); if (!hat) for (let i = 0; i < tufts; i++) { const a = (i + 0.3 + 0.5 * r(i + 70)) / tufts, x = (a * 2 - 1) * 5.4, y = 3.1 + 7.0 * Math.sqrt(Math.max(0, 1 - (x / 6.7) ** 2)), s = x < p.part * 4 ? -1 : 1; out.push({ free: true, p: [[x - s * 0.8, y - 0.5, -2], [x + s * 0.7, y + 0.35, -2], [x + s * (1.9 + 0.7 * r(i + 80)), y + 0.35 + (0.2 + 0.5 * p.rough) * r(i + 90) - 0.1 * Math.abs(x), -2]], w: W * 0.8 }); }
  if (p.back < 0.45 && yEnd < 1) for (const g of [1, -1]) for (let i = 0; i < Math.round(1 + 2 * p.rough * amount * 2); i++) { const y = Math.max(yEnd, -11) + 4.6 + 2.4 * i + r(i + 100 + g), x = 6.1 + (p.len > 14 ? 0.7 : 0); out.push({ free: true, p: [[g * (x - 0.5), y + 2.4, -1.5], [g * (x + 0.35), y, -1.3], [g * (x + 1.0 + 0.9 * p.rough + 0.4 * r(i + 110)), y - 1.9, -1.2]], w: W }); }
  return out;
}
