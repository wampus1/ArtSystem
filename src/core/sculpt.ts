// Sculpts: a creature described in THREE dimensions and rendered as pixel art. Language models are
// good at coordinates and poor at drawing a turned, foreshortened body: measured against 1100 sprites
// drawn by people, ours stood flat on one line, filled their outline and stayed in the middle tones
// (DESIGN 47). Here the author says where a knee IS; which way it is seen, what covers what, where
// the light falls and which creases go dark follows from that.
//
// Space: x = forward (where the nose points), y = up (ground = 0), z = its own left; unit = 1 pixel.
// The result is an ordinary sprite: a letter map plus one ramp step per cell.

import { ArtError } from "./errors.js";
import { lightDir } from "./effects.js";
import { applyDrives, Drive } from "./motion.js";
import type { Finish, Relief, Surface } from "./materials.js";

export type V3 = [number, number, number];
export interface SLine { text: string; line: number }
export interface SJoint { name: string; p: V3; parent?: string; /** left or right of a mirrored pair */ side: 0 | 1 | -1; /** arms of a ring: the way this one points, in degrees; swing then curls it in its own plane */ az?: number; axis?: string; /** an arm of a staggered ring that stands behind the others */ back?: boolean }
export interface SPart { name: string; lines: SLine[] }
export interface Sculpt { w: number; h: number; ox: number; oy: number; scale: number; yaw: number; pitch: number; right: boolean; joints: SJoint[]; parts: SPart[]; shadow?: string; /** free pixels under the lowest point */ room?: number; levels?: Record<string, number[]>; /** letters for what lies near and deep inside a clear body: "inner letter + clear letter" */ tint?: Record<string, [string, string]>; /** letters a colored lamp turns others into */ lit?: Record<string, string> }
/** Angles in degrees: swing (what hangs goes forward), out (away from the body), twist (to its left). */
export interface SPose { rot: Record<string, V3>; move: Record<string, V3>; to: Record<string, V3>; yaw?: number; pitch?: number;
  /** worked out by motion rules: where a bone points (v = that bone in its own frame), how much the forms on a joint swell, lamps in space, a light of its own (picture space, length = strength) */
  dir?: Record<string, { d: V3; v: V3 }>; size?: Record<string, V3>; lamps?: { at: V3; power: number; reach: number; color?: boolean }[]; light?: V3 }
export interface SKey { f: number; pose: SPose; ease?: "snap" | "linear" }
export interface SWave { joints: string[]; amp: V3; move?: V3; lag: number; cycles: number; phase: number }
export interface SAnim { frames: number; fps: number; mode: "loop" | "once" | "pingpong"; keys: SKey[]; waves: SWave[]; spin?: number; drives?: Drive[] }
export const stillPose = (): SPose => ({ rot: {}, move: {}, to: {} });

