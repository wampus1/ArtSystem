// From forms to triangles. What has flat faces or was turned on a lathe is built exactly, with as few triangles as it
// needs: a board is twelve. Flesh, cloth folds and everything that melts into each other goes to net.ts. Small things
// (joints between bricks, stitches, fur) stay out of the mesh: the texture carries them.
// All lengths are texels: one unit here is one pixel of the texture.

import { inner3, Prim, Solid, V3 } from "../core/sculpt.js";
import type { Panel, Turned } from "../core/made.js";
import type { Hole, Mason } from "../core/structure.js";

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: V3) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]), unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export type Tri = [number, number, number];
export type Look = "solid" | "thin" | "glass";
export interface Piece { /** the course of what it grows on, per corner: it takes the light of that */ nor?: V3[]; pos: V3[]; tris: Tri[]; /** the forms its surface and colors come from */ solids: Solid[]; /** only these pieces of its form */ prims: Prim[]; /** thin: seen from both sides, what the picture leaves out is cut out */ look: Look; /** edges sharper than this stay edges, in degrees */ crease: number; /** has to be simplified */ dense?: boolean; /** an inner layer under holes, a little darker */ dark?: number; /** leaves: light falls through */ leafy?: boolean; /** what stands around it wherever it moves: only that may shade it */ near?: Solid[] }

type Plane = { n: V3; d: number };
type Poly = V3[];
const EPS = 1e-4;
/** What of a polygon lies behind a plane, and what before it. */
function split(p: Poly, k: Plane): { back: Poly; front: Poly } {
  const back: Poly = [], front: Poly = [], s = p.map((v) => dot(v, k.n) - k.d);
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], u = s[i], v = s[(i + 1) % p.length]; if (u <= EPS) back.push(a); if (u >= -EPS) front.push(a); if ((u > EPS && v < -EPS) || (u < -EPS && v > EPS)) { const t = u / (u - v), m = add(a, mul(sub(b, a), t)); back.push(m); front.push(m); } }
  return { back: s.some((v) => v < -EPS) ? back : [], front: s.some((v) => v > EPS) ? front : [] };
}
/** The faces of what lies behind all planes. */
export function convex(cuts: Plane[], size: number): { p: Poly; k: number }[] {
  const out: { p: Poly; k: number }[] = [];
  cuts.forEach((c, i) => { const u = unit(Math.abs(c.n[0]) < 0.8 ? cross([1, 0, 0], c.n) : cross([0, 1, 0], c.n)), v = cross(c.n, u), o = mul(c.n, c.d), R = size * 4 + 20; let p: Poly = [add(add(o, mul(u, -R)), mul(v, -R)), add(add(o, mul(u, R)), mul(v, -R)), add(add(o, mul(u, R)), mul(v, R)), add(add(o, mul(u, -R)), mul(v, R))];
    for (let j = 0; j < cuts.length && p.length; j++) if (j !== i) { const same = dot(cuts[j].n, c.n) > 0.99999 && Math.abs(cuts[j].d - c.d) < 1e-3; if (same) { if (j < i) p = []; continue; } const s = p.map((q) => dot(q, cuts[j].n) - cuts[j].d); if (s.every((q) => q <= EPS)) continue; p = split(p, cuts[j]).back; }
    p = p.filter((q, k) => len(sub(q, p[(k + 1) % p.length])) > 0.01); if (p.length > 2) out.push({ p, k: i }); });
  return out;
}
const outside = (l: Poly[], cutter: Plane[]): Poly[] => l.flatMap((p) => { const all = p; const keep: Poly[] = []; for (const k of cutter) { if (p.length < 3) break; const s = split(p, k); if (s.front.length > 2) keep.push(s.front); p = s.back; } return p.length < 3 ? [all] : keep; });
const within = (l: Poly[], body: Plane[]): Poly[] => l.map((p) => { for (const k of body) { if (p.length < 3) break; const s = p.map((q) => dot(q, k.n) - k.d); if (s.every((q) => q <= EPS)) continue; p = split(p, k).back; } return p; }).filter((p) => p.length > 2);

