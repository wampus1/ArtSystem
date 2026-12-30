// Where a jumping player gets to, seen from the side: for scripts that play platform games. Every jump is tried out with the
// same steps the game itself makes, so a gap counts as passable exactly when it is. What moves is not on the map; whoever
// waits for a lift asks land() each time whether a jump now would end on it.

import { away } from "../artsystem-solid.js";
import { pop, push } from "./gen.js";
import { ahead } from "./rides.js";

const DT = 1 / 60, G = 14, STEP = 0.25, HOLD = [9, 0.4, 0.2];
export class Leaps {
  constructor(game) { this.g = game; this.nodes = new Map(); this.at = -1; }
  body() { const e = this.g.player, d = this.g.playerNow ?? this.g.playerDef; return { r: e.slim, tall: e.tall, step: 0.38, but: e.handle, z: e.pos.z, walk: d.walk, run: d.run, jump: d.jump, air: d.air ?? 3, low: d.lowest ?? this.g._spawn.y - 30 }; }
  floor(x, y, b) { return this.g._world.ground(x, b.z, y, { r: b.r * 0.58, step: b.step, floor: this.g._floor(x, b.z), but: b.but }); }
  /** How far something that moves will have gone in t seconds: see rides.js. */
  ahead(e, m, t) { return ahead(this.g, e, t); }
  /** Someone in the air: { x, y, t, on, path } where the feet come down, or null. dir: the way the stick is held, for `hold` seconds. */
  fly(x, y, v, dir, { run = false, hold = 9, jump = true, live = false, see = null } = {}, b = this.body()) {
    const W = this.g._world, goal = dir * (run ? b.run : b.walk); let vy = jump ? Math.sqrt(2 * G * b.jump) + (G * DT) / 2 : 0, air = 0; const M = !live ? null : [...this.g.movers].filter(([e, m]) => !e.gone && e.handle && this.g.ticks - m.at < 3);
    for (let t = DT; t < 4; t += DT) { v += ((t <= hold ? goal : 0) - v) * Math.min(1, DT * (air++ ? b.air : 12)); const to = W.move({ x, y, z: b.z }, { x: v * DT, z: 0 }, { r: b.r, tall: b.tall, step: b.step, but: b.but }); if (Math.abs(to.x - x) < Math.abs(v * DT) * 0.6) v = (to.x - x) / DT; x = to.x; vy -= G * DT; const head = y + b.tall; y += vy * DT; if (vy > 0) { for (const q of W.near(x, b.z, b.r * 0.7, b.but)) if (!q.of.through && away(q, x, b.z) < b.r * 0.7 && q.y0 >= head - 0.02 && q.y0 < y + b.tall) { y = q.y0 - b.tall; vy = 0; } see?.(x, y); continue; } see?.(x, y); if (y < b.low) return null;
      let f = this.floor(x, y, b), on = null; if (M) for (const [e, m] of M) for (const q of e.handle.shapes) { const go = this.ahead(e, m, t); const h = q.y1 + go[1]; if (h > f && h <= y + b.step && Math.abs(x - (q.x + go[0])) < q.hx + q.r + b.r * 0.3 && Math.abs(b.z - q.z) < Math.max(q.hz, q.hx) + q.r) { f = h; on = e; } } if (y <= f) return { x, y: f, t, on }; } return null;
  }
  /** While f works, everything on the move is out of the world: lifts under way, people, balls. */
  calm(f) { const off = []; for (const [e, m] of this.g.movers) if (!e.gone && e.handle?.on && this.g.ticks - m.at < 3) { e.handle.on = false; off.push(e.handle); } for (const h of this.g._world.moving) { const e = h.e; if (h.on && e && e !== this.g.player && (e.def.walk || e.def.loose)) { h.on = false; off.push(h); } } try { return f(); } finally { for (const h of off) h.on = true; } }
  /** Where someone stands, or a little further in when it is with the toes on an edge. */
  stand(p, b) { for (const d of [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24]) { const f = this.floor(p.x + d, p.y + 0.05, b); if (f > p.y - 0.5) return this.node(p.x + d, f); } return null; }
  node(x, y) { const k = `${Math.round(x / STEP)},${Math.round(y / 0.2)}`; let n = this.nodes.get(k); if (!n) this.nodes.set(k, (n = { x, y, out: null, far: null })); return n; }
  /** Places that a few steps lead to. */
  steps(n, b) { if (n.out) return n.out; const W = this.g._world, L = this.g.land; n.out = []; for (const d of [-1, 1]) { const to = W.move({ x: n.x, y: n.y, z: b.z }, { x: d * STEP, z: 0 }, { r: b.r, tall: b.tall, step: b.step, but: b.but }); if ((to.x - n.x) * d < STEP * 0.7 || (L?.edge === "wall" && (to.x < L.x0 + b.r || to.x > L.x0 + L.size[0] - b.r))) continue; const f = this.floor(to.x, n.y, b); if (f > n.y - 0.42) n.out.push({ to: this.node(to.x, f), cost: STEP, d }); else { const e = this.fly(n.x, n.y, d * b.walk, d, { jump: false }, b); if (e) n.out.push({ to: this.node(e.x, e.y), cost: Math.abs(e.x - n.x) + 0.5, d, leap: { d, v: d * b.walk, jump: false, hold: 9, run: false } }); } } return n.out; }
  /** Places that a jump leads to. */
  jumps(n, b) { if (n.far) return n.far; n.far = []; if (!(b.jump > 0)) return n.far; const seen = new Set(); for (const d of [-1, 1]) for (const run of b.run > b.walk * 1.05 ? [false, true] : [false]) for (const v of [0, d * (run ? b.run : b.walk)]) { if (v && this.floor(n.x - d * 0.7, n.y, b) < n.y - 0.42) continue; for (const hold of HOLD) { const e = this.fly(n.x, n.y, v, d, { run, hold }, b); if (!e || (Math.abs(e.y - n.y) < 0.1 && Math.abs(e.x - n.x) < 0.6)) continue; const to = this.node(e.x, e.y); if (seen.has(to)) continue; seen.add(to); n.far.push({ to, cost: Math.abs(e.x - n.x) + Math.abs(e.y - n.y) + (run ? 1.6 : 1.2) + (v ? 0 : 0.2), d, leap: { d, v, run, hold, jump: true } }); } } return n.far; }
  fresh() { const W = this.g._world, k = `${W.moving.reduce((a, h) => (h.on && h.e !== this.g.player ? a + Math.round(h.x0 * 9) * 31 + Math.round((h.shapes[0]?.y1 ?? 0) * 9) : a), 0)}|${W.changes}|${this.g.blocks.length}|${Math.round(this.g.player.pos.z * 10)}`; if (this.at !== k) { this.nodes.clear(); this.at = k; } }
  /** Steps and jumps to a place, or null. near: how near is there. */
  path(from, to, o) { return this.calm(() => this._path(from, to, o)); }
  _path(from, to, { near = 0.4, high = 1.6, most = 4000 } = {}) {
    this.fresh(); const b = this.body(), a = this.stand(from, b); if (!a) return null; const best = new Map([[a, 0]]), back = new Map(), far = (n) => Math.max(0, Math.abs(n.x - to.x) - near) + Math.max(0, Math.abs(n.y - to.y) - high) * 0.5, open = [[far(a), 0, a, 0]]; let count = 0;
    while (open.length && count++ < most) { const [, c, n, late] = pop(open); if (c > best.get(n) + (late ? 1.2 : 0) + 1e-9) continue; if (Math.abs(n.x - to.x) <= near && to.y - n.y < high && to.y - n.y > -0.9) { const l = []; for (let q = n; q !== a; q = back.get(q)[0]) l.push({ ...back.get(q)[1], from: back.get(q)[0] }); return l.reverse(); } if (!late) push(open, [c + 1.2 + far(n), c + 1.2, n, 1]); const base = late ? c - 1.2 : c; for (const s of late ? this.jumps(n, b) : this.steps(n, b)) { const e = base + s.cost; if (e < (best.get(s.to) ?? Infinity) - 1e-9) { best.set(s.to, e); back.set(s.to, [n, s]); push(open, [e + far(s.to), e, s.to, 0]); } } }
    return null;
  }
  /** A jump that passes by something in the air: the way to where it begins, and the jump. */
  pass(from, T, near) { return this.calm(() => { const b = this.body(), all = this._all(from).filter((n) => Math.abs(n.x - T.x) < 7 && T.y - n.y < b.jump + 1.5 && T.y > n.y - 3).sort((p, q) => Math.abs(p.x - T.x) - Math.abs(q.x - T.x)); for (const n of all) { const d = Math.sign(T.x - n.x) || 1; for (const run of b.run > b.walk * 1.05 ? [false, true] : [false]) for (const v of [0, d * (run ? b.run : b.walk)]) { if (v && this.floor(n.x - d * 0.7, n.y, b) < n.y - 0.42) continue; for (const hold of HOLD) { let met = false; const e = this.fly(n.x, n.y, v, d, { run, hold, see: (x, y) => { if (Math.abs(x - T.x) < near && T.y - y < b.tall && T.y - y > -near) met = true; } }, b); if (!e || !met) continue; const way = this._path(from, n, { near: 0.13, high: 0.5 }); if (way) return [...way, { to: this.node(e.x, e.y), from: n, d, leap: { d, v, run, hold, jump: true } }]; } } } return null; }); }
  /** Every place one gets to from here. */
  all(from, most) { return this.calm(() => this._all(from, most)); }
  _all(from, most = 1500) { this.fresh(); const b = this.body(), a = this.stand(from, b); if (!a) return []; const seen = new Set([a]), q = [a]; for (let i = 0; i < q.length && i < most; i++) for (const s of [...this.steps(q[i], b), ...this.jumps(q[i], b)]) if (!seen.has(s.to)) { seen.add(s.to); q.push(s.to); } return q; }
  /** The same, with every ride on what moves to and fro. */
  allRides(from, but = null) { return this.calm(() => { this.fresh(); const b = this.body(), seen = new Set(this._all(from)), g = this.g, left = new Set([...g.movers].filter(([e, m]) => e !== but && !e.gone && e.handle && Math.abs(e.pos.z - b.z) < e.radius + 1 && m.x1 - m.x0 + m.y1 - m.y0 > 0.3)); let more = true; while (more) { more = false; for (const q of left) { const [e, m] = q, w = Math.max(...e.handle.shapes.map((s) => s.hx + s.r)), top = Math.max(...e.handle.shapes.map((s) => s.y1)) - e.pos.y; if (![...seen].some((n) => n.x > m.x0 - w - 3 && n.x < m.x1 + w + 3 && m.y0 + top < n.y + b.jump)) continue; left.delete(q); more = true; for (let k = 0; k <= 8; k++) for (const s of [-0.9, 0, 0.9]) { const n = { x: m.x0 + ((m.x1 - m.x0) * k) / 8 + s * w, y: m.y0 + ((m.y1 - m.y0) * k) / 8 + top, out: null, far: null }; for (const j of this.jumps(n, b)) if (!seen.has(j.to)) for (const o of this._all(j.to)) seen.add(o); seen.add(n); } } } return [...seen]; }); }
  /** A jump from here, now, that comes down on something that moves (or on what `ok` accepts). */
  land(p, ok) { return this.calm(() => this._land(p, ok)); }
  _land(p, ok) { const b = this.body(); for (const d of [1, -1]) for (const run of b.run > b.walk * 1.05 ? [false, true] : [false]) for (const hold of [9, 0.6, 0.4, 0.25, 0.12]) { const e = this.fly(p.x, p.y, 0, d, { run, hold, live: true }, b); if (e && ok(e)) return { d, v: 0, run, hold, jump: true, to: e }; } return null; }
}

