// The parts of a world that are no models: hills, walls and floors from rows of letters, plain bodies. Each knows its
// form (what is drawn) and what is solid, both from the same numbers.

import { paint } from "./paint.js";

/** Ground as a grid of heights. at(x, z) is exactly the height of what is drawn. */
export class Land {
  constructor({ size, at = [0, 0], height = () => 0, paint: kind, paints, water = null, cell, texels }) {
    if (!Array.isArray(size) || !(size[0] > 0 && size[1] > 0)) throw new Error("ground needs size=[metres across x, metres along z]"); this.size = size; this.at0 = at; this.at = this.at.bind(this); this.center = at; this.water = water; this.cell = cell ?? Math.max(0.5, Math.max(...size) / 320); this.texels = texels ?? Math.max(4, Math.min(24, Math.floor(4000 / Math.max(...size))));
    this.nx = Math.max(1, Math.round(size[0] / this.cell)); this.nz = Math.max(1, Math.round(size[1] / this.cell)); this.dx = size[0] / this.nx; this.dz = size[1] / this.nz; this.x0 = at[0] - size[0] / 2; this.z0 = at[1] - size[1] / 2; this.h = new Float32Array((this.nx + 1) * (this.nz + 1));
    for (let j = 0; j <= this.nz; j++) for (let i = 0; i <= this.nx; i++) { const x = this.x0 + i * this.dx, z = this.z0 + j * this.dz, y = typeof height === "number" ? height : height(x, z); if (!Number.isFinite(y)) throw new Error(`ground: height(${x.toFixed(1)}, ${z.toFixed(1)}) gave ${y}, not a number`); this.h[j * (this.nx + 1) + i] = y; }
    this.paints = paints; const first = paints.keys().next().value; this.kind = typeof kind === "function" ? (x, z) => { const k = kind(x, z, this.at(x, z)); if (!paints.has(k)) throw new Error(`ground: paint(${x.toFixed(1)}, ${z.toFixed(1)}) gave "${k}", which is no paint; there are ${[...paints.keys()].join(", ")}`); return k; } : () => kind ?? first; if (typeof kind === "string" && !paints.has(kind)) throw new Error(`ground: there is no paint "${kind}"; there are ${[...paints.keys()].join(", ")}`);
  }
  inside(x, z, m = 0) { return x >= this.x0 + m && z >= this.z0 + m && x <= this.x0 + this.size[0] - m && z <= this.z0 + this.size[1] - m; }
  at(x, z) { const u = Math.max(0, Math.min(this.nx - 1e-6, (x - this.x0) / this.dx)), v = Math.max(0, Math.min(this.nz - 1e-6, (z - this.z0) / this.dz)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, W = this.nx + 1, k = j * W + i, h = this.h; return a + b <= 1 ? h[k] + (h[k + 1] - h[k]) * a + (h[k + W] - h[k]) * b : h[k + W + 1] + (h[k + W] - h[k + W + 1]) * (1 - a) + (h[k + 1] - h[k + W + 1]) * (1 - b); }
  /** How much it rises along x and along z, per metre. */
  slope(x, z) { const e = 0.3; return [(this.at(x + e, z) - this.at(x - e, z)) / (2 * e), (this.at(x, z + e) - this.at(x, z - e)) / (2 * e)]; }
  /** A square of the ground, n cells across from (i, j), in steps of `by` cells: 1 near, 2 and 4 far away. A flat one is a few large ones, but none so large that clipping gets inexact. */
  piece(i0, j0, n, by = 1, span = 4) {
    const W = this.nx + 1, i1 = Math.min(this.nx, i0 + n), j1 = Math.min(this.nz, j0 + n), pos = [], nor = [], uv = [], ix = []; let flat = true; const h0 = this.h[j0 * W + i0]; for (let j = j0; flat && j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.abs(this.h[j * W + i] - h0) > 1e-4) { flat = false; break; }
    const I = [], J = [], wide = Math.max(1, Math.round(4 / this.cell)); for (let i = i0; i < i1; i += flat ? wide : by) I.push(i); I.push(i1); for (let j = j0; j < j1; j += flat ? wide : by) J.push(j); J.push(j1); const put = (i, j, down) => { const x = this.x0 + i * this.dx, z = this.z0 + j * this.dz, [a, b] = flat ? [0, 0] : this.slope(x, z), l = Math.hypot(a, 1, b); pos.push(x, this.h[j * W + i] - down, z); nor.push(-a / l, 1 / l, -b / l); uv.push(x / span, z / span); };
    for (const j of J) for (const i of I) put(i, j, 0); const w = I.length; for (let j = 0; j + 1 < J.length; j++) for (let i = 0; i + 1 < w; i++) { const k = j * w + i; ix.push(k, k + w, k + 1, k + 1, k + w, k + w + 1); }
    if (by > 1 && !flat) { const rim = (list) => { const at = pos.length / 3; for (const [i, j] of list) { put(i, j, 0); put(i, j, 0.25 * by * this.cell + 0.1); } for (let k = 0; k + 1 < list.length; k++) { const a = at + k * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3, a, a + 2, a + 1, a + 2, a + 3, a + 1); } }; rim(I.map((i) => [i, j0])); rim(I.map((i) => [i, j1])); rim(J.map((j) => [i0, j])); rim(J.map((j) => [i1, j])); } // no light through the seam to a finer neighbor
    return { pos, nor, uv, ix };
  }
}

