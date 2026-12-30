// Worlds too large to stand all at once: the plane is cut in squares, and a square is built when somebody comes near and
// taken down when nobody is. What happened there is kept, as what differs from how it is built, so it need not stand to
// be remembered. A square is built from its own number and the seed: the same however and whenever one gets there.

import { GameError } from "./engine.js";

export class Regions {
  constructor(game, { size = 40, far = 90, build, each = 1 }) { if (typeof build !== "function") throw new GameError("regions needs build: ({ x, z, i, j, size, random, inside }) => { ... }", "it places what stands in one square; x and z are the middle of it"); if (!(size > 0) || !(far > 0)) throw new GameError("regions: size and far are metres, above 0"); Object.assign(this, { g: game, size, far, build, each }); this.up = new Map(); this.was = new Map(); this.queue = []; this.now = null; this.at = null; }
  key(i, j) { return `${i},${j}`; }
  dist(i, j, p) { const S = this.size, x = Math.max(0, Math.abs(p.x - (i + 0.5) * S) - S / 2), z = Math.max(0, Math.abs(p.z - (j + 0.5) * S) - S / 2); return Math.hypot(x, z); }
  /** Around whom the world stands. */
  eyes() { const g = this.g, l = (g.players?.length ? g.players.map((q) => q.e) : [g.player]).filter((e) => e && !e.gone).map((e) => e.pos); if (!l.length) l.push(g.cam ? g._point(g.cam.at) : { x: 0, z: 0 }); return l; }
  step(all) {
    const g = this.g, E = this.eyes(), S = this.size; if (!all && g.ticks % 10 && !this.queue.length) return; if (all || g.ticks % 10 === 0) { const seen = new Set(this.queue.map((q) => q.k)); for (const p of E) { const n = Math.ceil(this.far / S), ci = Math.floor(p.x / S), cj = Math.floor(p.z / S); for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) { const k = this.key(i, j); if (this.up.has(k) || seen.has(k) || this.dist(i, j, p) > this.far) continue; if (g.land && g.land.edge === "wall" && !g.land.inside((i + 0.5) * S, (j + 0.5) * S, -S / 2)) continue; seen.add(k); this.queue.push({ k, i, j }); } } for (const q of this.queue) q.d = Math.min(...E.map((p) => this.dist(q.i, q.j, p))); this.queue = this.queue.filter((q) => q.d <= this.far + S * 0.5).sort((a, b) => a.d - b.d || a.i - b.i || a.j - b.j); for (const [k, R] of [...this.up]) if (Math.min(...E.map((p) => this.dist(R.i, R.j, p))) > this.far + S * 0.6) { this.drop(k, R); if (!all) break; } }
    for (let n = 0; this.queue.length && (all || n < this.each || this.queue[0].d < S * 0.4); n++) this.raise(this.queue.shift());
  }
  raise({ k, i, j }) {
    const g = this.g, S = this.size, R = { k, i, j, list: [], n: 0 }; this.up.set(k, R); this.now = R; const m = g._numbers, was = this.was.get(k); g._numbers = new Map(); const pre = `${i}_${j}_`, had = g._prefix; g._prefix = pre; const x = (i + 0.5) * S, z = (j + 0.5) * S; try { g._call(`regions build(${k})`, null, () => this.build({ x, z, i, j, size: S, random: g.random.stream(`region ${k}`), inside: (px, pz) => px >= i * S && pz >= j * S && px < (i + 1) * S && pz < (j + 1) * S })); } finally { this.now = null; g._numbers = m; g._prefix = had; } R.first = new Map(R.list.map((e) => [e.name, this.mark(e)])); if (was) { this.was.delete(k); const there = new Set(was.all); for (const e of R.list) if (!there.has(e.name)) g._remove(e); if (was.blocks) { g._drop(k); this.now = R; for (const b of was.blocks) g._block(b.box, b.paint, b.hide, b.through, b.more); this.now = null; } this.now = R; g._bring(was.things); this.now = null; } g.emit("region", { i, j, x, z });
  }
  /** What tells whether a thing is as it was built. */
  mark(e) { const p = e.pos; return `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)},${Math.round(e.turn)},${e.scale},${e.state},${e._life},${e.shown},${e._door ? `${e._door.want}${e._locked}` : ""},${JSON.stringify(e.data)},${e.cuts?.length ?? 0}`; }
  /** Things that walked in belong to the square they are in; the player and what is held to none. */
  drop(k, R, keep = true) {
    if (keep) { const w = this.differs(k, R, true); if (w) this.was.set(k, w); } for (const e of R.list) if (!e.gone && e._region) this.g._remove(e, true); this.g._drop(k); this.up.delete(k);
  }
  /** Takes everything down and forgets it. */
  clear() { for (const [k, R] of [...this.up]) this.drop(k, R, false); this.was.clear(); this.queue = []; }
  differs(k, R, going) {
    const g = this.g, S = this.size, mine = new Set(R.list.filter((e) => !e.gone)), stay = []; for (const e of mine) { const p = e.pos, i = Math.floor(p.x / S), j = Math.floor(p.z / S); if (e._held || e._stuck?.to && !mine.has(e._stuck.to)) { if (going) e._region = false; stay.push(e); continue; } if (i !== R.i || j !== R.j) { const o = this.up.get(this.key(i, j)); if (going && o && o !== R) { o.list.push(e); stay.push(e); } } } for (const e of stay) { mine.delete(e); if (going) R.list = R.list.filter((q) => q !== e); } const all = [...mine], B = g.blocks.filter((b) => b.region === k), cut = B.length !== R.n, same = !cut && all.length === R.first.size && all.every((e) => R.first.get(e.name) === this.mark(e)); if (same) return null;
    return { all: all.map((e) => e.name), things: all.filter((e) => R.first.get(e.name) !== this.mark(e)).map((e) => JSON.parse(JSON.stringify(g._record(e)))), ...(cut ? { blocks: B.map(({ box, paint, hide, through, handle, region, ...more }) => { void handle; void region; return { box, paint, hide, through, more }; }) } : {}) };
  }
  save() { const was = new Map(this.was); for (const [k, R] of this.up) { const w = this.differs(k, R, false); if (w) was.set(k, w); } return { was: [...was] }; }
  load(s) { this.was = new Map(s.was); }
}