type M3 = [V3, V3, V3]; // columns
const I3: M3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], RAD = Math.PI / 180;
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]), unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ap = (m: M3, v: V3): V3 => [m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2], m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2], m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2]];
const mm = (a: M3, b: M3): M3 => [ap(a, b[0]), ap(a, b[1]), ap(a, b[2])];
function turn([swing, out, twist]: V3): M3 {
  const a = swing * RAD, b = out * RAD, c = twist * RAD;
  const Z: M3 = [[Math.cos(a), Math.sin(a), 0], [-Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
  const X: M3 = [[1, 0, 0], [0, Math.cos(b), -Math.sin(b)], [0, Math.sin(b), Math.cos(b)]];
  const Y: M3 = [[Math.cos(c), 0, Math.sin(c)], [0, 1, 0], [-Math.sin(c), 0, Math.cos(c)]];
  return mm(Y, mm(X, Z));
}
/** A turn around one axis: y sweeps from the nose to its left, z lifts the nose, x rolls. */
export const about = (axis: string, a: number): M3 => turn(axis === "y" ? [0, 0, a] : axis === "z" ? [a, 0, 0] : [0, a, 0]);
/** The smallest rotation that takes direction a to direction b. */
function between(a: V3, b: V3): M3 {
  const u = unit(a), v = unit(b), k = cross(u, v), c = dot(u, v), s = len(k);
  if (s < 1e-6) return c > 0 ? I3 : turn([180, 0, 0]);
  const n = mul(k, 1 / s), rot = (p: V3): V3 => add(add(mul(p, c), mul(cross(n, p), s)), mul(n, dot(n, p) * (1 - c)));
  return [rot([1, 0, 0]), rot([0, 1, 0]), rot([0, 0, 1])];
}

/** The joints of a limb with three bones, from hip to foot: it starts where the body branches. */
export function legOf(s: Sculpt, foot: string): string[] | null {
  const J = (n?: string) => s.joints.find((j) => j.name === n), l = [foot]; for (let k = 0; k < 3; k++) { const p = J(l[0])?.parent; if (!p || (k < 2 && s.joints.filter((j) => j.parent === p).length > 1)) return null; l.unshift(p); }
  const up = J(l[0])!.parent; return up && s.joints.filter((j) => j.parent === l[0]).length === 1 && s.joints.filter((j) => j.parent === up).length > 1 ? l : null;
}
export interface Solved { at: Map<string, { r: M3; p: V3 }>; missed: { joint: string; by: number }[] }
/** Joints after the pose, in the creature's space. */
export function solveJoints(s: Sculpt, pose: SPose): Solved {
  const extra = new Map<string, M3>(), level = new Set(Object.keys(pose.to)), missed: Solved["missed"] = [];
  const fk = () => {
    const at = new Map<string, { r: M3; p: V3 }>();
    for (const j of s.joints) {
      const q = pose.rot[j.name] ?? [0, 0, 0], own0 = turn([q[0], j.side < 0 ? -q[1] : q[1], j.side < 0 ? -q[2] : q[2]]), own = j.az ? mm(about(j.axis ?? "y", j.az), mm(own0, about(j.axis ?? "y", -j.az))) : own0, P = j.parent ? at.get(j.parent)! : null, rest = j.parent ? s.joints.find((k) => k.name === j.parent)!.p : null;
      const mv = pose.move[j.name] ?? [0, 0, 0], p = add(P ? add(P.p, ap(P.r, sub(j.p, rest!))) : j.p, mv);
      let r = level.has(j.name) ? own : P ? mm(P.r, own) : own;
      if (extra.has(j.name)) r = mm(extra.get(j.name)!, r);
      const way = pose.dir?.[j.name]; if (way) r = mm(between(ap(r, way.v), way.d), r);
      at.set(j.name, { r, p });
    }
    return at;
  };
  let at = fk();
  for (const [name, T] of Object.entries(pose.to)) {
    const leg = legOf(s, name); let done = false;
    if (leg) { // thigh, shank and hock fold together, as in a living leg: every bend grows or shrinks by the same share
      const P = leg.map((j) => at.get(j)!.p), v = [0, 1, 2].map((k) => sub(P[k + 1], P[k])), L = v.map(len), want = sub(T, P[0]), chord = unit(sub(P[3], P[0])), side = v.map((b) => { const q = sub(b, mul(chord, dot(b, chord))); return len(q) < 1e-6 ? ([0, 0, 0] as V3) : unit(q); }), bend = v.map((b, k) => Math.acos(Math.max(-1, Math.min(1, dot(b, chord) / (L[k] || 1)))));
      const fold = (f: number): V3[] => v.map((_, k) => add(mul(chord, L[k] * Math.cos(bend[k] * f)), mul(side[k], L[k] * Math.sin(bend[k] * f)))), size = (f: number) => len(fold(f).reduce(add)), goal = len(want); let lo = 0, hi = Math.min(3, (150 * RAD) / Math.max(0.05, ...bend));
      if (size(hi) < goal + 0.5) { done = true; // a leg drawn straight has no bend to fold: the two lower bones do it alone
      if (goal > size(0) + 0.6) missed.push({ joint: name, by: +(goal - size(0)).toFixed(1) });
      for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (size(m) > goal) lo = m; else hi = m; }
      const b = fold((lo + hi) / 2), all = between(b.reduce(add), want);
      for (let k = 0; k < 3; k++) { const now = sub(at.get(leg[k + 1])!.p, at.get(leg[k])!.p); extra.set(leg[k], mm(between(now, ap(all, b[k])), extra.get(leg[k]) ?? I3)); at = fk(); } }
    }
    if (done) continue;
    const c = s.joints.find((j) => j.name === name), b = c?.parent, a = b && s.joints.find((j) => j.name === b)!.parent;
    if (!b || !a) continue;
    const A = at.get(a)!.p, B = at.get(b)!.p, C = at.get(name)!.p, la = len(sub(B, A)), lb = len(sub(C, B)), dir = sub(T, A), d0 = len(dir), d = Math.min(d0, la + lb - 0.01);
    if (d0 > la + lb + 0.6) missed.push({ joint: name, by: +(d0 - la - lb).toFixed(1) });
    const u = unit(dir), x = Math.max(-la, Math.min(la, (la * la - lb * lb + d * d) / (2 * d || 1))), y = Math.sqrt(Math.max(0, la * la - x * x));
    let side = sub(sub(B, A), mul(u, dot(sub(B, A), u))); // the knee keeps pointing where it was drawn
    if (len(side) < 0.05) side = sub([1, 0, 0], mul(u, u[0]));
    extra.set(a, mm(between(sub(B, A), add(mul(u, x), mul(unit(side), y))), extra.get(a) ?? I3)); at = fk();
    const B2 = at.get(b)!.p; extra.set(b, mm(between(sub(at.get(name)!.p, B2), sub(add(A, mul(u, d)), B2)), extra.get(b) ?? I3)); at = fk();
  }
  return { at, missed };
}

// --- the author's lines ------------------------------------------------------------------------

const KINDS = ["limb", "ball", "box", "disc", "sheet", "spikes", "digits", "coat", "shell", "fan", "branch", "wing", "blade", "dot", "line"] as const;
type Kind = (typeof KINDS)[number];
interface SPoint { joint?: string; v: number[] }
interface Shape3 { /** made by digits */ toe?: boolean; /** digits: how far each next one stands back */ stagger: number; /** coat: what stays free of it */ bare: { j?: string; l?: string; v?: number[] }[]; letter: string; kind: Kind; pts: SPoint[]; at?: string; blend?: number; cut: boolean; paint: boolean; on?: string; mirror: boolean; tilt: V3; round: number; step: number; dir: V3; thick: number; size: [number, number]; w: number; loose: boolean; r: number; n: number; len: number; spread: number; claw: string; lift: number; form: "hair" | "plate" | "bump"; pupil: string; trim: string; bands: number; ring: number; arc: number; axis: string; axisSet: boolean; rot?: M3; clear: boolean; dirSet: boolean; to: V3; toSet: boolean; cover: string; bone: string; tip: string; leaf: string; row: number; part: number; line: number; side: 0 | 1 | -1 }
export const isSculptLine = (t: string) => new RegExp(`^(\\S)\\s+(${KINDS.join("|")})\\b`, "i").test(t);

function parse(l: SLine, part: number): Shape3 {
  const m = /^(\S)\s+([a-z]+)\s*(.*)$/i.exec(l.text), kind = m?.[2].toLowerCase() as Kind;
  if (!m || !KINDS.includes(kind)) throw new ArtError(`line ${l.line}: "${l.text.slice(0, 40)}" is not a sculpt line`, { hint: `LETTER ${KINDS.join("|")} (points) [flags], joint NAME (x,y,z), or part NAME` });
  const o: Shape3 = { letter: m[1], kind, pts: [], cut: m[1] === ".", paint: false, mirror: false, tilt: [0, 0, 0], round: 0.8, step: 3, dir: [-0.5, 1, 0], thick: 0.45, size: [1, 1], w: 1, loose: false, r: 0.9, n: 4, len: 4, spread: 50, claw: "", lift: 0.35, form: "hair", pupil: "", trim: "", bands: 0, ring: 0, arc: 360, axis: "y", axisSet: false, stagger: 0, bare: [], clear: false, dirSet: false, to: [0, 0, 0], toSet: false, cover: "", bone: "", tip: "", leaf: "", row: 0, part, line: l.line, side: 0 };
  let rest = m[3];
  const nums = (v: string, n: number[]) => { const q = v.replace(/[()]/g, "").split(/[,x]/).map(Number); if (q.some(Number.isNaN) || !n.includes(q.length)) throw new ArtError(`line ${l.line}: "${v}" needs ${n.join(" or ")} numbers`); return q; };
  rest = rest.replace(/(\w+)=(\([^)]*\)|\[[^\]]*\]|\S+)/g, (_, k: string, v: string) => {
    if (k === "at") o.at = v.toLowerCase(); else if (k === "on") o.on = v.replace(/,/g, ""); else if (k === "blend") o.blend = nums(v, [1])[0]; else if (k === "tilt") { const q = nums(v, [1, 3]); o.tilt = [q[0], q[1] ?? 0, q[2] ?? 0]; }
    else if (k === "round") o.round = nums(v, [1])[0]; else if (k === "step") o.step = Math.max(1, nums(v, [1])[0]); else if (k === "dir") { o.dir = nums(v, [3]) as V3; o.dirSet = true; } else if (k === "thick") o.thick = nums(v, [1])[0];
    else if (k === "size") { const q = nums(v, [1, 2]); o.size = [q[0], q[1] ?? q[0]]; } else if (k === "w") o.w = nums(v, [1])[0]; else if (k === "r") o.r = nums(v, [1])[0]; else if (k === "to") { o.to = nums(v, [3]) as V3; o.toSet = true; }
    else if (k === "form" && (kind === "wing" || kind === "blade")) { const all = kind === "wing" ? ["feather", "membrane"] : ["leaf", "spade", "arrow", "fin"]; if (!all.includes(v)) throw new ArtError(`line ${l.line}: ${kind} form is ${all.join(", ")}, not "${v}"`); o.leaf = v; }
    else if (k === "n") o.n = Math.max(1, Math.min(24, Math.round(nums(v, [1])[0]))); else if (k === "len") o.len = nums(v, [1])[0]; else if (k === "spread") o.spread = nums(v, [1])[0]; else if (k === "lift") o.lift = nums(v, [1])[0];
    else if (k === "claw") { if (v.length !== 1) throw new ArtError(`line ${l.line}: claw= takes the letter of the claws`); o.claw = v; }
    else if (k === "form") { if (v !== "hair" && v !== "plate" && v !== "bump") throw new ArtError(`line ${l.line}: form must be hair, plate or bump, not "${v}"`); o.form = v; }
    else if (k === "pupil" || k === "trim" || k === "cover" || k === "bone" || k === "tip") { if (v.length !== 1) throw new ArtError(`line ${l.line}: ${k}= takes one letter`); o[k] = v; }
    else if (k === "stagger") o.stagger = nums(v, [1])[0];
    else if (k === "bare") { if (kind !== "coat") throw new ArtError(`line ${l.line}: bare= belongs to a coat`); for (const t of v.replace(/^\[|\]$/g, "").match(/\([^)]*\)|[^,()]+/g) ?? []) { const q = t.replace(/[()]/g, "").split(","); if (t[0] !== "(") o.bare.push(t.length === 1 ? { l: t } : { j: t.toLowerCase() }); else { const n = q.slice(1).map(Number); if (q.length !== 5 || n.some(Number.isNaN)) throw new ArtError(`line ${l.line}: an area in bare= is (JOINT,dx,dy,dz,r), got "${t}"`); o.bare.push({ j: q[0].trim().toLowerCase(), v: n }); } } }
    else if (k === "bands") o.bands = nums(v, [1])[0]; else if (k === "arc") o.arc = nums(v, [1])[0]; else if (k === "ring") o.ring = Math.max(1, Math.min(32, Math.round(nums(v, [1])[0])));
    else if (k === "axis") { if (!/^[xyz]$/.test(v)) throw new ArtError(`line ${l.line}: axis is x, y or z`); o.axis = v; o.axisSet = true; }
    else throw new ArtError(`line ${l.line}: unknown setting ${k}=`, { hint: "at=JOINT blend= tilt=(swing,out,twist) on=LETTERS (paint) · box: round= · disc: axis= · sheet: thick= · spikes: step= dir=(x,y,z) r= · digits: n= len= spread= dir= stagger= claw=LETTER · coat: on=LETTERS len= w= step= dir= lift= form=hair|plate|bump pupil=LETTER bare=[JOINT,LETTER,(JOINT,dx,dy,dz,r)] · shell: on=LETTERS thick= trim=LETTER bands= dir= · fan: n= w= dir= to= · branch: n= len= dir= · wing: form=feather|membrane len= n= w= dir= to= cover=LETTER bone=LETTER tip=LETTER · blade: w= form=leaf|spade|arrow|fin dir= · any: ring=N axis=x|y|z arc= · dot: size=WxH · line: w=" });
    return " ";
  });
  rest = rest.replace(/\(([^)]*)\)/g, (_, t: string) => {
    const q = t.split(",").map((v) => v.trim()), named = q.length > 0 && !/^[-+.\d]/.test(q[0]), v = (named ? q.slice(1) : q).map(Number);
    if (v.some(Number.isNaN)) throw new ArtError(`line ${l.line}: can't read the point (${t})`, { hint: "(x,y,z,radius), (JOINT,radius) or (JOINT,dx,dy,dz,radius)" });
    o.pts.push({ joint: named ? q[0].toLowerCase() : undefined, v }); return " ";
  });
  if (kind === "coat" && !/\bw=/.test(l.text)) o.w = 1.8;
  for (const f of rest.split(/\s+/).filter(Boolean)) { if (f === "mirror") o.mirror = true; else if (f === "cut") o.cut = true; else if (f === "paint") o.paint = true; else if (f === "loose") o.loose = true; else if (f === "clear") o.clear = true; else throw new ArtError(`line ${l.line}: unknown word "${f}"`, { hint: "flags: mirror, cut, paint, loose, clear" }); }
  const need = { limb: [1, 4], ball: [1, 3, 4, 6], box: [3, 6], disc: [2, 5], sheet: [0, 3], spikes: [1, 4], digits: [1, 4], coat: [1, 4], shell: [1, 3, 4, 6], fan: [1, 4], branch: [1, 4], wing: [0, 3], blade: [0, 3], dot: [0, 3], line: [0, 3] }[kind], say = { limb: "radius", ball: "radius or rx,ry,rz", box: "half sizes hx,hy,hz", disc: "radius and half thickness", sheet: "nothing more", spikes: "length", digits: "radius of the foot or hand", coat: "radius of the area", shell: "radius or rx,ry,rz of the area", fan: "length of the blade there", branch: "radius", wing: "nothing more", blade: "nothing more", dot: "nothing more", line: "nothing more" }[kind];
  const least = { limb: 1, ball: 1, box: 1, disc: 1, sheet: 3, spikes: 2, digits: 1, coat: 0, shell: 1, fan: 1, branch: 2, wing: 2, blade: 2, dot: 1, line: 2 }[kind];
  if (o.pts.length < least && !o.pts.some((p) => isStar(p.joint))) throw new ArtError(`line ${l.line}: ${kind} needs at least ${least} point${least > 1 ? "s" : ""}`);
  for (const p of o.pts) {
    if (isStar(p.joint)) { if (![...need, ...(need.includes(1) ? [2, 5, ...(need.includes(3) ? [] : [3, 6])] : [])].includes(p.v.length)) throw new ArtError(`line ${l.line}: a chain point is (${p.joint}), (${p.joint},FIRST,LAST) (${p.joint},FIRST,MIDDLE,LAST) or (${p.joint},dx,dy,dz,FIRST,LAST) with ${say}`); continue; }
    const ok = p.joint ? need : kind === "limb" || kind === "spikes" || kind === "digits" || kind === "coat" || kind === "fan" || kind === "branch" ? [4] : kind === "ball" || kind === "shell" ? [4, 6] : kind === "box" ? [6] : kind === "disc" ? [5] : [3];
    if (!ok.includes(p.v.length)) throw new ArtError(`line ${l.line}: a ${kind} point is (x,y,z) or (JOINT) or (JOINT,dx,dy,dz), then ${say}`);
  }
  return o;
}
/** Toes and fingers: a fan of short limbs with a raised knuckle each, and a claw in its own letter. */
function digits(o: Shape3): Shape3[] {
  const D = unit(o.dirSet ? o.dir : [1, 0, 0]), up = cross([0, 0, 1], D), out: Shape3[] = [];
  for (const p of o.pts) {
    const r = p.v[p.v.length - 1], c: V3 = p.v.length === 4 ? [p.v[0], p.v[1], p.v[2]] : [0, 0, 0], toe = Math.max(0.8, Math.min(r * 0.62, (r * 1.75) / o.n));
    for (let i = 0; i < o.n; i++) {
      const f = o.n > 1 ? (i / (o.n - 1)) * 2 - 1 : 0, a = f * o.spread * 0.5 * RAD, d: V3 = add(mul(D, Math.cos(a)), [0, 0, Math.sin(a)]), b = add(add(c, [0, 0, f * (r - toe * 0.6)]), mul(D, -(f + 1) * 0.5 * (o.n - 1) * o.stagger)), L = o.len * (1 - 0.18 * f * f);
      const at = (t: number, u: number, q: number): SPoint => ({ joint: p.joint, v: [...add(add(b, mul(d, t)), mul(up, u)), q] });
      out.push({ ...o, toe: true, kind: "limb", pts: [at(0, 0, toe), at(L * 0.5, toe * 0.45, toe), at(L, -toe * 0.25, toe * 0.8)], blend: o.blend ?? 0.35 });
      if (o.claw) out.push({ ...o, toe: true, letter: o.claw, kind: "limb", pts: [at(L + toe * 0.3, toe * 0.1, Math.max(0.6, toe * 0.55)), at(L + toe * 1.7, -toe * 0.75, 0.3)], blend: 0 });
    }
  }
  return out;
}
/** Antlers, coral, dead wood: a curved beam with tines that leave it on one side and bend its way. */
function branch(o: Shape3): Shape3[] {
  const J = o.pts[0].joint, P = o.pts.map((p) => ({ v: (p.v.length === 4 ? p.v.slice(0, 3) : [0, 0, 0]) as V3, r: p.v[p.v.length - 1] }));
  if (o.pts.some((p) => p.joint !== J)) throw new ArtError(`line ${o.line}: all points of a branch hang on one joint`, { hint: "(JOINT,dx,dy,dz,r) with the same JOINT, or limbs for the parts that bend" });
  const c = P.length > 2 ? spline(P, 8) : P, L = [0]; for (let i = 1; i < c.length; i++) L.push(L[i - 1] + len(sub(c[i].v, c[i - 1].v)));
  const all = L[L.length - 1], side = unit(o.dirSet ? o.dir : [1, 0.4, 0]), pt = (v: V3, r: number): SPoint => ({ joint: J, v: [...v, r] }), out: Shape3[] = [{ ...o, kind: "limb" }];
  for (let i = 0; i < o.n; i++) {
    const t = o.n > 1 ? 0.2 + (0.68 * i) / (o.n - 1) : 0.5, w = t * all; let k = 1; while (k < c.length - 1 && L[k] < w) k++; const f = (w - L[k - 1]) / (L[k] - L[k - 1] || 1), b = add(c[k - 1].v, mul(sub(c[k].v, c[k - 1].v), f)), r = c[k - 1].r + (c[k].r - c[k - 1].r) * f, along = unit(sub(c[k].v, c[k - 1].v));
    const l = o.len * (1 - 0.4 * t) * (0.85 + 0.3 * hash(i, 5, o.line)), d = unit(add(sub(side, mul(along, dot(side, along))), mul(along, 0.3))), m = add(b, mul(d, l * 0.55)), e = add(m, mul(unit(add(d, mul(along, 0.8))), l * 0.45)); // always across the beam: tines along it would merge with it
    out.push({ ...o, kind: "limb", pts: [pt(b, r * 0.8), pt(m, Math.max(0.6, r * 0.62)), pt(e, 0.35)], blend: 0 });
  }
  return out;
}
/** A wing from its arm: feathers in three rows, or fingers with skin between them. Everything hangs on the given joints, so it folds. */
function wing(o: Shape3, s: Sculpt): Shape3[] {
  const bone = o.bone || o.letter, cover = o.cover || o.letter, L = o.len === 4 ? 24 : o.len, thick = o.r === 0.9 ? Math.max(1.6, L * 0.1) : o.r, P = o.pts, arm = (q: number): SPoint[] => P.map((p, i) => ({ joint: p.joint, v: [...(p.v.length ? p.v : p.joint ? [0, 0, 0] : [0, 0, 0]), Math.max(0.8, q * (1 - (0.55 * i) / (P.length - 1)))] }));
  if (o.leaf !== "membrane") {
    const n = o.n === 4 ? 14 : o.n, w = o.w === 1 ? Math.max(1.4, L * 0.105) : o.w, row = (k: number, letter: string, len: number, n: number, wide: number): Shape3 => ({ ...o, kind: "fan", letter, row: k, len, n, w: wide, dir: o.dirSet ? o.dir : [-1, -0.45, 0], tip: k === 1 ? o.tip : "" });
    return [row(1, o.letter, L, n, w), row(2, cover, L * 0.56, n - 1, w * 1.05), row(3, bone, L * 0.27, n + 2, w * 0.9), { ...o, kind: "limb", letter: bone, pts: arm(thick), blend: 0 }];
  }
  // fingers spread from the wrist (the last point); the skin between them ends in a hollow curve
  const W = P[P.length - 1], at = (v: V3): V3 => add((W.v.length ? W.v : [0, 0, 0]) as V3, v), n = Math.max(2, o.n), a = unit(o.dirSet ? o.dir : [-0.55, 1, 0]), b = unit(o.toSet ? o.to : [-0.45, -1, 0]), ang = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) || 1, out: Shape3[] = [{ ...o, kind: "limb", letter: bone, pts: arm(thick), blend: 0.6 }];
  const F = Array.from({ length: n }, (_, i) => { const t = i / (n - 1), d = add(mul(a, Math.sin((1 - t) * ang) / Math.sin(ang)), mul(b, Math.sin(t * ang) / Math.sin(ang))), l = L * (1 - 0.3 * t + 0.12 * Math.sin(Math.PI * t)), bow = mul(cross([0, 0, 1], d), l * -0.09); return { tip: mul(d, l), mid: add(mul(d, l * 0.5), bow) }; });
  const sk = (v: V3): SPoint => ({ joint: W.joint, v: at(v) }), root: SPoint = { joint: P[0].joint, v: P[0].v.length ? P[0].v : [0, 0, 0] };
  F.forEach((f, i) => { out.push({ ...o, kind: "limb", letter: bone, pts: [{ joint: W.joint, v: [...at([0, 0, 0]), thick * 0.5] }, { joint: W.joint, v: [...at(f.mid), thick * 0.4] }, { joint: W.joint, v: [...at(f.tip), 0.4] }], blend: 0 });
    const g = F[i + 1]; if (!g) return; const pts: SPoint[] = [sk([0, 0, 0]), sk(f.mid)]; for (let k = 0; k <= 5; k++) { const t = k / 5, m = add(mul(f.tip, 1 - t), mul(g.tip, t)); pts.push(sk(mul(m, 1 - 0.3 * Math.sin(Math.PI * t)))); } pts.push(sk(g.mid)); out.push({ ...o, kind: "sheet", pts, thick: 0.5, blend: 0 }); });
  // the last panel closes against the body
  const z = F[n - 1], J = (n: string) => s.joints.find((q) => q.name === n || q.name === n + "_l")?.p ?? [0, 0, 0], back = W.joint && root.joint ? sub(add(J(root.joint), root.v as V3), add(J(W.joint), at([0, 0, 0]))) : sub(root.v as V3, at([0, 0, 0]));
  const pts: SPoint[] = [sk([0, 0, 0]), sk(z.mid)]; for (let k = 0; k <= 5; k++) { const t = k / 5; if (k === 5) { pts.push(root); break; } pts.push(sk(mul(add(mul(z.tip, 1 - t), mul(back, t)), 1 - 0.22 * Math.sin(Math.PI * t)))); } out.push({ ...o, kind: "sheet", pts, thick: 0.5, blend: 0 });
  return out;
}
/** (arm*,6,1): every joint of a chain, from the first to the last radius. A ring of chains gives one shape each. */
const isStar = (j?: string) => !!j && /\*(\d+|_[lr])?$/.test(j);
export function chainsOf(joints: { name: string }[], star: string): string[][] {
  const base = star.replace(/\*(\d+|_[lr])?$/, "").replace(/[.*+?^${}()|[\]\\]/g, ""), end = /\*(_[lr])$/.exec(star)?.[1], re = new RegExp(`^${base}(_[a-z])?(\\d+)(_[lr])?$`), by = new Map<string, [number, string][]>();
  for (const j of joints) { const m = re.exec(j.name); if (!m || (end && m[3] !== end)) continue; const n = base + (m[1] ?? "") + m[2] + (end ?? ""), k = m[1] ?? "", l = by.get(k) ?? []; if (!l.some((q) => q[1] === n)) l.push([+m[2], n]); by.set(k, l); }
  const nth = +(/\*(\d+)$/.exec(star)?.[1] ?? 0); // NAME*3 is the third joint of each chain
  return [...by.values()].map((l) => l.sort((a, b) => a[0] - b[0]).map((q) => q[1])).flatMap((l) => (nth ? (l[nth - 1] ? [[l[nth - 1]]] : []) : [l]));
}
function unstar(o: Shape3, s: Sculpt): Shape3[] {
  const stars = o.pts.filter((p) => isStar(p.joint)); if (!stars.length) return [o];
  const found = new Map(stars.map((p) => [p.joint!, chainsOf(s.joints, p.joint!)]));
  for (const [k, c] of found) if (!c.length) throw new ArtError(`line ${o.line}: there is no chain "${k}"`, { hint: "chain NAME (x,y,z) (x,y,z) ... n=6 parent=JOINT makes NAME1 to NAME6" });
  return Array.from({ length: Math.max(...[...found.values()].map((c) => c.length)) }, (_, i) => ({ ...o, pts: o.pts.flatMap((p) => {
    const cs = found.get(p.joint ?? ""); if (!cs) return [p]; const c = cs[i % cs.length];
    return c.map((joint, k) => {
      const v = p.v, t = k / Math.max(1, c.length - 1), m = o.kind === "ball" || o.kind === "shell" || o.kind === "box" || o.kind === "disc" || ["dot", "line", "sheet", "wing", "blade"].includes(o.kind) ? (v.length === 2 || v.length === 5 ? 2 : 1) : v.length > 3 ? v.length - 3 : v.length; if (m < 2) return { joint, v };
      const w = v.slice(-m), a = w[0], b = w[m - 1], r = m === 2 ? a + (b - a) * t : a * (1 - t) * (1 - 2 * t) + w[1] * 4 * t * (1 - t) + b * t * (2 * t - 1); return { joint, v: [...v.slice(0, -m), Math.max(0, r)] }; // three values: a curve through all of them, for bushy tails and bulging trunks
    });
  }) }));
}
function ringed(o: Shape3): Shape3[] {
  if (o.ring < 2) return [o];
  return Array.from({ length: o.ring }, (_, i) => { const a = o.arc >= 360 ? (360 * i) / o.ring : o.arc * (i / (o.ring - 1) - 0.5); return { ...o, rot: about(o.axis, a) }; });
}
/** Lines as shapes, mirrored ones twice. */
const parsed = new Map<string, Shape3[]>();
function shapes(s: Sculpt): Shape3[] {
  const key = JSON.stringify([s.joints, s.parts]), hit = parsed.get(key); if (hit) return hit;
  const names = new Set(s.joints.map((j) => j.name)), out: Shape3[] = [];
  s.parts.forEach((p, k) => p.lines.forEach((l) => {
    const line = parse(l, k); for (const o of unstar(line, s).flatMap((q) => (q.kind === "digits" ? digits(q) : q.kind === "branch" ? branch(q) : q.kind === "wing" ? wing(q, s) : [q])).flatMap(ringed)) {
    const refs = [...o.pts.map((q) => q.joint), o.at].filter((v): v is string => !!v);
    for (const r of refs) if (!names.has(r) && !names.has(r + "_l")) throw new ArtError(`line ${o.line}: there is no joint "${r}"`, { hint: `joints: ${s.joints.map((j) => j.name).join(", ")}` });
    const two = o.mirror || refs.some((r) => !names.has(r));
    for (const side of two ? ([1, -1] as const) : ([0] as const)) {
      const nm = (r?: string) => (r === undefined ? undefined : names.has(r) ? r : r + (side < 0 ? "_r" : "_l"));
      const flip = (v: number[], named: boolean) => { const c = v.slice(), z = named && (o.row ? c.length === 3 : o.kind === "box" ? c.length === 6 : o.kind === "disc" ? c.length === 5 : o.kind === "ball" || o.kind === "shell" ? c.length !== 1 && c.length !== 3 : o.kind === "limb" || o.kind === "spikes" || o.kind === "coat" || o.kind === "fan" ? c.length === 4 : c.length === 3); if (side < 0 && (z || !named)) c[2] = -c[2]; return c; };
      out.push({ ...o, side, at: nm(o.at), pts: o.pts.map((q) => ({ joint: nm(q.joint), v: flip(q.v, !!q.joint) })), tilt: side < 0 ? [o.tilt[0], -o.tilt[1], -o.tilt[2]] : o.tilt, dir: side < 0 ? [o.dir[0], o.dir[1], -o.dir[2]] : o.dir });
    }
    }
  }));
  parsed.set(key, out); if (parsed.size > 60) parsed.delete(parsed.keys().next().value!);
  return out;
}
/** How many forms (not decals) the author described. */
export const formCount = (s: Sculpt): number => { // repeated forms (chains, rings, tines) count half
  let n = 0; s.parts.forEach((p, k) => p.lines.forEach((l) => { const o = parse(l, k); if (o.kind === "dot" || o.kind === "line") return; const c = o.pts.filter((q) => isStar(q.joint)).reduce((q, v) => q + chainsOf(s.joints, v.joint!).reduce((a, b) => a + b.length, 0), 0); n += Math.max(1, c / 2, (o.kind === "branch" || o.kind === "fan" ? o.n : o.ring) / 2); })); return Math.round(n);
};
export const formsOf = (s: Sculpt): Shape3[] => shapes(s);
export function checkSculpt(s: Sculpt): Set<string> { return new Set(shapes(s).flatMap((q) => [q.letter, q.trim, q.pupil, q.tip]).filter((c) => c && c !== ".")); }
/** Which letters lie inside which clear ones, as far as one can tell from the lines. */
export function clearLetters(s: Sculpt): { clear: string[]; solid: string[] } { const q = shapes(s), c = new Set(q.filter((o) => o.clear).map((o) => o.letter)); return { clear: [...c], solid: [...checkSculpt(s)].filter((l) => !c.has(l)) }; }

