// Procedural motion: rules that are worked out from the skeleton for every frame, on top of the key
// poses. A rule says what must be TRUE (this foot stands on the ground, this rod keeps its length,
// this tail follows late), and the angles follow. Loops always close: noise is made of whole waves,
// springs run through the loop several times before their motion is taken.

import { CAMERA, LAMP, Tween, tweened } from "./tween.js";
import { about, clothJoints, Sculpt, SAnim, SJoint, solveJoints, SPose, V3 } from "./sculpt.js";

/** A point: on a joint (with an offset in its frame) or in space. */
export interface At { joint?: string; v: V3 }
export type Drive =
  | Tween
  | { k: "step"; joints: string[]; stride: number; lift: number; duty: number; phase: number; lag: number; cycles: number; dir: V3 }
  | { k: "spring"; joints: string[]; stiff: number; damp: number; gravity: V3; pin?: string; floor?: number }
  | { k: "noise"; joints: string[]; amp: V3; move?: V3; speed: number; seed: number }
  | { k: "pulse"; joints: string[]; amp: V3; cycles: number; lag: number; phase: number }
  | { k: "flex"; joints: string[]; by: number }
  | { k: "delay"; joints: string[]; by: number }
  | { k: "turn"; joints: string[]; turns: number; axis: string; phase: number }
  | { k: "drive"; joints: string[]; from: string; ratio: number; axis: string }
  | { k: "aim"; joints: string[]; at: At; along?: V3; amount: number; max: number }
  | { k: "hold"; joints: string[]; at: At }
  | { k: "slide"; joints: string[]; along: V3; rod: string }
  | { k: "lamp"; joints: string[]; at: At; power: number; reach: number; flicker: number; seed: number; color?: string }
  | { k: "light"; joints: string[]; from: V3; to: V3; orbit: number; flicker: number; seed: number };

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V3) => Math.hypot(...a);
const unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1)), mix = (a: V3, b: V3, t: number): V3 => add(mul(a, 1 - t), mul(b, t));
type M3 = [V3, V3, V3];
const ap = (m: M3, v: V3): V3 => add(add(mul(m[0], v[0]), mul(m[1], v[1])), mul(m[2], v[2]));
const TAU = 2 * Math.PI, rnd = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return q - Math.floor(q); };

/** Smooth noise in -1..1 that meets itself after one loop: three whole waves with odd phases. */
export function loopNoise(t: number, speed: number, seed: number): number {
  const s = Math.max(1, Math.round(speed)); let v = 0;
  for (const [f, a, k] of [[s, 0.5, 1], [s + 1, 0.3, 2], [2 * s + 1, 0.2, 3]]) v += a * Math.sin(TAU * (f * t + rnd(seed, k)));
  return v;
}
/** Pixels per second the ground has to pass under the feet, so that none of them slides. */
export function groundSpeed(a: SAnim): number {
  const q = (a.drives ?? []).find((d) => d.k === "step"); return q && q.k === "step" ? +((q.stride * q.cycles * a.fps) / (q.duty * a.frames)).toFixed(1) : 0;
}
export const jointsOf = (d: Drive): string[] => [...d.joints.filter((j) => !j.startsWith("@")), ...("at" in d && d.k !== "tween" && d.at.joint ? [d.at.joint] : []), ...(d.k === "spring" && d.pin ? [d.pin] : []), ...(d.k === "drive" ? [d.from] : []), ...(d.k === "slide" ? [d.rod] : [])];

const AXIS: Record<string, V3> = { z: [1, 0, 0], x: [0, 1, 0], y: [0, 0, 1] }; // swing, out, twist
const childOf = (s: Sculpt, j: string): SJoint | undefined => s.joints.find((q) => q.parent === j);

