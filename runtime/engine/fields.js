// A place where other forces act: wind, a stream of air, a moving belt, low gravity, a magnet, a whirl. A box or a ball,
// or the whole level. Everything that has weight feels it: who walks, what is loose, what is shot.
//
// What lies still is woken only when a field comes, goes or changes, so a pile on the moon sleeps like any other.

import { Entity, GameError, GRAVITY, only } from "./engine.js";

const RAD = Math.PI / 180, KEYS = ["at", "size", "r", "turn", "gravity", "push", "flow", "pull", "swirl", "drag", "belt", "soft", "for", "but", "on", "enter", "leave"], three = (v, what) => { if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite)) throw new GameError(`${what} takes [x, y, z]`); return v; };
export class Fields {
  constructor(g) { this.g = g; this.list = []; }
  add(o = {}) {
    const g = this.g, F = { on: true, turn: 0, soft: 0, in: new Set(), stamp: 0 }, set = (q) => { only("field", q, KEYS); for (const k of ["push", "flow"]) if (q[k] !== undefined) three(q[k], `${k} of a field`); if (q.at !== undefined) { F.thing = typeof q.at === "string" ? g.one(q.at) : q.at instanceof Entity ? q.at : null; F.p = F.thing ? null : g._point(q.at); F.p &&= { x: F.p.x, y: F.p.y, z: F.p.z }; } Object.assign(F, q); if ((F.pull || F.swirl) && !(F.r > 0)) throw new GameError("a field that pulls needs r", "r: metres; it is strongest in the middle"); if ((F.size || F.r) && F.at === undefined) throw new GameError("a field of a size needs a place", "at: [x, z], [x, y, z] or a thing it goes along with"); F.stamp++; if (F.for) F.kinds = [F.for].flat(); if (F.but) F.not = [F.but].flat(); };
    set(o); this.list.push(F); const api = { set: (q) => { set(q); return api; }, remove: () => { F.on = false; F.gone = true; this.wake(F); this.list = this.list.filter((q) => q !== F); } }; Object.defineProperties(api, { on: { get: () => F.on, set: (v) => { F.on = !!v; F.stamp++; if (!v) { this.wake(F); F.in.clear(); } } }, members: { get: () => [...F.in] } }); return api;
  }
  wake(F) { for (const e of F.in) { const b = this.g.bodies.get(e); if (b) this.g.bodies.rouse(b); } }
  /** How deep in it: 0 outside, 1 where it acts in full. */
  within(F, p, mid) {
    if (!F.size && !F.r) return 1; const c = F.thing ? F.thing.pos : F.p, dx = p.x - c.x, dz = p.z - c.z, y = p.y + mid; if (F.r) { const dy = y - (c.y + (F.thing ? F.thing.tall / 2 : 0)), d = Math.hypot(dx, dy, dz); return d >= F.r ? 0 : F.soft ? Math.min(1, (F.r - d) / F.soft) : 1; }
    const a = (F.turn + (F.thing?.turn ?? 0)) * RAD, u = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)), v = Math.abs(dx * Math.sin(a) + dz * Math.cos(a)), [w, h, d] = F.size, m = Math.min(w / 2 - u, d / 2 - v, p.y - c.y + 0.3, c.y + h - p.y); return m <= 0 ? 0 : F.soft ? Math.min(1, m / F.soft) : 1;
  }
  step(dt) {
    const g = this.g, B = g.bodies.list, W = []; for (const e of g.players) if (!e._mount) W.push(e); for (const e of g.active) if (!e._mount && ((e.def.walk && !e.def.fly && e.kind !== "player") || e.def.flies)) W.push(e);
    for (const F of [...this.list]) {
      if (F.thing?.gone) { F.gone = true; this.wake(F); this.list = this.list.filter((q) => q !== F); continue; } if (!F.on) continue; const woken = F.seen !== F.stamp; F.seen = F.stamp;
      const one = (e, b) => {
        if (e.gone || e._held || e._stuck || e === F.thing) return; if (F.kinds && !F.kinds.some((k) => e.kind === k || e.tags.includes(k))) return; if (F.not?.some((k) => e.kind === k || e.tags.includes(k))) return; const mid = b ? e._mid : e.tall / 2, k = this.within(F, e.pos, mid), was = F.in.has(e); if (k <= 0) { if (was) { F.in.delete(e); if (b) g.bodies.rouse(b); if (F.leave) g._call("field leave", e, F.leave, e); } return; }
        if (!was) { F.in.add(e); if (b) g.bodies.rouse(b); if (F.enter) g._call("field enter", e, F.enter, e); if (e.gone) return; } else if (woken && b) g.bodies.rouse(b); if (b && !b.awake) { if (!F.belt && !F.thing?._moving) return; }
        const v = e.vel, walks = !b && !e.def.flies, x0 = v.x, y0 = v.y, z0 = v.z;  let ax = 0, ay = 0, az = 0;
        if (F.gravity !== undefined && !(e.def.flies && !e.def.flies.drop)) { const G = Array.isArray(F.gravity) ? F.gravity : [0, -GRAVITY * F.gravity, 0], full = e.def.flies ? e.def.flies.drop : 1; ax += G[0] * full; ay += (G[1] + GRAVITY) * full; az += G[2] * full; } if (F.push) { ax += F.push[0]; ay += F.push[1]; az += F.push[2]; }
        if (F.pull || F.swirl) { const c = F.thing ? F.thing.pos : F.p, dx = c.x - e.pos.x, dy = c.y + (F.thing ? F.thing.tall / 2 : 0) - e.pos.y - mid, dz = c.z - e.pos.z, l = Math.hypot(dx, dy, dz) || 1, n = 1 - l / F.r, P = (F.pull ?? 0) * n * Math.min(1, l * 2), h = Math.hypot(dx, dz) || 1; ax += (dx / l) * P + (dz / h) * (F.swirl ?? 0) * n; ay += (dy / l) * P; az += (dz / l) * P - (dx / h) * (F.swirl ?? 0) * n; }
        v.x += ax * k * dt; v.y += ay * k * dt; v.z += az * k * dt;
        if (F.flow && !(F.belt && !(b ? b.touched || !b.awake : e.onGround))) { const f = F.flow; if (walks) { v.x += f[0] * k * 6 * dt; v.z += f[2] * k * 6 * dt; } else { const s = Math.min(1, (F.belt ? 60 : 5) * k * dt); v.x += (f[0] - v.x) * s; v.z += (f[2] - v.z) * s; } if (f[1]) v.y += GRAVITY * k * dt + (f[1] - v.y) * Math.min(1, 5 * k * dt); } // who walks loses six times his speed a second to his feet: given back like this he ends up at what was told
        if (F.drag) { const q = Math.exp(-F.drag * k * dt); v.x *= q; v.y *= q; v.z *= q; } if (b && (v.x !== x0 || v.y !== y0 || v.z !== z0)) { b.vx = v.x; b.vy = v.y; b.vz = v.z; b.v[0] = v.x; b.v[1] = v.y; b.v[2] = v.z; if (!b.awake) g.bodies.rouse(b); }
        if (walks && v.y > 0 && e.onGround && v.y > GRAVITY * dt) e.onGround = false;
      };
      for (const b of [...B]) if (!b.walker) one(b.e, b); for (const e of W) one(e, null); for (const e of F.in) if (e.gone) F.in.delete(e);
    }
  }
  /** Gravity where somebody is, as a share of the usual one. */
  heavy(p) { let s = 1; for (const F of this.list) if (F.on && F.gravity !== undefined && !F.kinds && this.within(F, p, 0.8) > 0.5) s += (Array.isArray(F.gravity) ? -F.gravity[1] / GRAVITY : F.gravity) - 1; return Math.max(0, s); }
}
