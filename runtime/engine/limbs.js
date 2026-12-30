// What a body does on top of the clip it plays: a second clip on some of its limbs, a head that follows something, a joint
// turned by hand, feet that find the ground, and a body that goes limp. The core reckons with it (what is in a hand is where
// the hand is), the picture shows the same.

import { posed, sample, world } from "./glb.js";
import { join } from "./joins.js";
import { about, back, carry, even, times, turned } from "./spin.js";

const RAD = Math.PI / 180, cap = (v, m) => Math.max(-m, Math.min(m, v)), away = (d) => ((d % 360) + 540) % 360 - 180;
export const slerp = (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const s = d < 0 ? -1 : 1; d *= s; if (d > 0.9995) return even(a.map((v, i) => v + (b[i] * s - v) * t)); const w = Math.acos(d), k = Math.sin(w); return a.map((v, i) => (v * Math.sin((1 - t) * w) + b[i] * s * Math.sin(t * w)) / k); };
const kids = new WeakMap();
/** All joints that hang on one of these, themselves included. */
export function below(info, names) { const key = names.join("|"); let m = kids.get(info); if (!m) kids.set(info, (m = new Map())); let s = m.get(key); if (s) return s; s = new Set(names.map((n) => info.nodes.findIndex((q) => q.name === n))); for (let on = true; on; ) { on = false; info.nodes.forEach((q, i) => { if (!s.has(i) && s.has(q.up)) { s.add(i); on = true; } }); } m.set(key, s); return s; }
/** The joint that looks, and the neck it sits on. */
export function headOf(info, joint) { let i = joint ? info.nodes.findIndex((q) => q.name === joint) : -1; if (!joint) for (const w of [/^head/i, /head/i, /^skull|^face/i]) if (i < 0) i = info.nodes.findIndex((q) => w.test(q.name) && !/mesh/.test(q.name)); if (i < 0) return null; const n = info.nodes[i].up, neck = n >= 0 && info.nodes[n].up >= 0 && !below(info, [info.nodes[n].name]).size > 8 ? n : /neck/i.test(info.nodes[n]?.name ?? "") ? n : -1; return neck >= 0 ? [[neck, 0.35], [i, 0.65]] : [[i, 1]]; }

export class Limbs {
  constructor(e) { this.e = e; this.info = e.def.info; this.layers = []; this.look = null; this.hand = new Map(); this.limp = null; this.back = null; }
  get idle() { return !this.layers.length && !this.look && !this.hand.size && !this.limp && !this.back; }
  /** One tick: layers run on and fade, the head turns after what it follows. */
  step(dt) {
    const e = this.e, g = e.game; for (const l of [...this.layers]) { const t0 = l.at; l.at += dt * l.rate; if (l.at >= l.secs) { if (l.once) { l.at = l.secs; if (!l.out) { l.out = true; if (l.then) { const f = l.then; l.then = null; g._call(`${e.kind} clip ${l.clip}`, e, f, e); } } } else l.at %= Math.max(0.01, l.secs); } g._moments(e, l, t0); l.w = l.out ? Math.max(0, l.w - dt / l.fade) : Math.min(1, l.w + dt / l.fade); if (l.out && l.w === 0) this.layers.splice(this.layers.indexOf(l), 1); }
    const L = this.look; if (L) { let yaw = 0, pitch = 0, to = L.to; if (to?.def && (to.gone || !to.shown)) to = null; if (to) { const M = e._matrix(), eye = this.eyes(M), p = to.def ? g._eyes(to) : to, x = p.x - eye[0], y = p.y - eye[1], z = p.z - eye[2]; const v = carry(back(e._q), [x, y, z]); yaw = away(Math.atan2(v[0], v[2]) / RAD); pitch = Math.atan2(v[1], Math.hypot(v[0], v[2])) / RAD; if (Math.abs(yaw) > L.max + 35) yaw = pitch = 0; /* it is behind: nobody turns his head that far */ yaw = cap(yaw, L.max); pitch = cap(pitch, L.up); } const k = 1 - Math.exp(-dt * L.speed); L.yaw += (yaw - L.yaw) * k; L.pitch += (pitch - L.pitch) * k; if (!to && Math.abs(L.yaw) + Math.abs(L.pitch) < 0.2) this.look = null; }
    if (this.back) { this.back.t += dt / this.back.secs; if (this.back.t >= 1) this.back = null; } if (this.limp) this.limp.step();
    e.version++;
  }
  eyes(M) { const i = this.look.joints.at(-1)[0], m = (this.rest ??= posed(this.info.nodes, null, 0))[i]; return [M[0] * m[12] + M[4] * m[13] + M[8] * m[14] + M[12], M[1] * m[12] + M[5] * m[13] + M[9] * m[14] + M[13], M[2] * m[12] + M[6] * m[13] + M[10] * m[14] + M[14]]; }
  /** now: every joint as it is in the clip, [{ up, t, r, s }]. They are changed in place. */
  dress(now) {
    if (this.limp) return this.limp.dress(now, 1); for (const l of this.layers) { const w = l.w * l.w * (3 - 2 * l.w); for (const k of l.tracks) { const v = sample(k, l.at), q = now[k.node]; if (k.what === "r") q.r = slerp(q.r, v, w); else q[k.what] = q[k.what].map((a, i) => a + (v[i] - a) * w); } for (const i of l.rest) { const q = now[i], n = this.info.nodes[i]; q.r = slerp(q.r, n.r, w); q.t = q.t.map((a, c) => a + (n.t[c] - a) * w); } }
    for (const [i, a] of this.hand) this.turn(now, i, a.q ?? (a.q = times(times(about(0, 1, 0, a.d[1] * RAD), about(1, 0, 0, a.d[0] * RAD)), about(0, 0, 1, a.d[2] * RAD)))); const L = this.look; if (L && Math.abs(L.yaw) + Math.abs(L.pitch) > 0.01) for (const [i, share] of L.joints) this.turn(now, i, times(about(0, 1, 0, L.yaw * share * RAD), about(1, 0, 0, -L.pitch * share * RAD)));
    if (this.back) { const w = 1 - this.back.t; this.back.of.dress(now, w * w * (3 - 2 * w)); }
  }
  /** Turns a joint about the axes of the model, whatever it hangs on. */
  turn(now, i, q) { let p = [0, 0, 0, 1]; for (let k = now[i].up; k >= 0; k = now[k].up) p = times(now[k].r, p); now[i].r = times(times(times(back(p), q), p), now[i].r); }
}