function drives(s: Sculpt, a: SAnim, f: number, base: SPose): SPose {
  let p = base; const t = f / a.frames, J = (n: string) => s.joints.find((q) => q.name === n)!;
  const where = (q: At): V3 => { if (!q.joint) return q.v; const w = solveJoints(s, p).at.get(q.joint)!; return add(w.p, ap(w.r, q.v)); };
  const rot = (j: string, v: V3) => { p.rot[j] = add(p.rot[j] ?? [0, 0, 0], v); }, tw = (a.drives ?? []).filter((d) => d.k === "tween");
  if (tw.length) for (const [j, q] of tweened(tw, f)) { if (j === CAMERA) { p.yaw = (p.yaw ?? 0) + (q.yaw?.[0] ?? 0); p.pitch = (p.pitch ?? 0) + (q.pitch?.[0] ?? 0); continue; } if (j.startsWith("@")) continue; if (q.turn) rot(j, q.turn); if (q.move) p.move[j] = add(p.move[j] ?? [0, 0, 0], q.move); if (q.size) { const z = p.size?.[j] ?? [1, 1, 1]; (p.size ??= {})[j] = [0, 1, 2].map((k) => z[k] * q.size![k]) as V3; } }
  for (const d of a.drives ?? []) {
    if (d.k === "step") d.joints.forEach((j, i) => {
      // standing: straight back with the ground; swinging: forward in an arc, slow at both ends
      const u0 = d.cycles * t + d.phase + i * d.lag, u = u0 - Math.floor(u0), stand = u < d.duty, q = stand ? u / d.duty : (u - d.duty) / (1 - d.duty), e = q * q * (3 - 2 * q);
      const x = stand ? 0.5 - q : e - 0.5, off = add(mul(unit(d.dir), x * d.stride), [0, stand ? 0 : d.lift * Math.sin(Math.PI * q) ** 0.8, 0]), to = add(J(j).p, off);
      p.to[j] = to;
    });
    else if (d.k === "noise") d.joints.forEach((j, i) => { const n = (k: number) => loopNoise(t, d.speed, d.seed + i * 7 + k * 31); rot(j, [d.amp[0] * n(0), d.amp[1] * n(1), d.amp[2] * n(2)]); if (d.move) p.move[j] = add(p.move[j] ?? [0, 0, 0], [d.move[0] * n(3), d.move[1] * n(4), d.move[2] * n(5)]); });
    else if (d.k === "pulse") d.joints.forEach((j, i) => { const q = 0.5 - 0.5 * Math.cos(TAU * (d.cycles * t + d.phase - i * d.lag)), z = p.size?.[j] ?? [1, 1, 1]; (p.size ??= {})[j] = [0, 1, 2].map((k) => z[k] * (1 + d.amp[k] * q)) as V3; });
    else if (d.k === "flex") {
      const now = solveJoints(s, p).at; for (const j of d.joints) { const c = childOf(s, j), u = J(j).parent; if (!c || !u) continue;
        const bend = (P: (n: string) => V3) => Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(P(u), P(j))), unit(sub(P(c.name), P(j))))))), more = (bend((n) => J(n).p) - bend((n) => now.get(n)!.p)) / (Math.PI / 2), k = Math.max(0.8, 1 + d.by * more); // a closing joint makes the muscle above it short and thick
        const z = p.size?.[u] ?? [1, 1, 1]; (p.size ??= {})[u] = mul(z, k); }
    } else if (d.k === "turn") for (const j of d.joints) rot(j, mul(AXIS[d.axis], 360 * (d.turns * t + d.phase)));
    else if (d.k === "drive") { const r = p.rot[d.from] ?? [0, 0, 0], v = r[0] + r[1] + r[2]; for (const j of d.joints) rot(j, mul(AXIS[d.axis], v * d.ratio)); }
    else if (d.k === "aim") for (const j of d.joints) {
      const w = solveJoints(s, p).at.get(j)!, c = childOf(s, j), v = d.along ?? (c ? sub(c.p, J(j).p) : ([1, 0, 0] as V3)), cur = unit(ap(w.r, v)), want = unit(sub(where(d.at), w.p)), ang = Math.acos(Math.max(-1, Math.min(1, dot(cur, want)))) * 180 / Math.PI, k = Math.min(d.amount, ang > 0.01 ? d.max / ang : 1);
      (p.dir ??= {})[j] = { d: unit(mix(cur, want, k)), v };
    } else if (d.k === "hold") for (const j of d.joints) p.to[j] = where(d.at);
    else if (d.k === "slide") for (const j of d.joints) {
      // the joint runs along a rail; the rod to a turning pin keeps the length it was drawn with
      const now = solveJoints(s, p).at, q = now.get(d.rod)!.p, a0 = unit(d.along), rest = sub(J(j).p, J(d.rod).p), L = len(rest), w = sub(now.get(j)!.p, q), b = dot(w, a0), r = Math.sqrt(Math.max(0, b * b - (dot(w, w) - L * L)));
      p.move[j] = add(p.move[j] ?? [0, 0, 0], mul(a0, -b + (dot(rest, a0) < 0 ? -r : r)));
    } else if (d.k === "light") {
      const g = about("y", d.orbit * t), m = d.orbit ? ap(g, d.from) : mix(d.from, d.to, 0.5 - 0.5 * Math.cos(TAU * t)), k = 1 - d.flicker * (0.5 + 0.5 * loopNoise(t, 3, d.seed)); p.light = mul(unit(m), k);
    }
  }
  return p;
}
/** Lamps go last: they hang on joints that springs may have moved. */
function lamps(s: Sculpt, a: SAnim, f: number, p: SPose): SPose {
  const l = (a.drives ?? []).filter((d) => d.k === "lamp"); if (!l.length) return p; const at = solveJoints(s, p).at;
  const dim = tweened((a.drives ?? []).filter((d) => d.k === "tween" && d.joints[0] === LAMP) as Tween[], f).get(LAMP), P = dim?.power?.[0] ?? 1, R = dim?.reach?.[0] ?? 1;
  p.lamps = l.map((d) => { const w = d.at.joint ? at.get(d.at.joint)! : null, n = 0.5 + 0.5 * loopNoise(f / a.frames, Math.max(2, Math.round(a.frames / 4)), d.seed); return { at: w ? add(w.p, ap(w.r, d.at.v)) : d.at.v, power: +(P * d.power * (1 - d.flicker * n)).toFixed(3), reach: +(R * d.reach * (1 - 0.35 * d.flicker * n)).toFixed(2), ...(d.color ? { color: Math.max(0, (s.colors ?? []).indexOf(d.color)) } : {}) }; });
  return p;
}