// --- geometry in view space: X right, Y up, D toward the viewer ----------------------------------

interface Prim { edge?: V3[]; /** a box that is round across its third axis: wheels, gears, plates, barrels */ cyl?: boolean; /** the joint that carries it, and how much it is swollen */ own?: string; gz?: number; t: 0 | 1 | 2 | 3; a: V3; b: V3; ra: number; rb: number; ab: V3; l2: number; L: number; u0: number; ax: M3; r: V3; round: number; c?: V3; n?: V3; /** hair and plates: the skin under them, and a tone of their own */ N?: V3; hue?: number; ref: V3; bc: V3; br: number }
interface Solid { /** armor: the body under it; thick = how far it stands off */ hosts?: Solid[]; th?: number; axis?: V3; s: Shape3; prims: Prim[]; k: number; id: number; thin: boolean; rad: number; box: [number, number, number, number]; c: V3; R: number }

function spline(p: { v: V3; r: number }[], per: number): { v: V3; r: number }[] {
  if (p.length < 3) return p; const out: { v: V3; r: number }[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let q = 0; q < per; q++) { const t = q / per, t2 = t * t, t3 = t2 * t;
      const h1 = 2 * t3 - 3 * t2 + 1, h2 = t3 - 2 * t2 + t, h3 = -2 * t3 + 3 * t2, h4 = t3 - t2, v = [0, 1, 2].map((k) => h1 * b.v[k] + h2 * 0.4 * (c.v[k] - a.v[k]) + h3 * c.v[k] + h4 * 0.4 * (d.v[k] - b.v[k])) as V3;
      out.push({ v, r: b.r + (c.r - b.r) * t }); }
  }
  out.push(p[p.length - 1]); return out;
}

export interface CellInfo { /** steps above the base color at most */ shine?: number; n: number; base: number; finish: Finish; fixed: boolean; surface?: Surface; relief?: Relief; group: string }
export interface Rendered3 { rows: string[]; tones: string; shadow: number[]; levels: Record<string, number[]>; missed: Solved["missed"]; cut: string[]; box: [number, number, number, number]; feet: number[]; /** which way each cell faces (right, up; -1..1) and how near it is */ nx: Float32Array; ny: Float32Array; depth: Float32Array; hidden: string[]; joints: { name: string; x: number; y: number }[] }

function camera(s: Sculpt, pose: SPose) {
  const y = ((pose.yaw ?? 0) + s.yaw) * RAD, p = (s.pitch + (pose.pitch ?? 0)) * RAD, f = s.right ? 1 : -1, cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p);
  return (v: V3): V3 => { const l = v[0] * cy - v[2] * sy, t = v[0] * sy + v[2] * cy; return [f * l, v[1] * cp - t * sp, t * cp + v[1] * sp]; };
}

