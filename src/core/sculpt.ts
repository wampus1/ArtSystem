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
import type { Finish, Relief, Surface } from "./materials.js";

export type V3 = [number, number, number];
export interface SLine { text: string; line: number }
export interface SJoint { name: string; p: V3; parent?: string; /** left or right of a mirrored pair */ side: 0 | 1 | -1 }
export interface SPart { name: string; lines: SLine[] }
export interface Sculpt { w: number; h: number; ox: number; oy: number; scale: number; yaw: number; pitch: number; right: boolean; joints: SJoint[]; parts: SPart[]; shadow?: string; /** free pixels under the lowest point */ room?: number; levels?: Record<string, number[]> }
/** Angles in degrees: swing (what hangs goes forward), out (away from the body), twist (to its left). */
export interface SPose { rot: Record<string, V3>; move: Record<string, V3>; to: Record<string, V3>; yaw?: number; pitch?: number }
export interface SKey { f: number; pose: SPose; ease?: "snap" | "linear" }
export interface SWave { joints: string[]; amp: V3; move?: V3; lag: number; cycles: number; phase: number }
export interface SAnim { frames: number; fps: number; mode: "loop" | "once" | "pingpong"; keys: SKey[]; waves: SWave[]; spin?: number }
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
/** The smallest rotation that takes direction a to direction b. */
function between(a: V3, b: V3): M3 {
  const u = unit(a), v = unit(b), k = cross(u, v), c = dot(u, v), s = len(k);
  if (s < 1e-6) return c > 0 ? I3 : turn([180, 0, 0]);
  const n = mul(k, 1 / s), rot = (p: V3): V3 => add(add(mul(p, c), mul(cross(n, p), s)), mul(n, dot(n, p) * (1 - c)));
  return [rot([1, 0, 0]), rot([0, 1, 0]), rot([0, 0, 1])];
}

