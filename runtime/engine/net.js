// One machine's side of a game over the net: sends what is pressed here, plays the ticks that come back, the same ones
// everybody plays, and shows the own player already where he will be when his keys have made the round.

import { TICK } from "./engine.js";
import { hands } from "./seats.js";
import { memory } from "./ui.js";

const CATCH = 14;
export class Net {
  /** make(seed, keep) → a new Game, begun. open() → a socket like WebSocket. store: what this machine has kept. */
  constructor({ open, make, name = "", store = null, on = () => {} }) { Object.assign(this, { open, make, name, store, on }); this.input = hands(); this.last = { m: "0,0", h: "", r: "" }; this.queue = []; this.pending = []; this.out = []; this.tick = 0; this.state = "waiting"; this.err = { x: 0, y: 0, z: 0 }; this.stats = { behind: 0, repairs: 0, ping: 0 }; this.connect(); }
  connect() { const w = (this.sock = this.open()); w.onopen = () => { const keep = {}; if (this.store) for (const k of this.store.list()) if (k !== "settings") keep[k] = this.store.get(k); this.send({ t: "hello", name: this.name, keep }); }; w.onmessage = (e) => this.hear(JSON.parse(e.data)); w.onclose = w.onerror = () => { if (this.state === "gone" || this.state === "full") return; this.state = "gone"; this.on("gone"); }; }
  send(o) { if (this.sock.readyState === 1) this.sock.send(JSON.stringify(o)); }
  close() { this.state = "gone"; this.sock.close(); }
  hear(m) {
    if (Array.isArray(m)) { this.queue.push(m); return; }
    if (m.t === "hello") { this.id = m.id; this.first = m.first; const keep = m.first && this.store ? this.store : memory(); if (!m.first && m.keep) for (const [k, v] of Object.entries(m.keep)) keep.set(k, v); if (this.store) { const own = this.store, set = keep.set, get = keep.get; if (keep !== own) { keep.set = (k, v) => (k === "settings" ? own.set(k, v) : set(k, v)); keep.get = (k) => (k === "settings" ? own.get(k) : get(k)); } } this.game = this.make(m.seed, keep); this.game.online = true; this.total = m.tick; this.state = "catching up"; if (m.tick > 36000) { this.send({ t: "want" }); this.skip = true; } }
    else if (m.t === "log") { if (!this.skip) for (const f of m.l) this.queue.push(f); } else if (m.t === "now") this.all = true; else if (m.t === "full") { this.state = "full"; this.on("full", m.most); }
    else if (m.t === "give") this.give = true;
    else if (m.t === "state") { const g = this.game, now = this.tick + this.queue.length * 2; this.skip = false; this.back(); g.load(m.s, { exact: true }); g.ticks = m.f; this.tick = m.f; this.queue = m.l.slice(); void now; this.sat(); this.stats.repairs++; }
  }
  sat() { const g = this.game, S = g.seats.find((s) => s.id === this.id); if (S) { g._sit(S); if (this.state === "catching up" && this.queue.length < 6) { this.state = "playing"; this.on("playing"); } } return !!S; }
  /** What one did here goes out with the next tick. */
  act(a) { this.input.acts.push(a); }
  /** What was pressed since the last tick, only what is new. */
  taken() {
    const I = this.input, L = this.last, q = {}, m = I.move.join(), h = [...I.held].sort().join(" "); if (m !== L.m) { q.m = [...I.move]; L.m = m; } if (h !== L.h) { q.h = h; L.h = h; } if (I.look[0] || I.look[1]) q.l = [+I.look[0].toFixed(3), +I.look[1].toFixed(3)]; if (I.pressed.size) q.p = [...I.pressed]; if (I.ray) { const r = [I.ray.from.x, I.ray.from.y, I.ray.from.z, I.ray.dir.x, I.ray.dir.y, I.ray.dir.z, I.down ? 1 : 0].map((v) => +v.toFixed(4)), t = r.join(); if (t !== L.r) { q.r = r; L.r = t; } } if (I.acts.length) q.a = I.acts.splice(0); I.pressed.clear(); I.look[0] = I.look[1] = 0; return q;
  }
  /** The world as it is, without what is only foreseen. */
  back() { const g = this.game, w = this.was; if (!w) return; this.was = null; if (g.player === w.e) { Object.assign(w.e.pos, w.pos); w.e.turn = w.turn; } if (g.look === w.look) { w.look.yaw = w.yaw; w.look.pitch = w.pitch; } }
  /** One tick of this machine. before(): the picture remembers where everything was. */
  beat(before = () => {}) {
    const g = this.game; if (!g) return; if (this.state === "playing") { const q = this.taken(); this.pending.push(q); this.out.push(q); if (this.out.length >= 2) { this.send({ t: "i", l: this.out }); this.out = []; } before(); }
    const far = this.shown; this.back(); if (this.state === "playing") this.play(this.queue.length * 2 - (this.half ? 1 : 0) > CATCH ? 4 : this.queue.length > 3 ? 2 : 1); else { const t = performance.now(); while (this.queue.length && performance.now() - t < 12) this.play(20); if (this.all) this.sat(); } this.stats.behind = this.queue.length * 2;
    if (this.state !== "playing") return; this.sat(); const p = g.player; if (!p || p.gone || g._scene || g.ended) { this.shown = null; return; } const P = g.foresee(this.pending, TICK); if (!P) return; const E = this.err; if (far && far.e === p && far.n) { const F = this.pending.length > 1 ? g.foresee(this.pending.slice(0, -1), TICK) : p.pos, x = far.x - F.x, y = far.y - F.y, z = far.z - F.z, l = Math.hypot(x, y, z); if (l < 1.5 && l > 0.0005) { E.x = x; E.y = y; E.z = z; } else E.x = E.y = E.z = 0; } for (const k of ["x", "y", "z"]) E[k] *= 0.8;
    this.was = { e: p, pos: { ...p.pos }, turn: p.turn, look: g.look, yaw: g.look.yaw, pitch: g.look.pitch }; p.pos.x = P.x + E.x; p.pos.y = P.y + E.y; p.pos.z = P.z + E.z; p.turn = P.turn; g.look.yaw = P.yaw; g.look.pitch = P.pitch; this.shown = { e: p, x: p.pos.x, y: p.pos.y, z: p.pos.z, n: true };
  }
  play(n) {
    const g = this.game; while (n-- > 0) { if (!this.half) { const f = this.queue.shift(); if (!f) return; this.half = f[0]; this.at = 0; for (const [what, id, name] of f[1] ?? []) { if (what === "in") { if (!g.seats.some((S) => S.id === id)) g.seat(id, name); else { const S = g.seats.find((q) => q.id === id); S.name = name; const e = S === g._seat ? g.player : S.player; if (e && name) e.label = name; } } else if (g.seats.length > 1) g.unseat(id); } }
      for (const [id, k = 1, q] of this.half[this.at]) { if (id === this.id) this.pending.splice(0, k); if (q) g.feed(id, q); } g.pushed = true; g.step(); this.tick++; if (++this.at >= this.half.length) { this.half = null; if (this.give) { this.give = false; this.send({ t: "state", f: this.tick, s: { ...g.save(), seats: g._seatsSaved() } }); } } if (this.tick % 60 === 0 && this.state === "playing") this.send({ t: "sum", f: this.tick, v: g.sum() }); }
  }
}