function build(s: Sculpt, pose: SPose, info: (l: string) => CellInfo) {
  const sk = solveJoints(s, pose), cam = camera(s, pose), S = s.scale, root = s.joints[0], solids: Solid[] = [], decals: { s: Shape3; pts: V3[] }[] = [];
  const frame = (j?: string) => { const n = j ?? root.name, J = s.joints.find((q) => q.name === n)!, a = sk.at.get(n)!; return { r: a.r, w: (v: V3): V3 => add(a.p, ap(a.r, sub(v, J.p))), o: J.p }; };
  const who = (o: Shape3, p: SPoint) => p.joint ?? o.at ?? root.name, swell = (o: Shape3, p: SPoint) => { const z = pose.size?.[who(o, p)]; return z ? Math.cbrt(z[0] * z[1] * z[2]) : 1; };
  const place = (o: Shape3, p0: SPoint): { v: V3; rest: number[]; r: M3 } => { const z = pose.size?.[who(o, p0)]; let p = p0; const f = frame(p.joint ?? o.at), n = ({ limb: 1, spikes: 1, digits: 1, coat: 1, fan: o.row ? 0 : 1, [o.kind === "shell" ? "shell" : "ball"]: p.v.length > 4 ? 3 : p.joint && p.v.length === 3 ? 3 : 1, box: 3, disc: 2, sheet: 0, dot: 0, line: 0 } as Record<string, number>)[o.kind] ?? 0, off0 = p.v.slice(0, p.v.length - n), off = z && p.joint ? off0.map((v, k) => v * z[k]) : off0, at: V3 = p.joint ? add(f.o, off.length ? (off as V3) : [0, 0, 0]) : (off as V3); const c0 = p.joint ? f.o : s.joints.find((q) => q.name === (o.at ?? root.name))!.p, put = o.rot ? add(c0, ap(o.rot, sub(at, c0))) : at; if (z && n) { const m = Math.cbrt(z[0] * z[1] * z[2]); p = { joint: p.joint, v: p.v.map((v, i) => (i < p.v.length - n ? v : v * (n === 3 ? z[i - p.v.length + 3] : m))) }; } return { v: f.w(put), rest: p.v.slice(p.v.length - n), r: o.rot ? mm(f.r, o.rot) : f.r }; };
  const V = (v: V3) => mul(cam(v), S), D = (v: V3) => cam(v);
  const seg = (a: V3, b: V3, ra: number, rb: number, u0: number, ref: V3): Prim => { const ab = sub(b, a), l2 = dot(ab, ab), L = Math.sqrt(l2); return { t: 0, a, b, ra, rb, ab, l2: l2 || 1e-6, L, u0, ax: I3, r: [0, 0, 0], round: 0, ref, bc: mul(add(a, b), 0.5), br: L / 2 + Math.max(ra, rb) }; };
  const all = shapes(s), rots = new Map<Solid, M3>(); let core: Solid[] = [];
  [...all.filter((o) => o.kind !== "coat" && o.kind !== "shell"), ...all.filter((o) => o.kind === "shell"), ...all.filter((o) => o.kind === "coat")].forEach((o) => {
    if (o.kind === "dot" || o.kind === "line") { decals.push({ s: o, pts: o.pts.map((p) => V(place(o, p).v)) }); return; }
    const prims: Prim[] = [];
    if (o.kind === "limb") {
      const P = o.pts.map((p) => { const q = place(o, p); return { v: V(q.v), r: Math.max(0.3, q.rest[0] * S), m: q.r }; }), ref = D(P[0].m[2]), c = P.length > 2 ? spline(P, 4) : P; let u = 0;
      if (c.length === 1) prims.push(seg(c[0].v, c[0].v, c[0].r, c[0].r, 0, ref));
      for (let i = 0; i + 1 < c.length; i++) { const q = seg(c[i].v, c[i + 1].v, c[i].r, c[i + 1].r, u, ref), k = P.length > 2 ? Math.floor(i / 4) : i; q.own = who(o, o.pts[k]); q.gz = swell(o, o.pts[k]); u += q.L; prims.push(q); }
    } else if (o.kind === "ball" || o.kind === "box" || o.kind === "shell") {
      for (const p of o.pts) {
        const q = place(o, p), m = mm(q.r, turn(o.tilt)), r = (q.rest.length === 3 ? q.rest : [q.rest[0], q.rest[0], q.rest[0]]).map((v) => Math.max(0.3, v * S)) as V3, c = V(q.v), ax: M3 = [D(m[0]), D(m[1]), D(m[2])];
        prims.push({ own: who(o, p), gz: swell(o, p), t: o.kind !== "box" ? 1 : 2, a: c, b: c, ra: 0, rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax, r, round: Math.min(o.round * S, ...r), ref: ax[2], bc: c, br: o.kind !== "box" ? Math.max(...r) : Math.hypot(...r) });
      }
    } else if (o.kind === "disc") {
      for (const p of o.pts) {
        const q = place(o, p), m = mm(q.r, turn(o.tilt)), i = "xyz".indexOf(o.axisSet ? o.axis : "z"), r: V3 = [q.rest[0] * S, q.rest[0] * S, Math.max(0.4, q.rest[1] * S)], c = V(q.v), ax: M3 = [D(m[(i + 1) % 3]), D(m[(i + 2) % 3]), D(m[i])];
        prims.push({ own: who(o, p), gz: swell(o, p), cyl: true, t: 2, a: c, b: c, ra: 0, rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax, r, round: Math.min(o.round * S, r[2]), ref: ax[2], bc: c, br: Math.hypot(r[0], r[2]) });
      }
    } else if (o.kind === "sheet") {
      const P = o.pts.map((p) => V(place(o, p).v));
      for (let i = 1; i + 1 < P.length; i++) { const a = P[0], b = P[i], c = P[i + 1], n = unit(cross(sub(b, a), sub(c, a))), bc = mul(add(add(a, b), c), 1 / 3); prims.push({ t: 3, a, b, c, n, ra: Math.max(0.3, o.thick * S), rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax: I3, r: [0, 0, 0], round: 0, ref: n, bc, br: Math.max(len(sub(a, bc)), len(sub(b, bc)), len(sub(c, bc))) + 1 }); }
    } else if (o.kind === "coat") {
      if (!core.length) core = solids.filter((q) => !q.s.paint);
      const area = o.pts.map((p) => { const q = place(o, p); return { c: V(q.v), r: q.rest[0] * S }; }), W = Math.max(0.55, o.w * S), H = o.len * S, step = o.step * S, plate = o.form === "plate";
      // feet, muzzles, faces: no root on them and no tuft across them. Toes and claws are bare unless bare=none
      const all = core.filter((q) => !q.s.cut), some = (q: Solid, f: (p: Prim) => boolean): Solid[] => { const l = q.prims.filter(f); return l.length ? [{ ...q, prims: l, hosts: undefined, ...ball(l) }] : []; }, isJoint = (n: string, own?: string) => own === n || own === `${n}_l` || own === `${n}_r` || (n.endsWith("*") && !!own?.startsWith(n.slice(0, -1)));
      const free = [...(o.bare.some((b) => b.j === "none") ? [] : all.filter((q) => q.s.toe)), ...o.bare.flatMap((b) => (b.v || b.j === "none" ? [] : all.flatMap((q) => (b.l ? (q.s.letter === b.l ? [q] : []) : some(q, (p) => isJoint(b.j!, p.own))))))];
      const holes = o.bare.flatMap((b) => (b.v ? s.joints.filter((j) => isJoint(b.j!, j.name)).map((j) => { const v = b.v!, w = sk.at.get(j.name)!; return { c: V(add(w.p, ap(w.r, [v[0], v[1], j.name.endsWith("_r") ? -v[2] : v[2]]))), r: v[3] * S }; }) : []));
      const taken = (p: V3, gap: number) => holes.some((h) => len(sub(p, h.c)) < h.r) || free.some((q) => len(sub(p, q.c)) < q.R + gap && sdPrims(q, ...p, 1e9) < gap);
      const near = (q: Solid) => core.filter((k) => len(sub(k.c, q.c)) < k.R + q.R + 3);
      const plant = (p: V3, N: V3, about: Solid[], m: M3, k: number) => {
        if (N[2] < -0.45) return; // the far side never shows
        if (area.length && !area.some((q) => len(sub(p, q.c)) < q.r)) return;
        const f = field(about, ...add(p, mul(N, 0.4))) - 0.4; const over = about.find((q) => q.id === hitId)?.s; if (f < -Math.max(1.2, H * 0.45) || (f < -0.35 && over && over.letter !== o.letter && !(o.on ?? "").includes(over.letter))) return; // under another form, or covered by another material
        const h1 = hash(k, 3, o.line), h2 = hash(k, 7, o.line), h3 = hash(k, 11, o.line), root = add(p, mul(N, Math.max(0, -f) - W * 0.35));
        let d = D(ap(m, o.dirSet ? o.dir : [-0.8, -0.8, 0])); d = add(d, mul(cross(N, d), plate ? 0 : (h1 - 0.5) * 0.55)); d = sub(d, mul(N, dot(d, N))); if (len(d) < 0.15) return; d = unit(add(unit(d), mul(N, o.lift)));
        let l = H * (plate ? 0.94 + 0.12 * h2 : 0.75 + 0.5 * h2);
        if (free.length || holes.length) { if (taken(p, 0.35)) return; while (taken(add(root, mul(d, l)), W * 0.5) || taken(add(root, mul(d, l * 0.55)), W * 0.5)) { l *= 0.7; if (l < Math.max(1.2, H * 0.3)) return; } }
        if (o.form === "bump") { const b = W * (0.65 + 0.7 * h2 * h2); prims.push({ ...seg(add(p, mul(N, Math.max(0, -f) + b * (o.lift - 0.35))), add(p, mul(N, Math.max(0, -f) + b * (o.lift - 0.35))), b, b, 0, N), N, hue: h3 - 0.5 }); return; }
        if (o.form === "hair") prims.push({ ...seg(root, add(root, mul(d, l)), W, 0.25, 0, N), N, hue: h3 - 0.5 });
        else { const sd = unit(cross(N, d)), up = unit(cross(d, sd)), r: V3 = [l * 0.62, W, Math.max(0.5, W * 0.38)], c = add(root, mul(d, l * 0.35)); prims.push({ ...seg(c, c, 0, 0, 0, N), t: 1, ax: [d, sd, up], r, br: Math.max(...r), bc: c, N, hue: h3 - 0.5 }); }
      };
      for (const q of core.filter((q) => q.s.part === o.part && !q.s.cut && (!o.on || o.on.includes(q.s.letter)) && q.s.kind !== "sheet" && q.s.kind !== "spikes" && q.s.kind !== "shell" && q.s.kind !== "fan")) {
        const about = near(q), m = rots.get(q)!; let k = q.id * 1000;
        for (const [i, a] of q.prims.entries()) {
          const from = prims.length, z = a.gz ?? 1; // as many tufts on a chest breathing in as on one breathing out
          if (a.t === 0) {
            const ax = a.L > 0.01 ? unit(a.ab) : ([0, 1, 0] as V3), e1 = unit(sub(a.ref, mul(ax, dot(a.ref, ax)))), e2 = cross(ax, e1), first = Math.ceil(a.u0 / step - 1e-6);
            if (q.s.tip && a.u0 + a.L > 0.74 * q.prims.reduce((m, b) => Math.max(m, b.u0 + b.L), 0)) continue; // the tip has its own color
            for (let g = first; g * step < a.u0 + a.L || (a.L < 0.01 && g === first); g++) { const t = a.L > 0.01 ? (g * step - a.u0) / a.L : 0, r = a.ra + (a.rb - a.ra) * t, n = Math.max(4, Math.round((2 * Math.PI * r) / (step * 0.95 * z))); for (let j = 0; j < n; j++) { const an = ((j + (g & 1) * 0.5 + (plate ? 0 : (hash(g, j, k) - 0.5) * 0.4)) / n) * 2 * Math.PI, N = add(mul(e1, Math.cos(an)), mul(e2, Math.sin(an))); plant(add(add(a.a, mul(a.ab, t)), mul(N, r)), N, about, m, k + g * 61 + j); } }
            for (const [end, dir, r] of [[a.a, -1, a.ra], [a.b, 1, a.rb]] as const) if ((dir < 0 && i === 0) || (dir > 0 && i === q.prims.length - 1)) { const n = Math.round((2 * Math.PI * r * r) / (step * step * z * z)); for (let j = 0; j < n; j++) { const y = (j + 0.5) / n, w = Math.sqrt(1 - y * y), an = j * 2.39996, N = add(mul(ax, dir * y), add(mul(e1, w * Math.cos(an)), mul(e2, w * Math.sin(an)))); plant(add(end, mul(N, r)), N, about, m, k + 700 + j * 3 + dir); } }
          } else {
            const [A, B, C] = a.r, n = Math.round((4 * Math.PI * ((((A * B) ** 1.6 + (A * C) ** 1.6 + (B * C) ** 1.6) / 3) ** (1 / 1.6))) / (step * step * z * z));
            // hair is scattered; plates stand in staggered rows across the way they point
            const us: V3[] = [], dir = D(ap(m, o.dirSet ? o.dir : [-0.8, -0.8, 0])), al = a.ax.map((v) => Math.abs(dot(v, dir))), I = al.indexOf(Math.max(...al)), J = (I + 1) % 3, K = (I + 2) % 3;
            if (plate) { const R = Math.max(2, Math.round((Math.PI * (a.r[I] + (a.r[J] + a.r[K]) / 2)) / 2 / step / z)); for (let g = 0; g < R; g++) { const th = ((g + 0.5) / R) * Math.PI, w = Math.sin(th), m = Math.max(1, Math.round((Math.PI * w * (a.r[J] + a.r[K])) / (step * 0.95 * z))); for (let j = 0; j < m; j++) { const an = ((j + (g & 1) * 0.5) / m) * 2 * Math.PI, u: V3 = [0, 0, 0]; u[I] = Math.cos(th); u[J] = w * Math.cos(an); u[K] = w * Math.sin(an); us.push(u); } } }
            else for (let j = 0; j < n; j++) { const y = 1 - (2 * (j + 0.5)) / n, w = Math.sqrt(1 - y * y), an = j * 2.39996; us.push([w * Math.cos(an), y, w * Math.sin(an)]); }
            for (let j = 0; j < us.length; j++) { let u = us[j]; if (a.t === 2) u = mul(u, 1 / Math.max(...u.map(Math.abs))); const at = (v: V3) => add(add(mul(a.ax[0], v[0]), mul(a.ax[1], v[1])), mul(a.ax[2], v[2])), N = unit(at([u[0] / A, u[1] / B, u[2] / C])); plant(add(a.a, at([u[0] * A, u[1] * B, u[2] * C])), N, about, m, k + j); }
          }
          k += 97; for (let i = from; i < prims.length; i++) prims[i].own = a.own;
        }
      }
      if (!prims.length) return;
    } else if (o.kind === "fan") {
      // blades that overlap like feathers: each one a flat leaf, laid a little under the one before
      const P = o.pts.map((p) => { const q = place(o, p); return { v: V(q.v), r: (o.row ? o.len : q.rest[0]) * S, m: q.r }; }), c = P.length > 2 ? spline(P, 8) : P, L = [0]; for (let i = 1; i < c.length; i++) L.push(L[i - 1] + len(sub(c[i].v, c[i - 1].v)));
      const a = unit(o.dir), b = len(o.to) ? unit(o.to) : a, all = L[L.length - 1]; let N = cross(a, b); if (len(N) < 0.1) N = cross(a, P.length > 1 ? unit(sub(o.pts[o.pts.length - 1].v.slice(0, 3) as V3, o.pts[0].v.slice(0, 3) as V3)) : [0, 0, 1]); if (len(N) < 0.1) N = [0, 0, 1];
      if (o.row) { // a wing: along the arm feathers trail, over the hand they swing round to its tip
        const h = P.length - 1, hand = unit(sub(P[h].v, P[h - 1].v)), split = P.length > 2 ? L[8 * (h - 1)] / all : 0.35, trail = unit(D(ap(P[0].m, unit(o.dir)))); let n = cross(hand, trail); if (len(n) < 0.05) n = [0, 0, 1]; n = unit(n); if (n[2] < 0) n = mul(n, -1);
        const W0 = Math.max(0.8, o.w * S), feather = (t: number) => {
          const w = Math.min(0.999, t) * all; let k = 1; while (k < c.length - 1 && L[k] < w) k++; const f = (w - L[k - 1]) / (L[k] - L[k - 1] || 1), q = add(c[k - 1].v, mul(sub(c[k].v, c[k - 1].v), f)), u = t <= split ? 0 : (t - split) / (1 - split), e = u * u * (3 - 2 * u) * 0.94;
          const d = unit(add(mul(trail, 1 - e), mul(hand, e))), l = o.len * S * (0.62 + 0.24 * Math.min(1, t / Math.max(0.1, split)) + 0.34 * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.62)); return { q, d, l, tip: add(q, mul(d, l * 0.8)) };
        };
        // even steps along the OUTER edge, and as many feathers as it takes to close it: gaps show there, not at the arm
        const M = 160, A = [0]; for (let i = 1, a = feather(0).tip; i <= M; i++) { const b = feather(i / M).tip; A.push(A[i - 1] + len(sub(b, a))); a = b; }
        const count = Math.max(o.n, Math.min(36, Math.ceil(A[M] / Math.max(3, W0 * 2.6)) + 1)), W = Math.max(W0, (A[M] / (count - 1)) * 0.68); // few and wide: each one stays visible
        for (let i = 0, g = 0; i < count; i++) {
          const want = (A[M] * i) / Math.max(1, count - 1); while (g < M && A[g] < want) g++; const t = g / M, { q, d, l } = feather(t), sd = unit(cross(n, d)), r: V3 = [l / 2, W, Math.max(0.5, W * 0.26)], at = add(add(q, mul(d, l * 0.45)), mul(n, (o.row - 1) * 1.1 * Math.max(0.8, S) + (o.row === 1 ? 0.5 - t : 0) * W * 0.8 + (i & 1) * 0.25));
          prims.push({ ...seg(at, at, 0, 0, 0, n), own: who(o, o.pts[Math.min(o.pts.length - 1, t <= split ? 0 : P.length - 2)]), t: 1, ax: [d, sd, n], r, br: Math.max(...r), bc: at, N: n, hue: (hash(i, o.row, o.line) - 0.5) * 0.5 });
        }
      } else {
      let n = D(ap(P[0].m, unit(N))); if (n[2] < 0) n = mul(n, -1);
      for (let i = 0; i < o.n; i++) {
        const t = o.n > 1 ? i / (o.n - 1) : 0, w = t * all; let k = 1; while (k < c.length - 1 && L[k] < w) k++; const f = c.length > 1 ? (w - L[k - 1]) / (L[k] - L[k - 1] || 1) : 0, q = c.length > 1 ? add(c[k - 1].v, mul(sub(c[k].v, c[k - 1].v), f)) : c[0].v, l = c.length > 1 ? c[k - 1].r + (c[k].r - c[k - 1].r) * f : c[0].r;
        const m = P[Math.min(P.length - 1, Math.floor(t * P.length))].m, d = D(ap(m, unit(add(mul(a, 1 - t), mul(b, t))))), sd = unit(cross(n, d)), up = unit(cross(d, sd)), W = Math.max(0.7, o.w * S), r: V3 = [l / 2, W, Math.max(0.55, W * 0.3)], at = add(add(q, mul(d, l * 0.46)), mul(up, -t * W * 0.5 * Math.sign(dot(up, n)) - (i & 1) * 0.35));
        prims.push({ ...seg(at, at, 0, 0, 0, n), t: 1, ax: [d, sd, up], r, br: Math.max(...r), bc: at, N: up[2] < 0 ? mul(up, -1) : up, hue: (hash(i, 3, o.line) - 0.5) * 0.6 });
      } }
    } else if (o.kind === "blade") {
      // a flat form with a ridge along its middle: tail tips, fins, leaves, spear heads
      const P = o.pts.map((p) => { const q = place(o, p); return { v: V(q.v), r: 1, m: q.r }; }), c = spline(P.length > 2 ? P : [P[0], { v: mul(add(P[0].v, P[1].v), 0.5), r: 1 }, P[1]], 5), W = (o.w === 1 ? 5 : o.w) * S, N = c.length - 1, form = o.leaf || "leaf", up = D(ap(P[0].m, unit(o.dirSet ? o.dir : [0, 1, 0])));
      const wide = (t: number, s: number) => form === "leaf" ? Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)) ** 0.8 : form === "spade" ? (t < 0.32 ? 0.12 + 0.88 * Math.sin((t / 0.32) * Math.PI / 2) : 1.02 * (1 - ((t - 0.32) / 0.68) ** 1.25)) : form === "arrow" ? 1 - t : s > 0 ? Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.1)) : 0.12;
      const row = c.map((q, i) => { const t = i / N, d = unit(sub(c[Math.min(N, i + 1)].v, c[Math.max(0, i - 1)].v)); let s = sub(up, mul(d, dot(up, d))); if (len(s) < 0.1) s = cross(d, [0, 0, 1]); s = unit(s); let n = unit(cross(d, s)); if (n[2] < 0) n = mul(n, -1); const barb = form === "arrow" && i === 0 ? mul(d, -W * 0.55) : ([0, 0, 0] as V3), a = Math.max(0.05, wide(t, 1)) * W, b = Math.max(0.05, wide(t, -1)) * W; return { m: add(q.v, mul(n, Math.min(a, W) * 0.42)), a: add(add(q.v, mul(s, a)), barb), b: add(sub(q.v, mul(s, b)), barb) }; });
      const tri = (a: V3, b: V3, c: V3) => { const n0 = cross(sub(b, a), sub(c, a)); if (len(n0) < 0.02) return; const n = unit(n0), bc = mul(add(add(a, b), c), 1 / 3); prims.push({ t: 3, a, b, c, n, ra: 0.55 * Math.max(0.8, S), rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax: I3, r: [0, 0, 0], round: 0, ref: n, bc, br: Math.max(len(sub(a, bc)), len(sub(b, bc)), len(sub(c, bc))) + 1 }); };
      for (let i = 0; i < N; i++) for (const e of ["a", "b"] as const) { tri(row[i].m, row[i + 1].m, row[i][e]); tri(row[i + 1].m, row[i + 1][e], row[i][e]); }
    } else { // spikes: cones along a path
      const P = o.pts.map((p) => { const q = place(o, p); return { v: q.v, r: q.rest[0], m: q.r }; }), c = P.length > 2 ? spline(P, 8) : P; let run = 0, next = 0, k = 0; const total = c.reduce((q, p, i) => q + (i ? len(sub(p.v, c[i - 1].v)) : 0), 0);
      for (let i = 0; i + 1 < c.length; i++) { const L = len(sub(c[i + 1].v, c[i].v)); while (next <= run + L + 1e-6 && next <= total) { const t = L ? (next - run) / L : 0, b = add(c[i].v, mul(sub(c[i + 1].v, c[i].v), t)), h = (c[i].r + (c[i + 1].r - c[i].r) * t) * (k++ % 2 ? 0.75 : 1), m = P[Math.min(P.length - 1, Math.floor((next / (total || 1)) * P.length))].m, d = unit(ap(m, o.dir)); prims.push(seg(V(b), V(add(b, mul(d, h))), Math.max(0.5, o.r * S), 0.25, 0, D(m[2]))); next += o.step; } run += L; }
    }
    for (const q of prims) q.own ??= who(o, o.pts[0]);
    const box: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
    for (const q of prims) for (const [c, rx, ry] of q.t === 0 ? [[q.a, q.ra, q.ra], [q.b, q.rb, q.rb]] as [V3, number, number][] : q.t === 1 ? [[q.a, Math.hypot(q.ax[0][0] * q.r[0], q.ax[1][0] * q.r[1], q.ax[2][0] * q.r[2]), Math.hypot(q.ax[0][1] * q.r[0], q.ax[1][1] * q.r[1], q.ax[2][1] * q.r[2])]] as [V3, number, number][] : q.t === 2 ? [[q.a, Math.abs(q.ax[0][0] * q.r[0]) + Math.abs(q.ax[1][0] * q.r[1]) + Math.abs(q.ax[2][0] * q.r[2]), Math.abs(q.ax[0][1] * q.r[0]) + Math.abs(q.ax[1][1] * q.r[1]) + Math.abs(q.ax[2][1] * q.r[2])]] as [V3, number, number][] : [q.a, q.b, q.c!].map((v) => [v, 0.6, 0.6]) as [V3, number, number][]) { box[0] = Math.min(box[0], c[0] - rx); box[1] = Math.min(box[1], c[1] - ry); box[2] = Math.max(box[2], c[0] + rx); box[3] = Math.max(box[3], c[1] + ry); }
    const r = Math.max(...prims.map((q) => (q.t === 0 ? Math.max(q.ra, q.rb) : q.t === 3 ? 0.5 : Math.min(...q.r))));
    solids.push({ s: o, prims, k: o.kind === "coat" || o.kind === "fan" || o.kind === "blade" ? 0 : o.blend !== undefined ? o.blend * S : Math.min(1.8 * Math.max(1, S), r * 0.7), id: solids.length, thin: r < 1.15 && o.kind !== "coat" && o.kind !== "fan", rad: r, box, ...ball(prims) });
    if (o.kind === "shell") {
      const me = solids[solids.length - 1], q = place(o, o.pts[0]); me.k = 0; me.thin = false; me.th = (o.thick === 0.45 ? 1.2 : o.thick) * S; me.axis = D(unit(ap(q.r, o.dirSet ? o.dir : [0, -1, 0])));
      me.hosts = solids.filter((h) => h !== me && !h.hosts && !h.s.paint && (h.s.cut || !o.on || o.on.includes(h.s.letter)) && h.s.kind !== "spikes" && h.s.kind !== "sheet" && h.s.kind !== "fan" && len(sub(h.c, me.c)) < h.R + me.R).map((h) => (h.s.cut ? h : { ...h, k: Math.max(h.k, 4 * S), s: { ...h.s, blend: 1 } })); // metal spans the small bumps instead of copying them
      if (!me.hosts.some((h) => !h.s.cut)) throw new ArtError(`line ${o.line}: this shell touches no shape${o.on ? ` of ${o.on}` : ""}`, { hint: "its points are the middle and size of the AREA it covers; the plate takes its form from the body inside that area" });
    }
    if (o.kind === "shell") { const me = solids[solids.length - 1], hs = me.hosts!.filter((h) => !h.s.cut), t = me.th!; me.box = [Math.max(me.box[0], Math.min(...hs.map((h) => h.box[0])) - t), Math.max(me.box[1], Math.min(...hs.map((h) => h.box[1])) - t), Math.min(me.box[2], Math.max(...hs.map((h) => h.box[2])) + t), Math.min(me.box[3], Math.max(...hs.map((h) => h.box[3])) + t)]; }
    if (o.kind !== "coat") rots.set(solids[solids.length - 1], frame(o.pts[0].joint ?? o.at).r);
  });
  void info;
  return { sk, cam, solids, decals };
}

