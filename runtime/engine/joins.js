// What ties two bodies together: hinge, ball, fixed, rope, spring. Either end may also be a place of the world, something
// that is moved by hand, or somebody who walks. Reckoned along with the touches in bodies.js.

import { GameError } from "./engine.js";
import { back, carry, even, times } from "./spin.js";

const DT = 1 / 60, H = DT / 4, soft = (hertz, damp) => { const w = 2 * Math.PI * hertz, a = 2 * damp + H * w, b = H * w * a, c = 1 / (1 + b); return [w / a, b * c, c]; }, TIE = soft(60, 5), STOP = soft(40, 2);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const by = (I, v) => [I[0] * v[0] + I[1] * v[1] + I[2] * v[2], I[1] * v[0] + I[3] * v[1] + I[4] * v[2], I[2] * v[0] + I[4] * v[1] + I[5] * v[2]];
/** A turn as a direction times radians, the short way round. */
export const twist = (q) => { const s = q[3] < 0 ? -1 : 1, l = Math.hypot(q[0], q[1], q[2]); if (l < 1e-9) return [0, 0, 0]; const a = (2 * Math.atan2(l, q[3] * s)) / l; return [q[0] * a * s, q[1] * a * s, q[2] * a * s]; };
export const KINDS = { hinge: ["at", "axis", "min", "max", "speed", "force", "rest", "stiff", "damp"], ball: ["at", "max", "stiff", "damp"], fixed: ["at"], rope: ["length", "ends"], spring: ["length", "ends", "stiff", "damp"] }, ALL = ["breaks", "paint", "width", "touch", "name"];

/** One end. b: the body, if it is one; else e, a thing that goes its own way, or a place. l: where on it, seen from its middle. */
class End {
  constructor(bodies, what, at) { this.bodies = bodies; this.e = what?.pos && what.def ? what : null; this.b = this.e ? bodies.get(this.e) ?? (this.e.def.walk || this.e.kind === "player" ? bodies.walker(this.e) : null) : null; this.w = [0, 0, 0]; this.v = [0, 0, 0]; this.r = [0, 0, 0]; this.last = null; if (!this.e) this.p = [...at]; this.set(at); }
  set(at) { const b = this.b, e = this.e; if (b) this.l = b.walker ? [0, at[1] - b.y, 0] : carry(back(b.q), [at[0] - b.x, at[1] - b.y, at[2] - b.z]); else if (e) { this.size = e.scale; this.l = carry(back(e._q), [at[0] - e.pos.x, at[1] - e.pos.y - e._mid, at[2] - e.pos.z]); } else this.p = [...at]; this.now(); }
  get turn() { return this.b ? (this.b.walker ? [0, 0, 0, 1] : this.b.q) : this.e ? this.e._q : [0, 0, 0, 1]; }
  now() { const b = this.b, e = this.e; if (b) { const r = (this.r = b.walker ? this.l : carry(b.q, this.l)); return (this.w = [b.x + r[0], b.y + r[1], b.z + r[2]]); } if (e) { const r = carry(e._q, this.l), k = e.scale / this.size; return (this.w = [e.pos.x + r[0] * k, e.pos.y + e._mid + r[1] * k, e.pos.z + r[2] * k]); } return (this.w = this.p); }
  /** What moves by itself is taken back to where it was a tick ago and goes from there, evenly. */
  begin() { const w = this.now(); if (this.b) { this.v = ZERO; return; } const l = this.last; this.v = l ? [(w[0] - l[0]) / DT, (w[1] - l[1]) / DT, (w[2] - l[2]) / DT] : ZERO; if (len(this.v) > 60) this.v = ZERO; const q = this.turn; this.spin = this.was ? twist(times(q, back(this.was))).map((n) => n / DT) : ZERO; if (len(this.spin) > 60) this.spin = ZERO; this.was = q; this.last = w; this.w = [w[0] - this.v[0] * DT, w[1] - this.v[1] * DT, w[2] - this.v[2] * DT]; }
  get gone() { return !!(this.e?.gone || this.b?.gone); }
}
const ZERO = [0, 0, 0];