/** Polygons → triangles that share their corners. A corner on the edge of a neighbor becomes a corner of it too: no cracks. */
export function meshOf(polys: Poly[]): { pos: V3[]; tris: Tri[] } {
  const pos: V3[] = [], at = new Map<string, number>(), id = (v: V3) => { const k = v.map((q) => Math.round(q * 50)); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const h = at.get(`${k[0] + a},${k[1] + b},${k[2] + c}`); if (h !== undefined && len(sub(pos[h], v)) < 0.02) return h; } at.set(k.join(), pos.length); pos.push(v); return pos.length - 1; };
  const faces = polys.map((p) => p.map(id).filter((v, i, l) => v !== l[(i + 1) % l.length])).filter((f) => f.length > 2), tris: Tri[] = [];
  for (const f of faces) {
    const F: number[] = []; f.forEach((a, i) => { const b = f[(i + 1) % f.length], e = sub(pos[b], pos[a]), L = dot(e, e), on: [number, number][] = []; F.push(a); if (faces.length > 6) for (let v = 0; v < pos.length; v++) { if (v === a || v === b || f.includes(v)) continue; const w = sub(pos[v], pos[a]), t = dot(w, e) / L; if (t > 1e-4 && t < 1 - 1e-4 && len(sub(w, mul(e, t))) < 0.02) on.push([t, v]); } on.sort((x, y) => x[0] - y[0]).forEach(([, v]) => F.push(v)); });
    let n: V3 = [0, 0, 0]; for (let i = 1; i + 1 < f.length; i++) n = add(n, cross(sub(pos[f[i]], pos[f[0]]), sub(pos[f[i + 1]], pos[f[0]]))); n = unit(n);
    tris.push(...fill(F, (i) => pos[i], n));
  }
  return { pos, tris };
}
/** Ears are cut off a flat outline until nothing is left, the roundest triangle first. */
function fill(F: number[], P: (i: number) => V3, n: V3): Tri[] {
  const out: Tri[] = [], l = F.slice();
  while (l.length > 3) {
    let best = -1, q = -1; const N = l.length;
    for (let i = 0; i < N; i++) { const a = P(l[(i + N - 1) % N]), b = P(l[i]), c = P(l[(i + 1) % N]), ab = sub(b, a), bc = sub(c, b), ar = dot(cross(ab, bc), n); if (ar < 1e-3) continue;
      let free = true; for (let k = 0; k < N && free; k++) { if (k === i || k === (i + 1) % N || k === (i + N - 1) % N) continue; const p = P(l[k]); if (len(sub(p, a)) < 0.01 || len(sub(p, b)) < 0.01 || len(sub(p, c)) < 0.01) continue; if (dot(cross(ab, sub(p, a)), n) > -1e-4 && dot(cross(bc, sub(p, b)), n) > -1e-4 && dot(cross(sub(a, c), sub(p, c)), n) > -1e-4) free = false; }
      if (!free) continue; const e = Math.max(dot(ab, ab), dot(bc, bc), dot(sub(a, c), sub(a, c))), g = ar / e; if (g > q) { q = g; best = i; } }
    if (best < 0) { // only corners on straight lines are left
      const flat = l.findIndex((_, i) => { const a = P(l[(i + N - 1) % N]), b = P(l[i]), c = P(l[(i + 1) % N]); return Math.abs(dot(cross(sub(b, a), sub(c, b)), n)) < 1e-3; }); if (flat < 0) break; l.splice(flat, 1); continue; }
    out.push([l[(best + N - 1) % N], l[best], l[(best + 1) % N]]); l.splice(best, 1);
  }
  if (l.length === 3 && len(cross(sub(P(l[1]), P(l[0])), sub(P(l[2]), P(l[0])))) > 1e-4) out.push([l[0], l[1], l[2]]); return out;
}
const world = (q: Prim) => (v: V3): V3 => [q.a[0] + q.ax[0][0] * v[0] + q.ax[1][0] * v[1] + q.ax[2][0] * v[2], q.a[1] + q.ax[0][1] * v[0] + q.ax[1][1] * v[1] + q.ax[2][1] * v[2], q.a[2] + q.ax[0][2] * v[0] + q.ax[1][2] * v[1] + q.ax[2][2] * v[2]];
const local = (q: Prim, k: { p: V3; n: V3 }): Plane => { const n: V3 = [dot(q.ax[0], k.n), dot(q.ax[1], k.n), dot(q.ax[2], k.n)]; return { n, d: dot(sub(k.p, q.a), k.n) }; };
/** Axes of a left-handed form turn its triangles inside out. */
const handed = (q: Prim) => dot(cross(q.ax[0], q.ax[1]), q.ax[2]) < 0;
const boxed = (r: V3): Plane[] => [0, 1, 2].flatMap((k) => [1, -1].map((g) => ({ n: [0, 1, 2].map((i) => (i === k ? g : 0)) as V3, d: r[k] })));
const segs = (r: number, tol = 0.4) => { const n = Math.ceil(Math.PI / Math.acos(Math.max(0.2, 1 - tol / Math.max(0.6, r)))); return Math.max(5, Math.min(24, n + (n & 1))); };

