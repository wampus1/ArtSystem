// A cloak is not a board. Its seam lies on whoever wears it, from shoulder to shoulder, in every hollow and over every
// plate; what hangs below hangs free, and gives way where a back, a knee or an elbow comes against it. The sheet is
// solved anew in every pose, so it goes along with the body and never through it.

export type P3 = [number, number, number];
const add = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k], dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: P3) => Math.hypot(a[0], a[1], a[2]), unit = (a: P3): P3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Does it go up and come down again, like a towel over a shoulder? Then it has no seam to hang from. */
export const over = (l: P3[]): boolean => dot(unit(sub(l[1], l[0])), unit(sub(l[l.length - 1], l[l.length - 2]))) < -0.1;
/** `skin` tells how far a place is from the body, below zero inside. touch: how near the seam lies; clear: how far the rest keeps off. */
export function seat(rows: P3[][], skin: (p: P3) => number, o: { touch: number; clear: number; /** how far off a seam may be and still belong to the body */ reach: number; /** it is known to be worn */ worn?: boolean }): P3[][] | null {
  const N = rows.length - 1, K = rows[0].length - 1, mid = K >> 1; if (N < 1 || K < 2) return null;
  const slope = (p: P3): P3 => { const e = 0.4, g = (d: P3) => skin(add(p, d)), a = g([e, -e, -e]), b = g([-e, -e, e]), c = g([-e, e, -e]), d = g([e, e, e]); return unit([a - b - c + d, -a - b + c + d, -a + b - c + d]); };
  const down = rows.map((_, i) => unit(sub(rows[Math.min(N, i + 1)][mid], rows[Math.max(0, i - 1)][mid])));
  // which side of the cloth looks away from the body, row by row
  let last: P3 | undefined; const out = rows.map((r, i): P3 => { let n = unit(cross(sub(r[K], r[0]), down[i])); if (last) { if (dot(n, last) < 0) n = mul(n, -1); } else { let s = 0; for (const k of [1, mid, K - 1]) s += dot(slope(r[k]), n); if (s < 0) n = mul(n, -1); } return (last = n); });
  const far = rows[0].map(skin).sort((a, b) => a - b); if (!o.worn && far[K >> 1] > o.reach) return null;
  // --- the seam: every place of it goes on until it touches ---
  const flat = (v: P3, d: P3): P3 => sub(v, mul(d, dot(v, d))), way = 1.6 * o.reach, seam: (P3 | null)[] = rows[0].map((p0) => {
    for (const straight of [true, false]) { let p = p0, gone = 0; for (let n = 0; n < 40; n++) { const d = skin(p) - o.touch; if (Math.abs(d) < 0.06) return sub(p, p0); const u = straight ? out[0] : flat(slope(p), down[0]), l = len(u); if (l < 0.25) break; const step = d > 0 ? Math.max(0.05, d * 0.9) : Math.min(-0.05, d); p = sub(p, mul(u, step / l)); gone += Math.abs(step); if (gone > way) break; } }
    return null; });
  if (seam.every((s) => !s)) return null; const pull = seam.map((s, k): P3 => { if (s) return s; let a = k, b = k; while (a >= 0 && !seam[a]) a--; while (b <= K && !seam[b]) b++; return a < 0 ? seam[b]! : b > K ? seam[a]! : add(mul(seam[a]!, (b - k) / (b - a)), mul(seam[b]!, (k - a) / (b - a))); });
  const at = [0]; for (let i = 1; i <= N; i++) at.push(at[i - 1] + len(sub(rows[i][mid], rows[i - 1][mid]))); const L = at[N] || 1, t = at.map((v) => v / L);
  const X = rows.map((r, i) => r.map((p, k) => add(p, mul(pull[k], (1 - t[i]) ** 2.2))));
  // --- what hangs below keeps off the body ---
  const keep = t.map((v) => o.touch + (o.clear - o.touch) * Math.min(1, v / 0.18)), most = 2.2 * o.reach, push = (p: P3, i: number): number => { let g = 0; for (let n = 0; n < 24 && g < most; n++) { const d = skin(g ? add(p, mul(out[i], g)) : p) - keep[i]; if (d > -0.03) return g; g += Math.max(0.12, -d); } return g < most ? g : 0; };
  for (let pass = 0; pass < 3; pass++) {
    let any = false; const c = X.map((r, i) => r.map((p) => { const g = i ? push(p, i) : 0; if (g > 0.05) any = true; return g; }));
    for (let i = 1; i <= N; i++) for (let k = 0; k < K; k++) { const g = push(mul(add(add(X[i - 1][k], X[i - 1][k + 1]), add(X[i][k], X[i][k + 1])), 0.25), i); if (g > 0.05) { any = true; for (const [a, b] of [[i - 1, k], [i - 1, k + 1], [i, k], [i, k + 1]]) if (a) c[a][b] = Math.max(c[a][b], g); } }
    if (!any) break;
    // a knee makes a tent, not a dent
    for (let n = 0; n < 5; n++) { const w = c.map((r) => r.slice()); for (let i = 1; i <= N; i++) for (let k = 0; k <= K; k++) { const up = w[i - 1][k], dn = i < N ? w[i + 1][k] : w[i][k], l = k ? w[i][k - 1] : w[i][k], r = k < K ? w[i][k + 1] : w[i][k]; c[i][k] = Math.max(w[i][k], (l + r + up + dn) / 4, 0.8 * up * (i > 1 ? 1 : 0)); } }
    for (let i = 1; i <= N; i++) for (let k = 0; k <= K; k++) if (c[i][k] > 0) X[i][k] = add(X[i][k], mul(out[i], c[i][k])); }
  return X;
}