export class Join {
  constructor(bodies, kind, a, b, o) {
    Object.assign(this, { bodies, kind, o, A: a, B: b, on: true, gone: false, touch: o.touch ?? (kind === "rope" || kind === "spring"), pull: 0, busy: false }); this.P = [0, 0, 0]; this.T = [0, 0, 0]; this.J = 0; this.K = 0; this.S = 0; this.sum = [0, 0, 0]; const p = a.now(), q = b.now(); this.long = o.length ?? Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    this.rel = times(back(a.turn), b.turn); const x = unit(o.axis ?? [0, 1, 0]); this.xa = carry(back(a.turn), x); this.xb = carry(back(b.turn), x); this.speed = o.speed; this.rest = o.rest; this.soft = o.stiff ? soft(o.stiff, o.damp ?? 0.3) : null; if (kind === "spring") this.soft = soft(o.stiff ?? 2, o.damp ?? 0.2);
  }
  get length() { return this.long; } set length(v) { if (v !== this.long) { this.long = Math.max(0, v); this.wake(); } }
  get motor() { return this.speed ?? 0; } set motor(v) { if (v !== this.speed) { this.speed = v; this.wake(); } }
  wake() { for (const s of [this.A, this.B]) if (s.b) this.bodies.rouse(s.b); return this; }
  /** How far a hinge has turned from where it was tied, in degrees; for a rope or a spring how far apart its ends are. */
  get angle() { if (this.kind === "rope" || this.kind === "spring") return 0; const t = twist(times(times(this.B.turn, back(times(this.A.turn, this.rel))), [0, 0, 0, 1])); return (this.kind === "hinge" ? dot(t, carry(this.A.turn, this.xa)) : len(t)) * 57.29578; }
  get span() { const p = this.A.now(), q = this.B.now(); return Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); }
  get ends() { return [this.A.now(), this.B.now()]; }
  remove() { this.wake(); this.gone = true; this.on = false; this.line?.remove(); const l = this.bodies.joins, i = l.indexOf(this); if (i >= 0) l.splice(i, 1); }
  // ----
  begin() {
    const { A, B } = this; A.begin(); B.begin(); this.sum[0] = this.sum[1] = this.sum[2] = 0; const d = (this.d = [B.w[0] - A.w[0], B.w[1] - A.w[1], B.w[2] - A.w[2]]), a = (this.a = A.b?.im ? A.b : null), b = (this.b = B.b?.im ? B.b : null), IA = a ? a.I : NONE, IB = b ? b.I : NONE, m = (a?.im ?? 0) + (b?.im ?? 0); if (!m) return;
    if (this.kind === "rope" || this.kind === "spring") { this.at = len(d); this.n = this.at > 1e-6 ? d.map((v) => v / this.at) : [0, 1, 0]; const u = cross(A.r, this.n), w = cross(B.r, this.n); this.m = 1 / (m + (a ? dot(u, by(IA, u)) : 0) + (b ? dot(w, by(IB, w)) : 0)); return; }
    const x = A.r, y = B.r, k = [m, 0, 0, m, 0, m]; if (a) lever(k, IA, x); if (b) lever(k, IB, y); this.M = invert(k); const S = [0, 1, 2, 3, 4, 5].map((i) => IA[i] + IB[i]); this.IS = S; const qa = A.b ? A.turn : A.was ? turnedBack(A) : A.turn, qb = B.b ? B.turn : turnedBack(B); this.err = twist(times(qb, back(times(qa, this.rel))));
    if (this.kind === "fixed") this.N = invert(S.map((v, i) => v + (i === 0 || i === 3 || i === 5 ? 1e-9 : 0)));
    if (this.kind === "hinge") { const ax = (this.x = carry(qa, this.xa)), bx = carry(qb, this.xb), u = Math.abs(ax[1]) < 0.8 ? unit([ax[2], 0, -ax[0]]) : unit([0, -ax[2], ax[1]]), w = cross(ax, u); this.off = cross(ax, bx); this.uw = [u, w]; this.mu = [u, w, ax].map((n) => 1 / (dot(n, by(S, n)) || 1e9)); this.turned = dot(this.err, ax); }
    if (this.kind === "ball") { this.bent = len(this.err); this.x = this.bent > 1e-6 ? this.err.map((v) => v / this.bent) : [1, 0, 0]; this.m = 1 / (dot(this.x, by(S, this.x)) || 1e9); }
  }
  spinOf() { const a = this.a, b = this.b, u = a ? [a.wx, a.wy, a.wz] : this.A.spin ?? ZERO, w = b ? [b.wx, b.wy, b.wz] : this.B.spin ?? ZERO; return [w[0] - u[0], w[1] - u[1], w[2] - u[2]]; }
  /** How far it has turned within this tick. */
  bend(T) { const a = this.a, b = this.b, p = this.A.spin ?? ZERO, q = this.B.spin ?? ZERO; return [(b ? b.ax : q[0] * T) - (a ? a.ax : p[0] * T), (b ? b.ay : q[1] * T) - (a ? a.ay : p[1] * T), (b ? b.az : q[2] * T) - (a ? a.az : p[2] * T)]; }
  screw(x, y, z) { const a = this.a, b = this.b; if (a) { const w = by(a.I, [x, y, z]); a.wx -= w[0]; a.wy -= w[1]; a.wz -= w[2]; } if (b) { const w = by(b.I, [x, y, z]); b.wx += w[0]; b.wy += w[1]; b.wz += w[2]; } }
  give(x, y, z) { const a = this.a, b = this.b; if (a) { a.vx -= x * a.im; a.vy -= y * a.im; a.vz -= z * a.im; const w = by(a.I, cross(this.A.r, [x, y, z])); a.wx -= w[0]; a.wy -= w[1]; a.wz -= w[2]; } if (b) { b.vx += x * b.im; b.vy += y * b.im; b.vz += z * b.im; const w = by(b.I, cross(this.B.r, [x, y, z])); b.wx += w[0]; b.wy += w[1]; b.wz += w[2]; } }
  apart(T) { const { A, B, a, b, d } = this, g = (s, S) => (s ? [s.dx + s.ay * S.r[2] - s.az * S.r[1], s.dy + s.az * S.r[0] - s.ax * S.r[2], s.dz + s.ax * S.r[1] - s.ay * S.r[0]] : [S.v[0] * T, S.v[1] * T, S.v[2] * T]), p = g(a, A), q = g(b, B); return [d[0] + q[0] - p[0], d[1] + q[1] - p[1], d[2] + q[2] - p[2]]; }
  speedOf() { const { A, B, a, b } = this, g = (s, S) => (s ? [s.vx + s.wy * S.r[2] - s.wz * S.r[1], s.vy + s.wz * S.r[0] - s.wx * S.r[2], s.vz + s.wx * S.r[1] - s.wy * S.r[0]] : S.v), p = g(a, A), q = g(b, B); return [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; }
  warm() { if (!this.a && !this.b) return; if (this.kind === "rope" || this.kind === "spring") { const n = this.n; if (this.J) this.give(n[0] * this.J, n[1] * this.J, n[2] * this.J); return; } const { P, T: Q } = this; this.give(P[0], P[1], P[2]); if (Q[0] || Q[1] || Q[2]) this.screw(Q[0], Q[1], Q[2]); const s = this.J + this.K + this.S; if (s) this.screw(this.x[0] * s, this.x[1] * s, this.x[2] * s); }
  solve(lean, s) {
    if (!this.a && !this.b) return; const T = (lean ? s : s + 1) * H, k = this.kind; if (k === "rope" || k === "spring") { const n = this.n, d = this.apart(T), C = Math.max(0, len(d)) - this.long, v = dot(this.speedOf(), n); let bias = 0, m = 1, r = 0; if (k === "spring") { bias = this.soft[0] * C; m = this.soft[1]; r = this.soft[2]; } else if (C < 0) bias = C / H; else if (lean) { bias = Math.min(4, TIE[0] * C); m = TIE[1]; r = TIE[2]; } const was = this.J; let now = was - this.m * m * (v + bias) - r * was; if (k === "rope" && now > 0) now = 0; this.J = now; if (now !== was) this.give(n[0] * (now - was), n[1] * (now - was), n[2] * (now - was)); this.sum[0] += now; return; }
    const { P, T: Q } = this;
    if (k === "hinge") this.hinge(lean, T); else if (k === "ball") this.ball(lean, T); else { const w = this.spinOf(), t = this.bend(T), i = by(this.N, [0, 1, 2].map((c) => w[c] + (lean ? TIE[0] * (this.err[c] + t[c]) : 0))), f = lean ? TIE[1] : 1, r = lean ? TIE[2] : 0, g = i.map((v, c) => -v * f - r * Q[c]); for (let c = 0; c < 3; c++) Q[c] += g[c]; this.screw(g[0], g[1], g[2]); }
    const v = this.speedOf(), d = lean ? this.apart(T) : ZERO, rate = lean ? TIE[0] : 0, i = by(this.M, [v[0] + rate * d[0], v[1] + rate * d[1], v[2] + rate * d[2]]), f = lean ? TIE[1] : 1, r = lean ? TIE[2] : 0, x = -i[0] * f - r * P[0], y = -i[1] * f - r * P[1], z = -i[2] * f - r * P[2]; P[0] += x; P[1] += y; P[2] += z; this.give(x, y, z); this.sum[0] += P[0]; this.sum[1] += P[1]; this.sum[2] += P[2];
  }
  hinge(lean, T) {
    const x = this.x, Q = this.T, o = this.o, t = this.bend(T), m = this.mu[2]; let w; const now = this.turned + dot(t, x); if (this.soft) { w = dot(this.spinOf(), x); const g = -m * this.soft[1] * (w + this.soft[0] * (now - ((this.rest ?? 0) * Math.PI) / 180)) - this.soft[2] * this.S; this.S += g; this.screw(x[0] * g, x[1] * g, x[2] * g); }
    if (this.speed !== undefined || o.force) { w = dot(this.spinOf(), x); const most = (o.force ?? 1e4) * H, was = this.K; this.K = Math.max(-most, Math.min(most, was - m * (w - ((this.speed ?? 0) * Math.PI) / 180))); const g = this.K - was; this.screw(x[0] * g, x[1] * g, x[2] * g); }
    if (o.min !== undefined || o.max !== undefined) { const lo = ((o.min ?? -1e9) * Math.PI) / 180, hi = ((o.max ?? 1e9) * Math.PI) / 180; this.stop(lean, now - lo, 1, m, x); this.stop(lean, hi - now, -1, m, x); }
    w = this.spinOf(); for (let i = 0; i < 2; i++) { const n = this.uw[i], e = lean ? TIE[0] * (dot(this.off, n) + dot(t, n)) : 0, q = Q[0] * n[0] + Q[1] * n[1] + Q[2] * n[2], g = -this.mu[i] * (lean ? TIE[1] : 1) * (dot(w, n) + e) - (lean ? TIE[2] : 0) * q; for (let c = 0; c < 3; c++) Q[c] += g * n[c]; this.screw(n[0] * g, n[1] * g, n[2] * g); if (!i) w = this.spinOf(); }
  }
  /** One side it must not pass. C: how far it still has to go. */
  stop(lean, C, s, m, x) { const key = s > 0 ? "lo" : "hi"; this[key] ??= 0; const was = this[key]; let bias = 0, f = 1, r = 0; if (C > 0) bias = C / H; else if (lean) { bias = Math.max(-6, STOP[0] * C); f = STOP[1]; r = STOP[2]; } const w = dot(this.spinOf(), x) * s, now = Math.max(0, was - m * f * (w + bias) - r * was), g = (now - was) * s; this[key] = now; this.J = (this.lo ?? 0) - (this.hi ?? 0); if (g) this.screw(x[0] * g, x[1] * g, x[2] * g); }
  ball(lean, T) { const o = this.o, x = this.x, m = this.m; if (this.soft) { const w = dot(this.spinOf(), x), g = -m * this.soft[1] * (w + this.soft[0] * (this.bent + dot(this.bend(T), x))) - this.soft[2] * this.S; this.S += g; this.screw(x[0] * g, x[1] * g, x[2] * g); } if (o.max !== undefined) this.stop(lean, (o.max * Math.PI) / 180 - this.bent - dot(this.bend(T), x), -1, m, x); if (o.drag) { const w = this.spinOf(), k = Math.min(1, o.drag * H); const N = invert(this.IS.map((v, i) => v + (i === 0 || i === 3 || i === 5 ? 1e-9 : 0))), g = by(N, w); this.screw(-g[0] * k, -g[1] * k, -g[2] * k); } }
  end() { const k = this.sum, f = Math.hypot(k[0], k[1], k[2]) / DT; this.pull = f; this.busy = len(this.A.v) + len(this.B.v) > 1e-3 || !!this.speed; if (this.kind === "ball") this.T = [0, 0, 0]; }
}
const NONE = new Float64Array(6), turnedBack = (E) => { const s = E.spin ?? ZERO, l = len(s) * DT; if (l < 1e-9) return E.turn; const k = -Math.sin(l / 2) / len(s); return even(times([s[0] * k, s[1] * k, s[2] * k, Math.cos(l / 2)], E.turn)); };
function lever(k, I, r) { const e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((n) => cross(r, n)), f = e.map((v) => by(I, v)); k[0] += dot(e[0], f[0]); k[1] += dot(e[0], f[1]); k[2] += dot(e[0], f[2]); k[3] += dot(e[1], f[1]); k[4] += dot(e[1], f[2]); k[5] += dot(e[2], f[2]); }
function invert([A, B, C, D, E, F]) { const d = A * (D * F - E * E) - B * (B * F - C * E) + C * (B * E - C * D) || 1e-12; return [(D * F - E * E) / d, (C * E - B * F) / d, (B * E - C * D) / d, (A * F - C * C) / d, (B * C - A * E) / d, (A * D - B * B) / d]; }