const sims = new Map<string, Record<string, V3>[]>();
/** Tails, ropes, ears, cloaks: every bone wants to point as it was posed, but has weight and arrives late. */
function springs(s: Sculpt, a: SAnim, base: (f: number) => SPose): Record<string, V3>[] {
  const key = JSON.stringify([s.joints, a]), hit = sims.get(key); if (hit) return hit;
  const n = a.frames, SUB = 6, out = Array.from({ length: n }, () => ({}) as Record<string, V3>), S = (a.drives ?? []).filter((d): d is Extract<Drive, { k: "spring" }> => d.k === "spring");
  const drape = clothJoints(s), solved = Array.from({ length: n }, (_, f) => solveJoints(s, base(f)).at);
  for (const d of S) {
    const set = new Set(d.joints), chains = d.joints.filter((j) => { const u = s.joints.find((q) => q.name === j)!.parent; return !u || !set.has(u); }).map((j) => { const l = [j]; for (;;) { const c = s.joints.find((q) => q.parent === l[l.length - 1]); if (!c) break; l.push(c.name); if (!set.has(c.name)) break; } return l; }).filter((l) => l.length > 1);
    for (const c of chains) {
      const m = c.length, L = c.slice(1).map((j, i) => len(sub(s.joints.find((q) => q.name === j)!.p, s.joints.find((q) => q.name === c[i])!.p))), P = (f: number, i: number) => solved[f].get(c[i])!.p;
      const X = c.map((_, i) => P(0, i)), old = X.map((v) => v), order = a.mode === "pingpong" ? [...Array(n).keys(), ...Array.from({ length: Math.max(0, n - 2) }, (_, i) => n - 2 - i)] : [...Array(n).keys()], runs = a.mode === "once" ? 1 : 5;
      const tick = (fa: number, fb: number, u: number) => {
        const at = (i: number) => mix(P(fa, i), P(fb, i), u); X[0] = at(0); let turn: [V3, V3] | null = null; // how far the bone before this one is off
        for (let i = 1; i < m; i++) {
          let want = sub(at(i), at(i - 1)); if (turn) want = rotateLike(want, turn[0], turn[1]);
          const goal = add(X[i - 1], want), v = mul(sub(X[i], old[i]), 0.97 - 0.42 * d.damp); old[i] = X[i];
          X[i] = add(add(add(X[i], v), mul(sub(goal, X[i]), 0.0015 + 0.25 * d.stiff * d.stiff)), mul(d.gravity, 3 / (SUB * SUB)));
          const floor = d.floor ?? (drape.has(c[i]) ? 0.5 : undefined); if (floor !== undefined) X[i][1] = Math.max(floor, X[i][1]);
          if (!d.pin && i > 1) { // cloth and tails bend, they don't fold up on themselves
            const w = unit(want), u = unit(sub(X[i], X[i - 1])), c = dot(w, u); if (c < 0.6) { let q = sub(u, mul(w, c)); if (len(q) < 1e-3) q = [w[1], -w[0], 0.1]; X[i] = add(X[i - 1], mul(add(mul(w, 0.6), mul(unit(q), 0.8)), L[i - 1])); old[i] = add(X[i], mul(sub(old[i], X[i]), 0.3)); } }
          if (!d.pin) { X[i] = add(X[i - 1], mul(unit(sub(X[i], X[i - 1])), L[i - 1])); turn = [unit(sub(at(i), at(i - 1))), unit(sub(X[i], X[i - 1]))]; }
        }
        if (d.pin) { const e = mix(solved[fa].get(d.pin)!.p, solved[fb].get(d.pin)!.p, u); // fixed at both ends: a rope, a bridge, reins
          for (let k = 0; k < 40; k++) { X[m - 1] = e; for (let i = m - 1; i > 0; i--) { const w = sub(X[i], X[i - 1]), g = len(w) - L[i - 1], q = mul(unit(w), g / (i === 1 || i === m - 1 ? 1 : 2)); if (i === 1) { if (m > 2) X[1] = sub(X[1], q); } else if (i === m - 1) X[i - 1] = add(X[i - 1], q); else { X[i] = sub(X[i], q); X[i - 1] = add(X[i - 1], q); } } X[0] = at(0); } }
      };
      for (let k = 0; k < 40 * SUB; k++) tick(0, 0, 0); // hang still first
      for (let r = 0; r < runs; r++) order.forEach((f, i) => {
        const before = i ? order[i - 1] : a.mode === "once" ? f : order[order.length - 1]; for (let k = 1; k <= SUB; k++) tick(before, f, k / SUB);
        if (r === runs - 1 && i < n) for (let k = 0; k + 1 < m; k++) out[f][c[k]] = unit(sub(X[k + 1], X[k])).map((v) => +v.toFixed(4)) as V3;
      });
    }
  }
  sims.set(key, out); if (sims.size > 40) sims.delete(sims.keys().next().value!); return out;
}
/** v turned by the rotation that takes a to b. */
function rotateLike(v: V3, a: V3, b: V3): V3 {
  const k: V3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], s = len(k), c = dot(a, b); if (s < 1e-5) return v;
  const n = mul(k, 1 / s), x: V3 = [n[1] * v[2] - n[2] * v[1], n[2] * v[0] - n[0] * v[2], n[0] * v[1] - n[1] * v[0]]; return add(add(mul(v, c), mul(x, s)), mul(n, dot(n, v) * (1 - c)));
}

export function applyDrives(s: Sculpt, a: SAnim, f: number, keyed: (f: number) => SPose): SPose {
  const base = (g: number) => drives(s, a, g, keyed(g)), p = base(f);
  if (a.drives!.some((d) => d.k === "spring")) for (const [j, d] of Object.entries(springs(s, a, base)[f] ?? {})) (p.dir ??= {})[j] = { d, v: sub(childOf(s, j)!.p, s.joints.find((q) => q.name === j)!.p) };
  return lamps(s, a, f, p);
}