/** The same for every other view: ways on foot over the squares of Ways, joined by jumps off their edges in any direction. */
export class Hops {
  constructor(game) { this.g = game; this.known = new Map(); this.at = ""; }
  /** One jump as the game itself would do it: where the feet come down, or null. */
  fly(x, y, z, dx, dz, v, pace, b, { hold = 9, live = null, ahead = null } = {}) {
    const W = this.g._world, L = this.g.land; let vx = dx * v, vz = dz * v, vy = Math.sqrt(2 * G * b.jump) + (G * DT) / 2; const who = { r: b.r, tall: b.tall, step: 0.38, but: b.but };
    for (let t = DT; t < 4; t += DT) { const k = Math.min(1, DT * (t === DT ? 12 : b.air)); const p = t <= hold ? pace : 0; vx += (dx * p - vx) * k; vz += (dz * p - vz) * k; const to = W.move({ x, y, z }, { x: vx * DT, z: vz * DT }, who), m = b.r + 0.02; if (L?.edge === "wall") { to.x = Math.max(L.x0 + m, Math.min(L.x0 + L.size[0] - m, to.x)); to.z = Math.max(L.z0 + m, Math.min(L.z0 + L.size[1] - m, to.z)); } if (Math.hypot(to.x - x, to.z - z) < Math.hypot(vx, vz) * DT * 0.6) { vx = (to.x - x) / DT; vz = (to.z - z) / DT; } x = to.x; z = to.z; vy -= G * DT; const head = y + b.tall; y += vy * DT;
      if (vy > 0) { for (const q of W.near(x, z, b.r * 0.7, b.but)) if (!q.of.through && away(q, x, z) < b.r * 0.7 && q.y0 >= head - 0.02 && q.y0 < y + b.tall) { y = q.y0 - b.tall; vy = 0; } continue; } if (y < b.low) return null; const f = W.ground(x, z, y, { r: b.r * 0.7, step: 0.38, floor: this.g._floor(x, z), but: b.but }); let on = null, top = f; if (live) { const o = ahead(t); for (const q of live.handle.shapes) { const h = q.y1 + o[1]; if (h > top && h <= y - vy * DT + 0.05 && h >= y - 0.02 && away({ ...q, x: q.x + o[0], z: q.z + o[2] }, x, z) < b.r * 0.3) { top = h; on = live; } } } if (y <= top) return { x, y: top, z, t, on }; } return null;
  }
  renew(w, b) { const now = `${w.version}|${this.g._world.changes}|${b.jump}|${b.walk}|${b.run}`; if (now !== this.at) { this.known.clear(); this.at = now; } }
  /** Jumps off the edge a square lies at. */
  from(n, w, b) {
    let l = this.known.get(n); if (l) return l; this.known.set(n, (l = [])); const seen = new Set(); for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8, dx = Math.sin(a), dz = Math.cos(a), q = w.node(n.i + Math.round(dx), n.j + Math.round(dz), n.y); if (q && Math.abs(q.y - n.y) < 0.4) continue; const back = [0.45, 0.9].every((s) => { const h = w.stand(n.x - dx * s, n.z - dz * s, n.y); return h !== null && Math.abs(h - n.y) < 0.35; });
      for (const run of b.run > b.walk * 1.05 ? [false, true] : [false]) { const pace = run ? b.run : b.walk; if (!back && run) continue; const e = this.fly(n.x, n.y, n.z, dx, dz, back ? pace : 0, pace, b); if (!e || Math.hypot(e.x - n.x, e.z - n.z) < 0.5) continue; const to = w.near(e.x, e.y, e.z, 0.7); if (!to || Math.abs(to.y - e.y) > 0.4 || seen.has(to)) continue; seen.add(to); l.push({ to, x: n.x, z: n.z, dx, dz, run, back, cost: Math.hypot(e.x - n.x, e.z - n.z) / w.cell + 6 + (run ? 1 : 0) + (back ? 0 : 1) }); } } return l;
  }
  /** The jumps on the way to a place, or null when there is none even so. most: how many squares are looked at. */
  path(from, to, { near = 0.5, most = 6000, avoid = null } = {}) {
    const g = this.g, e = g.player, d = g.playerNow ?? g.playerDef, w = g.ways(e), b = { r: e.slim, tall: e.tall, but: e.handle, walk: d.walk, run: d.run, jump: d.jump, air: d.air ?? 3, low: d.lowest ?? Math.min(from.y, to.y) - 12 }; if (!(b.jump > 0)) return null; this.renew(w, b);
    const a = w.near(from.x, from.y, from.z); if (!a) return null; const best = new Map([[a, 0]]), back = new Map(), bad = avoid ? (n) => 15 * Math.max(0, Number(avoid(n.x, n.z, n.y)) || 0) : () => 0, far = (n) => Math.max(0, Math.hypot(n.x - to.x, n.z - to.z) - near) / w.cell, open = [[far(a), 0, a]]; let count = 0;
    while (open.length && count++ < most) { const [, c, n] = pop(open); if (c > best.get(n)) continue; if (Math.hypot(n.x - to.x, n.z - to.z) <= Math.max(near, w.cell * 0.75) && Math.abs(n.y - to.y) < 1.4) { const l = []; for (let q = n; q !== a; q = back.get(q)[0]) { const h = back.get(q)[1]; if (h) l.push(h); } return l.reverse(); }
      const go = (q, k, hop) => { const s = c + k + bad(q); if (s < (best.get(q) ?? Infinity) - 1e-9) { best.set(q, s); back.set(q, [n, hop]); push(open, [s + far(q), s, q]); } }, l = w.next(n); for (let i = 0; i < l.length; i += 2) go(l[i], l[i + 1], null); if (l.length < 16) for (const h of this.from(n, w, b)) go(h.to, h.cost, h); } return null;
  }
}