/** A sphere around all of a solid: most of them are too far away to matter at any one point. */
function ball(P: Prim[]): { c: V3; R: number } {
  const c = mul(P.reduce((a, q) => add(a, q.bc), [0, 0, 0] as V3), 1 / P.length); return { c, R: Math.max(...P.map((q) => len(sub(q.bc, c)) + q.br)) };
}

function dist(q: Prim, x: number, y: number, z: number): number {
  const px = x - q.a[0], py = y - q.a[1], pz = z - q.a[2];
  if (q.t === 0) { const h = Math.max(0, Math.min(1, (px * q.ab[0] + py * q.ab[1] + pz * q.ab[2]) / q.l2)), a = px - q.ab[0] * h, b = py - q.ab[1] * h, c = pz - q.ab[2] * h; return Math.sqrt(a * a + b * b + c * c) - (q.ra + (q.rb - q.ra) * h); }
  if (q.t === 3) {
    const n = q.n!, h = px * n[0] + py * n[1] + pz * n[2], X = x - h * n[0], Y = y - h * n[1], Z = z - h * n[2], E = (q.edge ??= [q.a, q.b, q.b, q.c!, q.c!, q.a]); let inside = true, e = 1e18;
    for (let i = 0; i < 6; i += 2) {
      const A = E[i], B = E[i + 1], ex = B[0] - A[0], ey = B[1] - A[1], ez = B[2] - A[2], wx = X - A[0], wy = Y - A[1], wz = Z - A[2];
      if ((ey * wz - ez * wy) * n[0] + (ez * wx - ex * wz) * n[1] + (ex * wy - ey * wx) * n[2] < 0) inside = false;
      const t = Math.max(0, Math.min(1, (wx * ex + wy * ey + wz * ez) / (ex * ex + ey * ey + ez * ez || 1))), a = wx - t * ex, b = wy - t * ey, c = wz - t * ez; e = Math.min(e, a * a + b * b + c * c);
    }
    return (inside ? Math.abs(h) : Math.sqrt(h * h + e)) - q.ra;
  }
  const u = px * q.ax[0][0] + py * q.ax[0][1] + pz * q.ax[0][2], v = px * q.ax[1][0] + py * q.ax[1][1] + pz * q.ax[1][2], w = px * q.ax[2][0] + py * q.ax[2][1] + pz * q.ax[2][2], [ra, rb, rc] = q.r;
  if (q.cyl) { const a = Math.hypot(u, v) - ra + q.round, c = Math.abs(w) - rc + q.round; return Math.hypot(Math.max(a, 0), Math.max(c, 0)) + Math.min(0, Math.max(a, c)) - q.round; }
  if (q.t === 1) { const k0 = Math.sqrt((u / ra) ** 2 + (v / rb) ** 2 + (w / rc) ** 2), k1 = Math.sqrt((u / (ra * ra)) ** 2 + (v / (rb * rb)) ** 2 + (w / (rc * rc)) ** 2); return k1 < 1e-9 ? -Math.min(ra, rb, rc) : (k0 * (k0 - 1)) / k1; }
  const a = Math.abs(u) - ra + q.round, b = Math.abs(v) - rb + q.round, c = Math.abs(w) - rc + q.round; const A = a > 0 ? a : 0, B = b > 0 ? b : 0, C = c > 0 ? c : 0; return Math.sqrt(A * A + B * B + C * C) + Math.min(0, Math.max(a, b, c)) - q.round;
}
/** How far a form is from the line of sight at least, seen from the front. */
function aside(q: Prim, X: number, Y: number): number {
  if (q.t !== 0) { const a = X - q.bc[0], b = Y - q.bc[1]; return Math.sqrt(a * a + b * b) - q.br; }
  const a = X - q.a[0], b = Y - q.a[1], l = q.ab[0] * q.ab[0] + q.ab[1] * q.ab[1], h = l > 1e-9 ? Math.max(0, Math.min(1, (a * q.ab[0] + b * q.ab[1]) / l)) : 0; const c = a - q.ab[0] * h, d = b - q.ab[1] * h; return Math.sqrt(c * c + d * d) - Math.max(q.ra, q.rb);
}
const sdSolid = (o: Solid, x: number, y: number, z: number, cap: number): number => {
  const a = sdPrims(o, x, y, z, cap); if (!o.hosts || a > 6) return a;
  return Math.max(a, field(o.hosts, x, y, z) - o.th!);
};
const sdPrims = (o: Solid, x: number, y: number, z: number, cap: number): number => { let d = 1e9; for (const q of o.prims) { const bx = x - q.bc[0], by = y - q.bc[1], bz = z - q.bc[2], m = Math.min(d, cap) + q.br; if (m > 0 && bx * bx + by * by + bz * bz > m * m) { d = Math.min(d, Math.max(cap, Math.sqrt(bx * bx + by * by + bz * bz) - q.br)); continue; } d = Math.min(d, dist(q, x, y, z)); } return d; };

