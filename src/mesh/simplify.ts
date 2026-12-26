// Fewer triangles for the same form: edges are folded away in the order of the harm it does (quadric error metric,
// Garland and Heckbert 1997). `far` is how far the skin may move, in texels.

import { V3 } from "../core/sculpt.js";
import type { Tri } from "./forms.js";

export function simplify(pos: V3[], tris: Tri[], far: number, least = 0, /** never folded into something else */ group?: (v: number) => number): { pos: V3[]; tris: Tri[]; worst: number } {
  const n = pos.length, P = new Float64Array(n * 3), Q = new Float64Array(n * 10), W = new Float64Array(n), F = tris.map((t) => t.slice() as Tri), alive = new Uint8Array(F.length).fill(1), of: Set<number>[] = Array.from({ length: n }, () => new Set()), stamp = new Uint32Array(n), dead = new Uint8Array(n); pos.forEach((p, i) => P.set(p, i * 3)); let count = F.length, worst = 0;
  const plane = (i: number, a: number, b: number, c: number, d: number, w: number) => { const k = i * 10; Q[k] += w * a * a; Q[k + 1] += w * a * b; Q[k + 2] += w * a * c; Q[k + 3] += w * a * d; Q[k + 4] += w * b * b; Q[k + 5] += w * b * c; Q[k + 6] += w * b * d; Q[k + 7] += w * c * c; Q[k + 8] += w * c * d; Q[k + 9] += w * d * d; };
  const normal = (a: number, b: number, c: number) => { const A = a * 3, B = b * 3, C = c * 3, x = P[B] - P[A], y = P[B + 1] - P[A + 1], z = P[B + 2] - P[A + 2], u = P[C] - P[A], v = P[C + 1] - P[A + 1], w = P[C + 2] - P[A + 2]; return [y * w - z * v, z * u - x * w, x * v - y * u]; };
  const edges = new Map<number, number>(); // how many triangles share it; one = an open edge
  F.forEach((t, i) => { for (const v of t) of[v].add(i); const m = normal(...t), l = Math.hypot(...m) || 1e-12, a = m[0] / l, b = m[1] / l, c = m[2] / l, d = -(a * P[t[0] * 3] + b * P[t[0] * 3 + 1] + c * P[t[0] * 3 + 2]); for (const v of t) { plane(v, a, b, c, d, l / 6); W[v] += l / 6; } for (let k = 0; k < 3; k++) { const x = t[k], y = t[(k + 1) % 3], e = Math.min(x, y) * n + Math.max(x, y); edges.set(e, (edges.get(e) ?? 0) + 1); } });
  F.forEach((t) => { const m = normal(...t), l = Math.hypot(...m) || 1e-12; for (let k = 0; k < 3; k++) { const x = t[k], y = t[(k + 1) % 3]; if (edges.get(Math.min(x, y) * n + Math.max(x, y)) !== 1) continue; const e = [P[y * 3] - P[x * 3], P[y * 3 + 1] - P[x * 3 + 1], P[y * 3 + 2] - P[x * 3 + 2]], q = [e[1] * m[2] - e[2] * m[1], e[2] * m[0] - e[0] * m[2], e[0] * m[1] - e[1] * m[0]], L = Math.hypot(...q) || 1e-12, d = -(q[0] * P[x * 3] + q[1] * P[x * 3 + 1] + q[2] * P[x * 3 + 2]) / L, w = Math.hypot(...e) ** 2; void l; for (const v of [x, y]) plane(v, q[0] / L, q[1] / L, q[2] / L, d, w); } });
  // a heap of folds; old ones are recognized by their stamp
  let H: { c: number; a: number; b: number; s: number; x: number; y: number; z: number }[] = []; type Fold = (typeof H)[number];
  const up = (q: Fold) => { let i = H.length; H.push(q); while (i) { const p = (i - 1) >> 1; if (H[p].c <= q.c) break; H[i] = H[p]; i = p; } H[i] = q; }, pop = () => { const top = H[0], q = H.pop()!; if (H.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1].c < H[c].c) c++; if (H[c].c >= q.c) break; H[i] = H[c]; i = c; } H[i] = q; } return top; };
  const err = (a: number, b: number, x: number, y: number, z: number) => { const i = a * 10, j = b * 10, q = (k: number) => Q[i + k] + Q[j + k]; return q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9); };
  const plan = (a: number, b: number) => {
    if (group && group(a) !== group(b)) return; const i = a * 10, j = b * 10, q = (k: number) => Q[i + k] + Q[j + k], A = a * 3, B = b * 3, mx = (P[A] + P[B]) / 2, my = (P[A + 1] + P[B + 1]) / 2, mz = (P[A + 2] + P[B + 2]) / 2, r = 1e-3 * (W[a] + W[b]) + 1e-12; // it stays near the middle where the form leaves it free
    const a00 = q(0) + r, a01 = q(1), a02 = q(2), a11 = q(4) + r, a12 = q(5), a22 = q(7) + r, b0 = -q(3) + r * mx, b1 = -q(6) + r * my, b2 = -q(8) + r * mz, c0 = a11 * a22 - a12 * a12, c1 = a02 * a12 - a01 * a22, c2 = a01 * a12 - a02 * a11, det = a00 * c0 + a01 * c1 + a02 * c2; let x = mx, y = my, z = mz;
    if (Math.abs(det) > 1e-18) { x = (c0 * b0 + c1 * b1 + c2 * b2) / det; y = (c1 * b0 + (a00 * a22 - a02 * a02) * b1 + (a01 * a02 - a00 * a12) * b2) / det; z = (c2 * b0 + (a01 * a02 - a00 * a12) * b1 + (a00 * a11 - a01 * a01) * b2) / det; } const L = Math.hypot(P[A] - P[B], P[A + 1] - P[B + 1], P[A + 2] - P[B + 2]); if (!(Math.hypot(x - mx, y - my, z - mz) < L * 1.5 + 0.01)) { x = mx; y = my; z = mz; }
    let c = Math.max(0, err(a, b, x, y, z)); for (const [u, v, w] of [[P[A], P[A + 1], P[A + 2]], [P[B], P[B + 1], P[B + 2]]]) { const e = Math.max(0, err(a, b, u, v, w)); if (e < c) { c = e; x = u; y = v; z = w; } }
    up({ c: Math.sqrt(c / (W[a] + W[b] || 1e-12)) + 1e-4 * L, a, b, s: stamp[a] + stamp[b], x, y, z });
  };
  for (const e of edges.keys()) plan(Math.floor(e / n), e % n);
  while (H.length && count > least) {
    const q = pop(); if (q.c > far) break; const { a, b } = q; if (dead[a] || dead[b] || stamp[a] + stamp[b] !== q.s) continue;
    // no triangle may turn over or shrink to a needle, and the net stays one skin
    let ok = true, shared = 0; const ring = new Set<number>(), test = (v: number, w: number) => { for (const i of of[v]) { const t = F[i]; if (t.includes(w)) { if (v === a) shared++; continue; } const m = normal(...t), k = t.indexOf(v), was = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]; P[v * 3] = q.x; P[v * 3 + 1] = q.y; P[v * 3 + 2] = q.z; const o = normal(...t); P[v * 3] = was[0]; P[v * 3 + 1] = was[1]; P[v * 3 + 2] = was[2]; void k; const L = Math.hypot(...m), M = Math.hypot(...o); if (M < 1e-5 || m[0] * o[0] + m[1] * o[1] + m[2] * o[2] < 0.35 * L * M) { ok = false; return; } } };
    test(a, b); if (ok) test(b, a); if (!ok) continue; for (const i of of[a]) for (const v of F[i]) ring.add(v); let both = 0; const seen = new Set<number>(); for (const i of of[b]) for (const v of F[i]) if (v !== a && v !== b && !seen.has(v)) { seen.add(v); if (ring.has(v)) both++; } if (both !== shared) continue;
    P[a * 3] = q.x; P[a * 3 + 1] = q.y; P[a * 3 + 2] = q.z; for (let k = 0; k < 10; k++) Q[a * 10 + k] += Q[b * 10 + k]; W[a] += W[b]; dead[b] = 1; stamp[a]++; worst = q.c;
    for (const i of of[b]) { const t = F[i]; if (t.includes(a)) { alive[i] = 0; count--; for (const v of t) if (v !== b) of[v].delete(i); } else { t[t.indexOf(b)] = a; of[a].add(i); } } of[b].clear();
    const next = new Set<number>(); for (const i of of[a]) for (const v of F[i]) if (v !== a) next.add(v); for (const v of next) plan(a, v);
  }
  H = []; const id = new Map<number, number>(), out: V3[] = [], T: Tri[] = []; F.forEach((t, i) => { if (alive[i]) T.push(t.map((v) => { let k = id.get(v); if (k === undefined) { k = out.length; id.set(v, k); out.push([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]); } return k; }) as Tri); }); return { pos: out, tris: T, worst };
}