/** Two bones that reach for a place: how a leg bends when its foot stands higher or lower. now: the joints in place; up: metres, seen in the model. */
export function reach(now, W, foot, up) {
  const knee = now[foot].up, hip = now[knee]?.up ?? -1; if (hip < 0) return; const at = (i) => [W[i][12], W[i][13], W[i][14]], a = at(hip), b = at(knee), c = at(foot), t = [c[0], c[1] + up, c[2]], sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], len = (p) => Math.hypot(...p), ab = sub(b, a), bc = sub(c, b), ac = sub(c, a), at_ = sub(t, a), l1 = len(ab), l2 = len(bc); if (l1 < 1e-4 || l2 < 1e-4) return; const far = Math.max(Math.abs(l1 - l2) + 1e-4, Math.min(l1 + l2 - 1e-4, len(at_))), cos = (x, y, z) => Math.acos(Math.max(-1, Math.min(1, (x * x + y * y - z * z) / (2 * x * y)))), was = Math.max(1e-4, len(ac));
  // the knee opens or closes in the plane it bends in, then the whole leg swings
  let n = [ab[1] * bc[2] - ab[2] * bc[1], ab[2] * bc[0] - ab[0] * bc[2], ab[0] * bc[1] - ab[1] * bc[0]]; if (len(n) < 1e-5 * l1 * l2 || len(n) / (l1 * l2) < 0.02) n = [1, 0, 0]; const dk = cos(l1, l2, was) - cos(l1, l2, far), dh = cos(l1, far, l2) - cos(l1, Math.min(l1 + l2, was), l2), lift = (i, q) => { const p = now[i].up < 0 ? [0, 0, 0, 1] : turned(W[now[i].up]); return times(times(times(back(p), q), p), now[i].r); };
  const ql = len(n), axis = n.map((v) => v / ql), dirWas = ac.map((v) => v / was), l = len(at_), dirTo = at_.map((v) => v / l), x = [dirWas[1] * dirTo[2] - dirWas[2] * dirTo[1], dirWas[2] * dirTo[0] - dirWas[0] * dirTo[2], dirWas[0] * dirTo[1] - dirWas[1] * dirTo[0]], s = len(x), swing = s < 1e-6 ? [0, 0, 0, 1] : about(x[0], x[1], x[2], Math.atan2(s, dirWas[0] * dirTo[0] + dirWas[1] * dirTo[1] + dirWas[2] * dirTo[2])); const bend = about(axis[0], axis[1], axis[2], dk), open = about(axis[0], axis[1], axis[2], -dh), hipQ = times(swing, open);
  now[hip].r = lift(hip, hipQ); now[knee].r = lift(knee, bend); now[foot].r = lift(foot, times(back(bend), back(hipQ))); 
}
/** Which joints are feet: named so, or told. */
export function feetOf(info, told) { const N = info.nodes, get = (n) => N.findIndex((q) => q.name === n), l = Array.isArray(told) ? told.map(get) : N.map((q, i) => (/foot|ankle|hoof|paw/i.test(q.name) && !/mesh/i.test(q.name) ? i : -1)); return l.filter((i) => i >= 0 && N[i].up >= 0 && N[N[i].up].up >= 0); }