/** Ties a to b. Either is a thing, its name, or a place. */
export function join(bodies, a, b, o = {}) {
  const g = bodies.g, kind = o.kind ?? (o.length !== undefined ? "rope" : "fixed"), may = KINDS[kind]; if (!may) throw new GameError(`join: there is no kind "${kind}"`, `there are ${Object.keys(KINDS).join(", ")}`); for (const k of Object.keys(o)) if (k !== "kind" && !may.includes(k) && !ALL.includes(k)) throw new GameError(`join: a ${kind} has no "${k}"`, `it takes ${[...may, ...ALL].join(", ")}`);
  const get = (w) => (typeof w === "string" ? g.one(w) : w), x = get(a), y = get(b), thing = (w) => !!(w && w.def), mid = (w) => (thing(w) ? (w._mid ? [w.pos.x, w.pos.y + w._mid, w.pos.z] : [w.pos.x, w.pos.y + 0.5, w.pos.z]) : (() => { const p = g._point(w); return [p.x, p.y, p.z]; })()); if (!thing(x) && !thing(y)) throw new GameError("join: neither end is a thing", "game.join(thing, other or [x, y, z], { kind })"); if (x === y) throw new GameError(`join: ${x.name} cannot be tied to itself`);
  for (const w of [x, y]) if (thing(w) && !w.def.loose && !w.def.walk && w.kind !== "player" && !(thing(w === x ? y : x) && ((w === x ? y : x).def.loose || (w === x ? y : x).def.walk || (w === x ? y : x) === g.player)) && !(!thing(w === x ? y : x) && false)) throw new GameError(`join: ${w.name} stands where it was put, and so does the other end`, "at least one end must be loose: true, or walk");
  let pa, pb; if (kind === "rope" || kind === "spring") { const e = (o.ends ?? []).map((p, i) => (p ? local([x, y][i], p, g) : null)); pa = e[0] ?? mid(x); pb = e[1] ?? mid(y); } else { const q = o.at !== undefined ? g._point(o.at) : null; pa = pb = q ? [q.x, q.y, q.z] : thing(y) && !y.def.loose ? mid(y) : !thing(y) ? mid(y) : mid(x).map((v, i) => (v + mid(y)[i]) / 2); }
  const j = new Join(bodies, kind, new End(bodies, thing(x) ? x : null, pa), new End(bodies, thing(y) ? y : null, pb), o); bodies.joins.push(j); j.wake(); return j;
}
/** A place told from the foot of a thing, as its model stands: turned and sized with it. */
function local(e, p, g) { if (!e?.def) { const q = g._point(p); return [q.x, q.y, q.z]; } if (typeof p === "string") { const q = e.joint(p); return [q.x, q.y, q.z]; } const r = carry(e._q, [p[0] * e.scale, p[1] * e.scale - e._mid, p[2] * e.scale]); return [e.pos.x + r[0], e.pos.y + e._mid + r[1], e.pos.z + r[2]]; }