const form = () => ({ pos: [], nor: [], uv: [], ix: [] });
/** One flat face, corners against the clock; uv in metres so that patterns keep their size. Very long ones are cut: clipping gets inexact near the eye. */
function face(f, a, b, c, d, span) { const far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), n = Math.ceil(far(a, b) / 6), m = Math.ceil(far(a, d) / 6); if (n <= 1 && m <= 1) { quad(f, a, b, c, d, span); return; } const at = (s, t) => a.map((v, k) => v + (b[k] - v) * s + (d[k] - v) * t); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) quad(f, at(i / n, j / m), at((i + 1) / n, j / m), at((i + 1) / n, (j + 1) / m), at(i / n, (j + 1) / m), span); }
function quad(f, a, b, c, d, span) { const u = b.map((v, k) => v - a[k]), w = d.map((v, k) => v - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, at = f.pos.length / 3, N = n.map((v) => v / l), A = Math.abs(N[1]) > 0.7 ? [0, 2] : Math.abs(N[0]) > 0.7 ? [2, 1] : [0, 1]; for (const p of [a, b, c, d]) { f.pos.push(...p); f.nor.push(...N); f.uv.push(p[A[0]] / span, (A[1] === 1 ? -p[1] : p[2]) / span); } f.ix.push(at, at + 1, at + 2, at, at + 2, at + 3); }
export function boxForm(f, [x0, y0, z0, x1, y1, z1], span, hide = "") { const p = (i, j, k) => [i ? x1 : x0, j ? y1 : y0, k ? z1 : z0]; if (!hide.includes("U")) face(f, p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0), span); if (!hide.includes("D")) face(f, p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), span); if (!hide.includes("s")) face(f, p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), span); if (!hide.includes("n")) face(f, p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), span); if (!hide.includes("e")) face(f, p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), span); if (!hide.includes("w")) face(f, p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0), span); return f; }

