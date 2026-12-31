// Openings in the picture: a mirror, a screen that shows what another camera sees, or a hole that leads to another place.
// Here is only what they do; view.js draws them. Whoever goes through a hole comes out at its other end, looking and
// moving as the turn between the two says, whether he walks, was thrown or was shot.

import { Entity, GameError, only } from "./engine.js";
import { carry, even, times, upright } from "./spin.js";

const RAD = Math.PI / 180, KEYS = ["at", "size", "turn", "tilt", "show", "eye", "to", "tint", "sharp", "every", "far", "on", "for", "through"], wrap = (d) => ((d % 360) + 540) % 360 - 180;
export class Windows {
  constructor(g) { this.g = g; this.list = []; this.no = 0; this.last = new Map(); }
  add(o = {}) {
    const g = this.g, W = { turn: 0, tilt: 0, size: [1, 2], on: true, far: 22, sharp: 1, every: 0, id: ++this.no }, set = (q) => { only("window", q, KEYS); Object.assign(W, q); if (q.at !== undefined) { const p = g._point(q.at); W.p = { x: p.x, y: p.y, z: p.z }; } if (!W.p) throw new GameError("a window needs a place", "at: the middle of its lower edge"); if (!Array.isArray(W.size) || W.size.length !== 2 || !(W.size[0] > 0 && W.size[1] > 0)) throw new GameError("size of a window is [wide, high]"); if (q.to !== undefined) this.link(W, q.to); W.show = W.other ? "hole" : W.eye ? "eye" : W.show ?? "mirror"; if (!["hole", "eye", "mirror"].includes(W.show)) throw new GameError(`window: show "${W.show}"`, 'show: "mirror"; or eye: { at, look } or the name of a camera; or to: another window'); W.q = times(upright(W.turn), [Math.sin((W.tilt * RAD) / 2), 0, 0, Math.cos((W.tilt * RAD) / 2)]); W.n = carry(W.q, [0, 0, 1]); W.stamp = (W.stamp ?? 0) + 1; g.version++; };
    W.api = { set: (q) => { set(q); return W.api; }, remove: () => { W.gone = true; if (W.other) { W.other.other = null; W.other.show = "mirror"; } this.list = this.list.filter((q) => q !== W); g.version++; } }; Object.defineProperties(W.api, { on: { get: () => W.on, set: (v) => { W.on = !!v; } }, _w: { value: W } }); set(o); this.list.push(W); return W.api;
  }
  link(W, to) { const T = to?._w; if (!T) throw new GameError("to: takes another window", "const a = game.window({ ... }); game.window({ ..., to: a })"); W.other = T; T.other = W; T.show = "hole"; T.stamp++; }
  /** From one end to the other: a place, or with 0 a direction. */
  across(W, p, one = 1) { const T = W.other, h = [p[0] - one * W.p.x, p[1] - one * (W.p.y + W.size[1] / 2), p[2] - one * W.p.z], q = this.turnOf(W), v = carry(q, h), k = T.size[1] / W.size[1]; return one ? [v[0] * k + T.p.x, v[1] * k + T.p.y + T.size[1] / 2, v[2] * k + T.p.z] : v; }
  turnOf(W) { const T = W.other; return even(times(times(T.q, [0, 1, 0, 0]), [-W.q[0], -W.q[1], -W.q[2], W.q[3]])); }
  /** Who has gone through since the last tick. */
  step() {
    const g = this.g; let L = null; for (const W of this.list) {
      if (!W.on || !W.other?.on || W.through === false) continue; L ??= [...g._bodies(), ...g.active.filter((e) => e.def.flies)]; const R = W.size[0] / 2 + 4; for (const e of L) {
        if (e.gone || e._held || e._stuck || e._mount || Math.abs(e.pos.x - W.p.x) > R || Math.abs(e.pos.z - W.p.z) > R) continue; if (W.for && ![W.for].flat().some((k) => e.kind === k || e.tags.includes(k))) continue; const eye = e.kind === "player" ? g.playerDef.eye * 0.6 : e.def.info ? e._mid : 0.8, at = [e.pos.x, e.pos.y + eye, e.pos.z], d = (at[0] - W.p.x) * W.n[0] + (at[1] - W.p.y - W.size[1] / 2) * W.n[1] + (at[2] - W.p.z) * W.n[2], key = W.id * 1e6 + e.id, was = this.last.get(key); this.last.set(key, { d, x: at[0], y: at[1], z: at[2], t: g.ticks }); if (!was || was.t !== g.ticks - 1 || !(was.d > 0 && d <= 0)) continue;
        const k = was.d / (was.d - d), H = [was.x + (at[0] - was.x) * k - W.p.x, was.y + (at[1] - was.y) * k - W.p.y - W.size[1] / 2, was.z + (at[2] - was.z) * k - W.p.z], l = carry([-W.q[0], -W.q[1], -W.q[2], W.q[3]], H); if (Math.abs(l[0]) > W.size[0] / 2 || Math.abs(l[1]) > W.size[1] / 2 + 0.3) continue; this.pass(W, e, at, eye);
      }
    }
    if (g.ticks % 600 === 0) for (const [k, v] of this.last) if (v.t < g.ticks - 2) this.last.delete(k);
  }
  pass(W, e, at, eye) {
    const g = this.g, T = W.other, q = this.turnOf(W), o = this.across(W, at), dir = (v) => carry(q, v), p = e.pos, v = e.vel, flat = Math.abs(W.n[1]) < 0.3 && Math.abs(T.n[1]) < 0.3, spin = (t) => { const d = dir([Math.sin(t * RAD), 0, Math.cos(t * RAD)]); return Math.atan2(d[0], d[2]) / RAD; }, out = 0.06; [p.x, p.y, p.z] = [o[0] + T.n[0] * out, o[1] - eye + T.n[1] * out, o[2] + T.n[2] * out]; if (flat && (e.def.walk || e.kind === "player")) { p.y = T.p.y + (at[1] - eye - W.p.y) + 0.02; if (Math.abs(p.y - T.p.y) < 0.4) p.y = g._top(p.x, p.z, p.y + 0.4); } const w = dir([v.x, v.y, v.z]); v.x = w[0]; v.y = w[1]; v.z = w[2]; if (e.vx || e.vz) { const m = dir([e.vx ?? 0, 0, e.vz ?? 0]); e.vx = m[0]; e.vz = m[2]; }
    if (e.kind === "player") g._as(e, () => { const a = Math.cos(g.look.pitch * RAD), d = dir([Math.sin(g.look.yaw * RAD) * a, Math.sin(g.look.pitch * RAD), Math.cos(g.look.yaw * RAD) * a]); g.look.yaw = Math.atan2(d[0], d[2]) / RAD; g.look.pitch = Math.max(-85, Math.min(85, Math.asin(Math.max(-1, Math.min(1, d[1]))) / RAD)); g.shifted = { t: g.ticks, by: wrap(spin(0)) }; }); const b = g.bodies.get(e); if (b) { e.rot = even(times(q, e._q)); e._whirl = dir([b.wx, b.wy, b.wz]); } else e.turn = wrap(spin(e.turn)); if (!flat) e.onGround = false; if (e._go) { e._go.path = null; e._go.search = null; } e._jumped = g.ticks; this.last.delete(W.id * 1e6 + e.id); this.last.delete(T.id * 1e6 + e.id); g._sync(e); g.emit("through", { thing: e, at: { ...T.p } });
  }
}
export { Entity };