export interface Solved { at: Map<string, { r: M3; p: V3 }>; missed: { joint: string; by: number }[] }
/** Joints after the pose, in the creature's space. */
export function solveJoints(s: Sculpt, pose: SPose): Solved {
  const extra = new Map<string, M3>(), level = new Set(Object.keys(pose.to)), missed: Solved["missed"] = [];
  const fk = () => {
    const at = new Map<string, { r: M3; p: V3 }>();
    for (const j of s.joints) {
      const q = pose.rot[j.name] ?? [0, 0, 0], own = turn([q[0], j.side < 0 ? -q[1] : q[1], j.side < 0 ? -q[2] : q[2]]), P = j.parent ? at.get(j.parent)! : null, rest = j.parent ? s.joints.find((k) => k.name === j.parent)!.p : null;
      const mv = pose.move[j.name] ?? [0, 0, 0], p = add(P ? add(P.p, ap(P.r, sub(j.p, rest!))) : j.p, mv);
      let r = level.has(j.name) ? own : P ? mm(P.r, own) : own;
      if (extra.has(j.name)) r = mm(extra.get(j.name)!, r);
      at.set(j.name, { r, p });
    }
    return at;
  };
  let at = fk();
  for (const [name, T] of Object.entries(pose.to)) {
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

const KINDS = ["limb", "ball", "box", "sheet", "spikes", "digits", "coat", "dot", "line"] as const;
type Kind = (typeof KINDS)[number];
interface SPoint { joint?: string; v: number[] }
interface Shape3 { letter: string; kind: Kind; pts: SPoint[]; at?: string; blend?: number; cut: boolean; paint: boolean; on?: string; mirror: boolean; tilt: V3; round: number; step: number; dir: V3; thick: number; size: [number, number]; w: number; loose: boolean; r: number; n: number; len: number; spread: number; claw: string; lift: number; form: "hair" | "plate"; dirSet: boolean; part: number; line: number; side: 0 | 1 | -1 }
export const isSculptLine = (t: string) => new RegExp(`^(\\S)\\s+(${KINDS.join("|")})\\b`, "i").test(t);

function parse(l: SLine, part: number): Shape3 {
  const m = /^(\S)\s+([a-z]+)\s*(.*)$/i.exec(l.text), kind = m?.[2].toLowerCase() as Kind;
  if (!m || !KINDS.includes(kind)) throw new ArtError(`line ${l.line}: "${l.text.slice(0, 40)}" is not a sculpt line`, { hint: `LETTER ${KINDS.join("|")} (points) [flags], joint NAME (x,y,z), or part NAME` });
  const o: Shape3 = { letter: m[1], kind, pts: [], cut: m[1] === ".", paint: false, mirror: false, tilt: [0, 0, 0], round: 0.8, step: 3, dir: [-0.5, 1, 0], thick: 0.45, size: [1, 1], w: 1, loose: false, r: 0.9, n: 4, len: 4, spread: 50, claw: "", lift: 0.35, form: "hair", dirSet: false, part, line: l.line, side: 0 };
  let rest = m[3];
  const nums = (v: string, n: number[]) => { const q = v.replace(/[()]/g, "").split(/[,x]/).map(Number); if (q.some(Number.isNaN) || !n.includes(q.length)) throw new ArtError(`line ${l.line}: "${v}" needs ${n.join(" or ")} numbers`); return q; };
  rest = rest.replace(/(\w+)=(\([^)]*\)|\S+)/g, (_, k: string, v: string) => {
    if (k === "at") o.at = v.toLowerCase(); else if (k === "on") o.on = v.replace(/,/g, ""); else if (k === "blend") o.blend = nums(v, [1])[0]; else if (k === "tilt") { const q = nums(v, [1, 3]); o.tilt = [q[0], q[1] ?? 0, q[2] ?? 0]; }
    else if (k === "round") o.round = nums(v, [1])[0]; else if (k === "step") o.step = Math.max(1, nums(v, [1])[0]); else if (k === "dir") { o.dir = nums(v, [3]) as V3; o.dirSet = true; } else if (k === "thick") o.thick = nums(v, [1])[0];
    else if (k === "size") { const q = nums(v, [1, 2]); o.size = [q[0], q[1] ?? q[0]]; } else if (k === "w") o.w = nums(v, [1])[0]; else if (k === "r") o.r = nums(v, [1])[0];
    else if (k === "n") o.n = Math.max(1, Math.min(8, Math.round(nums(v, [1])[0]))); else if (k === "len") o.len = nums(v, [1])[0]; else if (k === "spread") o.spread = nums(v, [1])[0]; else if (k === "lift") o.lift = nums(v, [1])[0];
    else if (k === "claw") { if (v.length !== 1) throw new ArtError(`line ${l.line}: claw= takes the letter of the claws`); o.claw = v; }
    else if (k === "form") { if (v !== "hair" && v !== "plate") throw new ArtError(`line ${l.line}: form must be hair or plate, not "${v}"`); o.form = v; }
    else throw new ArtError(`line ${l.line}: unknown setting ${k}=`, { hint: "at=JOINT blend= tilt=(swing,out,twist) on=LETTERS (paint) · box: round= · sheet: thick= · spikes: step= dir=(x,y,z) r= · digits: n= len= spread= dir= claw=LETTER · coat: on=LETTERS len= w= step= dir= lift= form=hair|plate · dot: size=WxH · line: w=" });
    return " ";
  });
  rest = rest.replace(/\(([^)]*)\)/g, (_, t: string) => {
    const q = t.split(",").map((v) => v.trim()), named = q.length > 0 && !/^[-+.\d]/.test(q[0]), v = (named ? q.slice(1) : q).map(Number);
    if (v.some(Number.isNaN)) throw new ArtError(`line ${l.line}: can't read the point (${t})`, { hint: "(x,y,z,radius), (JOINT,radius) or (JOINT,dx,dy,dz,radius)" });
    o.pts.push({ joint: named ? q[0].toLowerCase() : undefined, v }); return " ";
  });
  if (kind === "coat" && !/\bw=/.test(l.text)) o.w = 1.8;
  for (const f of rest.split(/\s+/).filter(Boolean)) { if (f === "mirror") o.mirror = true; else if (f === "cut") o.cut = true; else if (f === "paint") o.paint = true; else if (f === "loose") o.loose = true; else throw new ArtError(`line ${l.line}: unknown word "${f}"`, { hint: "flags: mirror, cut, paint, loose" }); }
  const need = { limb: [1, 4], ball: [1, 3, 4, 6], box: [3, 6], sheet: [0, 3], spikes: [1, 4], digits: [1, 4], coat: [1, 4], dot: [0, 3], line: [0, 3] }[kind], say = { limb: "radius", ball: "radius or rx,ry,rz", box: "half sizes hx,hy,hz", sheet: "nothing more", spikes: "length", digits: "radius of the foot or hand", coat: "radius of the area", dot: "nothing more", line: "nothing more" }[kind];
  const least = { limb: 1, ball: 1, box: 1, sheet: 3, spikes: 2, digits: 1, coat: 0, dot: 1, line: 2 }[kind];
  if (o.pts.length < least) throw new ArtError(`line ${l.line}: ${kind} needs at least ${least} point${least > 1 ? "s" : ""}`);
  for (const p of o.pts) {
    const ok = p.joint ? need : kind === "limb" || kind === "spikes" || kind === "digits" || kind === "coat" ? [4] : kind === "ball" ? [4, 6] : kind === "box" ? [6] : [3];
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
      const f = o.n > 1 ? (i / (o.n - 1)) * 2 - 1 : 0, a = f * o.spread * 0.5 * RAD, d: V3 = add(mul(D, Math.cos(a)), [0, 0, Math.sin(a)]), b = add(c, [0, 0, f * (r - toe * 0.6)]), L = o.len * (1 - 0.18 * f * f);
      const at = (t: number, u: number, q: number): SPoint => ({ joint: p.joint, v: [...add(add(b, mul(d, t)), mul(up, u)), q] });
      out.push({ ...o, kind: "limb", pts: [at(0, 0, toe), at(L * 0.5, toe * 0.45, toe), at(L, -toe * 0.25, toe * 0.8)], blend: o.blend ?? 0.35 });
      if (o.claw) out.push({ ...o, letter: o.claw, kind: "limb", pts: [at(L + toe * 0.3, toe * 0.1, Math.max(0.6, toe * 0.55)), at(L + toe * 1.7, -toe * 0.75, 0.3)], blend: 0 });
    }
  }
  return out;
}
/** Lines as shapes, mirrored ones twice. */
const parsed = new Map<string, Shape3[]>();
function shapes(s: Sculpt): Shape3[] {
  const key = JSON.stringify([s.joints, s.parts]), hit = parsed.get(key); if (hit) return hit;
  const names = new Set(s.joints.map((j) => j.name)), out: Shape3[] = [];
  s.parts.forEach((p, k) => p.lines.forEach((l) => {
    const line = parse(l, k); for (const o of line.kind === "digits" ? digits(line) : [line]) {
    const refs = [...o.pts.map((q) => q.joint), o.at].filter((v): v is string => !!v);
    for (const r of refs) if (!names.has(r) && !names.has(r + "_l")) throw new ArtError(`line ${o.line}: there is no joint "${r}"`, { hint: `joints: ${s.joints.map((j) => j.name).join(", ")}` });
    const two = o.mirror || refs.some((r) => !names.has(r));
    for (const side of two ? ([1, -1] as const) : ([0] as const)) {
      const nm = (r?: string) => (r === undefined ? undefined : names.has(r) ? r : r + (side < 0 ? "_r" : "_l"));
      const flip = (v: number[], named: boolean) => { const c = v.slice(), z = named && (o.kind === "box" ? c.length === 6 : o.kind === "ball" ? c.length !== 1 && c.length !== 3 : o.kind === "limb" || o.kind === "spikes" || o.kind === "coat" ? c.length === 4 : c.length === 3); if (side < 0 && (z || !named)) c[2] = -c[2]; return c; };
      out.push({ ...o, side, at: nm(o.at), pts: o.pts.map((q) => ({ joint: nm(q.joint), v: flip(q.v, !!q.joint) })), tilt: side < 0 ? [o.tilt[0], -o.tilt[1], -o.tilt[2]] : o.tilt, dir: side < 0 ? [o.dir[0], o.dir[1], -o.dir[2]] : o.dir });
    }
    }
  }));
  parsed.set(key, out); if (parsed.size > 60) parsed.delete(parsed.keys().next().value!);
  return out;
}
/** How many forms (not decals) the author described. */
export const formCount = (s: Sculpt): number => s.parts.reduce((q, p, k) => q + p.lines.filter((l) => !["dot", "line"].includes(parse(l, k).kind)).length, 0);
export function checkSculpt(s: Sculpt): Set<string> { return new Set(shapes(s).map((q) => q.letter).filter((c) => c !== ".")); }

