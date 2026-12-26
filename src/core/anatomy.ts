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

/** A limb with bones and muscles, along any number of joints. */
export function flesh(o: Shape3, s: Sculpt): Shape3[] {
  const K = knots(o, s); if (K.length < 2) throw new ArtError(`line ${o.line}: flesh runs along at least two joints: LETTER flesh (JOINT,R) (JOINT,R) ...`);
  const m = o.body.muscle ?? 0.7, b = o.body.bone ?? 0.6, S = s.scale, big = Math.max(...K.map((k) => k.r)) * S, out: Shape3[] = [], n = K.length - 1, U = K.slice(1).map((k, i) => unit(sub(k.w, K[i].w))), sep = `f${o.line}`;
  const bend = K.map((_, i): V3 | null => { if (!i || i === n) return null; const t = sub(U[i - 1], U[i]); return len(t) > 0.16 ? unit(t) : null; }), ask: V3 = o.dirSet ? unit(o.dir) : [1, 0, 0];
  const F = U.map((u, i): V3 => { for (const d of i ? [bend[i], bend[i + 1], ask, [0, 1, 0] as V3] : [bend[1], ask, [0, 1, 0] as V3]) if (d) { const q = off(d, u); if (len(q) > 0.25) return unit(q); } return unit(off([0, 0, 1], u)); });
  const limb = (pts: SPoint[], blend: number) => out.push({ ...o, kind: "limb", pts, blend, folds: 0, sep });
  for (let i = 0; i < n; i++) {
    const A = K[i], B = K[i + 1], u = U[i], f = F[i], L = len(sub(B.w, A.w)), r = (t: number) => mix(A.r, B.r, t), at = (t: number, d: V3, q: number) => pt(A, add(mul(u, t * L), d), Math.max(0.3 / S, q)), share = m * (i === 0 ? 1 : i === 1 ? 0.8 : 0.35), k = o.blend ?? Math.max(0.5, i ? B.r * 0.4 : A.r * 0.7), kb = Math.max(0.5, r(0.35) * (i ? 0.36 : 0.6)), sideW = K[0].w[2] < -0.4 ? -1 : 1, z0 = unit(cross(u, f)), lat = z0[2] * sideW < 0 ? mul(z0, -1) : z0;
    // the bone and what lies close to it
    limb([pt(A, [0, 0, 0], A.r * (i ? 0.84 : 0.94)), at(0.36, [0, 0, 0], r(0.36) * (0.76 + 0.1 * share)), at(0.8, [0, 0, 0], mix(r(0.8), B.r, 0.6) * 0.8), pt(B, [0, 0, 0], B.r * (i + 1 < n ? 0.84 : 0.94))], i ? Math.min(k, A.r * 0.3) : k);
    if (share > 0.05 && r(0.35) * S > 2.2) { // over the joint above, thick, then a tendon
      const front = i ? 0.62 : 1, back = i ? 1.1 : 0.85;
      limb([at(0.05, mul(f, A.r * 0.3), A.r * 0.4), at(0.36, mul(f, r(0.36) * (0.3 + 0.32 * share * front)), r(0.36) * (0.4 + 0.18 * share * front)), at(0.88, mul(f, B.r * 0.4), B.r * 0.3)], kb);
      limb([at(i ? 0.02 : 0.1, mul(f, -A.r * 0.32), A.r * 0.38), at(i ? 0.29 : 0.42, mul(f, -r(0.32) * (0.3 + 0.36 * share * back)), r(0.32) * (0.42 + 0.18 * share * back)), at(i ? 0.72 : 0.84, mul(f, -B.r * 0.42), B.r * 0.32)], kb);
      if (!i && big > 5) limb([pt(A, add(mul(u, -A.r * 0.34), mul(lat, A.r * 0.3)), A.r * 0.5), at(0.2, mul(lat, r(0.2) * (0.42 + 0.16 * m)), r(0.2) * (0.52 + 0.1 * m)), at(0.58, add(mul(lat, r(0.58) * 0.5), mul(f, r(0.58) * 0.2)), r(0.58) * 0.24)], kb);
    }
    // where it bends the bone comes to the skin: a cap on the outside, a knob on either side
    const q = bend[i + 1]; if (i + 1 < n && b > 0.05 && B.r * S > 3.2) {
      if (q) limb([pt(B, add(mul(q, B.r * (0.34 + 0.22 * b)), mul(u, -B.r * 0.22)), B.r * 0.5), pt(B, add(mul(q, B.r * (0.3 + 0.2 * b)), mul(U[i + 1], B.r * 0.3)), B.r * 0.42)], B.r * 0.22);
      if (B.r * S > 6) for (const g of [1, -1]) out.push({ ...o, kind: "ball", sep, tilt: [0, 0, 0], pts: [pt(B, mul(lat, g * B.r * (0.44 + 0.12 * b)), B.r * 0.44)], blend: B.r * 0.2 });
    }
    // the tendon to the heel stands off the bone, with a hollow before it
    if (i && i + 1 < n && b > 0.05 && B.r * S > 4.5) { const h = bend[i + 1] ?? mul(f, -1); limb([at(0.42, mul(h, r(0.42) * 0.5), B.r * 0.34), at(0.76, mul(h, B.r * 0.78), B.r * 0.24), pt(B, mul(h, B.r * (0.6 + 0.2 * b)), B.r * 0.34)], 0.25); }
  }
  return out;
}

