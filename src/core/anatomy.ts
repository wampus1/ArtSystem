// Living bodies are not tubes and balls. A limb has bones that show where it bends, muscles that are thick near the
// body and end in tendons, a trunk has a rib cage, hips and a furrow down its back, an eye is a ball under two lids.
// Each of these is one line of a sculpt; here it becomes the simple forms the engine draws.
//
// All of it is looked at in few pixels: a form that would cover less than about three of them is left out, and what stays
// is broad and runs into its neighbor softly. Ten small bumps are noise; two large ones are an animal.
//
// Everything is worked out from the skeleton itself, from which way a limb bends and where it ends, never from a
// kind of animal: the same line serves a leg with one knee, with three, or an arm that is a leg.

import { ArtError } from "./errors.js";
import type { Sculpt, Shape3, SPoint, V3 } from "./sculpt.js";

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]), unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1)), cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], RAD = Math.PI / 180;
const mix = (a: number, b: number, t: number) => a + (b - a) * t, off = (d: V3, u: V3): V3 => sub(d, mul(u, dot(d, u)));
/** The settings (swing, out, twist) that turn a form's own x, y, z onto these three directions. */
function tiltOf(x: V3, y: V3, z: V3): V3 { const b = Math.asin(Math.max(-1, Math.min(1, z[1]))); return [Math.atan2(x[1], y[1]) / RAD, b / RAD, Math.atan2(-z[0], z[2]) / RAD]; }

interface Knot { joint?: string; /** from its joint */ o: V3; /** where it stands at rest */ w: V3; r: number }
const jointAt = (s: Sculpt, n?: string) => (n ? s.joints.find((q) => q.name === n) ?? s.joints.find((q) => q.name === `${n}_l`) : undefined);
function knots(o: Shape3, s: Sculpt, n = 1): Knot[] {
  return o.pts.map((p) => { const v = p.v, c = (v.length >= 3 + n ? v.slice(0, 3) : [0, 0, 0]) as V3, j = jointAt(s, p.joint ?? o.at); if ((p.joint ?? o.at) && !j) throw new ArtError(`line ${o.line}: there is no joint "${p.joint ?? o.at}"`, { hint: `joints: ${s.joints.map((q) => q.name).join(", ")}` }); return { joint: p.joint, o: c, w: p.joint && j ? add(j.p, c) : c, r: n ? v[v.length - 1] : 0 }; });
}
/** The same place, measured from another joint. */
const from = (s: Sculpt, w: V3, joint: string | undefined, ...q: number[]): SPoint => ({ joint, v: [...sub(w, joint ? jointAt(s, joint)!.p : [0, 0, 0]), ...q] });
const pt = (k: Knot, d: V3, ...q: number[]): SPoint => ({ joint: k.joint, v: [...add(k.o, d), ...q] });
/** Which way is "up the back" of a trunk that runs along u: up if it lies, backward if it stands. */
function backOf(u: V3): V3 { const h: V3 = [u[0], 0, u[2]], l = len(h), H: V3 = l > 0.05 ? mul(h, 1 / l) : [1, 0, 0]; return unit(add(mul(H, -u[1]), [0, l, 0])); }

