// What of a model a player bumps into. Shapes typed in by hand never fit: a stall gets a box for its counter and none for
// its posts, a dog none at all. Here they come out of the model itself, so they are where the model is, and turn and
// open with it.
//
// Things: upright boxes, found by filling a grid and gathering its cells, then drawn in to what really lies in them.
// Whoever bends (people, beasts): one upright post, or a longer one with round ends for a body on four legs. Boxes for
// every finger would catch on every door frame.

import { V3 } from "../core/sculpt.js";
import type { Model } from "./model.js";

/** x0, y0, z0, x1, y1, z1 in metres, in the space of the file: +Y up, +Z forward. */
export type Box = [number, number, number, number, number, number];
/** x0, z0, x1, z1 and how high it lies there: h + gx * x + gz * z. */
export type Slope = [number, number, number, number, number, number, number];
export interface Body { /** the two ends on the ground, x and z */ a: [number, number]; b: [number, number]; r: number; y0: number; y1: number }
export interface Shapes { boxes: Box[]; /** what turns or slides by itself, with the place of its node at rest */ parts: { node: string; bone: number; boxes: Box[] }[]; /** what one walks up without steps */ slopes?: Slope[]; body?: Body }

/** A surface as cells: which are touched, and how far what is in them reaches. */
function fill(tris: [V3, V3, V3][], C: V3, lo: V3, n: V3, rooms: boolean) {
  const [X, Y, Z] = n, on = new Uint8Array(X * Y * Z), lap = new Float32Array(X * Y * Z * 6); for (let i = 0; i < lap.length; i += 6) { lap[i] = lap[i + 1] = lap[i + 2] = 1e9; lap[i + 3] = lap[i + 4] = lap[i + 5] = -1e9; }
  const put = (x: number, y: number, z: number) => { const a = Math.min(X - 2, Math.max(1, Math.floor((x - lo[0]) / C[0]) + 1)), b = Math.min(Y - 2, Math.max(1, Math.floor((y - lo[1]) / C[1]) + 1)), c = Math.min(Z - 2, Math.max(1, Math.floor((z - lo[2]) / C[2]) + 1)), i = (c * Y + b) * X + a, k = i * 6; on[i] = 1; if (x < lap[k]) lap[k] = x; if (y < lap[k + 1]) lap[k + 1] = y; if (z < lap[k + 2]) lap[k + 2] = z; if (x > lap[k + 3]) lap[k + 3] = x; if (y > lap[k + 4]) lap[k + 4] = y; if (z > lap[k + 5]) lap[k + 5] = z; };
  for (const [a, b, c] of tris) { const l = Math.max(...[0, 1, 2].map((k) => (Math.max(a[k], b[k], c[k]) - Math.min(a[k], b[k], c[k])) / C[k])), s = Math.max(1, Math.ceil(l / 0.7)); for (let i = 0; i <= s; i++) for (let j = 0; j <= s - i; j++) { const u = i / s, v = j / s, w = 1 - u - v; put(a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v); } }
  // what the air outside can't reach is inside of something. A room stays a room
  const seen = new Uint8Array(X * Y * Z), go = (from: number, mark: number[]) => { const l = [from]; seen[from] = 1; while (l.length) { const i = l.pop()!; mark.push(i); const x = i % X, y = Math.floor(i / X) % Y, z = Math.floor(i / X / Y); for (const [k, ok] of [[i - 1, x > 0], [i + 1, x < X - 1], [i - X, y > 0], [i + X, y < Y - 1], [i - X * Y, z > 0], [i + X * Y, z < Z - 1]] as [number, boolean][]) if (ok && !on[k] && !seen[k]) { seen[k] = 1; l.push(k); } } };
  go(0, []); if (rooms) for (let i = 0; i < on.length; i++) { if (on[i] || seen[i]) continue; const l: number[] = []; go(i, l); let x0 = X, x1 = 0, y0 = Y, y1 = 0, z0 = Z, z1 = 0; for (const k of l) { const x = k % X, y = Math.floor(k / X) % Y, z = Math.floor(k / X / Y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    if (Math.min(x1 - x0, z1 - z0) * C[0] > 1 && (y1 - y0) * C[1] > 1.2) continue; for (const k of l) { on[k] = 1; const x = k % X, y = Math.floor(k / X) % Y, z = Math.floor(k / X / Y); lap.set([lo[0] + (x - 1) * C[0], lo[1] + (y - 1) * C[1], lo[2] + (z - 1) * C[2], lo[0] + x * C[0], lo[1] + y * C[1], lo[2] + z * C[2]], k * 6); } }
  return { on, lap };
}
const span = (tris: [V3, V3, V3][]) => { const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9]; for (const t of tris) for (const p of t) for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; } return { lo, hi }; };