let hitId = -1; // which solid the last field() call was nearest to
function field(list: Solid[], x: number, y: number, z: number): number {
  let d = 1e9, id = -1, best = 1e9, grp = "";
  for (const o of list) {
    if (o.s.paint) continue;
    const m = (o.s.cut ? -d : d + o.k) + o.R, X = x - o.c[0], Y = y - o.c[1], Z = z - o.c[2]; if (m < 0 || X * X + Y * Y + Z * Z > m * m) { if (o.s.cut || d < 1e8) continue; }
    if (o.s.cut) { const c = -sdSolid(o, x, y, z, 1e9); if (c > d) { d = c; if (o.s.letter !== ".") id = o.id; } continue; }
    const q = sdSolid(o, x, y, z, d + o.k), k = grp && grp !== o.s.letter.toLowerCase() && o.s.blend === undefined ? 0 : o.k;
    if (q < best) { best = q; id = o.id; }
    if (k > 0 && Math.abs(d - q) < k) { const h = (k - Math.abs(d - q)) / k; d = Math.min(d, q) - (h * h * k) / 4; } else d = Math.min(d, q);
    if (q <= best) grp = o.s.letter.toLowerCase();
  }
  hitId = id; return d;
}

const hash = (a: number, b: number, c = 0) => { let h = Math.imul(a * 374761393 + b * 668265263 + c * 2147483647, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const fr = (v: number) => v - Math.floor(v);

/** What the surface adds to the light, from coordinates that stick to the body. */
function grain(surf: Surface, o: Solid, p: V3, seed: number): number {
  let u = 0, v = 0, bd = 1e9;
  for (const q of o.prims) {
    const d = dist(q, ...p); if (d >= bd) continue; bd = d;
    if (q.t === 0) { const w = sub(p, q.a), h = Math.max(0, Math.min(1, dot(w, q.ab) / q.l2)), n = sub(w, mul(q.ab, h)), ax = unit(q.ab), e1 = unit(sub(q.ref, mul(ax, dot(q.ref, ax)))), e2 = cross(ax, e1); u = q.u0 + h * q.L; v = Math.atan2(dot(n, e2), dot(n, e1)) * Math.max(1.2, (q.ra + q.rb) / 2); }
    else if (q.t < 3) { const w = sub(p, q.a), a = dot(w, q.ax[0]), b = dot(w, q.ax[1]), c = dot(w, q.ax[2]); if (q.r[1] > q.r[0]) { u = -b; v = Math.atan2(a, c) * Math.min(q.r[0], q.r[2]); } else { u = -a; v = Math.atan2(b, c) * Math.min(q.r[1], q.r[2]); } }
    else { u = p[0]; v = p[1]; }
  }
  const cell = (l: number, w: number, dn: number, up: number) => { const i = Math.floor(v / w), f = fr(u / l + hash(i, seed)); return f < 0.3 ? dn : f > 0.72 ? up : 0; };
  switch (surf) {
    case "fur": { // tufts that overlap like shingles: a dark notch under each tip, uneven rows, calm in between
      const j = Math.floor(v / 3.4), q = u / 6.5 + hash(j, seed) * 0.8, a = fr(q), b = Math.abs(fr(v / 3.4) - 0.5) * 2, on = hash(Math.floor(q), j, seed);
      return on < 0.3 ? 0 : a > 0.86 - 0.36 * b * b && a < 0.98 ? -0.15 : a > 0.5 && a < 0.7 && b < 0.45 && on > 0.75 ? 0.07 : 0; }
    case "wood": return cell(11, 1.6, -0.16, 0.07);
    case "scales": case "feathers": { const l = surf === "scales" ? 2.7 : 4, r = Math.floor(u / l), a = fr(u / l), b = Math.abs(fr(v / l + (r & 1) / 2) - 0.5) * 2; return a > 0.78 - 0.3 * b ? -0.15 : a < 0.35 && b < 0.6 ? 0.08 : 0; }
    case "folds": return 0.17 * Math.sin((v * 2 * Math.PI) / 4.6 + 0.12 * u + seed) * Math.min(1, u / 5);
    case "cracks": return hash(Math.floor(u / 4 + v / 7), Math.floor(v / 4), seed) < 0.16 ? -0.28 : 0;
    default: return (hash(Math.floor(u / 2), Math.floor(v / 2), seed) - 0.5) * 0.24;
  }
}
/** Rock and armor: every facet has ONE normal, that of the form under its middle, tipped a little. */
function faceted(o: Solid, p: V3): V3 {
  let q = o.prims[0], bd = 1e9; for (const k of o.prims) { const d = dist(k, ...p); if (d < bd) { bd = d; q = k; } }
  const w = sub(p, q.a), l = q.t === 0 ? w : [dot(w, q.ax[0]), dot(w, q.ax[1]), dot(w, q.ax[2])] as V3, g = Math.max(4.4, Math.min(8, o.rad * 1.15)), c = l.map((v) => Math.floor(v / g)); let b = 1e9, at: V3 = p, id: V3 = [0, 0, 0];
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const a = [c[0] + i, c[1] + j, c[2] + k], h: V3 = [hash(a[0], a[1], a[2] + o.id), hash(a[1], a[2], a[0] + 7), hash(a[2], a[0], a[1] + 13)], s: V3 = [(a[0] + h[0]) * g, (a[1] + h[1]) * g, (a[2] + h[2]) * g], d = (l[0] - s[0]) ** 2 + (l[1] - s[1]) ** 2 + (l[2] - s[2]) ** 2; if (d < b) { b = d; id = h.map((v) => v - 0.5) as V3; at = s; } }
  const W = (v: V3): V3 => (q.t === 0 ? v : add(add(mul(q.ax[0], v[0]), mul(q.ax[1], v[1])), mul(q.ax[2], v[2]))), m = add(q.a, W(at)), e = 0.8;
  // the middle may lie inside: walk half the way to the point that is lit, which is on the surface
  const u = add(mul(m, 0.4), mul(p, 0.6)), n = unit([dist(q, u[0] + e, u[1], u[2]) - dist(q, u[0] - e, u[1], u[2]), dist(q, u[0], u[1] + e, u[2]) - dist(q, u[0], u[1] - e, u[2]), dist(q, u[0], u[1], u[2] + e) - dist(q, u[0], u[1], u[2] - e)]);
  return unit(add(n, mul(W(id), 0.8)));
}

/** Where the model lies on the picture before it is placed: x0, y0 (up), x1, y1. */
export function extent(s: Sculpt, pose: SPose): [number, number, number, number] {
  const b = build(s, pose, () => ({}) as CellInfo), e: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
  for (const o of b.solids) if (!o.s.cut && !o.s.paint) { e[0] = Math.min(e[0], o.box[0]); e[1] = Math.min(e[1], o.box[1]); e[2] = Math.max(e[2], o.box[2]); e[3] = Math.max(e[3], o.box[3]); }
  for (const d of b.decals) if (d.s.loose) for (const p of d.pts) { e[0] = Math.min(e[0], p[0]); e[1] = Math.min(e[1], p[1]); e[2] = Math.max(e[2], p[0]); e[3] = Math.max(e[3], p[1]); }
  return e;
}

const SS = 3;
/** `only`: what one joint carries, alone and complete, also where the rest of the body covers it. */
export function renderSculpt(s: Sculpt, pose: SPose, light: string, info: (l: string) => CellInfo, only?: string): Rendered3 {
  return cast(s, pose, light, info, false, only) as Rendered3;
}
interface Raw { letter: string[]; val: Float32Array; depth: Float32Array; who: Int16Array }
/** `inside`: the same picture without its clear bodies, for what shines through them. */
function cast(s: Sculpt, pose: SPose, light: string, info: (l: string) => CellInfo, inside = false, only?: string): Rendered3 | Raw {
  const { w, h } = s, N = w * h, { sk, cam, solids, decals } = build(s, pose, info), L0 = lightDir(light), power = pose.light ? len(pose.light) : 1, L = pose.light ? unit(pose.light) : unit([L0[0] * 0.72, -L0[1] * 0.72, 0.55]), [lx, ly] = pose.light ? [L[0], -L[1]] : L0, lamps = (pose.lamps ?? []).map((q) => ({ ...q, at: mul(cam(q.at), s.scale), reach: q.reach * s.scale }));
  const paints = solids.filter((o) => o.s.paint), hollow = !inside && solids.some((o) => o.s.clear), body = solids.filter((o) => !o.s.paint && !(inside && o.s.clear)).flatMap((o) => { if (!only || o.s.cut) return [o]; const prims = o.prims.filter((q) => q.own === only); return prims.length ? [{ ...o, prims }] : []; }), core = body.filter((o) => o.s.kind !== "coat"), T = 4, tiles = new Map<number, { close: Solid[]; wide: Solid[]; near: number; far: number }>();
  // in a side view the far limbs step back into shadow, or four legs read as two thick ones
  const rear = new Set(s.joints.filter((j) => j.back).map((j) => j.name)), mid = mul(cam(sk.at.get(s.joints[0].name)!.p), s.scale)[2], dimmed = new Set(Math.abs(Math.sin((s.yaw + (pose.yaw ?? 0)) * RAD)) < 0.5 ? solids.filter((o) => (o.s.side || o.s.pts.some((p) => rear.has(p.joint ?? ""))) && o.c[2] < mid - 2.5 * s.scale).map((o) => o.id) : []);
  const tile = (cx: number, cy: number) => {
    const k = Math.floor(cy / T) * 1000 + Math.floor(cx / T); let t = tiles.get(k); if (t) return t;
    const x0 = Math.floor(cx / T) * T - s.ox, x1 = x0 + T, y1 = s.oy - Math.floor(cy / T) * T, y0 = y1 - T, pick = (m: number) => body.flatMap((o) => {
      if (o.box[0] - m > x1 || o.box[2] + m < x0 || o.box[1] - m > y1 || o.box[3] + m < y0) return [];
      const prims = o.prims.filter((q) => q.bc[0] - q.br - m <= x1 && q.bc[0] + q.br + m >= x0 && q.bc[1] - q.br - m <= y1 && q.bc[1] + q.br + m >= y0); return prims.length ? [prims.length < o.prims.length ? { ...o, prims } : o] : [];
    });
    const close = pick(3); t = { close, wide: pick(7), near: Math.max(-1e9, ...close.flatMap((o) => o.prims.map((q) => q.bc[2] + q.br))) + 0.5, far: Math.min(1e9, ...close.flatMap((o) => o.prims.map((q) => q.bc[2] - q.br))) - 0.5 }; tiles.set(k, t); return t;
  };
  const around = (l: Solid[], X: number, Y: number) => {
    let near = -1e9, far = 1e9; const close: Solid[] = [];
    for (const o of l) { let prims: Prim[] | null = null; const P = o.prims; for (let i = 0; i < P.length; i++) { const q = P[i], ok = aside(q, X, Y) < 3.8; if (ok) { near = Math.max(near, q.bc[2] + q.br); far = Math.min(far, q.bc[2] - q.br); if (prims) prims.push(q); } else if (!prims) prims = P.slice(0, i); } if (!prims) close.push(o); else if (prims.length) close.push({ ...o, prims, ...(prims.length < P.length ? ball(prims) : {}) }); }
    return { close, near: near + 0.5, far: far - 0.5 };
  };
  const letter = new Array<string>(N).fill("."), val = new Float32Array(N), depth = new Float32Array(N).fill(-1e9), who = new Int16Array(N).fill(-1), grained = new Uint8Array(N), face = new Float32Array(N), nx = new Float32Array(N), ny = new Float32Array(N), warm = new Float32Array(N);
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    const T4 = tile(cx, cy); if (!T4.close.length) continue; const { close, near, far } = around(T4.close, cx + 0.5 - s.ox, s.oy - cy - 0.5), wide = T4.wide, seen = new Map<number, [number, number]>(); if (!close.length) continue;
    const got = new Map<string, { n: number; m: number; v: number; d: number; id: number; w: number; g: boolean; f: number; x: number; y: number; l: number }>(); let cover = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const X = cx + (sx + 0.5) / SS - s.ox, Y = s.oy - cy - (sy + 0.5) / SS; let z = near, d = 0, ok = false;
      for (let i = 0; i < 70 && z > far; i++) { d = field(close, X, Y, z); if (d < 0.07) { ok = true; break; } z -= Math.max(0.06, d * 0.95); }
      if (!ok || hitId < 0) continue;
      const o = solids[hitId], p: V3 = [X, Y, z], e = 0.22; cover++;
const f1 = field(close, X + e, Y - e, z - e), f2 = field(close, X - e, Y - e, z + e), f3 = field(close, X - e, Y + e, z - e), f4 = field(close, X + e, Y + e, z + e);
      let n: V3 = unit([f1 - f2 - f3 + f4, -f1 - f2 + f3 + f4, -f1 + f2 - f3 + f4]);
      const full = ((sx + sy) & 1) === 0 || o.thin; // light is smoother than form: five of nine samples carry it
      let c = o.s.letter; for (const q of paints) if ((!q.s.on || q.s.on.includes(c)) && sdSolid(q, X, Y, z, 1e9) < 0) c = q.s.letter;
      if (o.hosts && o.s.trim) { // as wide on the skin where the area's edge cuts it at a slant
        const a = sdPrims(o, X, Y, z, 1e9), g = unit([sdPrims(o, X + e, Y, z, 1e9) - a, sdPrims(o, X, Y + e, z, 1e9) - a, sdPrims(o, X, Y, z + e, 1e9) - a]), t = dot(g, n); if (-a < (o.s.w === 1 ? 1.5 : o.s.w) * Math.max(1, s.scale * 0.8) * Math.sqrt(Math.max(0.02, 1 - t * t))) c = o.s.trim; }
      if (o.s.pupil) { let q = o.prims[0], bd = 1e9; for (const k of close.find((k) => k.id === o.id)!.prims) { const f = dist(k, ...p); if (f < bd) { bd = f; q = k; } } const u = unit(sub(p, q.a)); if (q.ra > 1.25 && dot(u, unit([L[0] * -0.25, -0.1, 1])) > 0.8) c = o.s.pupil; }
      if (o.s.tip) { let q = o.prims[0], bd = 1e9; for (const k of close.find((k) => k.id === o.id)!.prims) { const f = dist(k, ...p); if (f < bd) { bd = f; q = k; } } if (q.t === 0 ? q.u0 + Math.max(0, Math.min(1, dot(sub(p, q.a), q.ab) / q.l2)) * q.L > 0.76 * o.prims.reduce((a, b) => Math.max(a, b.u0 + b.L), 0) : dot(sub(p, q.a), q.ax[0]) / q.r[0] > 0.42) c = o.s.tip; }
      const C = info(c); let v = 0.5, near_lamp = 0;
      // a tuft or plate is lit partly like the skin it grows on: the body keeps its form
      let own = 0;
      if (o.s.kind === "coat" || o.s.kind === "fan") { let q = o.prims[0], bd = 1e9; for (const k of close.find((k) => k.id === o.id)!.prims) { const f = dist(k, ...p); if (f < bd) { bd = f; q = k; } } const w = sub(p, q.a);
        if (o.s.form === "bump") { own = 0.2 * q.hue!; } else if (q.t === 0) { own = 0.26 * (Math.max(0, Math.min(1, dot(w, q.ab) / q.l2)) - 0.5) + 0.16 * q.hue!; n = unit(add(mul(n, 0.5), mul(q.N!, 0.6))); }
        else { const a = dot(w, q.ax[0]) / q.r[0], b = dot(w, q.ax[1]) / q.r[1]; own = (a * a * (a > 0 ? 1 : 0.2) + b * b * (o.s.row ? 0.95 : 0.7) > 0.55 ? (o.s.kind === "fan" ? -0.26 : -0.14) : 0.03 + 0.05 * a) + 0.05 * q.hue!; n = unit(add(mul(n, 0.2), mul(q.N!, 0.8))); } // a dark edge, light just before it
      }
      // skin stretched between fingers billows: its light turns across the sheet instead of standing still
      if (o.s.kind === "sheet") { const w = sub(p, o.c); n = unit(add(n, mul(sub(w, mul(n, dot(w, n))), 1.05 / Math.max(1, o.R)))); }
      // plates of a shell overlap: a dark line under each edge, light on the next one
      if (o.hosts && o.s.bands && c === o.s.letter) { const t = dot(sub(p, o.prims[0].a), o.axis!) / (o.s.bands * Math.max(0.5, s.scale)), a = t - Math.floor(t); own = a > 0.76 ? -0.22 : a < 0.26 ? 0.09 : 0; }
      if (o.s.kind === "coat" && o.s.form === "bump") own *= 0.3;
      const skin = o.hosts ? o.hosts.reduce((a, b) => (!b.s.cut && sdPrims(b, ...p, 1e9) < sdPrims(a, ...p, 1e9) ? b : a)) : o;
      if (!C.fixed && full) {
        const smooth = n; if (C.relief === "planes") n = faceted(skin, p);
        // covering and cast shadow change slowly: once per form and pixel is enough
        const nl = dot(n, L); let known = seen.get(o.id);
        if (!known) {
          let ao = 0, lit = 1; for (const [q, k] of [[1.2, 0.45], [2.6, 0.3], [4.6, 0.2]]) ao += (k * Math.max(0, q - field(wide, X + smooth[0] * q, Y + smooth[1] * q, z + smooth[2] * q))) / q;
          if (nl > 0) for (let q = 1.4; q < 34;) { const f = field(core, X + smooth[0] * 0.9 + L[0] * q, Y + smooth[1] * 0.9 + L[1] * q, z + smooth[2] * 0.9 + L[2] * q); lit = Math.min(lit, Math.max(0, (6 * f) / q)); if (lit < 0.05) break; q += Math.max(0.8, f); }
          known = [Math.max(0, 1 - 1.25 * ao), lit]; if (nl > 0) seen.set(o.id, known);
        }
        const [ao, lit] = known;
        const key = Math.max(0, nl, o.prims[0].t === 3 ? 0.35 - 0.45 * nl : 0), wrap = Math.max(0, (nl + 0.45) / 1.45), back = Math.max(0, -n[0] * L[0] * 0.8 - n[1] * L[1] * 0.3) * (1 - n[2]) * 0.12;
        v = 0.05 + ao * (0.2 * wrap + 0.1 * Math.max(0, n[1]) + back) + (0.35 + 0.65 * ao) * (0.3 + 0.7 * lit) * 0.62 * key;
        const H = unit(add(L, [0, 0, 1])), sp = Math.max(0, dot(n, H));
        if (C.finish === "metal") { const up = 2 * n[2] * n[1]; v = 0.45 * v + ao * (up > 0.12 ? 0.42 : up > -0.12 ? 0.02 : 0.2) + 0.6 * lit * sp ** 18; }
        else if (C.finish === "wet" || C.finish === "glass" || C.finish === "gem") v += 0.55 * lit * sp ** 24;
        else if (C.finish === "glow") v = 0.55 + 0.45 * n[2];
        else if (C.finish === "skin") v = 0.18 + 0.82 * v;
        else if (C.finish === "flat") v = 0.5;
        if (o.s.clear) v = 0.16 + 0.72 * v + 0.3 * Math.max(0, -nl) * (1 - 0.5 * n[2]); // light goes through and gathers on the far side
        // the far limb of a pair lies in shade; a far wing or cloak is a large area and has to step back further
        if (dimmed.has(o.id)) v *= o.s.kind === "fan" || o.s.kind === "sheet" ? 0.44 : 0.58;
        if (power !== 1) v = 0.03 + (v - 0.03) * (0.35 + 0.65 * power);
        for (const q of lamps) { const w = sub(q.at, p), d = len(w), fall = Math.max(0, 1 - d / q.reach); if (!fall) continue; const g = q.power * fall * (2 - fall) * (0.12 + 0.88 * Math.max(0, dot(n, w) / (d || 1))) * (0.4 + 0.6 * ao); v += 0.75 * g; if (q.color) near_lamp += g; }
        v += own;
        if (C.surface && o.s.kind !== "coat") v += grain(C.surface, skin, p, o.id * 7 + 3) * (0.45 + 0.55 * ao) * Math.max(0.35, Math.min(1, o.rad / 4.4)); // little texture on thin limbs: it would read as noise
      }
      const g = got.get(c) ?? { n: 0, m: 0, v: 0, d: 0, id: hitId, w: 0, g: false, f: 0, x: 0, y: 0, l: 0 }; g.n++; g.x += n[0]; g.y += n[1]; g.l += near_lamp; if (full || C.fixed) { g.v += v; g.m++; } g.d += z; g.f += n[2]; g.w += o.thin || C.fixed ? 2.2 : 1; g.g ||= !!C.surface; g.id = o.id; got.set(c, g);
    }
    if (cover < SS * SS * 0.4) { if (![...got.values()].some((g) => solids[g.id].thin && g.n >= 3)) continue; }
    let b = "", bw = 0; for (const [c, g] of got) if (g.w > bw) { bw = g.w; b = c; }
    if (!b) continue; const i = cy * w + cx, g = got.get(b)!; letter[i] = b; val[i] = g.m ? g.v / g.m : 0.45; depth[i] = g.d / g.n; face[i] = g.f / g.n; nx[i] = g.x / g.n; ny[i] = g.y / g.n; warm[i] = g.m ? g.l / g.m : 0; who[i] = g.id; grained[i] = g.g ? 1 : 0;
  }
  if (inside) return { letter, val, depth, who };
  if (hollow) { // jelly, glass, ghosts: what is inside shows where one looks straight in; the rim and the glints stay
    const q = cast(s, pose, light, info, true) as Raw;
    for (let i = 0; i < N; i++) if (who[i] >= 0 && solids[who[i]].s.clear && q.letter[i] !== "." && face[i] > 0.36) { const t = s.tint?.[q.letter[i] + letter[i]], deep = depth[i] - q.depth[i]; letter[i] = t ? t[deep > 7 * Math.max(0.6, s.scale) ? 1 : 0] : q.letter[i]; val[i] = info(q.letter[i]).fixed ? 0.5 : q.val[i] * 0.8 + 0.12 * val[i] + 0.04; who[i] = q.who[i]; depth[i] = q.depth[i]; }
  }
  // a lone cell of another material is a leak between two forms, not a detail (details are decals)
  for (let i = 0; i < N; i++) {
    if (letter[i] === ".") continue; const x = i % w, cnt = new Map<string, number>(); let alone = true;
    for (let dy = -1; dy < 2 && alone; dy++) for (let dx = -1; dx < 2; dx++) { const j = i + dy * w + dx; if ((!dx && !dy) || j < 0 || j >= N || x + dx < 0 || x + dx >= w) continue; if (letter[j] === letter[i]) { alone = false; break; } if (letter[j] !== "." && (!dx || !dy)) cnt.set(letter[j], (cnt.get(letter[j]) ?? 0) + 1); }
    if (!alone) continue; let b = "", m = 2; for (const [c, q] of cnt) if (q > m) { m = q; b = c; }
    if (b) for (const j of [i - 1, i + 1, i - w, i + w]) if (letter[j] === b) { letter[i] = b; val[i] = val[j]; who[i] = who[j]; depth[i] = depth[j]; break; }
  }
  // levels: every ramp gets used from its dark to its light end (one setting for all poses of a model)
  const levels: Record<string, number[]> = { ...(s.levels ?? {}) }, by = new Map<string, number[]>();
  for (let i = 0; i < N; i++) if (letter[i] !== "." && !info(letter[i]).fixed) { const k = info(letter[i]).group; if (!by.has(k)) by.set(k, []); by.get(k)!.push(val[i]); }
  // anchors: how bright the darkest creases, the shade, the middle, the lit side and the glints are.
  // The author's color covers the middle; both ends of the ramp are rare, as in drawn sprites
  const Q = [0.05, 0.2, 0.5, 0.84, 0.97];
  for (const [k, l] of by) { if (levels[k]) continue; l.sort((a, b) => a - b); const wide = l[Math.floor(l.length * 0.97)] - l[Math.floor(l.length * 0.05)], t = Math.min(1, l.length / 70) * 0.8 * Math.min(1, wide / 0.45), plain = [0.08, 0.26, 0.46, 0.7, 0.92]; levels[k] = Q.map((q, i) => +(l[Math.min(l.length - 1, Math.floor(l.length * q))] * t + plain[i] * (1 - t)).toFixed(4)); for (let i = 1; i < 5; i++) levels[k][i] = Math.max(levels[k][i], levels[k][i - 1] + 0.02); }
  // hair, feathers, wing skin and cloth scatter light: they get no glints, only a lit side
  const used = new Set(letter), soft = new Set<string>(), hair = (c: string) => { const C = info(c); if (C.finish === "matte" || C.finish === "skin") soft.add(c); };
  for (const o of solids) { const q = o.s; if (q.cut) continue; if (["fur", "feathers", "folds", "leaves"].includes(info(q.letter).surface ?? "")) hair(q.letter); if (q.kind === "fan" || q.kind === "sheet") { hair(q.letter); if (q.tip) hair(q.tip); } if (q.kind === "coat" && q.form === "hair") { hair(q.letter); for (const c of q.on ?? "") if (used.has(c)) hair(c); } }
  for (const o of solids) if (o.s.tip && soft.has(o.s.letter)) hair(o.s.tip);
  const step = new Int8Array(N);
  for (let i = 0; i < N; i++) if (letter[i] !== ".") { const C = info(letter[i]); if (C.fixed) continue; const A = levels[C.group] ?? [0.08, 0.26, 0.46, 0.7, 0.92], top = C.n - 1, out = [0.5, Math.max(0.6, C.base * 0.55 + 0.2), C.base + 0.35, Math.max(C.base + 0.6, (C.base + top) / 2 + 0.55), top + 0.1], v = val[i];
    const most = warm[i] > 0.3 ? top : soft.has(letter[i]) ? Math.min(top, C.base + 1) : C.finish === "matte" && !C.relief ? Math.max(C.base + 1, top - 1) : top, lit = Math.max(0, Math.min(most, C.shine === undefined ? top : C.base + C.shine)); if (lit < top) { out[4] = lit + 0.6; out[3] = Math.min(out[3], soft.has(letter[i]) && lit > C.base ? C.base + 0.95 : lit + 0.1); }
    let k = 0; while (k < 3 && v > A[k + 1]) k++; step[i] = Math.min(lit, Math.max(0, Math.min(top, Math.floor(out[k] + ((v - A[k]) / (A[k + 1] - A[k])) * (out[k + 1] - out[k]))))); }
  // single stray steps join the tone around them, except where a surface put them
  for (let pass = 0; pass < 2; pass++) { const was = step.slice(); for (let i = 0; i < N; i++) { if (letter[i] === "." || grained[i]) continue; const cnt = new Map<number, number>(); let same = 0; for (const j of [i - 1, i + 1, i - w, i + w]) { if (j < 0 || j >= N || (Math.abs(j - i) === 1 && ((j / w) | 0) !== ((i / w) | 0)) || info(letter[j] === "." ? letter[i] : letter[j]).group !== info(letter[i]).group || letter[j] === ".") continue; if (was[j] === was[i]) same++; else cnt.set(was[j], (cnt.get(was[j]) ?? 0) + 1); } if (!same) { let b = 1; for (const [t, n] of cnt) if (n > b) { b = n; step[i] = t; } } } }
  // where something passes in front of something else, what lies behind goes dark
  const base = step.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (letter[i] === "." || info(letter[i]).fixed) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy, j = yy * w + xx, bx = x - dx, by2 = y - dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h || letter[j] === ".") continue;
      const jump = depth[j] - depth[i]; if (jump < (who[i] === who[j] ? 4 : 2.2)) continue;
      if (bx < 0 || by2 < 0 || bx >= w || by2 >= h || letter[by2 * w + bx] === ".") continue; // too thin to lose a pixel
      const shade = -dx * lx - dy * ly < -0.2; step[i] = Math.min(step[i], shade || jump > 6 ? 0 : Math.max(0, Math.min(base[i], base[j]) - 2)); break;
    }
  }
  if (s.lit) for (let i = 0; i < N; i++) if (warm[i] > 0.22 && s.lit[letter[i]]) letter[i] = s.lit[letter[i]]; // colored light
  const tone = Array.from({ length: N }, (_, i) => (letter[i] === "." || info(letter[i]).fixed ? "." : String(Math.min(9, step[i])))), hidden: string[] = [];
  // decals sit ON the skin: a point a little under or over it moves to the nearest surface first
  const firm = hollow ? core.filter((o) => !o.s.clear) : core;
  const snap = (p: V3): V3 => { const body = hollow && firm.length && Math.abs(field(firm, ...p)) < 3 ? firm : core; for (let k = 0; k < 4; k++) { const f = field(body, ...p), e = 0.3; if (Math.abs(f) < 0.15 || Math.abs(f) > 7 * Math.max(1, s.scale)) break; const g = unit([field(body, p[0] + e, p[1], p[2]) - f, field(body, p[0], p[1] + e, p[2]) - f, field(body, p[0], p[1], p[2] + e) - f]); p = sub(p, mul(g, f)); } return p; };
  for (const q of decals) {
    if (only && (q.s.pts[0].joint ?? q.s.at ?? s.joints[0].name) !== only) continue;
    if (!q.s.loose) q.pts = (q.s.kind === "line" ? (q.pts.length > 2 ? spline(q.pts.map((v) => ({ v, r: 0 })), 6) : [0, 1, 2, 3, 4, 5, 6].map((k) => ({ v: add(mul(q.pts[0], 1 - k / 6), mul(q.pts[1], k / 6)), r: 0 }))).map((c) => c.v) : q.pts).map(snap);
    const C = info(q.s.letter), at = (p: V3): [number, number, number] => [p[0] + s.ox, s.oy - p[1], p[2]]; let shown = 0;
    const put = (x: number, y: number, d: number) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = y * w + x; if (letter[i] === "." && !q.s.loose) return; if (d < depth[i] - (q.s.loose ? 1 : 1.8 + 0.3 * Math.max(...q.s.size))) return; letter[i] = q.s.letter; tone[i] = C.fixed ? "." : String(Math.min(9, C.base)); shown++; };
    if (q.s.kind === "dot") for (const p of q.pts) { const [x, y, d] = at(p), [a, b] = q.s.size.map((v) => Math.max(1, Math.round(v * s.scale))), x0 = Math.round(x - a / 2), y0 = Math.round(y - b / 2); for (let v = 0; v < b; v++) for (let u = 0; u < a; u++) put(x0 + u, y0 + v, d); }
    else { let lastX = NaN, lastY = NaN; const c = q.s.loose && q.pts.length > 2 ? spline(q.pts.map((v) => ({ v, r: 0 })), 8) : q.pts.map((v) => ({ v, r: 0 }));
      for (let k = 0; k + 1 < c.length; k++) { const a = at(c[k].v), b = at(c[k + 1].v), n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])))); for (let t = 0; t <= n; t++) { const f = t / n, x = Math.floor(a[0] + (b[0] - a[0]) * f), y = Math.floor(a[1] + (b[1] - a[1]) * f); if (x === lastX && y === lastY) continue; lastX = x; lastY = y; for (let e = 0; e < q.s.w; e++) put(x, y + e, a[2] + (b[2] - a[2]) * f); } } }
    if (!shown && !q.s.side) hidden.push(`line ${q.s.line} (${q.s.letter} ${q.s.kind})`);
  }
  // shadow on the ground, from a light that stands higher than the one on the body
  const shadow: number[] = [], tilt = (s.pitch + (pose.pitch ?? 0)) * RAD;
  if (s.shadow && tilt > 0.1 && !only) { const Ls = unit(add(mul(cam([0, 1, 0]), 1.3), L)); for (let i = 0; i < N; i++) { if (letter[i] !== ".") continue; const X = (i % w) + 0.5 - s.ox, Y = s.oy - ((i / w) | 0) - 0.5, z = (-Y / Math.sin(tilt)) * Math.cos(tilt); for (let q = 0.4; q < 70;) { const f = field(core, X + Ls[0] * q, Y + Ls[1] * q, z + Ls[2] * q); if (f < 0.35) { shadow.push(i); break; } if (f > 60) break; q += Math.max(0.5, f); } } }
  const e = extent(s, pose), cut: string[] = []; if (e[0] + s.ox < -0.4) cut.push("left"); if (e[2] + s.ox > w + 0.4) cut.push("right"); if (s.oy - e[3] < -0.4) cut.push("top"); if (s.oy - e[1] > h + 0.4) cut.push("bottom");
  const rows = Array.from({ length: h }, (_, y) => letter.slice(y * w, (y + 1) * w).join(""));
  const joints = s.joints.map((j) => { const q = mul(cam(sk.at.get(j.name)!.p), s.scale); return { name: j.name, x: q[0] + s.ox, y: s.oy - q[1] }; });
  return { rows, tones: tone.join(""), shadow, levels, missed: sk.missed, cut, box: e, feet: [], nx, ny, depth, hidden, joints };
}

