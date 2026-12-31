// Cutting. A tool is any body without a hollow (box, ball, post, cone, ramp), put anywhere and turned any way; what it goes
// through loses what lies inside of it. For what is solid that means smaller boxes, for the eye it means the faces outside
// the tool plus the faces of the tool that lie inside the thing. Works on blocks and on the triangles of any model.

import { at3, mul4 } from "./glb.js";

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], EPS = 1e-6, SKIN = 6e-4; // a tool is that much larger than told: one that ends flush with a wall goes through it
/** The faces of a tool standing on y = 0, each seen from outside. */
function faces(kind, v) {
  if (kind === "box") { const [x, h, z] = [v[0] / 2, v[1], v[2] / 2], p = (i, j, k) => [i ? x : -x, j ? h : 0, k ? z : -z]; return [[p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0)], [p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)], [p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)], [p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0)], [p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1)], [p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)]]; }
  if (kind === "ramp") { const [x, h, z] = [v[0] / 2, v[1], v[2] / 2]; return [[[-x, h, z], [x, h, z], [x, 0, -z], [-x, 0, -z]], [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]], [[-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z]], [[x, 0, z], [x, 0, -z], [x, h, z]], [[-x, 0, -z], [-x, 0, z], [-x, h, z]]]; }
  const n = 18, r = v[0], m = 9, rings = kind === "ball" ? Array.from({ length: m + 1 }, (_, i) => { const a = (Math.PI * i) / m; return [r * Math.sin(a), r - r * Math.cos(a)]; }) : kind === "post" ? [[0, 0], [r, 0], [r, v[1]], [0, v[1]]] : [[0, 0], [r, 0], [0, v[1]]], at = ([q, y], k) => [Math.sin((k / n) * 2 * Math.PI) * q, y, Math.cos((k / n) * 2 * Math.PI) * q], out = [];
  for (let i = 0; i + 1 < rings.length; i++) { const a = rings[i], b = rings[i + 1]; if (Math.abs(a[1] - b[1]) < 1e-9) { const l = Array.from({ length: n }, (_, k) => at(a[0] > b[0] ? a : b, k)); out.push(i ? l : l.reverse()); continue; } for (let k = 0; k < n; k++) { const l = []; if (a[0] > 1e-9) l.push(at(a, k), at(a, k + 1)); else l.push(at(a, k)); if (b[0] > 1e-9) l.push(at(b, k + 1), at(b, k)); else l.push(at(b, k)); out.push(l); } }
  return out;
}
const made = new WeakMap();
/** A tool as { kind, v, m } → its faces and planes where it is: { faces, planes: [[x, y, z, d]], lo, hi }. */
export function body(tool) {
  let b = made.get(tool); if (b) return b; const F = faces(tool.kind, tool.v), c = [0, F.reduce((s, f) => Math.max(s, ...f.map((p) => p[1])), 0) / 2, 0], grow = (p) => p.map((v, k) => v + Math.sign(Math.round((v - c[k]) * 1e6)) * SKIN); b = { faces: F.map((f) => f.map((p) => at3(tool.m, ...grow(p)))), planes: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }; made.set(tool, b);
  for (const f of b.faces) { const n = cross(sub(f[1], f[0]), sub(f[2], f[0])), l = Math.hypot(...n), u = n.map((v) => v / l); b.planes.push([...u, dot(u, f[0])]); for (const p of f) for (let k = 0; k < 3; k++) { b.lo[k] = Math.min(b.lo[k], p[k]); b.hi[k] = Math.max(b.hi[k], p[k]); } } return b;
}
export const moved = (tool, m) => ({ kind: tool.kind, v: tool.v, m: mul4(m, tool.m) });
const within = (b, p, e = 0) => { for (let k = 0; k < 3; k++) if (p[k] < b.lo[k] - e || p[k] > b.hi[k] + e) return false; for (const q of b.planes) if (q[0] * p[0] + q[1] * p[1] + q[2] * p[2] > q[3] + e) return false; return true; };
export const inside = (tool, p) => within(body(tool), p);
export const meets = (tool, lo, hi) => { const b = body(tool); return b.lo.every((v, k) => v < hi[k] - 3 * SKIN && b.hi[k] > lo[k] + 3 * SKIN); };