/** A skin over sections: (JOINT, UP, DOWN, WIDE). Which way is "up" goes along the row without turning over. */
export function hull(o: Shape3, s: Sculpt): Shape3[] {
  const K = o.pts.map((p) => { const v = p.v, q = v.length >= 4 ? v.slice(0, 3) : [0, 0, 0], r = v.slice(v.length >= 4 ? 3 : 0), k = knots({ ...o, pts: [{ joint: p.joint, v: [...q, 1] }] }, s)[0]; return { ...k, q: (r.length === 3 ? r : [r[0], r[0], r[0]]) as V3 }; });
  if (K.length < 2) throw new ArtError(`line ${o.line}: hull runs over at least two sections: LETTER hull (PLACE,UP,DOWN,WIDE) (PLACE,UP,DOWN,WIDE) ...`);
  return [skin(o, K.map((k) => pt(k, [0, 0, 0], ...k.q)), ups(K.map((k) => k.w), o.dirSet ? unit(o.dir) : undefined), o.body.edge ?? 0.4, o.body.cap === undefined ? [0.6, 0.6] : [o.body.cap, o.body.cap], o.blend, { loft: undefined, tilt: [0, 0, 0] }, o.leaf === "sharp")];
}
const skin = (o: Shape3, pts: SPoint[], up: V3[], edge: number, cap: [number, number], blend: number | undefined, over: Partial<Shape3> = {}, sharp = false): Shape3 => ({ ...o, folds: 0, ...over, kind: "hull", pts, blend, loft: { up, edge, cap, sharp } });
/** Up on a form that lies, backward on one that stands: the first number of a section is always that side. */
function ups(P: V3[], ask?: V3): V3[] {
  let was: V3 | null = null; return P.map((_, i) => { const u = unit(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)])), want: V3 = ask ?? [-Math.abs(u[1]), Math.hypot(u[0], u[2]), 0]; let q = off(want, u); if (len(q) < 0.2) q = off(was ?? [-0.7, 0.7, 0.1], u); if (len(q) < 0.05) q = cross(u, [0, 0, 1]); q = unit(q); if (was && dot(q, was) < -0.2) q = mul(q, -1); return (was = q); });
}

/** A limb with bones and muscles, along any number of joints: one skin whose outline swells and narrows. */
export function flesh(o: Shape3, s: Sculpt): Shape3[] {
  const K = knots(o, s); if (K.length < 2) throw new ArtError(`line ${o.line}: flesh runs along at least two joints: LETTER flesh (JOINT,R) (JOINT,R) ...`);
  const m = o.body.muscle ?? 0.7, b = o.body.bone ?? 0.6, n = K.length - 1, U = K.slice(1).map((k, i) => unit(sub(k.w, K[i].w))), sep = `f${o.line}`, S = s.scale;
  const bend = K.map((_, i): V3 | null => { if (!i || i === n) return null; const t = sub(U[i - 1], U[i]); return len(t) > 0.16 ? unit(t) : null; }), ask: V3 = o.dirSet ? unit(o.dir) : [1, 0, 0];
  // the front runs on from one bone to the next without turning over
  let was: V3 | null = null; const F = U.map((u): V3 => { let q = off(ask, u); if (len(q) < 0.35) q = off(was ?? [0, 1, 0], u); if (len(q) < 0.1) q = off([0, 0, 1], u); q = unit(q); if (was && dot(q, was) < -0.3) q = mul(q, -1); return (was = q); });
  const pts: SPoint[] = [], up: V3[] = [], put = (k: Knot, d: V3, f: V3, front: number, back: number, wide: number) => { const a = 0.4 / S; pts.push(pt(k, d, Math.max(a, front), Math.max(a, back), Math.max(a, wide))); up.push(f); };
  for (let i = 0; i < n; i++) {
    const A = K[i], B = K[i + 1], u = U[i], f = F[i], L = len(sub(B.w, A.w)), at = (t: number) => mul(u, t * L), share = m * (i === 0 ? 1 : i === 1 ? 0.8 : 0.3), r = (t: number) => mix(A.r, B.r, t), far = A.r < L * 0.4;
    if (!i) put(A, mul(u, -A.r * 0.2), f, A.r * 0.86, A.r * 0.9, A.r * 0.68);
    // the belly of the muscle lies high; before the lower joint only bone and tendon are left
    const x = i ? 0.3 : 0.36, R = r(x), fr = i ? 0.55 : 0.9, bk = i ? 1.15 : 0.8;
    if (far) put(A, at(x), f, R * (0.82 + 0.34 * share * fr), R * (0.82 + 0.34 * share * bk), R * (0.86 + 0.2 * share)); put(A, at(0.76), f, mix(r(0.76), B.r, 0.65) * 0.9, mix(r(0.76), B.r, 0.65) * (i ? 0.92 : 0.98), mix(r(0.76), B.r, 0.65) * 0.88);
    const q = bend[i + 1], g = i + 1 < n ? unit(add(f, F[i + 1])) : f, out = q ? dot(q, g) : 0, k = 0.24 * b; put(B, [0, 0, 0], g, B.r * (0.96 + k * Math.max(0, out)), B.r * (0.96 + k * Math.max(0, -out)), B.r * (0.94 + 0.12 * b * +(i + 1 < n)));
  }
  const A = K[0], out = [skin(o, pts, up, o.body.edge ?? 0.5, [0.7, 0.6], o.blend ?? Math.max(0.5, A.r * 0.7), { sep })];
  // it grows out of the trunk: a bridge from the shoulder toward what carries it, so that no groove is left between them
  const J = jointAt(s, A.joint), P = J?.parent ? jointAt(s, J.parent) : undefined; if (P && o.blend === undefined) { const d = sub(P.p, A.w), l = len(d); if (l > A.r * 0.6) { const u = mul(d, 1 / l), h = Math.min(l * 0.7, A.r * 1.3); out.push({ ...o, kind: "limb", folds: 0, sep, pts: [pt(A, mul(u, A.r * 0.2), A.r * 0.62), pt(A, mul(u, h), A.r * 0.8)], blend: A.r * 1.1 }); } }
  return out;
}