// --- geometry in view space: X right, Y up, D toward the viewer ----------------------------------

interface Prim { t: 0 | 1 | 2 | 3; a: V3; b: V3; ra: number; rb: number; ab: V3; l2: number; L: number; u0: number; ax: M3; r: V3; round: number; c?: V3; n?: V3; /** hair and plates: the skin under them, and a tone of their own */ N?: V3; hue?: number; ref: V3; bc: V3; br: number }
interface Solid { s: Shape3; prims: Prim[]; k: number; id: number; thin: boolean; rad: number; box: [number, number, number, number]; c: V3; R: number }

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

export interface CellInfo { n: number; base: number; finish: Finish; fixed: boolean; surface?: Surface; relief?: Relief; group: string }
export interface Rendered3 { rows: string[]; tones: string; shadow: number[]; levels: Record<string, number[]>; missed: Solved["missed"]; cut: string[]; box: [number, number, number, number]; feet: number[]; hidden: string[]; joints: { name: string; x: number; y: number }[] }

function camera(s: Sculpt, pose: SPose) {
  const y = ((pose.yaw ?? 0) + s.yaw) * RAD, p = (s.pitch + (pose.pitch ?? 0)) * RAD, f = s.right ? 1 : -1, cy = Math.cos(y), sy = Math.sin(y), cp = Math.cos(p), sp = Math.sin(p);
  return (v: V3): V3 => { const l = v[0] * cy - v[2] * sy, t = v[0] * sy + v[2] * cy; return [f * l, v[1] * cp - t * sp, t * cp + v[1] * sp]; };
}