/** A flat shape cut by a plane: [what lies above it, what lies below]. A corner is an array whose first three numbers are its place; the rest goes along. */
function halves(p, q) {
  const s = p.map((v) => q[0] * v[0] + q[1] * v[1] + q[2] * v[2] - q[3]); if (s.every((v) => v <= EPS)) return [null, p]; if (s.every((v) => v >= -EPS)) return [p, null]; const a = [], b = [];
  for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length, u = p[i], w = p[j]; if (s[i] >= -EPS) a.push(u); if (s[i] <= EPS) b.push(u); if ((s[i] > EPS && s[j] < -EPS) || (s[i] < -EPS && s[j] > EPS)) { const t = s[i] / (s[i] - s[j]), c = u.map((v, k) => v + (w[k] - v) * t); a.push(c); b.push(c); } } return [a.length > 2 ? a : null, b.length > 2 ? b : null];
}
/** What of a flat shape lies outside all of these tools. */
export function outside(p, tools) {
  let l = [p]; for (const t of tools) { const b = body(t), out = []; for (const q of l) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const c of q) for (let k = 0; k < 3; k++) { if (c[k] < lo[k]) lo[k] = c[k]; if (c[k] > hi[k]) hi[k] = c[k]; } if (lo.some((v, k) => v >= b.hi[k] || hi[k] <= b.lo[k])) { out.push(q); continue; } const kept = []; let rest = q; for (const n of b.planes) { const [a, c] = halves(rest, n); if (a) kept.push(a); rest = c; if (!rest) break; } if (rest) out.push(...kept); else out.push(q); /* never inside: whole, not in pieces */ } l = out; } return l;
}
/** Pieces that meet in the middle of each other's edges leave cracks a pixel wide. Here each edge gets the corners of the others that lie on it. marks: the corners to look for (usual: all). → polygons; one that got some comes back as triangles around its middle. */
export function weld(l, marks = l.flat()) {
  const X = marks.map((p) => [p[0], p[1], p[2]]).sort((a, b) => a[0] - b[0]), W = 3e-5; if (!X.length) return l; const from = (x) => { let a = 0, b = X.length; while (a < b) { const m = (a + b) >> 1; if (X[m][0] < x) a = m + 1; else b = m; } return a; }, out = [];
  for (const p of l) { let some = null; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], d = sub(b, a), len = dot(d, d); some?.push(a); if (len < 1e-8) continue; const lo = [0, 1, 2].map((k) => Math.min(a[k], b[k]) - W), hi = [0, 1, 2].map((k) => Math.max(a[k], b[k]) + W), on = []; for (let j = from(lo[0]); j < X.length && X[j][0] <= hi[0]; j++) { const q = X[j]; if (q[1] < lo[1] || q[1] > hi[1] || q[2] < lo[2] || q[2] > hi[2]) continue; const v = sub(q, a), t = dot(v, d) / len, s = t * Math.sqrt(len); if (s < W * 2 || Math.sqrt(len) - s < W * 2 || Math.hypot(v[0] - d[0] * t, v[1] - d[1] * t, v[2] - d[2] * t) > W) continue; on.push([t, q]); }
      if (!on.length) continue; some ??= p.slice(0, i + 1); on.sort((u, v) => u[0] - v[0]); let was = -1; for (const [t, q] of on) { if (t - was < 1e-7) continue; was = t; const n = a.map((v, k) => v + (b[k] - v) * t); n[0] = q[0]; n[1] = q[1]; n[2] = q[2]; some.push(n); } }
    if (!some) { out.push(p); continue; } const c = p[0].map((_, k) => p.reduce((s, q) => s + q[k], 0) / p.length); for (let i = 0; i < some.length; i++) out.push([c, some[i], some[(i + 1) % some.length]]); } return out;
}
const boxPlanes = (b) => [[1, 0, 0, b[3]], [-1, 0, 0, -b[0]], [0, 1, 0, b[4]], [0, -1, 0, -b[1]], [0, 0, 1, b[5]], [0, 0, -1, -b[2]]];
/** Face w of tool i less the other tools. Where two tools end in one plane, the later one shows. */
function bare(i, w, tools, l = [body(tools[i]).faces[w]]) { const n = body(tools[i]).planes[w], go = (l, d) => l.map((p) => p.map((c) => [c[0] + n[0] * d, c[1] + n[1] * d, c[2] + n[2] * d])), a = tools.slice(0, i), b = tools.slice(i + 1); if (a.length) l = go(a.reduce((s, t) => outside1(s, t), go(l, 1e-5)), -1e-5); if (b.length) l = go(b.reduce((s, t) => outside1(s, t), go(l, -1e-5)), 1e-5); return l; }
const outside1 = (l, t) => l.flatMap((p) => outside(p, [t]));
/** The faces of the tools that show inside a box. */
export function lining(box, tools) {
  const P = boxPlanes(box), out = []; tools.forEach((t, i) => { const b = body(t); b.faces.forEach((f, w) => { let q = f; for (const n of P) { q = halves(q, n)[1]; if (!q) return; } for (const s of bare(i, w, tools, [q])) out.push([...s].reverse()); }); }); return out;
}
/** What is left of a box, as smaller ones: { boxes, share: how much of it is left, low: what is open at its foot, as [x0, z0, x1, z1] }. on(x, z): it is not a box but only this much of it. */
export function left(box, tools, fine = 0.12, most = 14, on = null) {
  const n = [0, 1, 2].map((k) => Math.max(1, Math.min(most, Math.ceil((box[k + 3] - box[k]) / fine)))), s = n.map((c, k) => (box[k + 3] - box[k]) / c), g = new Uint8Array(n[0] * n[1] * n[2]), ix = (i, j, k) => (j * n[2] + k) * n[0] + i, T = tools.map(body); let full = 0;
  for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) for (let i = 0; i < n[0]; i++) { const p = [box[0] + (i + 0.5) * s[0], box[1] + (j + 0.5) * s[1], box[2] + (k + 0.5) * s[2]]; if ((!on || on(p[0], p[2])) && !T.some((t) => within(t, p))) { g[ix(i, j, k)] = 1; full++; } }
  const rects = (free) => { const out = []; for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) for (let i = 0; i < n[0]; i++) { if (!free(i, j, k)) continue; let a = i + 1, b = k + 1, c = j + 1; while (a < n[0] && free(a, j, k)) a++; const row = (q, l) => { for (let u = i; u < a; u++) if (!free(u, l, q)) return false; return true; }; while (b < n[2] && row(b, j)) b++; const slab = (l) => { for (let q = k; q < b; q++) if (!row(q, l)) return false; return true; }; while (c < n[1] && slab(c)) c++; for (let l = j; l < c; l++) for (let q = k; q < b; q++) for (let u = i; u < a; u++) g[ix(u, l, q)] = 2; out.push([box[0] + i * s[0], box[1] + j * s[1], box[2] + k * s[2], box[0] + a * s[0], box[1] + c * s[1], box[2] + b * s[2]]); } return out; };
  const low = []; for (let k = 0; k < n[2]; k++) for (let i = 0; i < n[0]; i++) { if (g[ix(i, 0, k)]) continue; let a = i; while (a < n[0] && !g[ix(a, 0, k)]) a++; low.push([box[0] + i * s[0], box[2] + k * s[2], box[0] + a * s[0], box[2] + (k + 1) * s[2]]); i = a; }
  return { boxes: rects((i, j, k) => g[ix(i, j, k)] === 1), share: full / g.length, low };
}
const flat = (b) => b[3] - b[0] > 1e-4 && b[4] - b[1] > 1e-4 && b[5] - b[2] > 1e-4;
/** What is solid of a model once these tools have gone through it, and how many cubic metres (of the model) are left. walks: its upright body stays, since it is what it walks with. */
export function solid(S, tools, walks = false) {
  let m3 = 0; const some = (l) => l.flatMap((b) => { const v = (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]), t = tools.filter((q) => meets(q, b.slice(0, 3), b.slice(3))); if (!t.length) { m3 += v; return [b]; } const q = left(b, t, 0.08); m3 += v * q.share; return q.boxes.filter(flat); }), out = { ...S, boxes: some(S.boxes ?? []) };
  if (S.parts) out.parts = S.parts.map((p) => ({ ...p, boxes: some(p.boxes) })); if (S.slopes) out.slopes = S.slopes.flatMap((s) => { let l = [s]; for (const t of tools) { const b = body(t); l = l.flatMap((q) => { const y = (x, z) => q[4] + q[5] * x + q[6] * z, ys = [y(q[0], q[1]), y(q[2], q[1]), y(q[0], q[3]), y(q[2], q[3])]; if (b.lo[0] >= q[2] || b.hi[0] <= q[0] || b.lo[2] >= q[3] || b.hi[2] <= q[1] || b.lo[1] >= Math.max(...ys) || b.hi[1] <= Math.min(...ys)) return [q]; const x0 = Math.max(q[0], b.lo[0]), x1 = Math.min(q[2], b.hi[0]), z0 = Math.max(q[1], b.lo[2]), z1 = Math.min(q[3], b.hi[2]); return [[q[0], q[1], x0, q[3]], [x1, q[1], q[2], q[3]], [x0, q[1], x1, z0], [x0, z1, x1, q[3]]].filter((r) => r[2] - r[0] > 0.02 && r[3] - r[1] > 0.02).map((r) => [...r, ...q.slice(4)]); }); } return l; });
  const b = S.body; if (b) {
    const L = Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]), u = L ? [(b.b[0] - b.a[0]) / L, (b.b[1] - b.a[1]) / L] : [1, 0], on = (x, z) => { const t = Math.max(0, Math.min(L, (x - b.a[0]) * u[0] + (z - b.a[1]) * u[1])); return Math.hypot(x - b.a[0] - u[0] * t, z - b.a[1] - u[1] * t) <= b.r; };
    const B = [Math.min(b.a[0], b.b[0]) - b.r, b.y0, Math.min(b.a[1], b.b[1]) - b.r, Math.max(b.a[0], b.b[0]) + b.r, b.y1, Math.max(b.a[1], b.b[1]) + b.r], v = (Math.PI * b.r * b.r + 2 * b.r * L) * (b.y1 - b.y0), t = tools.filter((q) => meets(q, B.slice(0, 3), B.slice(3)));
    if (!t.length) m3 += v; else { const q = left(B, t, 0.06, 18, on); m3 += (v * q.share) / (left(B, [], 0.06, 18, on).share || 1); if (!walks) { delete out.body; out.boxes.push(...q.boxes.filter(flat)); } } }
  return { solid: out, m3 };
}

