// What hangs in the air and what stays on surfaces: emitters, trails, marks, weather, and what lies over the whole picture.
// The core only says what there is; where each speck is follows from the time, so it costs nothing here, looks the same in
// every picture of the same moment, and goes back when time does.

import { away } from "../artsystem-solid.js";
import { GameError } from "./engine.js";
import { back, carry } from "./spin.js";

const MOST = 400;
export class Air {
  constructor(game) { this.g = game; this.emitters = new Set(); this.trails = new Set(); this.marks = []; this.sky = null; this.veil = null; this.flash = null; this.no = 0; this.tints = null; }
  get busy() { return this.emitters.size + this.trails.size > 0 || !!this.veil; }
  /** Where an end of something is right now: a thing, its joint, or a place. */
  where(s) { const e = s.thing; if (!e) return s.at; if (s.joint) return e.joint(s.joint); const m = this.g._middle(e), o = s.off; if (!o) return m; const v = carry(e._q, o); return { x: e.pos.x + v[0], y: e.pos.y + v[1], z: e.pos.z + v[2] }; }
  emitter(at, o) {
    const g = this.g, thing = at?.def ? at : typeof at === "string" ? g.one(at) : null, num = (k, d) => { const v = o[k] ?? d; if (!Number.isFinite(v)) throw new GameError(`emitter: ${k} is ${v}, not a number`); return v; }, size = [o.size ?? 0.1].flat(), wide = [o.wide ?? 0].flat(); if (o.joint && thing) thing._has([o.joint]); const s = { paints: [o.paint ?? null].flat(), secs: Math.max(0.05, num("secs", 1)), speed: num("speed", 0.6), up: num("up", 0.6), fall: num("fall", 0), size: [size[0], size[1] ?? size[0]], wide: wide.length === 3 ? wide : [wide[0], wide[0], wide[0]], drift: o.drift ?? [0, 0, 0], thing, joint: o.joint, off: o.off, at: thing ? null : g._point(at), id: ++this.no, born: 0, n0: 0, t0: g.time, _rate: 0, on: true, track: null, far: o.far ?? 40 }; for (const p of s.paints) if (p) g.paintOf(p);
    const self = this, api = { get rate() { return s._rate; }, set rate(v) { if (!(v >= 0)) throw new GameError(`emitter: rate is ${v}`, "how many a second, 0 for none"); if (v === s._rate) return; s.runs.push({ t: g.time, rate: v }); s._rate = v; }, get at() { return self.where(s); }, set at(p) { s.thing = null; s.joint = null; const q = p?.def ? null : g._point(p); if (!q) s.thing = p; else { s.at = { x: q.x, y: q.y, z: q.z }; s.track ??= [[g.time - s.secs, ...Object.values(this_(s, self))]]; } }, remove() { if (!s.on) return; api.rate = 0; s.end = g.time + s.secs; s.on = false; }, s }; s.runs = [{ t: g.time, rate: 0 }]; s.api = api; api.rate = num("rate", 10); this.emitters.add(s); if (thing) this.track(s); return api;
  }
  track(s) { const p = this.where(s), T = (s.track ??= []), l = T.at(-1), t = this.g.time; if (l && l[1] === p.x && l[2] === p.y && l[3] === p.z) { l[4] = t; return; } T.push([t, p.x, p.y, p.z, t]); let k = 0; while (k + 1 < T.length && T[k + 1][0] < t - s.secs) k++; if (k > 8) T.splice(0, k); }
  trail(at, o) { const g = this.g, thing = at?.def ? at : g.one(at); if (o.joint) thing._has([o.joint]); if (o.paint) g.paintOf(o.paint); const s = { thing, joint: o.joint, off: o.off, paint: o.paint ?? null, width: o.width ?? 0.08, secs: o.secs ?? 0.5, on: true, track: [] }; this.trails.add(s); this.track(s); s.api = { remove: () => { s.on = false; s.end = g.time + s.secs; }, set on(v) { s.on = !!v; if (v) s.end = undefined; else s.end = undefined; }, get on() { return s.on; } }; return s.api; }
  step() { const t = this.g.time; for (const S of [this.emitters, this.trails]) for (const s of S) { if (s.thing?.gone) { s.at = { x: s.thing.pos.x, y: s.thing.pos.y, z: s.thing.pos.z }; s.thing = null; if (s.api.remove) s.api.remove(); } if (s.end !== undefined && t > s.end) { S.delete(s); continue; } if (s.thing && s.on) this.track(s); if (s.runs?.length > 2 && s.runs[1].t < t - s.secs) s.runs.shift(); } const V = this.veil; if (V && t > V.t + V.secs) { if (V.to <= 0) this.veil = null; if (V.then) { const f = V.then; V.then = null; this.g._call("fade then", null, f); } } }
  /** What stays on a surface: blood, soot, steps, a target. It finds the surface by itself and goes with what moves. */
  mark(at, o) {
    const g = this.g, p = g._point(at), size = [o.size ?? 0.4].flat(), F = this.facing(p, o.on ?? null); if (!F) return null; if (o.paint) g.paintOf(o.paint); const m = { n: F.n, paint: o.paint ?? null, w: size[0], l: size[1] ?? size[0], turn: o.turn ?? 0, round: !!o.round, t: g.time, secs: o.secs ?? Infinity, e: null, p: [F.x, F.y, F.z], id: ++this.no }; if (F.e) { const e = F.e, q = back(e._q); m.e = e; m.scale = e.scale; m.p = carry(q, [F.x - e.pos.x, F.y - e.pos.y - e._mid, F.z - e.pos.z]).map((v) => v / e.scale); m.n = carry(q, F.n); } this.marks.push(m); if (this.marks.length > MOST) this.marks.splice(0, this.marks.length - MOST); this.marked = (this.marked ?? 0) + 1; m.remove = () => { const i = this.marks.indexOf(m); if (i >= 0) this.marks.splice(i, 1); this.marked++; }; return { remove: m.remove };
  }
  /** The nearest surface and which way it looks. */
  facing(p, on) {
    const g = this.g, way = [0, 0]; let best = 0.6, out = null; const h = g._ground(p.x, p.z, true, p.y), d = Math.abs(p.y - h); if ((!on || on === "ground") && d < best) { best = d; const L = g.land; let n = [0, 1, 0]; if (L?.inside(p.x, p.z)) { const [a, b] = L.slope(p.x, p.z, p.y), l = Math.hypot(a, 1, b); n = [-a / l, 1 / l, -b / l]; } out = { x: p.x, y: h, z: p.z, n, e: null }; }
    for (const q of g._world.near(p.x, p.z, 0.7)) { const e = q.of.e ?? null; if (on && on !== "ground" && e !== on) continue; if (e?.def.walk && !on) continue; if (q.y0 > p.y + 0.7 || q.y1 < p.y - 0.7) continue; const a = away(q, p.x, p.z, way), top = p.y - q.y1, low = q.y0 - p.y; let k, r; if (a > Math.max(top, low) || (a > -0.02 && top < 0 && low < 0)) { k = Math.abs(a) + Math.max(0, top, low); r = { x: p.x - way[0] * a, y: Math.max(q.y0, Math.min(q.y1, p.y)), z: p.z - way[1] * a, n: [way[0], 0, way[1]] }; } else if (top > low) { k = Math.abs(top) + Math.max(0, a); r = { x: p.x, y: q.y1, z: p.z, n: [0, 1, 0] }; } else { k = Math.abs(low) + Math.max(0, a); r = { x: p.x, y: q.y0, z: p.z, n: [0, -1, 0] }; } if (k < best - 1e-3 || (k < best + 1e-3 && out && !out.e && r.n[1] === 1)) { best = k; out = { ...r, e: e && (e.def.live || e.moved || e.def.opens || on) ? e : null }; } }
    return out;
  }
  weather(o) { if (!o) { this.sky = null; return; } const g = this.g; if (o.paint) g.paintOf(o.paint); const size = [o.size ?? [0.03, 0.5]].flat(); this.sky = { paint: o.paint ?? null, much: Math.max(0, o.much ?? 0.5), speed: o.speed ?? 9, size: [size[0], size[1] ?? size[0]], drift: o.drift ?? [0, 0], sway: o.sway ?? 0, wide: o.wide ?? 14 }; }
  fade(to, secs, o) { const now = this.over(); this.veil = { color: o.color ?? (this.veil?.color ?? "#000000"), from: now, to, t: this.g.time, secs: Math.max(0, secs), then: o.then ?? null }; }
  /** How much of the picture the veil hides, 0 to 1. */
  over() { const V = this.veil; if (!V) return 0; const k = V.secs ? Math.min(1, (this.g.time - V.t) / V.secs) : 1; return V.from + (V.to - V.from) * k; }
  /** Everything that lies over the picture now: [color, share]. */
  veils() { const l = [], F = this.flash, t = this.g.time; if (this.tints) l.push(this.tints); if (F && t < F.t + F.secs) l.push([F.color, F.much * (1 - (t - F.t) / F.secs)]); const o = this.over(); if (o > 0) l.push([this.veil.color, o]); return l; }
  save() { return { marks: this.marks.map(({ remove, e, ...m }) => ({ ...m, e: e?.name ?? null, secs: Number.isFinite(m.secs) ? m.secs : null })), sky: this.sky, tint: this.tints, veil: this.veil ? { color: this.veil.color, to: this.veil.to } : null }; }
  load(s) { if (!s) return; this.marks = s.marks.filter((m) => !m.e || this.g.byName.has(m.e)).map((m) => ({ ...m, secs: m.secs ?? Infinity, e: m.e ? this.g.byName.get(m.e) : null })); this.marked = (this.marked ?? 0) + 1; this.sky = s.sky; this.tints = s.tint; this.veil = s.veil ? { ...s.veil, from: s.veil.to, t: this.g.time, secs: 0, then: null } : null; }
}
const this_ = (s, a) => { const p = a.where(s); return { x: p.x, y: p.y, z: p.z }; };