const SHAPES = { box: "[width x, height, depth z]", post: "[radius, height]", ball: "radius", cone: "[radius, height]", ramp: "[width x, height, depth z]: it rises toward the front" };
/** A plain body in place of a model: { box: [w, h, d], paint } and so on. Stands on y = 0. Same facts as digest() gives of a .glb. */
export function plain(def) {
  const kind = Object.keys(SHAPES).find((k) => def[k] !== undefined); if (!kind) throw new Error(`a plain model is one of ${Object.entries(SHAPES).map(([k, v]) => `${k}: ${v}`).join("; ")}`);
  for (const k of Object.keys(def)) if (k !== kind && k !== "paint" && k !== "solid") throw new Error(`a plain model has no "${k}"; it takes ${kind}, paint, solid`);
  const v = [def[kind]].flat(), need = { box: 3, ramp: 3, post: 2, cone: 2, ball: 1 }[kind]; if (v.length !== need || v.some((q) => !(q > 0))) throw new Error(`${kind} takes ${SHAPES[kind]}, all above zero; it got ${JSON.stringify(def[kind])}`);
  let lo, hi, solid; if (kind === "box" || kind === "ramp") { const [w, h, d] = v; lo = [-w / 2, 0, -d / 2]; hi = [w / 2, h, d / 2]; solid = kind === "box" ? { boxes: [[...lo, ...hi]] } : { boxes: Array.from({ length: Math.max(2, Math.ceil(h / 0.2)) }, (_, i, n = Math.max(2, Math.ceil(h / 0.2))) => [lo[0], 0, lo[2] + (d * i) / n, hi[0], (h * (i + 0.5)) / n, lo[2] + (d * (i + 1)) / n]), slopes: [[lo[0], lo[2], hi[0], hi[2], h / 2, 0, h / d]] }; }
  else { const r = v[0], h = kind === "ball" ? 2 * r : v[1]; lo = [-r, 0, -r]; hi = [r, h, r]; solid = { boxes: [], body: { a: [0, 0], b: [0, 0], r: kind === "cone" ? r * 0.6 : r, y0: 0, y1: h } }; }
  return { lo, hi, tris: 0, calls: 1, clips: [], lamps: [], fx: [], nodes: [], ink: true, solid: def.solid === false ? null : solid, plain: { kind, v, paint: def.paint } };
}
/** The faces of a plain body. */
export function plainForm({ kind, v }, span) {
  const f = form(); if (kind === "box") return boxForm(f, [-v[0] / 2, 0, -v[2] / 2, v[0] / 2, v[1], v[2] / 2], span);
  if (kind === "ramp") { const [x, h, z] = [v[0] / 2, v[1], v[2] / 2]; face(f, [-x, h, z], [x, h, z], [x, 0, -z], [-x, 0, -z], span); face(f, [-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z], span); face(f, [x, 0, z], [x, 0, -z], [x, 0, -z], [x, h, z], span); face(f, [-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, 0, -z], span); return f; }
  const n = 14, r = v[0], rings = kind === "ball" ? Array.from({ length: 9 }, (_, i) => { const a = (Math.PI * i) / 8; return [r * Math.sin(a), r - r * Math.cos(a)]; }) : kind === "post" ? [[r, 0], [r, v[1]], [0, v[1]]] : [[r, 0], [0, v[1]]];
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) { const p = ([q, y], a) => [Math.sin((a / n) * 2 * Math.PI) * q, y, Math.cos((a / n) * 2 * Math.PI) * q], at = f.pos.length / 3; face(f, p(rings[i], k), p(rings[i], k + 1), p(rings[i + 1], k + 1), p(rings[i + 1], k), span);
    const flat = kind === "post" && i === 1; if (!flat) for (let c = 0; c < 4; c++) { const x = f.pos[(at + c) * 3], y = f.pos[(at + c) * 3 + 1], z = f.pos[(at + c) * 3 + 2], a = ((k + (c === 1 || c === 2 ? 1 : 0)) / n) * 2 * Math.PI, m = kind === "ball" ? [x / r, (y - r) / r, z / r] : kind === "cone" ? [Math.sin(a) * v[1], r, Math.cos(a) * v[1]] : [Math.sin(a), 0, Math.cos(a)], l = Math.hypot(...m) || 1; f.nor.splice((at + c) * 3, 3, ...m.map((q) => q / l)); f.uv.splice((at + c) * 2, 2, (a * r) / span, -y / span); } }
  return f;
}