/** A tool in the space of something at matrix m (that is only turned, moved and evenly scaled). */
export function into(tool, m) { const k = m[0] * m[0] + m[1] * m[1] + m[2] * m[2], r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1].map((v, i) => (i === 15 ? 1 : v / k)); const t = at3(r, m[12], m[13], m[14]); r[12] = -t[0]; r[13] = -t[1]; r[14] = -t[2]; return moved(tool, r); }

/** Tells for any place whether it lies inside of triangles: how often a line straight up leaves them more than it enters. Holds for forms that run into each other. */
function insideOf(pos, tris) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const i of tris) { x0 = Math.min(x0, pos[i * 3]); x1 = Math.max(x1, pos[i * 3]); z0 = Math.min(z0, pos[i * 3 + 2]); z1 = Math.max(z1, pos[i * 3 + 2]); } const n = Math.max(4, Math.min(96, Math.ceil(Math.sqrt(tris.length / 6)))), sx = (x1 - x0) / n || 1, sz = (z1 - z0) / n || 1, bins = Array.from({ length: n * n }, () => []), c = (v, a, s) => Math.max(0, Math.min(n - 1, Math.floor((v - a) / s)));
  for (let t = 0; t < tris.length; t += 3) { const X = [0, 1, 2].map((k) => pos[tris[t + k] * 3]), Z = [0, 1, 2].map((k) => pos[tris[t + k] * 3 + 2]); for (let i = c(Math.min(...X), x0, sx); i <= c(Math.max(...X), x0, sx); i++) for (let j = c(Math.min(...Z), z0, sz); j <= c(Math.max(...Z), z0, sz); j++) bins[j * n + i].push(t); }
  return ([x, y, z]) => { x += 1.37e-5; z += 2.11e-5; if (x < x0 || x > x1 || z < z0 || z > z1) return false; let w = 0; for (const t of bins[c(z, z0, sz) * n + c(x, x0, sx)]) { const a = tris[t] * 3, b = tris[t + 1] * 3, d = tris[t + 2] * 3, ax = pos[a] - x, az = pos[a + 2] - z, bx = pos[b] - x, bz = pos[b + 2] - z, cx = pos[d] - x, cz = pos[d + 2] - z, u = bx * cz - cx * bz, v = cx * az - ax * cz, q = ax * bz - bx * az; if (!((u > 0 && v > 0 && q > 0) || (u < 0 && v < 0 && q < 0))) continue; if ((u * pos[a + 1] + v * pos[b + 1] + q * pos[d + 1]) / (u + v + q) > y) w += u > 0 ? -1 : 1; } return w > 0; };
}
/** Triangles with these tools gone through them. list: [{ n: corners, get(i) → [x, y, z, ...whatever goes along], tris }] of one body, together closed. Returns for each { corners, tris }, and the lining of each hole as { corners: [x, y, z], tris, normal per corner }. */
/** Fills a flat shape as far as it lies inside something: in triangles, small ones only along the rim. */
function fillIn(p, ok, least, rough, put) {
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], edge = (p, q) => { for (let k = 0; k < 7; k++) { const m = mid(p, q); if (ok(m)) p = m; else q = m; } return q; /* a hair outside: no crack at the rim */ };
  const go = (p, s) => { const e = Math.max(Math.hypot(...sub(p[0], p[1])), Math.hypot(...sub(p[1], p[2])), Math.hypot(...sub(p[2], p[0]))), c = s.filter(Boolean).length; if (e > rough || (e > least && c % 3)) { const d = [0, 1, 2].map((k) => Math.hypot(...sub(p[k], p[(k + 1) % 3]))), k = d.indexOf(e), o = (k + 1) % 3, r = (k + 2) % 3, m = mid(p[k], p[o]), u = ok(m); go([p[k], m, p[r]], [s[k], u, s[r]]); go([m, p[o], p[r]], [u, s[o], s[r]]); return; } if (!c) return; if (c === 3) return put(p); const l = []; for (let k = 0; k < 3; k++) { const o = (k + 1) % 3; if (s[k]) l.push(p[k]); if (s[k] !== s[o]) l.push(s[k] ? edge(p[k], p[o]) : edge(p[o], p[k])); } if (l.length > 2) put(l); }; for (let k = 1; k + 1 < p.length; k++) { const q = [p[0], p[k], p[k + 1]]; go(q, q.map(ok)); }
}
/** For a body that is taken apart many times: made ready once, then each convex piece of it costs little.
 *  planes: [x, y, z, d], the piece lies below all of them; faces: [[plane, corners]] of the cell. → { parts: [{ corners, tris }], caps: [{ p, n }] } */