/** The trunk of an animal or a monster: pelvis, belly, rib cage, shoulder blades, two muscles along the spine. */
export function trunk(o: Shape3, s: Sculpt): Shape3[] {
  const K = knots(o, s); if (K.length < 2) throw new ArtError(`line ${o.line}: body runs from the rear to the chest: LETTER body (REAR,R) [(BELLY,R)] (CHEST,R) [(NECK,R)]`);
  const b = { wide: 0.82, muscle: 0.6, bone: 0.6, ribs: 0, spine: 0, tuck: 0.35, ...o.body }, S = s.scale, out: Shape3[] = [], neck = K.length > 3 ? K[K.length - 1] : undefined, H = K[0], C = neck ? K[K.length - 2] : K[K.length - 1], L = len(sub(C.w, H.w)), k = o.blend ?? Math.max(1, C.r * 0.42);
  const uAt = (i: number) => unit(sub(K[Math.min(K.length - 1, i + 1)].w, K[Math.max(0, i - 1)].w)), frame = (u: V3) => { const B = backOf(u); return { u, B, Z: unit(cross(u, B)) }; }, fh = frame(uAt(0)), fc = frame(uAt(K.indexOf(C)));
  const ball = (q: Knot, g: ReturnType<typeof frame>, d: [number, number, number], r: V3, bl: number) => out.push({ ...o, kind: "ball", tilt: tiltOf(g.u, g.B, g.Z), pts: [pt(q, add(add(mul(g.u, d[0]), mul(g.B, d[1])), mul(g.Z, d[2])), ...r)], blend: bl }), limb = (pts: SPoint[], bl: number) => out.push({ ...o, kind: "limb", folds: 0, pts, blend: bl }), way = (q: Knot, g: ReturnType<typeof frame>, x: number, y: number, z: number, r: number) => pt(q, add(add(mul(g.u, x), mul(g.B, y)), mul(g.Z, z)), Math.max(0.35 / S, r));
  const c = C.r, h = H.r, w = b.wide, cl = Math.min(Math.max(c * 1.15, L * 0.42), c * 1.7), m = b.muscle, pts: SPoint[] = [], up: V3[] = [];
  void ball; const put = (q: Knot, g: ReturnType<typeof frame>, x: number, r: V3) => { pts.push(pt(q, mul(g.u, x), ...r)); up.push(g.B); };
  // haunches are wide and high, the flank is drawn in, the rib cage is deepest behind the elbows, the breast narrows to the neck
  put(H, fh, -h * 0.62, [h * 0.62, h * 0.66, h * w * 0.7]); put(H, fh, h * 0.05, [h * (0.98 + 0.04 * b.bone), h * 0.96, h * w * (0.98 + 0.08 * m)]);
  const mids = K.slice(1, K.indexOf(C)), waist = (r: number): V3 => [r * 0.92, r * (1 - 0.46 * b.tuck), r * w * (0.98 - 0.14 * b.tuck)];
  if (mids.length) for (const [i, q] of mids.entries()) put(q, frame(uAt(i + 1)), 0, waist(q.r)); else put(H, frame(unit(sub(C.w, H.w))), L * 0.44, waist((h + c) / 2));
  if (len(sub(C.w, K[K.indexOf(C) - 1].w)) > c * 0.9) put(C, fc, -c * 0.62, [c * 0.95, c * 1.06, c * w * 0.98]); put(C, fc, 0, [c * (0.94 + 0.08 * b.bone), c * (0.92 + 0.08 * m), c * w * (0.98 + 0.06 * m)]);
  if (neck) { const N = len(sub(neck.w, C.w)); if (N > c * 0.7) put(C, fc, Math.min(c * 0.6, N * 0.45), [mix(c * 0.86, neck.r, 0.25), mix(c * 0.72, neck.r, 0.2), mix(c * w * 0.72, neck.r, 0.3)]); pts.push(pt(neck, [0, 0, 0], neck.r, neck.r, neck.r * 0.94)); up.push(frame(uAt(K.length - 1)).B); } else put(C, fc, c * 0.7, [c * 0.6, c * 0.55, c * w * 0.6]);
  out.push(skin(o, pts, up, o.body.edge ?? 0.4, [0.55, 0.6], k));
  // ribs are hollows between them, drawn on the skin: raised ones hang like drops at this size
  if (b.ribs >= 1 && c * S > 7) { const N = Math.max(2, Math.min(Math.round(b.ribs), Math.floor((cl * 1.1 * S) / 4))); for (let i = 0; i < N; i++) { const x = c * 0.05 - (cl * 1.15 * i) / N; for (const g of [1, -1]) out.push({ ...o, kind: "line", quiet: true, crease: 1, w: 1, pts: [62, 88, 116].map((a, j) => { const q = way(C, fc, x - j * c * 0.1, c * Math.cos(a * RAD), g * c * w * Math.sin(a * RAD), 1); return { joint: q.joint, v: q.v.slice(0, 3) }; }) }); } }
  if (b.spine > 0 && c * 0.13 * b.spine * S > 1.5) { const all = [H, ...mids, C], T = all.reduce((a, q, i) => a + (i ? len(sub(q.w, all[i - 1].w)) : 0), 0), r0 = Math.max(1 / S, c * 0.13 * b.spine), N = Math.max(3, Math.min(24, Math.round(T / (r0 * 2.7)))); for (let i = 0; i <= N; i++) { let d = (T * i) / N, j = 0; while (j < all.length - 2 && d > len(sub(all[j + 1].w, all[j].w))) d -= len(sub(all[j + 1].w, all[j].w)), j++; const A = all[j], B = all[j + 1], l = len(sub(B.w, A.w)) || 1, t = d / l, g = frame(uAt(K.indexOf(t < 0.5 ? A : B))), R = mix(A.r, B.r, t); limb([way(A, g, 0, 0, 0, r0 * 0.7), way(A, g, -r0 * 0.6, 0, 0, r0 * 0.5)].map((p, z) => ({ ...p, v: [...add(add(A.o, mul(sub(B.w, A.w), t)), add(mul(g.B, R * (0.92 - 0.08 * Math.sin(t * Math.PI) * (mids.length ? 0 : 1)) + z * r0 * 0.55), mul(g.u, -z * r0 * 0.5))), p.v[3]] })), r0 * 0.5); } }
  return out;
}