/** Boxes, rocks, crystals, roofs, walls with their openings. */
function flatForm(q: Prim, o: Solid): { pos: V3[]; tris: Tri[] } {
  let body: Plane[], cutters: Plane[][] = [];
  if (q.mason) { const m = q.mason, r: V3 = [0, 0, 0]; m.to.forEach((k, i) => { r[k] = m.r[i]; }); body = boxed(r); cutters = m.holes.map((h) => hole(m, h)); }
  else if (q.cuts) { body = o.s.facet === "box" && !o.s.roof && o.s.bevel < 2.2 && q.cuts.length > 6 ? q.cuts.slice(0, 6) : q.cuts; cutters = (q.inner ?? []).map((c) => c.filter((k) => k.d < 1e3)); }
  else body = q.round > 1.4 ? inner3.beveled(q.r, q.round * 0.6, 1) : boxed(q.r);
  for (const p of o.planes ?? []) body = [...body, local(q, p)];
  const size = Math.hypot(...q.r); let faces = convex(body, size).map((f) => f.p); const lining: Poly[] = [];
  cutters.forEach((c, i) => { faces = outside(faces, c); let l = within(convex([...c, ...body.map((k) => ({ n: k.n, d: k.d + 5 }))], size).filter((f) => f.k < c.length).map((f) => f.p), body); cutters.forEach((d, j) => { if (j !== i) l = outside(l, d); }); lining.push(...l.map((p) => p.slice().reverse())); });
  const W = world(q), m = meshOf([...faces, ...lining]); return { pos: m.pos.map(W), tris: handed(q) ? m.tris.map(([a, b, c]) => [a, c, b] as Tri) : m.tris };
}
/** The opening of a wall as faces around a hollow, in the axes of the wall's box. */
function hole(m: Mason, h: Hole): Plane[] {
  const pts: [number, number][] = [], y0 = h.b - m.r[1], arc = (n: number, f: (t: number) => [number, number]) => { for (let i = 0; i <= n; i++) pts.push(f(i / n)); };
  if (h.form === "square") pts.push([-h.w, 0], [h.w, 0], [h.w, h.h], [-h.w, h.h]);
  else if (h.form === "round") { const R = Math.min(h.w, h.h / 2), n = segs(R); for (let i = 0; i < n; i++) pts.push([R * Math.cos((2 * Math.PI * i) / n), h.h / 2 + R * Math.sin((2 * Math.PI * i) / n)]); }
  else { const arch = h.form === "arch", rise = arch ? Math.min(h.w, h.h) : Math.min(h.w * 1.55, h.h), s = h.h - rise, n = Math.max(3, segs(h.w) >> 1); pts.push([-h.w, 0], [h.w, 0]);
    if (arch) arc(n, (t) => [h.w * Math.cos(Math.PI * t), s + rise * Math.sin(Math.PI * t)]); else { const R = (h.w * h.w + rise * rise) / (2 * h.w), e = Math.asin(Math.min(1, rise / R)), k = Math.max(2, n >> 1); arc(k, (t) => [h.w - R + R * Math.cos(e * t), s + R * Math.sin(e * t)]); arc(k, (t) => [-(h.w - R + R * Math.cos(e * (1 - t))), s + R * Math.sin(e * (1 - t))]); } }
  const l = pts.map(([a, b]) => [a + h.a, b + y0] as [number, number]).filter((p, i, q) => { const n = q[(i + 1) % q.length]; return Math.hypot(p[0] - n[0], p[1] - n[1]) > 0.02; });
  return l.map((p, i) => { const q = l[(i + 1) % l.length], e = [q[0] - p[0], q[1] - p[1]], L = Math.hypot(e[0], e[1]), n: V3 = [0, 0, 0]; n[m.to[0]] = e[1] / L; n[m.to[1]] = -e[0] / L; return { n, d: (e[1] * p[0] - e[0] * p[1]) / L }; });
}
/** A line with fewer points that stays within `tol` of the old one. */
function thinned<T extends number[]>(l: T[], tol: number): T[] {
  if (l.length < 3) return l; const a = l[0], b = l[l.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); let m = 0, k = 0; for (let i = 1; i < l.length - 1; i++) { const p = l[i], d = L < 1e-6 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / L; if (d > m) { m = d; k = i; } }
  return m <= tol ? [a, b] : [...thinned(l.slice(0, k + 1), tol).slice(0, -1), ...thinned(l.slice(k), tol)];
}
/** Pots, hats, bells, bottles, columns. */
function turnedForm(q: Prim, t: Turned): { pos: V3[]; tris: Tri[] } {
  let line = thinned(t.line, 0.35), rim = false;
  if (t.th) { const off = (g: number) => line.map((p, i): [number, number] => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [Math.max(0, p[0] - (g * t.th * (b[1] - a[1])) / l), p[1] + (g * t.th * (b[0] - a[0])) / l]; }); line = [...off(1), ...off(-1).reverse()]; rim = line[0][0] > 0.3; }
  const bent = t.curl.some((v) => v) || !!t.wave[1], n = Math.max(segs(t.R), t.lobes[1] ? Math.min(32, t.lobes[0] * 4) : 0, bent ? 16 : 0, t.gaps.length ? 16 : 0);
  // openings: columns of points stand at their edges, and rows of points at their upper and lower ends
  let angles = Array.from({ length: n }, (_, i) => (2 * Math.PI * i) / n); const T = 2 * Math.PI, near = (a: number, b: number) => Math.abs(((a - b + 9.5 * T) % T) - T / 2);
  for (const g of t.gaps) for (const e of [g.a - g.w / t.R, g.a + g.w / t.R]) { const k = angles.reduce((b, a, i) => (near(a, e) < near(angles[b], e) ? i : b), 0); if (near(angles[k], e) < T / n / 2.2) angles[k] = ((e % T) + T) % T; else angles.push(((e % T) + T) % T); } angles = angles.sort((a, b) => a - b).filter((a, i, l) => !i || a - l[i - 1] > 1e-3);
  if (t.gaps.length) line = line.flatMap((p, i) => { const b = line[i + 1]; if (!b) return [p]; const on = t.gaps.flatMap((g) => [g.y - g.h, g.y + g.h]).map((y) => (y - p[1]) / (b[1] - p[1] || 1e9)).filter((f) => f > 0.02 && f < 0.98).sort((x, y) => x - y); return [p, ...on.map((f): [number, number] => [p[0] + (b[0] - p[0]) * f, p[1] + (b[1] - p[1]) * f])]; });
  const N = angles.length, pos: V3[] = [], tris: Tri[] = [], ring: number[][] = [], W = world(q);
  const put = (r: number, y: number, a: number): V3 => { const s = Math.sin(a), c = Math.cos(a), k = Math.min(1.3, r / t.R) ** 3, R = t.lobes[1] ? r * (1 - t.lobes[1] * (1 - Math.abs(Math.cos((t.lobes[0] * a) / 2)) ** 0.7)) : r; return W([R * c, y - t.mid + k * (t.curl[0] * s * s + (c > 0 ? t.curl[1] : t.curl[2]) * c * c + t.wave[1] * Math.sin(t.wave[0] * a + 0.6 * Math.sin(2 * a + 1))), R * s * t.oval]); };
  for (const [r, y] of line) { if (r < 0.05) { pos.push(put(0, y, 0)); ring.push(Array(N).fill(pos.length - 1)); } else ring.push(angles.map((a) => { pos.push(put(r, y, a)); return pos.length - 1; })); }
  const open = (i: number, k: number) => { const a0 = angles[k], a1 = angles[(k + 1) % N] + (k + 1 === N ? T : 0), a = (a0 + a1) / 2, j = (i + 1) % line.length, y = (line[i][1] + line[j][1]) / 2, r = Math.max(t.R * 0.35, (line[i][0] + line[j][0]) / 2); return t.gaps.some((g) => near(a, g.a) * r < g.w * (r / t.R) + 0.3 && Math.abs(y - g.y) < g.h); };
  for (let i = 0; i + 1 < ring.length + (rim ? 1 : 0); i++) for (let k = 0; k < N; k++) { if (open(i, k)) continue; const A = ring[i], B = ring[(i + 1) % ring.length], j = (k + 1) % N; if (A[k] !== A[j]) tris.push([A[k], A[j], B[k]]); if (B[k] !== B[j]) tris.push([A[j], B[j], B[k]]); }
  return { pos, tris: handed(q) !== true ? tris : tris.map(([a, b, c]) => [a, c, b]) };
}
/** A disc: its rim may wander. */
function roundForm(q: Prim): { pos: V3[]; tris: Tri[] } {
  const n = q.rag ? Math.max(14, segs(q.r[0], 0.25)) : segs(q.r[0]), W = world(q), pos: V3[] = [], tris: Tri[] = [], reach = (a: number) => { if (!q.rag) return q.r[0]; let lo = 0, hi = q.r[0] * 1.6; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (inner3.dist(q, ...W([m * Math.cos(a), m * Math.sin(a), 0])) < 0) lo = m; else hi = m; } return lo; };
  const R = Array.from({ length: n }, (_, i) => reach((2 * Math.PI * i) / n)), cut = q.round > 1.2 ? q.round * 0.55 : 0, rows: [number, number][] = cut ? [[-cut, q.r[2]], [0, q.r[2] - cut], [0, cut - q.r[2]], [-cut, -q.r[2]]] : [[0, q.r[2]], [0, -q.r[2]]];
  for (const [d, z] of rows) for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n; pos.push(W([(R[i] + d) * Math.cos(a), (R[i] + d) * Math.sin(a), z])); }
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n); tris.push([a, a + n, b], [b, a + n, b + n]); }
  const w = pos.length - n, nrm = q.ax[2]; tris.push(...fill(Array.from({ length: n }, (_, i) => i), (i) => pos[i], nrm), ...fill(Array.from({ length: n }, (_, i) => w + n - 1 - i), (i) => pos[i], mul(nrm, -1)));
  const flip = handed(q); return { pos, tris: flip ? tris.map(([a, b, c], i) => (i < (rows.length - 1) * n * 2 ? [a, c, b] : [a, b, c]) as Tri) : tris };
}
/** A piece cut to an outline: two faces and a rim between them. */
function panelForm(q: Prim, p: Panel): { pos: V3[]; tris: Tri[]; dense: boolean } {
  const W = world(q), bentWay = !!(p.bend[0] || p.bend[1] || p.bow), shape = ring2(p.shape), holes = p.holes.map(ring2), area = (l: number[][]) => l.reduce((s, a, i) => { const b = l[(i + 1) % l.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0); if (area(shape) < 0) shape.reverse();
  for (const h of holes) if (area(h) > 0) h.reverse(); let P: number[][] = shape.slice(), F = shape.map((_, i) => i); const rims = [F.slice()];
  for (const h of holes) { const from = P.length; P = [...P, ...h]; rims.push(h.map((_, i) => from + i)); let bi = 0, bj = 0, bd = 1e9; F.forEach((a, i) => h.forEach((b, j) => { const d = Math.hypot(P[a][0] - b[0], P[a][1] - b[1]); if (d < bd) { bd = d; bi = i; bj = j; } })); const round = h.map((_, i) => from + ((bj + i) % h.length)); F = [...F.slice(0, bi + 1), ...round, round[0], ...F.slice(bi)]; }
  let flat = fill(F, (i) => [P[i][0], P[i][1], 0], [0, 0, 1]); const swell = p.puff > 0.8, step = bentWay ? Math.max(1.2, Math.min(4, Math.sqrt(Math.min(Math.abs(p.bend[0]) || 1e9, Math.abs(p.bend[1]) || 1e9, p.bow ? 20 : 1e9)) * 1.1)) : swell ? Math.max(1.5, p.deep / 2) : 0;
  const edge = new Set(rims.flatMap((r) => r.map((a, i) => { const b = r[(i + 1) % r.length]; return `${Math.min(a, b)},${Math.max(a, b)}`; }))); let rim = rims.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]]));
  if (step) for (let pass = 0; pass < 7; pass++) { const mid = new Map<string, number>(), next: Tri[] = [], half = (a: number, b: number) => { const k = `${Math.min(a, b)},${Math.max(a, b)}`; let m = mid.get(k); if (m === undefined) { m = P.length; P.push([(P[a][0] + P[b][0]) / 2, (P[a][1] + P[b][1]) / 2]); mid.set(k, m); if (edge.has(k)) { edge.add(`${Math.min(a, m)},${Math.max(a, m)}`); edge.add(`${Math.min(b, m)},${Math.max(b, m)}`); } } return m; }, L = (a: number, b: number) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]); if (P.length > 3000) break; let any = false;
    for (const t of flat) for (let i = 0; i < 3; i++) if (L(t[i], t[(i + 1) % 3]) > step) half(t[i], t[(i + 1) % 3]); if (mid.size) any = true;
    for (const t of flat) { const m = t.map((a, i) => { const b = t[(i + 1) % 3]; return mid.get(`${Math.min(a, b)},${Math.max(a, b)}`); }), n = m.filter((v) => v !== undefined).length; if (!n) next.push(t); else if (n === 3) next.push([t[0], m[0]!, m[2]!], [m[0]!, t[1], m[1]!], [m[2]!, m[1]!, t[2]], [m[0]!, m[1]!, m[2]!]); else { const i = n === 1 ? m.findIndex((v) => v !== undefined) : (m.findIndex((v) => v === undefined) + 1) % 3, a = t[i], b = t[(i + 1) % 3], c = t[(i + 2) % 3], x = m[i]!; if (n === 1) next.push([a, x, c], [x, b, c]); else { const y = m[(i + 1) % 3]!; next.push([x, b, y], [a, x, y], [a, y, c]); } } }
    rim = rim.flatMap(([a, b]) => { const m = mid.get(`${Math.min(a, b)},${Math.max(a, b)}`); return m === undefined ? [[a, b]] : [[a, m], [m, b]]; }); flat = next; if (!any) break; }
  const lift = (i: number) => { if (!swell) return p.th; const e = inside(p, P[i]), k = 1 - Math.min(1, Math.max(0, e) / p.deep); return p.th + p.puff * Math.sqrt(Math.max(0, 1 - k * k)); };
  const place = (i: number, g: number): V3 => { let a = P[i][0], b = P[i][1], n = g * lift(i); if (p.bow) a += p.bow * (b / p.tall) ** 2; a *= p.flip; for (const k of [1, 0]) if (p.bend[k]) { const R = p.bend[k], s = Math.sign(R), t = (k ? b : a) / Math.abs(R), h = Math.abs(R) + s * n, x = h * Math.sin(t); n = s * (h * Math.cos(t) - Math.abs(R)); if (k) b = x; else a = x; } return W([a, b, n]); };
  const N = P.length, pos = [...P.map((_, i) => place(i, 1)), ...P.map((_, i) => place(i, -1))], tris: Tri[] = [...flat, ...flat.map(([a, b, c]): Tri => [a + N, c + N, b + N]), ...rim.flatMap(([a, b]): Tri[] => [[a, a + N, b], [b, a + N, b + N]])];
  return { pos, tris: handed(q) !== (p.flip < 0) ? tris.map(([a, b, c]) => [a, c, b]) : tris, dense: step > 0 };
}
const ring2 = (l: [number, number][]) => { const k = l.reduce((b, p, i) => (Math.hypot(p[0] - l[0][0], p[1] - l[0][1]) > Math.hypot(l[b][0] - l[0][0], l[b][1] - l[0][1]) ? i : b), 0); return [...thinned(l.slice(0, k + 1), 0.3).slice(0, -1), ...thinned([...l.slice(k), l[0]], 0.3).slice(0, -1)]; };
function inside(p: Panel, [x, y]: number[]): number { let d = 1e9; for (const l of [p.shape, ...p.holes]) for (let i = 0; i < l.length; i++) { const a = l[i], b = l[(i + 1) % l.length], ex = b[0] - a[0], ey = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey || 1))); d = Math.min(d, Math.hypot(x - a[0] - ex * t, y - a[1] - ey * t)); } return d; }
/** Hanging cloth and cushions: a net of points pushed onto the form. */
function draped(q: Prim): { pos: V3[]; tris: Tri[] } {
  const d = q.drape!, W = world(q), n = Math.max(8, Math.min(40, d.folds * 8)), m = 8, pos: V3[] = [], tris: Tri[] = [];
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const v = d.r[1] * (1 - (2 * j) / m), t = j / m, waist = d.tie ? 1 - 0.62 * d.tie * Math.exp(-(((t - 0.62) / 0.2) ** 2)) : 1, wide = d.r[0] * waist, x = (2 * i) / n - 1, a = Math.PI * d.folds * x + d.seed + 0.5 * Math.sin(2.1 * x + d.seed) + 0.35 * Math.sin(3 * t + 4 * x); pos.push(W([d.side * (d.r[0] - wide) + x * wide, v, ((d.r[2] * (0.35 + 0.65 * t)) / Math.sqrt(waist)) * Math.sin(a) * (0.75 + 0.25 * Math.sin(x * 5 + d.seed))])); }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; tris.push([a, a + n + 1, a + 1], [a + 1, a + n + 1, a + n + 2]); } return { pos, tris };
}
function puffed(q: Prim): { pos: V3[]; tris: Tri[] } {
  const [A, B, C] = q.r, W = world(q), n = 6, pos: V3[] = [], tris: Tri[] = [], id = new Map<string, number>(), at = (i: number, j: number, g: number) => { const rim = !i || !j || i === n || j === n, k = `${i},${j},${rim ? 0 : g}`; let v = id.get(k); if (v === undefined) { const s = (t: number) => Math.sin(((t / n) * 2 - 1) * 1.5708), x = s(i), z = s(j), full = B * Math.sqrt(Math.max(0, (1 - x ** 4) * (1 - z ** 4))) + 0.35, pull = 1 - 0.07 * (1 - Math.max(x * x * (1 - Math.abs(z)) + z * z * (1 - Math.abs(x)), 0)); v = pos.length; pos.push(W([x * A * pull, rim ? 0 : g * full, z * C * pull])); id.set(k, v); } return v; };
  for (const g of [1, -1]) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = at(i, j, g), b = at(i + 1, j, g), c = at(i, j + 1, g), d = at(i + 1, j + 1, g); tris.push(...((g > 0 ? [[a, c, b], [b, c, d]] : [[a, b, c], [b, d, c]]) as Tri[])); } return { pos, tris: handed(q) ? tris.map(([a, b, c]) => [a, c, b]) : tris };
}
/** Ropes, whiskers, claws, spikes: a few sides are enough. */
function tube(P: { v: V3; r: number }[], ref: V3): { pos: V3[]; tris: Tri[] } {
  const R = Math.max(...P.map((p) => p.r)), n = R < 0.9 ? 3 : R < 1.7 ? 4 : R < 3 ? 6 : segs(R), pos: V3[] = [], tris: Tri[] = [], keep = [P[0]]; // points on a straight way add nothing
  for (let i = 1; i < P.length - 1; i++) { const a = keep[keep.length - 1], b = P[i], c = P[i + 1], w = sub(c.v, a.v), t = dot(sub(b.v, a.v), w) / (dot(w, w) || 1); if (len(sub(sub(b.v, a.v), mul(w, t))) > 0.3 || Math.abs(b.r - a.r - (c.r - a.r) * t) > 0.25) keep.push(b); } if (P.length > 1) keep.push(P[P.length - 1]); else keep.push({ v: add(P[0].v, [0, 0.01, 0]), r: P[0].r });
  let side = ref; const rows: number[][] = [], grow = 1 / Math.cos(Math.PI / n) ** 0.5;
  keep.forEach((p, i) => { const d = unit(sub(keep[Math.min(keep.length - 1, i + 1)].v, keep[Math.max(0, i - 1)].v)); side = sub(side, mul(d, dot(side, d))); if (len(side) < 0.05) side = cross(d, Math.abs(d[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]); side = unit(side); const up = cross(d, side); rows.push(Array.from({ length: n }, (_, k) => { const a = (2 * Math.PI * k) / n; pos.push(add(p.v, add(mul(side, Math.cos(a) * p.r * grow), mul(up, Math.sin(a) * p.r * grow)))); return pos.length - 1; })); });
  for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < n; k++) { const j = (k + 1) % n, [A, B] = [rows[i], rows[i + 1]]; tris.push([A[k], A[j], B[k]], [A[j], B[j], B[k]]); }
  const cap = (row: number[], p: { v: V3; r: number }, d: V3, g: boolean) => { pos.push(add(p.v, mul(d, p.r * 0.8))); const c = pos.length - 1; for (let k = 0; k < n; k++) { const a = row[k], b = row[(k + 1) % n]; tris.push(g ? [a, b, c] : [b, a, c]); } }, L = keep.length - 1; cap(rows[L], keep[L], unit(sub(keep[L].v, keep[L - 1].v)), true); cap(rows[0], keep[0], unit(sub(keep[0].v, keep[1].v)), false); return { pos, tris };
}
const FLATS = new Set([2, 6, 9, 10]);
/** Lengths of a limb that carry on from each other. */
function runs(l: Prim[]): Prim[][] { const out: Prim[][] = []; for (const q of l) { const r = out[out.length - 1], p = r?.[r.length - 1]; if (p && len(sub(p.b, q.a)) < 1e-3) r.push(q); else out.push([q]); } return out; }
export const isThinLimb = (o: Solid) => o.s.kind !== "coat" && o.prims.every((q) => q.t === 0 && !q.rag && q.L > 0.01) && !o.flute && !o.hosts && (o.s.kind === "spikes" || Math.max(...o.prims.map((q) => Math.max(q.ra, q.rb))) <= 1.75);
/** All pieces of a form that can be built exactly; null: it belongs to flesh. */
export function pieces(o: Solid, look: Look): Piece[] | null {
  const base = { solids: [o], look, crease: 38 };
  if (o.s.kind === "coat" || o.hosts) return null;
  if (isThinLimb(o) && !(o.planes?.length)) return runs(o.prims).map((r) => ({ ...base, prims: r, crease: 80, ...tube([{ v: r[0].a, r: Math.max(0.95, r[0].ra) }, ...r.map((q) => ({ v: q.b, r: Math.max(0.55, q.rb) }))] /* thinner than a pixel it would come and go */, r[0].ref) }));
  if (o.s.kind === "fan") return o.prims.map((q) => { const W = world(q), n = 8, pos = Array.from({ length: n }, (_, i): V3 => { const a = (2 * Math.PI * (i + 0.5)) / n; return W([1.06 * q.r[0] * Math.cos(a), 1.06 * q.r[1] * Math.sin(a), 0]); }); return { ...base, look: look === "glass" ? look : "thin" as Look, prims: [q], pos, tris: fill(pos.map((_, i) => i), (i) => pos[i], q.ax[2]) }; });
  if (o.prims.every((q) => q.t === 3)) { const lens = o.s.kind === "blade", m = welded(o.prims); return [{ ...base, look: look === "glass" || lens ? look : "thin", prims: o.prims, crease: lens ? 25 : 70, dense: !lens && o.prims.length > 60, ...m }]; }
  if (o.s.grow || o.prims.some((q) => q.rag && !q.cyl) || !o.prims.every((q) => FLATS.has(q.code!) || q.turn || q.pan || q.drape || q.puff || q.cyl)) return null;
  if (o.planes?.length && !o.prims.every((q) => FLATS.has(q.code!))) return null;
  return o.prims.map((q): Piece => { const one = { ...base, prims: [q] }; if (q.turn) return { ...one, crease: 50, ...turnedForm(q, q.turn) }; if (q.pan) return { ...one, crease: 50, ...panelForm(q, q.pan) }; if (q.drape) return { ...one, look: look === "glass" ? look : "thin", crease: 80, dense: true, ...draped(q) }; if (q.puff) return { ...one, crease: 70, ...puffed(q) }; if (q.cyl) return { ...one, crease: 50, ...roundForm(q) }; return { ...one, crease: q.round > 1.4 ? 60 : 25, ...flatForm(q, o) }; });
}
function welded(l: Prim[]): { pos: V3[]; tris: Tri[] } { const pos: V3[] = [], at = new Map<string, number>(), id = (v: V3) => { const k = v.map((q) => Math.round(q * 40)).join(); let i = at.get(k); if (i === undefined) { i = pos.length; pos.push(v); at.set(k, i); } return i; }, tris: Tri[] = []; for (const q of l) { const t: Tri = [id(q.a), id(q.b), id(q.c!)]; if (new Set(t).size === 3) tris.push(dot(cross(sub(q.b, q.a), sub(q.c!, q.a)), q.n!) < 0 ? [t[0], t[2], t[1]] : t); } return { pos, tris }; }