export function splitter(list) {
  const pos = [], all = [], src = list.map((m) => { const at = pos.length / 3, C = Array.from({ length: m.n }, (_, i) => m.get(i)); for (const c of C) pos.push(c[0], c[1], c[2]); for (const i of m.tris) all.push(at + i); return { C, tris: m.tris, X: Float64Array.from(C.flatMap((c) => [c[0], c[1], c[2]])) }; }), ok = insideOf(Float64Array.from(pos), all);
  return (planes, faces, size) => {
    const parts = src.map(({ C, tris, X }) => {
      const side = new Uint32Array(C.length), to = new Int32Array(C.length).fill(-1), corners = [], out = [], use = (i) => (to[i] < 0 ? (to[i] = corners.push(C[i]) - 1) : to[i]); planes.forEach(([a, b, c, d], k) => { const bit = 1 << k; for (let i = 0, j = 0; j < X.length; i++, j += 3) if (a * X[j] + b * X[j + 1] + c * X[j + 2] > d) side[i] |= bit; });
      for (let t = 0; t < tris.length; t += 3) { const i = tris[t], j = tris[t + 1], k = tris[t + 2], u = side[i], v = side[j], w = side[k]; if (u & v & w) continue; const any = u | v | w; if (!any) { out.push(use(i), use(j), use(k)); continue; } let p = [C[i], C[j], C[k]]; for (let q = 0; q < planes.length && p; q++) if (any & (1 << q)) p = halves(p, planes[q])[1]; if (!p) continue; const at = corners.length; for (const c of p) corners.push(c); for (let q = 1; q + 1 < p.length; q++) out.push(at, at + q, at + q + 1); }
      return { corners, tris: out };
    }), caps = []; for (const [n, p] of faces) fillIn(p, ok, Math.max(size / 18, 0.03), Math.max(size / 4, 0.1), (l) => { for (let k = 1; k + 1 < l.length; k++) caps.push({ p: [l[0], l[k], l[k + 1]], n }); }); return { parts, caps };
  };
}
export function cutMesh(list, tools) {
  const T = tools.map(body), pos = [], all = [], out = []; for (const m of list) { const at = pos.length / 3, C = Array.from({ length: m.n }, (_, i) => m.get(i)); for (const c of C) pos.push(c[0], c[1], c[2]); for (const i of m.tris) all.push(at + i);
    const tris = [], P = [], cutAt = []; for (let t = 0; t < m.tris.length; t += 3) { const q = [m.tris[t], m.tris[t + 1], m.tris[t + 2]], p = q.map((i) => C[i]); if (!T.some((b) => [0, 1, 2].every((k) => Math.min(p[0][k], p[1][k], p[2][k]) < b.hi[k] && Math.max(p[0][k], p[1][k], p[2][k]) > b.lo[k]))) { P.push(Object.assign(p, { q })); continue; } const l = outside(p, tools); if (l.length === 1 && l[0] === p) { P.push(Object.assign(p, { q })); continue; } for (const s of l) { P.push(s); for (const c of s) if (!p.includes(c)) cutAt.push(c); } }
    for (const s of weld(P, cutAt)) { if (s.q) { tris.push(...s.q); continue; } const a = C.length; C.push(...s); for (let k = 1; k + 1 < s.length; k++) tris.push(a, a + k, a + k + 1); } out.push({ corners: C, tris }); }
  const isIn = insideOf(pos, all), caps = T.map(() => ({ corners: [], normals: [], tris: [] })); T.forEach((b, i) => { const cap = caps[i], ok = isIn, size = Math.hypot(...sub(b.hi, b.lo)), least = Math.max(size / 48, 0.012), rough = Math.max(size / 9, 0.05);
    b.faces.forEach((_, w) => { const n = b.planes[w].slice(0, 3).map((v) => -v), put = (l) => { const a = cap.corners.length; cap.corners.push(...l); for (const _ of l) cap.normals.push(n); for (let k = 1; k + 1 < l.length; k++) cap.tris.push(a, a + k + 1, a + k); }; for (const f of bare(i, w, tools)) fillIn(f, ok, least, rough, put); }); });
  return { parts: out, caps };
}