/** An eye is a thing of its own: a ball in a socket, an iris and a pupil that stand on it, and lids that close over it. */
export function eye(o: Shape3, s: Sculpt): Shape3[] {
  const out: Shape3[] = [], S = s.scale, b = { open: 0.75, slant: 0, brow: 0, wide: 0.62, ...o.body }, I = o.ink, form = o.leaf || "round";
  for (const [i, k] of knots(o, s).entries()) {
    const R = k.r, px = R * S, own = !!k.joint && len(k.o) < 1e-6 && /eye/.test(k.joint), J = jointAt(s, k.joint), up = own && J?.parent ? (/_[lr]$/.test(J.parent) && /_[lr]$/.test(J.name) ? J.parent.replace(/_[lr]$/, "") : J.parent) : k.joint, z = own ? k.w[2] - (jointAt(s, up)?.p[2] ?? 0) : k.o[2] || (k.joint ? 0 : k.w[2]), g = z < -0.2 ? -1 : 1;
    const D = unit(o.dirSet ? o.dir : Math.abs(z) > 0.2 ? [0.72, 0.04, 0.68 * g] : [1, 0, 0]), W0 = cross(D, Math.abs(D[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]), W = unit(W0), U = unit(cross(W, D)), Wo = W[2] * g < 0 ? mul(W, -1) : W, tilt = tiltOf(D, U, unit(cross(D, U))), head = (d: V3, ...q: number[]) => from(s, add(k.w, d), up, ...q), base: Shape3 = { ...o, kind: "ball", tilt: [0, 0, 0], pupil: "", mirror: o.mirror || (own && up !== k.joint && !!J && J.name !== k.joint), ink: {}, body: {}, blend: 0 };
    void i; out.push({ ...base, letter: ".", cut: true, pts: [head([0, 0, 0], R * 1.03)] });
    const u0 = mix(-10, 60, b.open), l0 = mix(-12, -46, b.open), a = b.slant * RAD, edge = (t: number, w: number): V3 => sub(mul(add(mul(U, Math.cos(w)), mul(Wo, -Math.sin(w))), Math.cos(t * RAD)), mul(D, Math.sin(t * RAD)));
    if (I.lid && px > 1.1) { const lid = { ...base, letter: I.lid, blend: R * 0.45 }, lift = o.lidOn ? from(s, k.w, o.lidOn, R * 1.17) : head([0, 0, 0], R * 1.17); if (o.lidOn && !jointAt(s, o.lidOn)) throw new ArtError(`line ${o.line}: blink=${o.lidOn}: there is no such joint`);
      if (px > 1.6) out.push({ ...lid, pts: [head([0, 0, 0], R * 1.13)], clip: [edge(l0, a * 0.5)] }); out.push({ ...lid, pts: [lift], clip: [mul(edge(u0, a), -1)], ...(o.lidOn ? { blend: 0.2 } : {}) });
      if (b.brow > 0 && px > 1.6) out.push({ ...lid, kind: "limb", folds: 0, pts: [[-0.95, 0.6], [-0.2, 0.92], [0.95, 0.72]].map(([w, y], j) => head(add(add(mul(Wo, w * R), mul(U, (y + Math.tan(a) * w * 0.8) * R)), mul(D, R * (0.36 + 0.2 * b.brow - (j === 2 ? 0.25 : 0)))), R * (0.24 + 0.12 * b.brow) * (j === 2 ? 0.7 : 1))), blend: R * 0.7 }); }
    out.push({ ...base, pts: [pt(k, [0, 0, 0], R)], apart: true });
    const disc = (letter: string, apex: number, h: number, w: number) => { const deep = 0.36; out.push({ ...base, letter, tilt, pts: [pt(k, mul(D, (apex - deep) * R), deep * R, h * R, w * R)], apart: true }); }, ir = o.body.wide ?? (px < 2.6 ? 0.84 : px < 4 ? 0.72 : 0.62) /* a small eye is mostly iris: white specks look startled */, pu = Math.max(0.34 * ir + 0.1, 0.62 / px);
    if (I.iris && px * ir > 0.9) disc(I.iris, 1.05, ir, ir);
    if (I.pupil) { const h = form === "slit" ? ir * 0.88 : form === "bar" ? pu * 0.55 : pu, w = form === "slit" ? Math.max(0.12, 0.5 / px) : form === "bar" ? ir * 0.8 : pu; if (px > 4) disc(I.pupil, 1.09, h, w); else if (b.open > 0.25) out.push({ ...base, kind: "dot", quiet: true, letter: I.pupil, pts: [pt(k, mul(D, R * 1.06))], size: [(form === "bar" && px > 1.8 ? 2 : form !== "slit" && px > 2.9 ? 2 : 1) / S, (form === "bar" ? 1 : form === "slit" && px > 2.6 ? 3 : px > 1.5 ? 2 : 1) / S] }); }
    if (I.glint && b.open > 0.35 && px > 2.4) { const q = Math.max(1, Math.round(px * 0.24)) / S; out.push({ ...base, kind: "dot", quiet: true, letter: I.glint, pts: [pt(k, mul(unit(add(add(mul(D, 1), mul(U, Math.min(0.42, 0.8 * Math.tan(u0 * RAD)))), mul(Wo, -0.52))), R * 1.08))], size: [q, q] }); }
  }
  return out;
}

/** A hand from five pixels upward: bones of the palm, the two pads, knuckles in an arch, fingers with three parts. */
export function fineHand(o: Shape3, s: Sculpt): Shape3[] {
  const S = s.scale, D = unit(o.dirSet ? o.dir : [0, -1, 0]), out: Shape3[] = [], bony = o.body.bone ?? 0.5; let N = len(o.to) ? unit(o.to) : ([0, 0, -1] as V3); N = off(N, D); N = len(N) < 0.1 ? unit(cross(D, [1, 0, 0])) : unit(N); const W = unit(cross(D, N)), up = W[0] < 0 ? mul(W, -1) : W;
  const n = Math.max(1, Math.min(6, o.n)), curls = o.curls ?? [], sep = `h${o.line}`;
  for (const k of knots(o, s)) {
    const r = k.r, L = o.len === 4 ? r * 2.05 : o.len, f = Math.max(0.5 / S, Math.min(r * 0.31, (r * 1.24) / n)), at = (d: V3, q: number) => pt(k, d, Math.max(0.35 / S, q)), limb = (pts: SPoint[], blend: number, over: Partial<Shape3> = {}) => out.push({ ...o, kind: "limb", folds: 0, pts, blend, sep, ...over }), fan = (o.spreadSet ? o.spread : 16) * RAD, V = (d: number, u: number, m: number): V3 => add(add(mul(D, d * r), mul(up, u * r)), mul(N, m * r));
    limb([at([0, 0, 0], r * 0.62), at(V(0.42, 0, 0), r * 0.64)], r * 0.35);
    const row: { base: V3; d: V3; q: number }[] = []; for (let i = 0; i < n; i++) { const x = n > 1 ? 1 - (2 * i) / (n - 1) : 0, base = V(1.42 - 0.2 * (x - 0.2) ** 2, x * 0.72, -0.06 - 0.1 * (1 - x * x)), a = x * fan * 0.5, d = unit(add(mul(D, Math.cos(a)), mul(up, Math.sin(a)))); row.push({ base, d, q: x }); limb([at(V(0.25, x * 0.3, 0), f * 1.25), at(mul(add(base, V(0.25, x * 0.3, 0)), 0.5), f * 1.28), at(base, f * 1.12)], r * 0.22); }
    out.push({ ...o, kind: "ball", sep, tilt: [0, 0, 0], pts: [at(V(0.55, 0.5, 0.26), r * 0.42)], blend: r * 0.2 }, { ...o, kind: "ball", sep, tilt: [0, 0, 0], pts: [at(V(0.6, -0.46, 0.2), r * 0.38)], blend: r * 0.2 });
    const finger = (base: V3, d: V3, l: number, grip: number, q: number, fold: V3, parts: number[]) => { // each part is thinner in its middle than at its joints
      let v = base, a = grip * 34 * RAD; const P: SPoint[] = [at(v, q * 1.06)]; let e = d; parts.forEach((t, j) => { e = unit(add(mul(d, Math.cos(a)), mul(fold, Math.sin(a)))); const w = add(v, mul(e, l * t)); P.push(at(add(v, mul(e, l * t * 0.5)), q * (0.96 - 0.08 * j)), at(w, q * (1 - 0.1 * j) * (j === parts.length - 1 ? 0.8 : 1 + 0.08 * bony))); v = w; a += grip * [92, 62, 0][j] * RAD; });
      limb(P, 0.22 * f, { toe: true }); const back = unit(sub(mul(fold, Math.cos(a)), mul(d, Math.sin(a)))); if (o.claw) limb([at(sub(v, mul(e, q * 0.2)), q * 0.72), at(add(v, mul(e, q * 1.3)), q * 0.46), at(add(add(v, mul(e, q * 2.5)), mul(back, q * 0.7)), 0.25 / S)], 0, { letter: o.claw, toe: true });
      else if (o.ink.nail && q * S > 1.1) out.push({ ...o, kind: "ball", sep, letter: o.ink.nail, tilt: tiltOf(e, mul(back, -1), cross(e, mul(back, -1))), pts: [pt(k, add(sub(v, mul(e, q * 0.1)), mul(back, -q * 0.42)), q * 0.62, q * 0.42, q * 0.6)], blend: 0, toe: true }); };
    row.forEach((h, i) => { const g = curls[i] ?? o.grip; if (bony > 0.05 && f * S > 1) out.push({ ...o, kind: "ball", sep, tilt: [0, 0, 0], pts: [at(add(h.base, mul(N, -f * (0.24 + 0.2 * bony * g))), f * 1.02)], blend: f * 0.4 }); finger(h.base, h.d, L * (n > 1 ? 1 - 0.13 * (h.q - 0.2) ** 2 * (h.q < 0 ? 1.7 : 0.8) : 1), g, f * (1 - 0.1 * (h.q < -0.8 ? 1 : 0)), N, [0.44, 0.31, 0.25]); });
    if (o.ink.thumb !== "") { const g = curls[n] ?? o.grip, root = V(0.32, 0.5, 0.16), side = unit(add(add(mul(D, 0.62 + 0.2 * g), mul(up, 0.78 * (1 - 0.75 * g))), mul(N, 0.24 + 0.5 * g))), knee = add(root, mul(side, r * 0.72)); limb([at(root, f * 1.35), at(knee, f * 1.2)], r * 0.2); finger(knee, unit(add(side, mul(D, 0.35))), L * 0.62, 0.1 + 0.62 * g, f * 1.1, unit(add(mul(up, -0.7), mul(N, 0.55))), [0.56, 0.44]); }
    if (f * S > 2.6 && n > 1) for (let i = 0; i + 1 < n; i++) { const c = mul(add(row[i].base, row[i + 1].base), 0.5); out.push({ ...o, kind: "line", quiet: true, crease: 1, w: 1, pts: [add(c, mul(D, -r * 0.42)), add(c, mul(D, r * 0.04))].map((v) => pt(k, add(v, mul(N, -f)))) }); }
  }
  return out;
}

/** One bone: a shaft that is thinnest in its middle and ends in two knobs on each side. */
export function bone(o: Shape3, s: Sculpt): Shape3[] {
  const K = knots(o, s), out: Shape3[] = []; for (let i = 0; i + 1 < K.length; i++) { const A = K[i], B = K[i + 1], u = unit(sub(B.w, A.w)), L = len(sub(B.w, A.w)), d = off(o.dirSet ? o.dir : [1, 0, 0], u), z = len(d) > 0.2 ? unit(d) : unit(off([0, 0, 1], u)); out.push({ ...o, kind: "limb", folds: 0, pts: [pt(A, mul(u, A.r * 0.5), A.r * 0.66), pt(A, mul(u, L * 0.5), Math.min(A.r, B.r) * 0.5), pt(B, mul(u, -B.r * 0.5), B.r * 0.66)], blend: o.blend ?? 0.4 }); for (const k of [A, B]) for (const g of [1, -1]) out.push({ ...o, kind: "ball", tilt: [0, 0, 0], pts: [pt(k, mul(z, g * k.r * 0.5), k.r * 0.66)], blend: k.r * 0.28 }); }
  return out;
}

/** An open rib cage: pairs of arches from the spine round to the breast bone; the last ones hang free. */
export function cage(o: Shape3, s: Sculpt): Shape3[] {
  const K = knots(o, s); if (K.length < 2) throw new ArtError(`line ${o.line}: ribs run along a spine: LETTER ribs (TOP,R) (END,R) n=PAIRS w=THICKNESS`);
  const out: Shape3[] = [], S = s.scale, T = Math.max(0.5 / S, o.w === 1 ? Math.max(...K.map((k) => k.r)) * 0.09 : o.w), wide = o.body.wide ?? 0.85, deep = o.body.deep ?? 1, n = o.n, LEN = K.slice(1).map((k, i) => len(sub(k.w, K[i].w))), all = LEN.reduce((a, v) => a + v, 0), ends: SPoint[] = [];
  const at = (t: number) => { let d = t * all, j = 0; while (j < LEN.length - 1 && d > LEN[j]) d -= LEN[j++]; const A = K[j], B = K[j + 1], q = d / (LEN[j] || 1), u = unit(sub(B.w, A.w)), run = u[1] < -0.2 ? mul(u, -1) : u; return { A, d: mul(u, d), r: mix(A.r, B.r, q), u, B: backOf(run) }; }, limb = (pts: SPoint[], blend = 0.3, over: Partial<Shape3> = {}) => out.push({ ...o, kind: "limb", folds: 0, pts, blend, ...over });
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, q = at(t), Z = unit(cross(q.u, q.B)), R = q.r * Math.sin(Math.PI * (0.24 + 0.6 * Math.min(1, t * 1.05))) ** 0.6, free = t > 0.72, sag = (a: number) => mul(q.u, all * 0.13 * Math.sin((a / 180) * Math.PI * 0.5));
    for (const g of [1, -1]) { const A = (free ? [0, 35, 80, 118] : [0, 32, 72, 112, 148, 172]).map((a) => pt(q.A, add(add(q.d, sag(a)), add(mul(q.B, R * deep * (Math.cos(a * RAD) - 1)), mul(Z, g * R * wide * Math.sin(a * RAD)))), T * (free && a > 100 ? 0.6 : 1))); limb(A); if (g > 0 && !free) ends.push(pt(q.A, add(add(q.d, sag(175)), mul(q.B, -2 * R * deep)), T * 1.5)); } }
  if (ends.length > 1) limb(ends, 0.5); const m = Math.max(3, Math.round(all / (T * 3.4))); for (let i = 0; i <= m; i++) { const q = at(i / m); out.push({ ...o, kind: "ball", tilt: tiltOf(q.u, q.B, unit(cross(q.u, q.B))), pts: [pt(q.A, q.d, T * 1.35, T * 1.7, T * 1.8)], blend: 0.3 }); limb([pt(q.A, q.d, T * 0.8), pt(q.A, add(q.d, mul(q.B, T * 2.8)), T * 0.5)], 0.3); }
  return out;
}