// --- motion ------------------------------------------------------------------------------------

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function mix(s: Sculpt, a: SPose, b: SPose, t: number): SPose {
  const out = stillPose(), v = (x: V3 | undefined, y: V3 | undefined): V3 => [0, 1, 2].map((k) => lerp(x?.[k] ?? 0, y?.[k] ?? 0, t)) as V3;
  for (const j of new Set([...Object.keys(a.rot), ...Object.keys(b.rot)])) out.rot[j] = v(a.rot[j], b.rot[j]);
  for (const j of new Set([...Object.keys(a.move), ...Object.keys(b.move)])) out.move[j] = v(a.move[j], b.move[j]);
  const at = (p: SPose, j: string): V3 => p.to[j] ?? solveJoints(s, p).at.get(j)!.p;
  for (const j of new Set([...Object.keys(a.to), ...Object.keys(b.to)])) out.to[j] = v(at(a, j), at(b, j));
  out.yaw = lerp(a.yaw ?? 0, b.yaw ?? 0, t); out.pitch = lerp(a.pitch ?? 0, b.pitch ?? 0, t); return out;
}
/** Joints a pose pushes under the ground the rest pose stands on. */
export function sunk(s: Sculpt, pose: SPose): { joint: string; by: number; rest: V3 }[] {
  const low = Math.min(...s.joints.map((j) => j.p[1])); if (low < 0) return [];
  const at = solveJoints(s, pose).at; return s.joints.map((j) => ({ joint: j.name, by: Math.round(low - at.get(j.name)!.p[1]), rest: j.p })).filter((q) => q.by >= 3);
}
export function sculptAt(s: Sculpt, a: SAnim, f: number): SPose { return a.drives?.length ? applyDrives(s, a, f, (g) => keyed(s, a, g)) : keyed(s, a, f); }
function keyed(s: Sculpt, a: SAnim, f: number): SPose {
  const K = a.keys, loop = a.mode === "loop"; let p = stillPose();
  if (K.length) {
    let i = K.length - 1; while (i > 0 && K[i].f > f) i--;
    const A = K[i].f <= f ? K[i] : loop ? K[K.length - 1] : K[0], after = K.find((k) => k.f > f), B = after ?? (loop ? K[0] : A), fa = A.f <= f ? A.f : A.f - a.frames, fb = after ? B.f : loop ? B.f + a.frames : fa;
    const t = fb > fa ? (f - fa) / (fb - fa) : 0; p = A === B ? structuredClone(A.pose) : mix(s, A.pose, B.pose, A.ease === "snap" ? 0 : A.ease === "linear" ? t : t * t * (3 - 2 * t));
  }
  for (const w of a.waves) w.joints.forEach((j, k) => { const q = Math.sin(2 * Math.PI * ((w.cycles * f) / a.frames - k * w.lag + w.phase)), r = p.rot[j] ?? [0, 0, 0]; p.rot[j] = add(r, mul(w.amp, q)); if (w.move) p.move[j] = add(p.move[j] ?? [0, 0, 0], mul(w.move, q)); });
  if (a.spin) p.yaw = (p.yaw ?? 0) + (a.spin * f) / a.frames;
  return p;
}
export const readSculpt = (props: Record<string, string>): Sculpt | null => (props.sculpt ? (JSON.parse(props.sculpt) as Sculpt) : null);