function boxesOf(tris: [V3, V3, V3][], cell: number): Box[] {
  const { lo, hi } = span(tris), C: V3 = [cell, Math.min(cell, 0.07), cell], n = [0, 1, 2].map((k) => Math.floor((hi[k] - lo[k]) / C[k]) + 3) as V3, [X, Y, Z] = n /* heights finer: a floor must not rise to the plinth around it */, { on, lap } = fill(tris, C, lo, n, true), used = on.slice(), out: Box[] = [], S = [1, X, X * Y], N = [X, Y, Z];
  const grow = (from: number, order: number[]): { at: number[]; to: number[]; v: number } => { const at = [from % X, Math.floor(from / X) % Y, Math.floor(from / X / Y)], to = [...at]; for (const k of order) { const [p, q] = [0, 1, 2].filter((a) => a !== k); for (const way of [1, -1]) for (;;) { const e = way > 0 ? to[k] + 1 : at[k] - 1; if (e < 0 || e >= N[k]) break; let ok = true; for (let a = at[p]; ok && a <= to[p]; a++) for (let b = at[q]; b <= to[q]; b++) if (!used[e * S[k] + a * S[p] + b * S[q]]) { ok = false; break; } if (!ok) break; if (way > 0) to[k] = e; else at[k] = e; } } return { at, to, v: (to[0] - at[0] + 1) * (to[1] - at[1] + 1) * (to[2] - at[2] + 1) }; };
  for (let i = 0; i < used.length; i++) { if (!used[i]) continue; const g = [[0, 2, 1], [2, 0, 1], [1, 0, 2], [1, 2, 0]].map((o) => grow(i, o)).reduce((a, b) => (b.v > a.v ? b : a)), box: Box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let z = g.at[2]; z <= g.to[2]; z++) for (let y = g.at[1]; y <= g.to[1]; y++) for (let x = g.at[0]; x <= g.to[0]; x++) { const c = (z * Y + y) * X + x; used[c] = 0; for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], lap[c * 6 + k]); box[k + 3] = Math.max(box[k + 3], lap[c * 6 + k + 3]); } } out.push(box); }
  // two boxes that make one, now that they are drawn in
  for (let again = true; again;) { again = false; for (let i = 0; i < out.length && !again; i++) for (let j = i + 1; j < out.length; j++) { const a = out[i], b = out[j], e = C[1] * 0.3; let same = 0, meet = 0, axis = -1; for (let k = 0; k < 3; k++) { if (Math.abs(a[k] - b[k]) < e && Math.abs(a[k + 3] - b[k + 3]) < e) same++; else if (a[k] <= b[k + 3] + e && b[k] <= a[k + 3] + e) { meet++; axis = k; } } if (same === 3 || (same === 2 && meet === 1 && axis >= 0)) { out[i] = a.map((v, k) => (k < 3 ? Math.min(v, b[k]) : Math.max(v, b[k]))) as Box; out.splice(j, 1); again = true; break; } } }
  return out;
}
/** Ramps, roofs, banks. A row of boxes is a stair, so the planes that slope up are kept as they are, for the feet: the largest first, with everything
 *  that lies in the same plane, as few upright rectangles. */
