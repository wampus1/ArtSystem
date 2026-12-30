// Finding the way for anyone who walks, over hills, stairs and floors that lie above each other. Nothing has to be baked or
// marked: a place is looked at the first time somebody asks for it, and only what lies around a change is forgotten again.
// Doors that can be opened count as open, locked ones as walls. People and things on the move are not on the map.
//
// A long search can be cut into pieces, so that no tick has to wait for it: const s = ways.search(a, b); while (!s.run(300)) ...

import { pop, push } from "./gen.js";

const key = (i, j) => (i + 32768) * 65536 + j + 32768, SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]], CORNERS = [[1, 1, 0, 2], [-1, 1, 1, 2], [1, -1, 0, 3], [-1, -1, 1, 3]];
export class Ways {
  /** world: Solids. floor(x, z) → height of the ground, -Infinity where there is none. who: { r, tall, step, drop: how far one jumps down } */
  constructor(world, floor, who, { cell = 0.5, steep = 1.2, shut = () => false } = {}) { Object.assign(this, { world, floor, who, cell, steep, shut }); this.known = new Map(); this.looked = 0; this.stamp = 0; }
  /** Where a foot would stand at x, z if it came from height y; null: no room, or too high, or too deep. */
  stand(x, z, y) {
    const { r, tall, step, drop = 1.2 } = this.who, f = this.floor(x, z, y), rise = Math.max(step, this.cell * this.steep), g = this.world.ground(x, z, y, { r: r * 0.7, step, floor: f <= y + rise ? f : -Infinity, still: true });
    if (!Number.isFinite(g) || g < y - drop || g > y + rise) return null; if (f > g + step) return null; return this.world.free(x, g + 0.02, z, { r, tall, step, still: true }) && !this.shut(x, g, z, r) ? g : null;
  }
  /** What one finds in a square coming from height y. Asked once per square and about 0.4 m of height. */
  node(i, j, y) {
    const k = key(i, j), h = Math.round(y / 0.4); let c = this.known.get(k); if (!c) this.known.set(k, (c = { from: [], node: [] })); for (let q = 0; q < c.from.length; q++) if (c.from[q] === h) return c.node[q];
    this.looked++; let x = (i + 0.5) * this.cell, z = (j + 0.5) * this.cell, g = this.stand(x, z, y), n = null, off = false; if (g === null && this.edge(x, z, y)) { const s = this.cell * 0.32; for (const [a, b] of SIDES) { this.looked++; g = this.stand(x + a * s, z + b * s, y); if (g !== null) { x += a * s; z += b * s; off = true; break; } } /* a doorway need not lie in the grid */ } if (g !== null) { for (const o of c.node) if (o && Math.abs(o.y - g) < 0.2) { n = o; break; } n ??= { i, j, x, y: g, z, off, links: null, mark: 0, cost: 0, back: null, done: false }; } c.from.push(h); c.node.push(n); return n;
  }
  /** Is there room at least for a thinner one? */
  edge(x, z, y) { const f = this.floor(x, z, y), { r, tall, step } = this.who, g = this.world.ground(x, z, y, { r: r * 0.5, step, floor: f, still: true }); return Number.isFinite(g) && Math.abs(g - y) < 1 && this.world.free(x, g + 0.02, z, { r: r * 0.35, tall, step, still: true }); }
  /** Something changed between these places: look there again. */
  forget(x0, z0, x1, z1) { const C = this.cell, m = this.who.r + C, i0 = Math.floor((x0 - m) / C), i1 = Math.floor((x1 + m) / C), j0 = Math.floor((z0 - m) / C), j1 = Math.floor((z1 + m) / C); if ((i1 - i0) * (j1 - j0) > 40000) { this.known.clear(); return; } for (let i = i0 - 1; i <= i1 + 1; i++) for (let j = j0 - 1; j <= j1 + 1; j++) { const k = key(i, j); if (i >= i0 && i <= i1 && j >= j0 && j <= j1) this.known.delete(k); else for (const n of this.known.get(k)?.node ?? []) if (n) n.links = null; } }
  /** All squares one step away: node, length, node, length, ... */
  next(n) { if (n.links) return n.links; const l = SIDES.map(([a, b]) => { const q = this.node(n.i + a, n.j + b, n.y); return q && (n.off || q.off) && this.stand((n.x + q.x) / 2, (n.z + q.z) / 2, n.y) === null ? null : q; }), out = []; for (const q of l) if (q) out.push(q, 1 + Math.abs(q.y - n.y)); for (const [a, b, p, q] of CORNERS) if (l[p] && l[q]) { const d = this.node(n.i + a, n.j + b, n.y); if (d) out.push(d, 1.414 + Math.abs(d.y - n.y)); } return (n.links = out); }
  /** The nearest place one can stand. */
  near(x, y, z, far = 1.6) { const i = Math.floor(x / this.cell), j = Math.floor(z / this.cell), R = Math.ceil(far / this.cell); let best = null, d = Infinity; for (let r = 0; r <= R && !best; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.max(Math.abs(a), Math.abs(b)) === r) { const n = this.node(i + a, j + b, y); if (n) { const e = Math.hypot(n.x - x, n.z - z) + Math.abs(n.y - y); if (e < d) { d = e; best = n; } } } return best; }
  /** A search that has not begun yet. within: how near is near enough. */
  search(from, to, o) { return new Search(this, from, to, o); }
  /** Points from one place to another, or null. */
  path(from, to, o) { const s = this.search(from, to, o); s.run(Infinity); return s.path; }
  clear(a, b) { const l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(l / (this.cell * 0.6)); let y = a.y; for (let k = 1; k <= n; k++) { const h = this.stand(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, y); if (h === null || Math.abs(h - y) > this.who.step + 0.1) return false; y = h; } return Math.abs(y - b.y) < 0.4; }
  /** Every place one can get to from here. */
  all(from, most = 150000) { const a = this.near(from.x, from.y, from.z); if (!a) return []; const mark = ++this.stamp, q = [a]; a.mark = mark; for (let k = 0; k < q.length && k < most; k++) { const l = this.next(q[k]); for (let i = 0; i < l.length; i += 2) if (l[i].mark !== mark) { l[i].mark = mark; q.push(l[i]); } } return q; }
}
/** One search from square to square (A*), then the corners taken out of it. */
class Search {
  constructor(ways, from, to, { within = 0, most = 60000, avoid = null } = {}) { Object.assign(this, { ways, from, to, within, most }); if (avoid) { const known = new Map(); this.bad = (x, z, y) => { const k = key(Math.floor(x * 4), Math.floor(z * 4)); let v = known.get(k); if (v === undefined) { v = avoid(x, z, y); v = v === true ? 1 : Number(v) || 0; known.set(k, v); } return v; }; } this.path = null; this.over = false; this.count = 0; this.stage = 0; this.best = new Map(); this.back = new Map(); }
  far(n) { return Math.max(0, Math.hypot(n.x - this.end.x, n.z - this.end.z) - (this.within ? this.reach : 0)) / this.ways.cell; }
  /** Would the short cut lead over what is to be avoided? */
  cuts(a, b) { const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25); for (let k = 1; k < n; k++) if (this.bad(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n, a.y) > 0) return true; return false; }
  /** Works on for n steps. True once it is over: path has the points then, or is null. */
  run(n) {
    if (this.over) return true; const w = this.ways, { from, to, within } = this; if (this.stage === 0) { const a = w.near(from.x, from.y, from.z); this.goal = within ? null : w.near(to.x, to.y, to.z); if (!a || (!within && !this.goal)) return (this.over = true); this.reach = Math.max(within, w.cell * 0.8); this.end = this.goal ?? to; this.best.set(a, 0); this.open = [[this.far(a), 0, a]]; this.stage = 1; n -= 4; }
    if (this.stage === 1) { const { best, back, open, goal } = this; let last = null; while (open.length && this.count < this.most) { if (n-- <= 0) return false; this.count++; const [, c, q] = pop(open), seen = w.looked; if (c > best.get(q)) continue; if (goal ? q === goal : Math.hypot(q.x - to.x, q.z - to.z) <= this.reach && Math.abs(q.y - to.y) < 1.6) { last = q; break; } const l = w.next(q); n -= 2 * (w.looked - seen); for (let i = 0; i < l.length; i += 2) { const o = l[i], e = c + l[i + 1] * (this.bad ? 1 + 15 * Math.max(0, this.bad(o.x, o.z, o.y)) : 1), b = best.get(o); if (b === undefined || e < b) { best.set(o, e); back.set(o, q); push(open, [e + this.far(o), e, o]); } } } if (!last) return (this.over = true); const l = []; for (let q = last; q; q = back.get(q)) l.push(q); this.line = l.reverse(); this.last = last; this.at = 0; this.out = []; this.stage = 2; this.open = null; }
    const l = this.line, out = this.out; while (this.at < l.length - 1) { if (n <= 0) return false; let lo = this.at + 1, hi = Math.min(l.length - 1, this.at + 48); while (lo < hi) { const mid = (lo + hi + 1) >> 1; n -= 6; if (w.clear(l[this.at], l[mid]) && !(this.bad && this.cuts(l[this.at], l[mid]))) lo = mid; else hi = mid - 1; } this.at = lo; out.push({ x: l[lo].x, y: l[lo].y, z: l[lo].z }); }
    if (!out.length) out.push({ x: l[0].x, y: l[0].y, z: l[0].z }); if (!within && Math.hypot(this.last.x - to.x, this.last.z - to.z) < 0.8 && w.stand(to.x, to.z, this.last.y) !== null) out[out.length - 1] = { x: to.x, y: this.last.y, z: to.z }; this.path = out; return (this.over = true);
  }
}
