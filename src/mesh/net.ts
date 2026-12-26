// Flesh to triangles: bodies melt into each other, so their skin is found in the distance field. Space is asked in
// blocks, and only blocks the skin passes through are looked at closely.

import { inner3, Solid, V3 } from "../core/sculpt.js";
import type { Tri } from "./forms.js";

const B = 8;
/** The skin of these forms as a net of cells `h` wide; every point lies ON the skin, on its edges too. */
export function net(list: Solid[], h: number): { pos: V3[]; tris: Tri[] } {
  const { field, sdPrims } = inner3, lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9]; for (const o of list) if (!o.cuts) for (const q of [...o.prims, ...(o.hosts ?? []).flatMap((k) => (k.cuts ? [] : k.prims))]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q.bc[k] - q.br); hi[k] = Math.max(hi[k], q.bc[k] + q.br); }
  const S = B * h, n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k] + 4 * h) / S)), o0 = lo.map((v) => v - 2 * h - 0.137 * h), dim = n.map((v) => v * B + 1), pos: V3[] = [], tris: Tri[] = [], M = B + 1;
  if (!n.every((v) => v > 0 && v < 400)) return { pos, tris };
  const blocks = new Map<number, { v: Float32Array; l: Solid[] }>(), bk = (i: number, j: number, k: number) => (k * n[1] + j) * n[0] + i, reach = S * 0.87;
  // first in cubes of four blocks, then block by block: only the forms near a place are asked there
  const close = (l: Solid[], c: V3, r: number) => l.filter((o) => { const d = Math.hypot(o.c[0] - c[0], o.c[1] - c[1], o.c[2] - c[2]); return d < o.R + r + o.k + 1 && (o.R < r || o.hosts || sdPrims(o, c[0], c[1], c[2], r + o.k + 2) < r + o.k + 1); }), G = 4;
  for (let K = 0; K < n[2]; K += G) for (let J = 0; J < n[1]; J += G) for (let I = 0; I < n[0]; I += G) {
    const C: V3 = [o0[0] + (I + G / 2) * S, o0[1] + (J + G / 2) * S, o0[2] + (K + G / 2) * S], some = close(list, C, reach * G); if (!some.some((o) => !o.cuts)) continue;
    for (let k = K; k < Math.min(n[2], K + G); k++) for (let j = J; j < Math.min(n[1], J + G); j++) for (let i = I; i < Math.min(n[0], I + G); i++) {
      const c: V3 = [o0[0] + (i + 0.5) * S, o0[1] + (j + 0.5) * S, o0[2] + (k + 0.5) * S], l = close(some, c, reach); if (!l.some((o) => !o.cuts) || Math.abs(field(l, ...c)) > reach * 1.25 + 0.6) continue;
      const v = new Float32Array(M * M * M); let neg = false, plus = false; const ask = (x: number, y: number, z: number) => field(l, o0[0] + (i * B + x) * h, o0[1] + (j * B + y) * h, o0[2] + (k * B + z) * h), T = (x: number, y: number, z: number) => (z * M + y) * M + x, safe = 2.6 * h;
      // every second place first; what lies between places far from the skin needs no question
      for (let z = 0; z < M; z += 2) for (let y = 0; y < M; y += 2) for (let x = 0; x < M; x += 2) { const f = ask(x, y, z); v[T(x, y, z)] = f; if (f < 0) neg = true; else plus = true; if (f < safe && f > -safe) neg = plus = true; }
      if (neg && plus) { neg = plus = false; for (let z = 0, t = 0; z < M; z++) for (let y = 0; y < M; y++) for (let x = 0; x < M; x++, t++) { if ((x | y | z) & 1) { let m = Infinity, s = 0; for (let c = z - (z & 1); c <= z + (z & 1); c += 2) for (let b = y - (y & 1); b <= y + (y & 1); b += 2) for (let a = x - (x & 1); a <= x + (x & 1); a += 2) { const f = v[T(a, b, c)]; if (Math.abs(f) < m) { m = Math.abs(f); s = f; } } v[t] = m > safe ? s : ask(x, y, z); } if (v[t] < 0) neg = true; else plus = true; } }
      if (neg && plus) blocks.set(bk(i, j, k), { v, l });
    }
  }
  const cell = new Map<number, number>(), ck = (x: number, y: number, z: number) => (z * dim[1] + y) * dim[0] + x, at = (x: number, y: number, z: number): V3 => [o0[0] + x * h, o0[1] + y * h, o0[2] + z * h];
  const slope = (l: Solid[], p: V3): V3 => { const e = h * 0.35, a = field(l, p[0] + e, p[1] - e, p[2] - e), b = field(l, p[0] - e, p[1] - e, p[2] + e), c = field(l, p[0] - e, p[1] + e, p[2] - e), d = field(l, p[0] + e, p[1] + e, p[2] + e), g: V3 = [a - b - c + d, -a - b + c + d, -a + b - c + d], L = Math.hypot(...g) || 1; return [g[0] / L, g[1] / L, g[2] / L]; };
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], corner = (k: number): V3 => [k & 1, (k >> 1) & 1, (k >> 2) & 1], hot: { key: number; b: number; x: number; y: number; z: number; v: number[] }[] = [];
  for (const [key, q] of blocks) { const bi = key % n[0], bj = Math.floor(key / n[0]) % n[1], bz = Math.floor(key / n[0] / n[1]);
    for (let z = 0; z < B; z++) for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) {
      const t = (z * M + y) * M + x, v = [q.v[t], q.v[t + 1], q.v[t + M], q.v[t + M + 1], q.v[t + M * M], q.v[t + M * M + 1], q.v[t + M * M + M], q.v[t + M * M + M + 1]]; let m = 0; for (let i = 0; i < 8; i++) if (v[i] < 0) m |= 1 << i; if (m === 0 || m === 255) continue;
      const X = bi * B + x, Y = bj * B + y, Z = bz * B + z, mid: V3 = [0, 0, 0], pts: V3[] = []; for (const [a, b] of E) if (v[a] < 0 !== v[b] < 0) { const f = v[a] / (v[a] - v[b]), A = corner(a), C = corner(b); pts.push([X + A[0] + (C[0] - A[0]) * f, Y + A[1] + (C[1] - A[1]) * f, Z + A[2] + (C[2] - A[2]) * f]); }
      for (const p of pts) for (let k = 0; k < 3; k++) mid[k] += p[k] / pts.length; let p = at(...mid);
      // the skin turns sharply here: the point goes where the faces around it meet
      const N = pts.map((q0) => slope(q.l, at(...q0))), turnMin = Math.min(...N.map((a) => a[0] * N[0][0] + a[1] * N[0][1] + a[2] * N[0][2]));
      if (turnMin < 0.8) { const c0 = p.slice() as V3, P = pts.map((v0) => at(...v0)); for (let it = 0; it < 12; it++) { const s: V3 = [0, 0, 0]; P.forEach((v0, i) => { const e = (v0[0] - p[0]) * N[i][0] + (v0[1] - p[1]) * N[i][1] + (v0[2] - p[2]) * N[i][2]; for (let k = 0; k < 3; k++) s[k] += (e * N[i][k]) / P.length; }); for (let k = 0; k < 3; k++) p[k] += s[k] * 1.4 + (c0[k] - p[k]) * 0.02; } const A = at(X, Y, Z); for (let k = 0; k < 3; k++) p[k] = Math.max(A[k] - h * 0.1, Math.min(A[k] + h * 1.1, p[k])); }
      for (let it = 0; it < 2; it++) { const f = field(q.l, ...p); if (Math.abs(f) < 0.02 * h) break; const g = slope(q.l, p), s = Math.max(-0.6 * h, Math.min(0.6 * h, f)); p = [p[0] - g[0] * s, p[1] - g[1] * s, p[2] - g[2] * s]; }
      cell.set(ck(X, Y, Z), pos.length); pos.push(p); hot.push({ key, b: 0, x: X, y: Y, z: Z, v });
    } }
  // four cells around every edge the skin crosses make two triangles
  for (const q of hot) for (const [ax, other, du, dv] of [[0, 1, 1, 2], [1, 2, 2, 0], [2, 4, 0, 1]]) {
    const a = q.v[0] < 0, b = q.v[other] < 0; if (a === b) continue; const s = [q.x, q.y, q.z], c = (u: number, v: number) => { const t = s.slice(); t[du] -= u; t[dv] -= v; return cell.get(ck(t[0], t[1], t[2])); }, p0 = c(0, 0), p1 = c(1, 0), p2 = c(1, 1), p3 = c(0, 1); void ax; if (p0 === undefined || p1 === undefined || p2 === undefined || p3 === undefined) continue;
    const D = (i: number, j: number) => (pos[i][0] - pos[j][0]) ** 2 + (pos[i][1] - pos[j][1]) ** 2 + (pos[i][2] - pos[j][2]) ** 2, put = (i: number, j: number, k: number) => { if (i !== j && j !== k && i !== k) tris.push(a ? [i, j, k] : [i, k, j]); };
    if (D(p0, p2) <= D(p1, p3)) { put(p0, p1, p2); put(p0, p2, p3); } else { put(p0, p1, p3); put(p1, p2, p3); } }
  return { pos, tris };
}