function slopesOf(tris: [V3, V3, V3][], out: Slope[]) {
  type T = { p: [V3, V3, V3]; n: V3; a: number }; const all: T[] = []; let V = 0;
  for (const p of tris) { const [a, b, c] = p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(x[0], x[1], x[2]); if (!l) continue; V += a[0] * x[0] + a[1] * x[1] + a[2] * x[2]; all.push({ p, n: [x[0] / l, x[1] / l, x[2] / l], a: l / 2 }); }
  const s = V < 0 ? -1 : 1; let left = all.filter((q) => { const y = q.n[1] * s; return y > 0.48 && y < 0.9982; }).map((q) => ({ ...q, n: q.n.map((v) => v * s) as V3 })).sort((a, b) => b.a - a.a);
  for (let tries = 0; tries < 60 && left.length && out.length < 120; tries++) {
    let n = left[0].n, at = left[0].p[0], got: T[] = [], rest: T[] = [];
    for (let k = 0; k < 2; k++) { got = []; rest = []; const d = n[0] * at[0] + n[1] * at[1] + n[2] * at[2]; for (const q of left) (q.n[0] * n[0] + q.n[1] * n[1] + q.n[2] * n[2] > 0.93 && q.p.every((v) => Math.abs(v[0] * n[0] + v[1] * n[1] + v[2] * n[2] - d) < 0.025) ? got : rest).push(q);
      const m: V3 = [0, 0, 0], c: V3 = [0, 0, 0]; let A = 0; for (const q of got) { A += q.a; for (let i = 0; i < 3; i++) { m[i] += q.n[i] * q.a; c[i] += ((q.p[0][i] + q.p[1][i] + q.p[2][i]) / 3) * q.a; } } if (!A) break; const l = Math.hypot(...m); n = m.map((v) => v / l) as V3; at = c.map((v) => v / A) as V3; }
    left = got.length ? rest : left.slice(1); const area = got.reduce((a, q) => a + q.a, 0); if (area < 0.12) { if (left.length && left[0].a < 0.002 && tries > 20) break; continue; }
    const gx = -n[0] / n[1], gz = -n[2] / n[1], h = at[1] - gx * at[0] - gz * at[2]; if (Math.hypot(gx, gz) < 0.06) continue;
    const { lo, hi } = span(got.map((q) => q.p)); for (let g = Math.max(0.06, Math.min(hi[0] - lo[0], hi[2] - lo[2]) / 60); ; g *= 1.5) {
      const X = Math.floor((hi[0] - lo[0]) / g) + 1, Z = Math.floor((hi[2] - lo[2]) / g) + 1, on = new Uint8Array(X * Z), l: Slope[] = [];
      for (const { p: [a, b, c] } of got) { const m = Math.min(400, Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[2] - a[2]), Math.hypot(c[0] - a[0], c[2] - a[2]), Math.hypot(c[0] - b[0], c[2] - b[2])) / g / 0.6) || 1); for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { const u = i / m, v = j / m, w = 1 - u - v; on[Math.floor((a[2] * w + b[2] * u + c[2] * v - lo[2]) / g) * X + Math.floor((a[0] * w + b[0] * u + c[0] * v - lo[0]) / g)] = 1; } }
      for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) { if (!on[z * X + x]) continue; let e = x, f = z; const row = (r: number) => { for (let i = x; i <= e; i++) if (!on[r * X + i]) return false; return true; }; while (e + 1 < X && on[z * X + e + 1]) e++; while (f + 1 < Z && row(f + 1)) f++; for (let r = z; r <= f; r++) on.fill(0, r * X + x, r * X + e + 1); l.push([lo[0] + x * g, lo[2] + z * g, Math.min(hi[0], lo[0] + (e + 1) * g), Math.min(hi[2], lo[2] + (f + 1) * g), h, gx, gz]); }
      if (l.length > 16 && g < 0.4) continue; out.push(...l.filter((q) => (q[2] - q[0]) * (q[3] - q[1]) > 0.004)); break; }
  }
}
/** The post around whoever bends: where most of the height is filled. Arms held out, wings, tails and staffs are not in the way. */
function bodyOf(tris: [V3, V3, V3][]): Body {
  const { lo, hi } = span(tris), tall = hi[1] - lo[1], cell = Math.max(0.02, Math.min(tall, hi[0] - lo[0] + 0.1, hi[2] - lo[2] + 0.1) / 28), n = [0, 1, 2].map((k) => Math.floor((hi[k] - lo[k]) / cell) + 3) as V3, [X, Y, Z] = n, { on } = fill(tris, [cell, cell, cell], lo, n, true), p: { x: number; z: number; lo: number; hi: number }[] = [];
  const count = new Uint16Array(X * Z); for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) if (on[(z * Y + y) * X + x]) count[z * X + x]++;
  const most = [...count].sort((a, b) => b - a)[Math.floor([...count].filter((v) => v).length * 0.04)] || 1, core = (x: number, z: number) => x >= 0 && z >= 0 && x < X && z < Z && count[z * X + x] >= most * 0.42;
  for (let z = 0; z < Z; z++) for (let x = 0; x < X; x++) { if (!core(x, z) || [core(x - 1, z), core(x + 1, z), core(x, z - 1), core(x, z + 1)].filter(Boolean).length < 2) continue; let a = Y, b = 0; for (let y = 0; y < Y; y++) if (on[(z * Y + y) * X + x]) { a = Math.min(a, y); b = y; } p.push({ x: lo[0] + (x - 0.5) * cell, z: lo[2] + (z - 0.5) * cell, lo: lo[1] + (a - 1) * cell, hi: lo[1] + b * cell }); }
  if (p.length < 3) return { a: [(lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2], b: [(lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2], r: Math.min(hi[0] - lo[0], hi[2] - lo[2]) / 2, y0: lo[1], y1: hi[1] };
  const mx = p.reduce((a, q) => a + q.x, 0) / p.length, mz = p.reduce((a, q) => a + q.z, 0) / p.length; let xx = 0, zz = 0, xz = 0; for (const q of p) { xx += (q.x - mx) ** 2; zz += (q.z - mz) ** 2; xz += (q.x - mx) * (q.z - mz); }
  const t = 0.5 * Math.atan2(2 * xz, xx - zz), u = [Math.cos(t), Math.sin(t)], ends = (d: number[]) => { const l = p.map((q) => (q.x - mx) * d[0] + (q.z - mz) * d[1]).sort((a, b) => a - b); return [l[Math.floor(l.length * 0.02)] - cell / 2, l[Math.ceil(l.length * 0.98) - 1] + cell / 2]; }, L = ends(u), W = ends([-u[1], u[0]]), r = Math.min(W[1] - W[0], L[1] - L[0]) / 2, w = (W[0] + W[1]) / 2, c = (L[0] + L[1]) / 2, half = Math.max(0, (L[1] - L[0]) / 2 - r) , far = half < r * 0.35 ? 0 : half, at = (s: number): [number, number] => [mx + u[0] * (c + s) - u[1] * w, mz + u[1] * (c + s) + u[0] * w];
  const top = p.map((q) => q.hi).sort((a, b) => a - b); return { a: at(-far), b: at(far), r: far ? r : r + half / 2, y0: lo[1], y1: top[Math.floor(top.length * 0.97)] };
}
/** place: the way from the sculpt into the file. */
export function shapesOf(m: Model, place: (v: V3) => V3, room = false): Shapes {
  const by = new Map<number, [V3, V3, V3][]>(); for (const p of m.parts) { if (p.look === "thin" && !m.skinned) continue; const pos = p.pos.map(place), k = m.skinned ? 0 : p.bone; if (!by.has(k)) by.set(k, []); const l = by.get(k)!; for (const t of p.tris) l.push([pos[t[0]], pos[t[1]], pos[t[2]]]); }
  if (m.skinned && !room) return { boxes: [], parts: [], body: bodyOf([...by.values()].flat()) };
  const out: Shapes = { boxes: [], parts: [] };
  // grass, flowers, corn: thinner than a thumb all over. Whoever walks into them walks on
  let V = 0, A = 0, top = -1e9, low = 1e9; for (const l of by.values()) for (const [a, b, c] of l) { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; A += Math.hypot(...x) / 2; V += (a[0] * x[0] + a[1] * x[1] + a[2] * x[2]) / 6; top = Math.max(top, a[1], b[1], c[1]); low = Math.min(low, a[1], b[1], c[1]); } if (Math.abs(2 * V) < 0.028 * A && top - low < 1.6 && !room) return out;
  for (const [k, tris] of by) {
    const { lo, hi } = span(tris), size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), cap = Math.min(hi[0] - lo[0], hi[2] - lo[2]) > 4.5 ? 480 : size > 4 ? 90 : size > 1.4 ? 30 : size > 0.5 ? 12 : 4; let cell = Math.max(0.03, Math.min(0.12, size / 24)), l = boxesOf(tris, cell);
    while (l.length > cap && cell < size / 5) { cell *= 1.25; l = boxesOf(tris, cell); }
    l = l.filter((b) => Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) > 0.05 && (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]) + (b[4] - b[1]) * Math.max(b[3] - b[0], b[5] - b[2]) * 0.01 > 2e-6); if (!l.length) continue;
    if (k) out.parts.push({ node: m.bones[k].name, bone: k, boxes: l }); else { out.boxes = l; const s: Slope[] = []; if (Math.min(hi[0] - lo[0], hi[2] - lo[2]) > 0.3) slopesOf(tris, s); if (s.length) out.slopes = s; }
  }
  return out;
}
export const shapesText = (s: Shapes): string => { const r = (v: number) => +v.toFixed(2); if (s.body) { const l = Math.hypot(s.body.a[0] - s.body.b[0], s.body.a[1] - s.body.b[1]); return `  solid: ${l > 0.01 ? `a body ${r(l + 2 * s.body.r)} m long and ${r(2 * s.body.r)} m wide` : `a post of ${r(s.body.r)} m radius`}, ${r(s.body.y1 - s.body.y0)} m high, goes where it goes`; } const n = s.boxes.length + s.parts.reduce((a, p) => a + p.boxes.length, 0); return n ? `  solid: ${n} box${n > 1 ? "es" : ""} taken from the model${s.parts.length ? `; ${s.parts.map((p) => p.node).slice(0, 6).join(", ")} move${s.parts.length > 1 ? "" : "s"} with the part` : ""}` : "  solid: nothing here is in the way (leaves and thin cloth let a player through)"; };