/** Rows of letters → walls, floors, and places for things. The first row lies in the north (smallest z), letters run east (x).
 *  legend: { "#": { wall: metres high }, ".": {} floor, "x": "kind" or { place: "kind", ... } }. A blank is nothing at all. */
export function chart({ rows, cell = 2, at = [0, 0, 0], legend = {}, wall, floor, ceiling = null, high = 3 }) {
  rows = typeof rows === "string" ? rows.replace(/^\n+|\s+$/g, "").split("\n") : rows; if (!Array.isArray(rows) || !rows.length) throw new Error("map needs rows: a list of texts, one letter per cell"); const H = rows.length, W = Math.max(...rows.map((r) => r.length)), [X, Y, Z] = at.length === 2 ? [at[0], 0, at[1]] : at, x0 = X - (W * cell) / 2, z0 = Z - (H * cell) / 2;
  const L = { "#": { wall: high }, ".": {}, "+": {}, ...legend }, get = (i, j) => rows[j]?.[i] ?? " ", what = (i, j) => { const c = get(i, j); if (c === " ") return null; const d = L[c]; if (d === undefined) throw new Error(`map: the letter "${c}" in row ${j + 1}, column ${i + 1} is not in the legend; there are ${Object.keys(L).join(" ")}`); return typeof d === "string" ? { place: d } : d; };
  const cells = Array.from({ length: H }, (_, j) => Array.from({ length: W }, (_, i) => what(i, j))), mid = (i, j) => [x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell], places = [], walls = [], floors = [];
  const gather = (key, out) => { const done = new Set(); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = key(i, j); if (k === null || done.has(j * W + i)) continue; let w = 1, d = 1; while (i + w < W && key(i + w, j) === k && !done.has(j * W + i + w)) w++; grow: while (j + d < H) { for (let q = 0; q < w; q++) if (key(i + q, j + d) !== k || done.has((j + d) * W + i + q)) break grow; d++; } for (let b = 0; b < d; b++) for (let a = 0; a < w; a++) done.add((j + b) * W + i + a); out(k, x0 + i * cell, z0 + j * cell, x0 + (i + w) * cell, z0 + (j + d) * cell); } };
  gather((i, j) => { const c = cells[j][i]; return c?.wall ? `${c.wall === true ? high : c.wall}|${c.paint ?? wall ?? ""}` : null; }, (k, a, b, c, d) => { const [h, p] = k.split("|"); walls.push({ box: [a, Y, b, c, Y + Number(h), d], paint: p }); });
  gather((i, j) => { const c = cells[j][i]; return c && !c.wall ? c.paint ?? c.floor ?? floor ?? "" : null; }, (k, a, b, c, d) => floors.push({ box: [a, Y - 0.2, b, c, Y, d], paint: k }));
  const roofs = []; if (ceiling) gather((i, j) => (cells[j][i] && !cells[j][i].wall ? ceiling : null), (k, a, b, c, d) => roofs.push({ box: [a, Y + high, b, c, Y + high + 0.2, d], paint: k }));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const c = cells[j][i]; if (!c?.place) continue; const solid = (a, b) => !!cells[b]?.[a]?.wall, turn = c.turn ?? (solid(i, j - 1) && solid(i, j + 1) && !solid(i - 1, j) && !solid(i + 1, j) ? 90 : 0), [x, z] = mid(i, j); places.push({ letter: get(i, j), kind: c.place, at: [x, Y, z], turn, cell: [i, j], with: c.with }); }
  return { walls, floors, roofs, places, mid, at: (i, j) => { const [x, z] = mid(i, j); return [x, Y, z]; }, size: [W * cell, H * cell], cell, high, open: (x, z) => { const c = cells[Math.floor((z - z0) / cell)]?.[Math.floor((x - x0) / cell)]; return !!c && !c.wall; } };
}
export const makePaint = paint;