/** The trunk of an animal or a monster: pelvis, belly, rib cage, shoulder blades, two muscles along the spine. */
export function trunk(o: Shape3, s: Sculpt): Shape3[] {
  const K = knots(o, s); if (K.length < 2) throw new ArtError(`line ${o.line}: body runs from the rear to the chest: LETTER body (REAR,R) [(BELLY,R)] (CHEST,R) [(NECK,R)]`);
  const b = { wide: 0.82, muscle: 0.6, bone: 0.6, ribs: 0, spine: 0, tuck: 0.35, ...o.body }, S = s.scale, out: Shape3[] = [], neck = K.length > 3 ? K[K.length - 1] : undefined, H = K[0], C = neck ? K[K.length - 2] : K[K.length - 1], L = len(sub(C.w, H.w)), k = o.blend ?? Math.max(1, C.r * 0.42);
  const uAt = (i: number) => unit(sub(K[Math.min(K.length - 1, i + 1)].w, K[Math.max(0, i - 1)].w)), frame = (u: V3) => { const B = backOf(u); return { u, B, Z: unit(cross(u, B)) }; }, fh = frame(uAt(0)), fc = frame(uAt(K.indexOf(C)));
  const ball = (q: Knot, g: ReturnType<typeof frame>, d: [number, number, number], r: V3, bl: number) => out.push({ ...o, kind: "ball", tilt: tiltOf(g.u, g.B, g.Z), pts: [pt(q, add(add(mul(g.u, d[0]), mul(g.B, d[1])), mul(g.Z, d[2])), ...r)], blend: bl }), limb = (pts: SPoint[], bl: number) => out.push({ ...o, kind: "limb", folds: 0, pts, blend: bl }), way = (q: Knot, g: ReturnType<typeof frame>, x: number, y: number, z: number, r: number) => pt(q, add(add(mul(g.u, x), mul(g.B, y)), mul(g.Z, z)), Math.max(0.35 / S, r));
  const c = C.r, h = H.r, w = b.wide, cl = Math.min(Math.max(c * 1.15, L * 0.42), c * 1.7);
  ball(H, fh, [0, 0, 0], [h * 1.02, h * 0.94, h * w], k);
  // the belly hangs between them, and its lower line rises toward the hips
  const mids = K.slice(1, K.indexOf(C)); if (mids.length) for (const [i, q] of mids.entries()) { const g = frame(uAt(i + 1)); ball(q, g, [0, q.r * 0.16 * b.tuck, 0], [Math.max(q.r, (L / (mids.length + 1)) * 0.75), q.r * (1 - 0.12 * b.tuck), q.r * w * 1.02], k); }
  else { const u = unit(sub(C.w, H.w)), g = frame(u), r = (h + c) / 2; ball(H, g, [L * 0.42, r * 0.22 * b.tuck, 0], [L * 0.44, r * (0.96 - 0.26 * b.tuck), r * w * (0.96 - 0.1 * b.tuck)], k); }
  // a rib cage is an egg: deeper than wide, deepest behind the elbows, narrow at the top
  ball(C, fc, [-cl * 0.34, -c * 0.06, 0], [cl, c * 1.02, c * w], k); ball(C, fc, [-cl * 0.12, -c * 0.36, 0], [cl * 0.66, c * 0.72, c * w * 0.66], k);
  if (neck) limb([way(C, fc, c * 0.25, c * 0.28, 0, c * 0.72), pt(neck, [0, 0, 0], neck.r)], k * 1.1);
  if (c * S > 4) {
    if (b.muscle > 0.05) for (const g of [1, -1]) {
      if (c * S > 14) limb([way(H, fh, -h * 0.1, h * 0.74, g * h * w * 0.26, h * 0.24), ...mids.map((q, i) => way(q, frame(uAt(i + 1)), 0, q.r * (0.72 + 0.1 * b.tuck), g * q.r * w * 0.28, q.r * (0.2 + 0.08 * b.muscle))), way(C, fc, 0, c * 0.78, g * c * w * 0.26, c * (0.2 + 0.08 * b.muscle))], c * 0.16);
      if (c * S > 10) limb([way(C, fc, c * 0.42, -c * 0.34, g * c * w * 0.3, c * 0.42), way(C, fc, c * 0.08, -c * 0.62, g * c * w * 0.42, c * (0.32 + 0.1 * b.muscle)), way(C, fc, -c * 0.55, -c * 0.72, g * c * w * 0.26, c * 0.2)], k * 0.45);
      ball(H, fh, [-h * 0.12, -h * 0.02, g * h * w * 0.52], [h * 0.8, h * 0.8, h * w * (0.44 + 0.12 * b.muscle)], k * 0.8); }
    if (b.bone > 0.05 && c * S > 7) for (const g of [1, -1]) { // the shoulder blade, and the corner of the hip
      limb([way(C, fc, -c * 0.34, c * (0.84 + 0.12 * b.bone), g * c * w * 0.3, c * 0.2), way(C, fc, 0, c * 0.36, g * c * w * 0.8, c * 0.24), way(C, fc, c * 0.24, -c * 0.12, g * c * w * 0.9, c * 0.2)], c * 0.3);
      if (h * S > 10) ball(H, fh, [h * 0.42, h * 0.56, g * h * w * 0.62], [h * 0.3, h * 0.24, h * 0.22], h * 0.3); }
  }
  if (b.ribs >= 1 && c * S > 5) { const N = Math.max(2, Math.min(Math.round(b.ribs), Math.floor((cl * 1.12 * S) / 3.4))) /* a rib and its gap need more than three pixels */, R = Math.max(0.8 / S, Math.min(c * 0.12, (cl * 1.3) / N / 3)); for (let i = 0; i < N; i++) { const x = -cl * 0.34 + cl * (0.42 - (1.12 * i) / Math.max(1, N - 1)), t = (x + cl * 0.34) / cl, e = Math.sqrt(Math.max(0.05, 1 - t * t)); for (const g of [1, -1]) limb((c * S < 18 ? [52, 74, 98, 122, 142] : [28, 58, 92, 122, 142]).map((a, j) => way(C, fc, x - j * c * 0.07, c * 0.95 * e * Math.cos(a * RAD) - c * 0.06, g * c * w * 0.95 * e * Math.sin(a * RAD), R * (j === 4 || !j ? 0.6 : 1))), R * 1.3); } }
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
    if (f * S > 1.6 && n > 1) for (let i = 0; i + 1 < n; i++) { const c = mul(add(row[i].base, row[i + 1].base), 0.5); out.push({ ...o, kind: "line", quiet: true, crease: 1, w: 1, pts: [add(c, mul(D, -r * 0.42)), add(c, mul(D, r * 0.04))].map((v) => pt(k, add(v, mul(N, -f)))) }); }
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
