// One skin over a row of cross-sections: a trunk, a leg, a skull, a foot. Balls that melt into each other leave a groove
// wherever two of them meet and look inflated everywhere else; a skin over sections has neither. Every section says how
// far the skin lies above, below and beside a line, so its numbers can be read off a side view and a front view.
//
// Two neighbors share the plane that halves the angle between them. That is why the skin runs through a bent knee
// without a gap, at rest and in every pose.

type V3 = [number, number, number];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]), unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1)), cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A cross-section: its middle, which way is up on it, and how far the skin is up, down and to the sides. */
export interface Ring { c: V3; up: V3; r: V3 }
/** Two neighbors, laid out flat for the inner loop. */
export interface Loft { F: Float64Array; /** the farthest the skin is from the line */ far: number; A: Ring; B: Ring }

/** More sections between the given ones, along a curve through them. */
export function curved(R: Ring[], per: number): Ring[] {
  if (R.length < 3 || per < 2) return R; const out: Ring[] = [];
  for (let i = 0; i + 1 < R.length; i++) { const a = R[Math.max(0, i - 1)], b = R[i], c = R[i + 1], d = R[Math.min(R.length - 1, i + 2)];
    for (let q = 0; q < per; q++) { const t = q / per, t2 = t * t, t3 = t2 * t, h1 = 2 * t3 - 3 * t2 + 1, h2 = (t3 - 2 * t2 + t) * 0.4, h3 = -2 * t3 + 3 * t2, h4 = (t3 - t2) * 0.4, go = (g: (r: Ring) => V3): V3 => [0, 1, 2].map((k) => h1 * g(b)[k] + h2 * (g(c)[k] - g(a)[k]) + h3 * g(c)[k] + h4 * (g(d)[k] - g(b)[k])) as V3; const lo = (k: number) => 0.8 * Math.min(b.r[k], c.r[k]); out.push({ c: go((r) => r.c), up: unit(go((r) => r.up)), r: go((r) => r.r).map((v, k) => Math.max(lo(k), v)) as V3 }); } }
  out.push(R[R.length - 1]); return out;
}
/** `edge`: 0 round, 1 eight flat faces. `cap`: how far the two ends bulge, in parts of their own thickness. */
export function lofted(R: Ring[], edge: number, cap: [number, number]): Loft[] {
  const n = R.length, U = R.slice(1).map((r, i) => unit(sub(r.c, R[i].c))), at = R.map((r, i) => { const a = U[Math.max(0, i - 1)], b = U[Math.min(n - 2, i)], s = add(a, b); let N = len(s) > 0.3 ? unit(s) : b; const up0 = sub(r.up, mul(N, dot(r.up, N))), up = len(up0) > 0.05 ? unit(up0) : unit(cross(N, Math.abs(N[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])); return { N, up, side: cross(N, up) }; });
  return U.map((_, i) => { const A = R[i], B = R[i + 1], a = at[i], b = at[i + 1], L = len(sub(B.c, A.c)) || 1e-3, steep = Math.max(...[0, 1, 2].map((k) => Math.abs(A.r[k] - B.r[k]))) / L, thin = (r: V3) => Math.min((r[0] + r[1]) / 2, r[2]), far = Math.max(...A.r, ...B.r);
    return { A, B, far, F: Float64Array.of(...A.c, ...B.c, ...a.N, ...b.N, ...a.up, ...b.up, ...a.side, ...b.side, ...A.r, ...B.r, edge, i ? 0 : Math.max(0.05, cap[0] * thin(A.r)), i < n - 2 ? 0 : Math.max(0.05, cap[1] * thin(B.r)), 1 / Math.hypot(1, steep)) }; });
}
/** How far a point is from the skin between two sections; `u` along, `a` around, for what is painted on it. */
export function loftDist(q: Loft, x: number, y: number, z: number): number {
  const F = q.F, ax = x - F[0], ay = y - F[1], az = z - F[2], sa = ax * F[6] + ay * F[7] + az * F[8], sb = (F[3] - x) * F[9] + (F[4] - y) * F[10] + (F[5] - z) * F[11];
  let t = sa <= 0 ? 0 : sb <= 0 ? 1 : sa / (sa + sb); if (sa <= 0 && sb <= 0) t = 0.5; const s = 1 - t, over = sa < 0 ? -sa : sb < 0 ? -sb : 0;
  const dx = ax - (F[3] - F[0]) * t, dy = ay - (F[4] - F[1]) * t, dz = az - (F[5] - F[2]) * t;
  let ux = F[12] * s + F[15] * t, uy = F[13] * s + F[16] * t, uz = F[14] * s + F[17] * t, wx = F[18] * s + F[21] * t, wy = F[19] * s + F[22] * t, wz = F[20] * s + F[23] * t; const lu = 1 / (Math.sqrt(ux * ux + uy * uy + uz * uz) || 1), lw = 1 / (Math.sqrt(wx * wx + wy * wy + wz * wz) || 1);
  const v = (dx * ux + dy * uy + dz * uz) * lu, w = Math.abs(dx * wx + dy * wy + dz * wz) * lw, R = v > 0 ? F[24] * s + F[27] * t : F[25] * s + F[28] * t, W = F[26] * s + F[29] * t, a = Math.abs(v) / R, b = w / W, e = F[30];
  const round = Math.sqrt(a * a + b * b); let gv = round > 1e-6 ? a / R / round : 1 / R, gw = round > 1e-6 ? b / W / round : 0, k = round;
  if (e > 0) { const c = (a + b) * 0.7, m = a > b ? (a > c ? a : c) : b > c ? b : c, hv = m === c ? 0.7 / R : m === a ? 1 / R : 0, hw = m === c ? 0.7 / W : m === b ? 1 / W : 0; k = round * (1 - e) + m * e; gv = gv * (1 - e) + hv * e; gw = gw * (1 - e) + hw * e; }
  const cap = sa < 0 ? F[31] : F[32];
  if (over > 0 && cap > 0) { const o = over / cap, K = Math.sqrt(k * k + o * o) || 1e-6, g = Math.sqrt((k * gv) ** 2 + (k * gw) ** 2 + (o / cap) ** 2) / K; return ((K - 1) / (g || 1)) * F[33]; }
  const d = ((k - 1) / (Math.sqrt(gv * gv + gw * gw) || 1)) * F[33]; return over > 0 ? (d > 0 ? Math.sqrt(d * d + over * over) : over) : d;
}
/** The same stretch, carried along by what it is fixed to. */
export function carriedLoft(q: Loft, p: (v: V3) => V3, d: (v: V3) => V3): Loft {
  const F = q.F.slice(), at = (i: number): V3 => [F[i], F[i + 1], F[i + 2]], ring = (r: Ring): Ring => ({ c: p(r.c), up: d(r.up), r: r.r }); for (let i = 0; i < 24; i += 3) F.set(i < 6 ? p(at(i)) : d(at(i)), i); return { F, far: q.far, A: ring(q.A), B: ring(q.B) };
}