/** A muscle that fans out: several strands side by side where it starts, together where it ends. */
export function strands(q: Shape3, o: Shape3, s: Sculpt): Shape3[] {
  const K = knots(q, s), n = Math.max(2, Math.min(7, o.n > 1 ? o.n : Math.round(o.w / Math.max(0.6, o.r * 1.15)))), [a, c, e] = K, u = unit(sub(e.w, a.w)), J = jointAt(s, c.joint ?? o.at)?.p ?? s.joints[0].p, bulge = off(sub(c.w, mul(add(a.w, e.w), 0.5)), u), nrm = unit(len(bulge) > o.r * 0.4 ? bulge : off(sub(c.w, J), u)), X = unit(cross(u, nrm)), R = Math.max(o.w * 0.55, len(off(sub(a.w, J), u))), out: Shape3[] = [], r = Math.min(o.r, (o.w * 0.72) / n + o.r * 0.3);
  for (let i = 0; i < n; i++) { const f = (i / (n - 1)) * 2 - 1, d = (w: number) => add(mul(X, f * w), mul(nrm, -((f * w) ** 2) / (2 * R))); out.push({ ...q, pts: [pt(a, d(o.w * 0.5), r * 0.55), pt(c, d(o.w * 0.34), r * (1 - 0.12 * f * f)), pt(e, d(o.w * 0.07), Math.max(0.4 / s.scale, r * 0.42))], blend: o.blend ?? 0.35 }); }
  return out;
}