function build(s: Sculpt, pose: SPose, info: (l: string) => CellInfo) {
  const sk = solveJoints(s, pose), cam = camera(s, pose), S = s.scale, root = s.joints[0], solids: Solid[] = [], decals: { s: Shape3; pts: V3[] }[] = [];
  const frame = (j?: string) => { const n = j ?? root.name, J = s.joints.find((q) => q.name === n)!, a = sk.at.get(n)!; return { r: a.r, w: (v: V3): V3 => add(a.p, ap(a.r, sub(v, J.p))), o: J.p }; };
  const place = (o: Shape3, p: SPoint): { v: V3; rest: number[]; r: M3 } => { const f = frame(p.joint ?? o.at), n = { limb: 1, spikes: 1, digits: 1, coat: 1, ball: p.v.length > 4 ? 3 : p.joint && p.v.length === 3 ? 3 : 1, box: 3, sheet: 0, dot: 0, line: 0 }[o.kind], off = p.v.slice(0, p.v.length - n), at: V3 = p.joint ? add(f.o, off.length ? (off as V3) : [0, 0, 0]) : (off as V3); return { v: f.w(at), rest: p.v.slice(p.v.length - n), r: f.r }; };
  const V = (v: V3) => mul(cam(v), S), D = (v: V3) => cam(v);
  const seg = (a: V3, b: V3, ra: number, rb: number, u0: number, ref: V3): Prim => { const ab = sub(b, a), l2 = dot(ab, ab), L = Math.sqrt(l2); return { t: 0, a, b, ra, rb, ab, l2: l2 || 1e-6, L, u0, ax: I3, r: [0, 0, 0], round: 0, ref, bc: mul(add(a, b), 0.5), br: L / 2 + Math.max(ra, rb) }; };
  const all = shapes(s), rots = new Map<Solid, M3>(); let core: Solid[] = [];
  [...all.filter((o) => o.kind !== "coat"), ...all.filter((o) => o.kind === "coat")].forEach((o) => {
    if (o.kind === "dot" || o.kind === "line") { decals.push({ s: o, pts: o.pts.map((p) => V(place(o, p).v)) }); return; }
    const prims: Prim[] = [];
    if (o.kind === "limb") {
      const P = o.pts.map((p) => { const q = place(o, p); return { v: V(q.v), r: Math.max(0.3, q.rest[0] * S), m: q.r }; }), ref = D(P[0].m[2]), c = P.length > 2 ? spline(P, 4) : P; let u = 0;
      if (c.length === 1) prims.push(seg(c[0].v, c[0].v, c[0].r, c[0].r, 0, ref));
      for (let i = 0; i + 1 < c.length; i++) { const q = seg(c[i].v, c[i + 1].v, c[i].r, c[i + 1].r, u, ref); u += q.L; prims.push(q); }
    } else if (o.kind === "ball" || o.kind === "box") {
      for (const p of o.pts) {
        const q = place(o, p), m = mm(q.r, turn(o.tilt)), r = (q.rest.length === 3 ? q.rest : [q.rest[0], q.rest[0], q.rest[0]]).map((v) => Math.max(0.3, v * S)) as V3, c = V(q.v), ax: M3 = [D(m[0]), D(m[1]), D(m[2])];
        prims.push({ t: o.kind === "ball" ? 1 : 2, a: c, b: c, ra: 0, rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax, r, round: Math.min(o.round * S, ...r), ref: ax[2], bc: c, br: o.kind === "ball" ? Math.max(...r) : Math.hypot(...r) });
      }
    } else if (o.kind === "sheet") {
      const P = o.pts.map((p) => V(place(o, p).v));
      for (let i = 1; i + 1 < P.length; i++) { const a = P[0], b = P[i], c = P[i + 1], n = unit(cross(sub(b, a), sub(c, a))), bc = mul(add(add(a, b), c), 1 / 3); prims.push({ t: 3, a, b, c, n, ra: Math.max(0.3, o.thick * S), rb: 0, ab: [0, 0, 0], l2: 1, L: 0, u0: 0, ax: I3, r: [0, 0, 0], round: 0, ref: n, bc, br: Math.max(len(sub(a, bc)), len(sub(b, bc)), len(sub(c, bc))) + 1 }); }
    } else if (o.kind === "coat") {
      if (!core.length) core = solids.filter((q) => !q.s.paint);
      const area = o.pts.map((p) => { const q = place(o, p); return { c: V(q.v), r: q.rest[0] * S }; }), W = Math.max(0.55, o.w * S), H = o.len * S, step = o.step * S, plate = o.form === "plate";
      const near = (q: Solid) => core.filter((k) => len(sub(k.c, q.c)) < k.R + q.R + 3);
      const plant = (p: V3, N: V3, about: Solid[], m: M3, k: number) => {
        if (N[2] < -0.45) return; // the far side never shows
        if (area.length && !area.some((q) => len(sub(p, q.c)) < q.r)) return;
        const f = field(about, ...add(p, mul(N, 0.4))) - 0.4; const over = about.find((q) => q.id === hitId)?.s; if (f < -Math.max(1.2, H * 0.45) || (f < -0.35 && over && over.letter !== o.letter && !(o.on ?? "").includes(over.letter))) return; // under another form, or covered by another material
        const h1 = hash(k, 3, o.line), h2 = hash(k, 7, o.line), h3 = hash(k, 11, o.line), root = add(p, mul(N, Math.max(0, -f) - W * 0.35));
        let d = D(ap(m, o.dirSet ? o.dir : [-0.8, -0.8, 0])); d = add(d, mul(cross(N, d), plate ? 0 : (h1 - 0.5) * 0.55)); d = sub(d, mul(N, dot(d, N))); if (len(d) < 0.15) return; d = unit(add(unit(d), mul(N, o.lift)));
        const l = H * (plate ? 0.94 + 0.12 * h2 : 0.75 + 0.5 * h2);
        if (o.form === "hair") prims.push({ ...seg(root, add(root, mul(d, l)), W, 0.25, 0, N), N, hue: h3 - 0.5 });
        else { const sd = unit(cross(N, d)), up = unit(cross(d, sd)), r: V3 = [l * 0.62, W, Math.max(0.5, W * 0.38)], c = add(root, mul(d, l * 0.35)); prims.push({ ...seg(c, c, 0, 0, 0, N), t: 1, ax: [d, sd, up], r, br: Math.max(...r), bc: c, N, hue: h3 - 0.5 }); }
      };
      for (const q of core.filter((q) => q.s.part === o.part && !q.s.cut && (!o.on || o.on.includes(q.s.letter)) && q.s.kind !== "sheet" && q.s.kind !== "spikes")) {
        const about = near(q), m = rots.get(q)!; let k = q.id * 1000;
        for (const [i, a] of q.prims.entries()) {
          if (a.t === 0) {
            const ax = a.L > 0.01 ? unit(a.ab) : ([0, 1, 0] as V3), e1 = unit(sub(a.ref, mul(ax, dot(a.ref, ax)))), e2 = cross(ax, e1), first = Math.ceil(a.u0 / step - 1e-6);
            for (let g = first; g * step < a.u0 + a.L || (a.L < 0.01 && g === first); g++) { const t = a.L > 0.01 ? (g * step - a.u0) / a.L : 0, r = a.ra + (a.rb - a.ra) * t, n = Math.max(4, Math.round((2 * Math.PI * r) / (step * 0.95))); for (let j = 0; j < n; j++) { const an = ((j + (g & 1) * 0.5 + (plate ? 0 : (hash(g, j, k) - 0.5) * 0.4)) / n) * 2 * Math.PI, N = add(mul(e1, Math.cos(an)), mul(e2, Math.sin(an))); plant(add(add(a.a, mul(a.ab, t)), mul(N, r)), N, about, m, k + g * 61 + j); } }
            for (const [end, dir, r] of [[a.a, -1, a.ra], [a.b, 1, a.rb]] as const) if ((dir < 0 && i === 0) || (dir > 0 && i === q.prims.length - 1)) { const n = Math.round((2 * Math.PI * r * r) / (step * step)); for (let j = 0; j < n; j++) { const y = (j + 0.5) / n, w = Math.sqrt(1 - y * y), an = j * 2.39996, N = add(mul(ax, dir * y), add(mul(e1, w * Math.cos(an)), mul(e2, w * Math.sin(an)))); plant(add(end, mul(N, r)), N, about, m, k + 700 + j * 3 + dir); } }
          } else {
            const [A, B, C] = a.r, n = Math.round((4 * Math.PI * ((((A * B) ** 1.6 + (A * C) ** 1.6 + (B * C) ** 1.6) / 3) ** (1 / 1.6))) / (step * step));
            // hair is scattered; plates stand in staggered rows across the way they point
            const us: V3[] = [], dir = D(ap(m, o.dirSet ? o.dir : [-0.8, -0.8, 0])), al = a.ax.map((v) => Math.abs(dot(v, dir))), I = al.indexOf(Math.max(...al)), J = (I + 1) % 3, K = (I + 2) % 3;
            if (plate) { const R = Math.max(2, Math.round((Math.PI * (a.r[I] + (a.r[J] + a.r[K]) / 2)) / 2 / step)); for (let g = 0; g < R; g++) { const th = ((g + 0.5) / R) * Math.PI, w = Math.sin(th), m = Math.max(1, Math.round((Math.PI * w * (a.r[J] + a.r[K])) / (step * 0.95))); for (let j = 0; j < m; j++) { const an = ((j + (g & 1) * 0.5) / m) * 2 * Math.PI, u: V3 = [0, 0, 0]; u[I] = Math.cos(th); u[J] = w * Math.cos(an); u[K] = w * Math.sin(an); us.push(u); } } }
            else for (let j = 0; j < n; j++) { const y = 1 - (2 * (j + 0.5)) / n, w = Math.sqrt(1 - y * y), an = j * 2.39996; us.push([w * Math.cos(an), y, w * Math.sin(an)]); }
            for (let j = 0; j < us.length; j++) { let u = us[j]; if (a.t === 2) u = mul(u, 1 / Math.max(...u.map(Math.abs))); const at = (v: V3) => add(add(mul(a.ax[0], v[0]), mul(a.ax[1], v[1])), mul(a.ax[2], v[2])), N = unit(at([u[0] / A, u[1] / B, u[2] / C])); plant(add(a.a, at([u[0] * A, u[1] * B, u[2] * C])), N, about, m, k + j); }
          }
          k += 97;
        }
      }
      if (!prims.length) return;
    } else { // spikes: cones along a path
      const P = o.pts.map((p) => { const q = place(o, p); return { v: q.v, r: q.rest[0], m: q.r }; }), c = P.length > 2 ? spline(P, 8) : P; let run = 0, next = 0, k = 0; const total = c.reduce((q, p, i) => q + (i ? len(sub(p.v, c[i - 1].v)) : 0), 0);
      for (let i = 0; i + 1 < c.length; i++) { const L = len(sub(c[i + 1].v, c[i].v)); while (next <= run + L + 1e-6 && next <= total) { const t = L ? (next - run) / L : 0, b = add(c[i].v, mul(sub(c[i + 1].v, c[i].v), t)), h = (c[i].r + (c[i + 1].r - c[i].r) * t) * (k++ % 2 ? 0.75 : 1), m = P[Math.min(P.length - 1, Math.floor((next / (total || 1)) * P.length))].m, d = unit(ap(m, o.dir)); prims.push(seg(V(b), V(add(b, mul(d, h))), Math.max(0.5, o.r * S), 0.25, 0, D(m[2]))); next += o.step; } run += L; }
    }
    const box: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
    for (const q of prims) for (const [c, rx, ry] of q.t === 0 ? [[q.a, q.ra, q.ra], [q.b, q.rb, q.rb]] as [V3, number, number][] : q.t === 1 ? [[q.a, Math.hypot(q.ax[0][0] * q.r[0], q.ax[1][0] * q.r[1], q.ax[2][0] * q.r[2]), Math.hypot(q.ax[0][1] * q.r[0], q.ax[1][1] * q.r[1], q.ax[2][1] * q.r[2])]] as [V3, number, number][] : q.t === 2 ? [[q.a, Math.abs(q.ax[0][0] * q.r[0]) + Math.abs(q.ax[1][0] * q.r[1]) + Math.abs(q.ax[2][0] * q.r[2]), Math.abs(q.ax[0][1] * q.r[0]) + Math.abs(q.ax[1][1] * q.r[1]) + Math.abs(q.ax[2][1] * q.r[2])]] as [V3, number, number][] : [q.a, q.b, q.c!].map((v) => [v, 0.6, 0.6]) as [V3, number, number][]) { box[0] = Math.min(box[0], c[0] - rx); box[1] = Math.min(box[1], c[1] - ry); box[2] = Math.max(box[2], c[0] + rx); box[3] = Math.max(box[3], c[1] + ry); }
    const r = Math.max(...prims.map((q) => (q.t === 0 ? Math.max(q.ra, q.rb) : q.t === 3 ? 0.5 : Math.min(...q.r))));
    solids.push({ s: o, prims, k: o.kind === "coat" ? 0 : o.blend !== undefined ? o.blend * S : Math.min(1.8 * Math.max(1, S), r * 0.7), id: solids.length, thin: r < 1.15 && o.kind !== "coat", rad: r, box, ...ball(prims) });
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
    const n = q.n!, h = px * n[0] + py * n[1] + pz * n[2], X = x - h * n[0], Y = y - h * n[1], Z = z - h * n[2]; let inside = true, e = 1e9;
    for (const [A, B] of [[q.a, q.b], [q.b, q.c!], [q.c!, q.a]]) {
      const ex = B[0] - A[0], ey = B[1] - A[1], ez = B[2] - A[2], wx = X - A[0], wy = Y - A[1], wz = Z - A[2];
      if ((ey * wz - ez * wy) * n[0] + (ez * wx - ex * wz) * n[1] + (ex * wy - ey * wx) * n[2] < 0) inside = false;
      const t = Math.max(0, Math.min(1, (wx * ex + wy * ey + wz * ez) / (ex * ex + ey * ey + ez * ez || 1))); e = Math.min(e, Math.hypot(wx - t * ex, wy - t * ey, wz - t * ez));
    }
    return (inside ? Math.abs(h) : Math.hypot(h, e)) - q.ra;
  }
  const u = px * q.ax[0][0] + py * q.ax[0][1] + pz * q.ax[0][2], v = px * q.ax[1][0] + py * q.ax[1][1] + pz * q.ax[1][2], w = px * q.ax[2][0] + py * q.ax[2][1] + pz * q.ax[2][2], [ra, rb, rc] = q.r;
  if (q.t === 1) { const k0 = Math.sqrt((u / ra) ** 2 + (v / rb) ** 2 + (w / rc) ** 2), k1 = Math.sqrt((u / (ra * ra)) ** 2 + (v / (rb * rb)) ** 2 + (w / (rc * rc)) ** 2); return k1 < 1e-9 ? -Math.min(ra, rb, rc) : (k0 * (k0 - 1)) / k1; }
  const a = Math.abs(u) - ra + q.round, b = Math.abs(v) - rb + q.round, c = Math.abs(w) - rc + q.round; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(0, Math.max(a, b, c)) - q.round;
}
const sdSolid = (o: Solid, x: number, y: number, z: number, cap: number): number => { let d = 1e9; for (const q of o.prims) { const bx = x - q.bc[0], by = y - q.bc[1], bz = z - q.bc[2], m = Math.min(d, cap) + q.br; if (m > 0 && bx * bx + by * by + bz * bz > m * m) { d = Math.min(d, Math.max(cap, Math.sqrt(bx * bx + by * by + bz * bz) - q.br)); continue; } d = Math.min(d, dist(q, x, y, z)); } return d; };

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
export function renderSculpt(s: Sculpt, pose: SPose, light: string, info: (l: string) => CellInfo): Rendered3 {
  const { w, h } = s, N = w * h, { sk, cam, solids, decals } = build(s, pose, info), [lx, ly] = lightDir(light), L = unit([lx * 0.72, -ly * 0.72, 0.55]);
  const paints = solids.filter((o) => o.s.paint), body = solids.filter((o) => !o.s.paint), core = body.filter((o) => o.s.kind !== "coat"), T = 4, tiles = new Map<number, { close: Solid[]; wide: Solid[]; near: number; far: number }>();
  const tile = (cx: number, cy: number) => {
    const k = Math.floor(cy / T) * 1000 + Math.floor(cx / T); let t = tiles.get(k); if (t) return t;
    const x0 = Math.floor(cx / T) * T - s.ox, x1 = x0 + T, y1 = s.oy - Math.floor(cy / T) * T, y0 = y1 - T, pick = (m: number) => body.flatMap((o) => {
      if (o.box[0] - m > x1 || o.box[2] + m < x0 || o.box[1] - m > y1 || o.box[3] + m < y0) return [];
      const prims = o.prims.filter((q) => q.bc[0] - q.br - m <= x1 && q.bc[0] + q.br + m >= x0 && q.bc[1] - q.br - m <= y1 && q.bc[1] + q.br + m >= y0); return prims.length ? [prims.length < o.prims.length ? { ...o, prims } : o] : [];
    });
    const close = pick(3); t = { close, wide: pick(7), near: Math.max(-1e9, ...close.flatMap((o) => o.prims.map((q) => q.bc[2] + q.br))) + 0.5, far: Math.min(1e9, ...close.flatMap((o) => o.prims.map((q) => q.bc[2] - q.br))) - 0.5 }; tiles.set(k, t); return t;
  };
  const letter = new Array<string>(N).fill("."), val = new Float32Array(N), depth = new Float32Array(N).fill(-1e9), who = new Int16Array(N).fill(-1), grained = new Uint8Array(N);
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    const { close, wide, near, far } = tile(cx, cy), seen = new Map<number, [number, number]>(); if (!close.length) continue;
    const got = new Map<string, { n: number; m: number; v: number; d: number; id: number; w: number; g: boolean }>(); let cover = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const X = cx + (sx + 0.5) / SS - s.ox, Y = s.oy - cy - (sy + 0.5) / SS; let z = near, d = 0, ok = false;
      for (let i = 0; i < 70 && z > far; i++) { d = field(close, X, Y, z); if (d < 0.07) { ok = true; break; } z -= Math.max(0.06, d * 0.95); }
      if (!ok || hitId < 0) continue;
      const o = solids[hitId], p: V3 = [X, Y, z], e = 0.22; cover++;
const f1 = field(close, X + e, Y - e, z - e), f2 = field(close, X - e, Y - e, z + e), f3 = field(close, X - e, Y + e, z - e), f4 = field(close, X + e, Y + e, z + e);
      let n: V3 = unit([f1 - f2 - f3 + f4, -f1 - f2 + f3 + f4, -f1 + f2 - f3 + f4]);
      const full = ((sx + sy) & 1) === 0 || o.thin; // light is smoother than form: five of nine samples carry it
      let c = o.s.letter; for (const q of paints) if ((!q.s.on || q.s.on.includes(c)) && sdSolid(q, X, Y, z, 1e9) < 0) c = q.s.letter;
      const C = info(c); let v = 0.5;
      // a tuft or plate is lit partly like the skin it grows on: the body keeps its form
      let own = 0;
      if (o.s.kind === "coat") { let q = o.prims[0], bd = 1e9; for (const k of close.find((k) => k.id === o.id)!.prims) { const f = dist(k, ...p); if (f < bd) { bd = f; q = k; } } const w = sub(p, q.a);
        if (q.t === 0) { own = 0.26 * (Math.max(0, Math.min(1, dot(w, q.ab) / q.l2)) - 0.5) + 0.16 * q.hue!; n = unit(add(mul(n, 0.5), mul(q.N!, 0.6))); }
        else { const a = dot(w, q.ax[0]) / q.r[0], b = dot(w, q.ax[1]) / q.r[1]; own = (a * a * (a > 0 ? 1 : 0.2) + b * b * 0.7 > 0.55 ? -0.17 : 0.05 + 0.08 * a) + 0.05 * q.hue!; n = unit(add(mul(n, 0.2), mul(q.N!, 0.8))); } // a dark edge, light just before it
      }
      // skin stretched between fingers billows: its light turns across the sheet instead of standing still
      if (o.s.kind === "sheet") { const w = sub(p, o.c); n = unit(add(n, mul(sub(w, mul(n, dot(w, n))), 0.55 / Math.max(1, o.R)))); }
      if (!C.fixed && full) {
        const smooth = n; if (C.relief === "planes") n = faceted(o, p);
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
        v += own;
        if (C.surface && o.s.kind !== "coat") v += grain(C.surface, o, p, o.id * 7 + 3) * (0.45 + 0.55 * ao) * Math.max(0.35, Math.min(1, o.rad / 4.4)); // little texture on thin limbs: it would read as noise
      }
      const g = got.get(c) ?? { n: 0, m: 0, v: 0, d: 0, id: hitId, w: 0, g: false }; g.n++; if (full || C.fixed) { g.v += v; g.m++; } g.d += z; g.w += o.thin || C.fixed ? 2.2 : 1; g.g ||= !!C.surface; g.id = o.id; got.set(c, g);
    }
    if (cover < SS * SS * 0.4) { if (![...got.values()].some((g) => solids[g.id].thin && g.n >= 3)) continue; }
    let b = "", bw = 0; for (const [c, g] of got) if (g.w > bw) { bw = g.w; b = c; }
    if (!b) continue; const i = cy * w + cx, g = got.get(b)!; letter[i] = b; val[i] = g.m ? g.v / g.m : 0.45; depth[i] = g.d / g.n; who[i] = g.id; grained[i] = g.g ? 1 : 0;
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
  const step = new Int8Array(N);
  for (let i = 0; i < N; i++) if (letter[i] !== ".") { const C = info(letter[i]); if (C.fixed) continue; const A = levels[C.group] ?? [0.08, 0.26, 0.46, 0.7, 0.92], top = C.n - 1, out = [0.5, Math.max(0.6, C.base * 0.55 + 0.2), C.base + 0.35, Math.max(C.base + 0.6, (C.base + top) / 2 + 0.55), top + 0.1], v = val[i];
    let k = 0; while (k < 3 && v > A[k + 1]) k++; step[i] = Math.max(0, Math.min(top, Math.floor(out[k] + ((v - A[k]) / (A[k + 1] - A[k])) * (out[k + 1] - out[k])))); }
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
  const tone = Array.from({ length: N }, (_, i) => (letter[i] === "." || info(letter[i]).fixed ? "." : String(Math.min(9, step[i])))), hidden: string[] = [];
  // decals sit ON the skin: a point a little under or over it moves to the nearest surface first
  const snap = (p: V3): V3 => { const body = core; for (let k = 0; k < 4; k++) { const f = field(body, ...p), e = 0.3; if (Math.abs(f) < 0.15 || Math.abs(f) > 7 * Math.max(1, s.scale)) break; const g = unit([field(body, p[0] + e, p[1], p[2]) - f, field(body, p[0], p[1] + e, p[2]) - f, field(body, p[0], p[1], p[2] + e) - f]); p = sub(p, mul(g, f)); } return p; };
  for (const q of decals) {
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
  if (s.shadow && tilt > 0.1) { const Ls = unit(add(mul(cam([0, 1, 0]), 1.3), L)); for (let i = 0; i < N; i++) { if (letter[i] !== ".") continue; const X = (i % w) + 0.5 - s.ox, Y = s.oy - ((i / w) | 0) - 0.5, z = (-Y / Math.sin(tilt)) * Math.cos(tilt); for (let q = 0.4; q < 70;) { const f = field(core, X + Ls[0] * q, Y + Ls[1] * q, z + Ls[2] * q); if (f < 0.35) { shadow.push(i); break; } if (f > 60) break; q += Math.max(0.5, f); } } }
  const e = extent(s, pose), cut: string[] = []; if (e[0] + s.ox < -0.4) cut.push("left"); if (e[2] + s.ox > w + 0.4) cut.push("right"); if (s.oy - e[3] < -0.4) cut.push("top"); if (s.oy - e[1] > h + 0.4) cut.push("bottom");
  const rows = Array.from({ length: h }, (_, y) => letter.slice(y * w, (y + 1) * w).join(""));
  const joints = s.joints.map((j) => { const q = mul(cam(sk.at.get(j.name)!.p), s.scale); return { name: j.name, x: q[0] + s.ox, y: s.oy - q[1] }; });
  return { rows, tones: tone.join(""), shadow, levels, missed: sk.missed, cut, box: e, feet: [], hidden, joints };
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
export function sculptAt(s: Sculpt, a: SAnim, f: number): SPose {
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