/** A body without will: each of its larger joints is one that falls, tied to the next. They meet the world, not each other. */
export class Limp {
  constructor(limbs, { push, at } = {}) {
    const e = (this.e = limbs.e), g = e.game, B = g.bodies, info = limbs.info, N = info.nodes, W = e._bones(), M = e._matrix(), k = e.scale, tall = (info.hi[1] - info.lo[1]) * k, w = W.map((m) => { const p = [m[12], m[13], m[14]]; return { p: [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]], q: times(e._q, turned(m)) }; }); this.bones = []; this.of = new Map(); const kidsOf = (i) => N.map((q, c) => (q.up === i ? c : -1)).filter((c) => c >= 0), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), used = N.map((q, i) => (q.up >= 0 || kidsOf(i).length) && !/_mesh$/.test(q.name));
    let sum = 0; const make = (i, up) => {
      const C = kidsOf(i).filter((c) => used[c]), p = w[i].p, ends = C.map((c) => w[c].p); let next = up; const span = ends.length ? Math.max(...ends.map((q) => dist(p, q))) : 0, own = N[i].up >= 0 || !C.length ? Math.max(span, C.length ? 0 : Math.min(tall * 0.16, up ? up.long * 0.6 : tall * 0.2)) : 0;
      if (own > tall * 0.07 && this.bones.length < 18) { // where it lies: around all that hangs on it, or straight on from the last one
        let far; if (ends.length) far = [0, 1, 2].map((c) => ends.reduce((s, q) => s + q[c], 0) / ends.length); else if (up) { const l = dist(up.from, p) || 1; far = p.map((v, c) => v + ((v - up.from[c]) / l) * own); } else far = [p[0], p[1] + own, p[2]]; if (ends.length > 1 && dist(p, far) < own * 0.35) far = p.map((v, c) => far[c] + (v - far[c]) * 0.5); const wide = ends.length > 1 ? Math.max(...ends.map((q) => { const a = far.map((v, c) => v - p[c]), l = Math.hypot(...a) || 1, d = q.map((v, c) => v - p[c]), t = (d[0] * a[0] + d[1] * a[1] + d[2] * a[2]) / (l * l); return Math.hypot(...d.map((v, c) => v - a[c] * t)); })) : 0, long = Math.max(dist(p, far), tall * 0.05), thick = Math.max(tall * 0.035, Math.min(tall * 0.1, long * 0.28)), d = far.map((v, c) => (v - p[c]) / (dist(p, far) || 1));
        const s = Math.hypot(d[2], d[0]), q = s < 1e-6 ? (d[1] < 0 ? [1, 0, 0, 0] : [0, 0, 0, 1]) : about(d[2], 0, -d[0], Math.acos(cap(d[1], 1))); const hx = Math.max(thick, Math.min(wide, tall * 0.13)), vol = hx * 2 * long * thick * 2; sum += vol;
        const f = { stub: true, kind: "limp", name: e.name, shown: false, gone: false, handle: null, scale: 1, turn: 0, tilt: 0, cuts: undefined, speed: 0, onGround: false, vel: { ...e.vel }, rot: q, _mid: long / 2, pos: { x: (p[0] + far[0]) / 2, y: (p[1] + far[1]) / 2 - long / 2, z: (p[2] + far[2]) / 2 }, def: { loose: { bounce: 0, grip: 0.7, roll: 1.5 }, weight: vol, info: { lo: [-hx, 0, -thick], hi: [hx, long, thick], solid: null, nodes: [], plain: null } }, remove() {} };
        next = { i, f, from: p, long, tie: up, q0: times(back(q), w[i].q), off: carry(back(q), p.map((v, c) => v - (p[c] + far[c]) / 2)) }; this.bones.push(next); }
      if (next) this.of.set(i, { bone: next, q: times(back(next.f.rot), w[i].q), p: carry(back(next.f.rot), w[i].p.map((v, c) => v - next.f.pos["xyz"[c]] - (c === 1 ? next.f._mid : 0))) }); for (const c of C) make(c, next); }; N.forEach((q, i) => { if (q.up < 0 && used[i]) make(i, null); }); const kg = e.weight;
    for (const b of this.bones) { b.f.def.weight = Math.max(0.5, (kg * b.f.def.weight) / sum); b.b = B.add(b.f); if (e.vx || e.vz) { b.f.vel.x += e.vx ?? 0; b.f.vel.z += e.vz ?? 0; } } this.joins = this.bones.filter((b) => b.tie).map((b) => { const leg = /knee|elb|shin|calf|fore/i.test(N[b.i].name), j = join(B, b.f, b.tie.f, { kind: "ball", at: b.from, max: leg ? 110 : 55 }); j.o.drag = 3; return j; }); this.root = this.bones[0]; if (push && this.root) { const p = at ? g._point(at) : null; let best = this.root, m = Infinity; if (p) for (const b of this.bones) { const d = Math.hypot(b.f.pos.x - p.x, b.f.pos.y + b.long / 2 - p.y, b.f.pos.z - p.z); if (d < m) { m = d; best = b; } } const l = Math.hypot(...push) || 1, own = Math.min(0.4 * l, best.b.kg * 6) / l; for (const b of this.bones) { const s = (1 - own) * (b.b.kg / kg) + (b === best ? own : 0); B.push(b.b, push[0] * s, push[1] * s, push[2] * s); } /* where it hits it feels most of it, the rest is dragged along */ } this.lift = this.root ? this.root.f.pos.y + this.root.long / 2 - e.pos.y : 0; this.solid = e.handle?.on; if (e.handle) e.solid = false; e.rot = null; e.tilt = 0;
  }
  /** The thing itself goes where its middle goes, so that it is found, seen and lit there. */
  step() { const r = this.root; if (!r) return; const e = this.e, p = r.f.pos; e.pos.x = p.x; e.pos.z = p.z; e.pos.y = p.y + r.long / 2 - Math.min(this.lift, 0.25); e.speed = Math.hypot(r.f.vel.x, r.f.vel.z); this.still = this.bones.every((b) => !b.b.awake); }
  /** Where its bones lie, seen from the thing, into its joints. */
  dress(now, w) { const e = this.e, Q = back(e._q), k = e.scale, W = new Array(now.length); const get = (i) => (W[i] ??= (() => { const n = now[i], u = n.up < 0 ? null : get(n.up); return u ? { q: times(u.q, n.r), p: carry(u.q, n.t.map((v, c) => v * u.s[c])).map((v, c) => v + u.p[c]), s: u.s.map((v, c) => v * n.s[c]) } : { q: n.r, p: [...n.t], s: [...n.s] }; })());
    const place = this.kept ?? null; now.forEach((n, i) => { const o = this.of.get(i); if (!o) return; const u = n.up < 0 ? null : get(n.up); let q, p; if (place) ({ q, p } = place.get(i)); else { const f = o.bone.f, x = carry(f.rot, o.p); q = times(Q, times(f.rot, o.q)); p = carry(Q, [f.pos.x + x[0] - e.pos.x, f.pos.y + f._mid + x[1] - e.pos.y, f.pos.z + x[2] - e.pos.z]).map((v) => v / k); } const r = u ? times(back(u.q), q) : q, t = u ? carry(back(u.q), p.map((v, c) => v - u.p[c])).map((v, c) => v / (u.s[c] || 1)) : p; n.r = w >= 1 ? r : slerp(n.r, r, w); if (w >= 1) n.t = t; else n.t = n.t.map((v, c) => v + (t[c] - v) * w); W[i] = undefined; }); }
  /** Its bones go; where they were is kept, to rise from there. */
  end() { const e = this.e, B = e.game.bodies, Q = back(e._q), k = e.scale; this.kept = new Map([...this.of].map(([i, o]) => { const f = o.bone.f, x = carry(f.rot, o.p); return [i, { q: times(Q, times(f.rot, o.q)), p: carry(Q, [f.pos.x + x[0] - e.pos.x, f.pos.y + f._mid + x[1] - e.pos.y, f.pos.z + x[2] - e.pos.z]).map((v) => v / k) }]; })); this.drop(); return this; }
  drop() { const B = this.e.game.bodies; for (const j of [...(this.joins ?? [])]) j.remove(); for (const b of this.bones) B.drop(b.f); if (this.e.handle && this.solid) this.e.solid = true; }
  save() { return this.bones.map((b) => [b.f.pos.x, b.f.pos.y, b.f.pos.z, ...b.f.rot].map((v) => +v.toFixed(4))); }
  load(l) { l.forEach((v, i) => { const f = this.bones[i]?.f; if (f) { Object.assign(f.pos, { x: v[0], y: v[1], z: v[2] }); f.rot = v.slice(3); f.vel.x = f.vel.y = f.vel.z = 0; } }); }
}