/** Where the cloth has its carriers in a mesh: shares of its length and its width. */
export const HEM = [0, 0.17, 0.42, 0.7, 1], WIDE = [-1, -0.5, 0, 0.5, 1];
/** Carriers of a sheet: a place and a turn for each, so that a mesh hung on them follows the solved sheet. */
export function carriers(rows: P3[][]): { p: P3; u: P3; d: P3; n: P3 }[] {
  const N = rows.length - 1, K = rows[0].length - 1, at = (t: number, w: number): P3 => { const i = Math.max(0, Math.min(N, t * N)), k = Math.max(0, Math.min(K, ((w + 1) / 2) * K)), a = Math.min(N - 1, Math.floor(i)), b = Math.min(K - 1, Math.floor(k)), f = i - a, g = k - b; return add(add(mul(rows[a][b], (1 - f) * (1 - g)), mul(rows[a + 1][b], f * (1 - g))), add(mul(rows[a][b + 1], (1 - f) * g), mul(rows[a + 1][b + 1], f * g))); };
  return HEM.flatMap((t) => WIDE.map((w) => { const u = unit(sub(at(t, Math.min(1, w + 0.3)), at(t, Math.max(-1, w - 0.3)))), d0 = sub(at(Math.min(1, t + 0.12), w), at(Math.max(0, t - 0.12), w)), n = unit(cross(u, d0)); return { p: at(t, w), u, d: cross(n, u), n }; }));
}
/** How much of each carrier a place of the sheet has: t down its length, w from edge to edge. */
export function shares(t: number, w: number): [number, number][] {
  const cut = (l: number[], v: number): [number, number][] => { let i = 0; while (i < l.length - 2 && v > l[i + 1]) i++; const f = Math.max(0, Math.min(1, (v - l[i]) / (l[i + 1] - l[i]))); return [[i, 1 - f], [i + 1, f]]; }, out: [number, number][] = [];
  for (const [i, a] of cut(HEM, t)) for (const [k, b] of cut(WIDE, w)) if (a * b > 0.002) out.push([i * WIDE.length + k, a * b]); return out;
}
