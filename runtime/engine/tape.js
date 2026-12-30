// What has been. A tape writes down, tick by tick, where a thing is, how it is turned, how large it is and what it plays;
// on request also its state, life and data. Another thing can do the same again (forward, backward, faster, over and over),
// or everything on the tape is set back to an earlier moment: one thing, a kind, a list, or all there is. Only what is
// another than the tick before takes room.

import { GameError } from "./engine.js";
import { twist } from "./joins.js";
import { Past } from "./past.js";
import { back as undo, times, upright } from "./spin.js";

const N = 13, ALSO = ["state", "life", "data"]; // x y z turn clip clipAt shown scale tilt, and four for a turn about any axis
export class Tape {
  constructor(thing, { secs = Infinity, keep = [] } = {}, game = thing.game) { this.game = game; this.thing = thing; this.most = Math.max(1, Math.round(secs * 60)); this.keep = keep === true ? ALSO : [keep].flat(); this.on = true; this._empty(); }
  _empty() { this.n = 0; this.from = 0; this.when = []; this.data = []; this.clips = []; this.marks = []; this.more = []; this.ties = []; this.does = []; this.last = new Array(N).fill(NaN); this.was = null; }
  /** How long it is, in seconds. */
  get secs() { return (this.n - this.from) / 60; }
  _add(e = this.thing) {
    if (!this.on || e.gone) return; const L = this.last, p = e.pos, r = e.rot, i = this.n++; let c = -1; if (e.clip) { c = this.clips.indexOf(e.clip); if (c < 0) c = this.clips.push(e.clip) - 1; } const s = e.shown ? 1 : 0, at = c < 0 ? 0 : e.clipAt, w = r ? r[3] : 9;
    if (L[0] !== p.x || L[1] !== p.y || L[2] !== p.z || L[3] !== e.turn || L[4] !== c || L[5] !== at || L[6] !== s || L[7] !== e.scale || L[8] !== (e.tilt || 0) || L[12] !== w || (r && (L[9] !== r[0] || L[10] !== r[1] || L[11] !== r[2]))) { L[0] = p.x; L[1] = p.y; L[2] = p.z; L[3] = e.turn; L[4] = c; L[5] = at; L[6] = s; L[7] = e.scale; L[8] = e.tilt || 0; L[9] = r ? r[0] : 0; L[10] = r ? r[1] : 0; L[11] = r ? r[2] : 0; L[12] = w; this.when.push(i); for (let k = 0; k < N; k++) this.data.push(L[k]); }
    const tie = e._stuck ?? e._held ?? null; if (tie !== (this.ties.at(-1)?.tie ?? null)) this.ties.push({ i, tie, held: !!e._held });
    const D = this.does.at(-1); if (!D ? e._go || e._play || e.cuts : D.go !== e._go || D.play !== e._play || D.cuts !== e.cuts) this.does.push({ i, go: e._go ?? null, play: e._play ?? null, cuts: e.cuts });
    if (this.keep.length || e._door) { const q = {}; if (this.keep.includes("state")) { q.state = e.state ?? null; q.stateTime = 0; } if (this.keep.includes("life")) q.life = e._life ?? null; if (this.keep.includes("data")) q.data = e.data; if (e._door) q.door = [e._door.k, e._door.want]; const t = JSON.stringify(q); if (t !== this.was) { this.was = t; this.more.push({ i, t }); } }
    if (this.n - this.from > this.most + 60) { this.from = this.n - this.most; const cut = (l, at) => { let k = 0; while (k + 1 < l.length && at(l[k + 1]) <= this.from) k++; return k; }, k = cut(this.when, (v) => v); if (k) { this.when.splice(0, k); this.data.splice(0, k * N); } for (const n of ["more", "ties", "does"]) { const j = cut(this[n], (v) => v.i); if (j) this[n].splice(0, j); } this.marks = this.marks.filter((m) => m.i >= this.from); }
  }
  /** Writes down that something happened now; whoever plays the tape hears of it at the same moment. */
  mark(name, data = null) { this.marks.push({ i: Math.max(0, this.n - 1), name, data }); return this; }
  /** The last entry of a list at or before a tick. */
  _before(l, i, at) { let a = 0, b = l.length - 1; if (b < 0 || at(l[0]) > i) return -1; while (a < b) { const m = (a + b + 1) >> 1; if (at(l[m]) <= i) a = m; else b = m - 1; } return a; }
  _tick(i) { const k = Math.max(0, this._before(this.when, i, (v) => v)) * N, d = this.data; return { x: d[k], y: d[k + 1], z: d[k + 2], turn: d[k + 3], clip: this.clips[d[k + 4]] ?? null, clipAt: d[k + 5], shown: !!d[k + 6], scale: d[k + 7], tilt: d[k + 8], rot: d[k + 12] === 9 ? null : [d[k + 9], d[k + 10], d[k + 11], d[k + 12]] }; }
  /** Where and how it was at a second of the tape; with keep also state, life and data. */
  at(secs) { if (this.n === this.from) return null; const i = Math.max(this.from, Math.min(this.n - 1, this.from + Math.round(secs * 60))), q = this._tick(i), k = this._before(this.more, i, (v) => v.i); return k < 0 ? q : { ...q, ...JSON.parse(this.more[k].t) }; }
  stop() { this.on = false; return this; }
  /** Hands out what there is so far and begins anew with an empty one. */
  cut() { const t = new Tape(this.thing, { keep: this.keep }, this.game); Object.assign(t, { n: this.n, from: this.from, when: this.when, data: this.data, clips: this.clips, marks: this.marks, more: this.more, ties: this.ties, does: this.does, on: false }); this._empty(); return t; }
  /** Sets the thing back by so many seconds and forgets them. False when there is no more. */
  back(secs) { const n = this.n - this.from; if (n < 2) return false; const i = Math.max(this.from, this.n - 1 - Math.max(1, Math.round(secs * 60))); this._to(i); return i > this.from; }
  _to(i) {
    const e = this.thing, q = this._tick(i), p = this._tick(Math.max(this.from, i - 1)), v = e.def.loose || e.def.flies ? 60 : 0, k = this._before(this.more, i, (m) => m.i), j = this._before(this.ties, i, (m) => m.i), tie = j < 0 ? null : this.ties[j], now = e._stuck ?? e._held ?? null; if (e.gone) this.game._revive(e);
    if (now !== (tie?.tie ?? null)) { if (e._held) e._held.by.drop(e); else if (e._stuck) e.unstick(); if (tie?.tie) { const b = tie.held ? tie.tie.by : tie.tie.to; if (!b.gone) { if (tie.held) b.hold(e, tie.tie.joint); else { b.stick(e); Object.assign(e._stuck, { q: tie.tie.q, p: tie.tie.p, s: tie.tie.s, joint: tie.tie.joint }); } } } }
    Object.assign(e.pos, { x: q.x, y: q.y, z: q.z }); Object.assign(e, { turn: q.turn, shown: q.shown, scale: q.scale, tilt: q.tilt, rot: q.rot }); if (q.clip) { e.clip = q.clip; e.clipAt = q.clipAt; } if (e.isLimp) { e._limbs.limp.drop(); e._limbs = null; } e.stop(); e.vx = e.vz = 0; Object.assign(e.vel, { x: (q.x - p.x) * v, y: (q.y - p.y) * v, z: (q.z - p.z) * v }); if (e.def.loose) e._whirl = twist(times(q.rot ?? upright(q.turn, q.tilt), undo(p.rot ?? upright(p.turn, p.tilt)))).map((n) => n * 60); e._spun = true;
    // what it was about: the way it went, the clip it played, the holes it had
    const w = this._before(this.does, i, (m) => m.i), D = w < 0 ? null : this.does[w]; if (e.cuts !== D?.cuts) { e.cuts = D?.cuts; this.game._recut(e); } e._go = D?.go ? { ...D.go, path: null, search: null, i: 0, age: 0, slow: 0, tries: 0 } : null; e._play = D?.play ?? null; if (e._go || e._play) this.game._wake(e); this.does.length = w + 1; if (D && (D.go || D.cuts !== e.cuts)) this.does[w] = { ...D, go: e._go, i: D.i };
    if (k >= 0) { const m = JSON.parse(this.more[k].t); if ("state" in m) { e.state = m.state ?? undefined; e.stateTime = 0; } if ("life" in m) { e._life = m.life ?? undefined; e._dead = false; } if ("data" in m) { for (const n of Object.keys(e.data)) if (!(n in m.data)) delete e.data[n]; Object.assign(e.data, m.data); } if (m.door) { [e._door.k, e._door.want] = m.door; this.game._wake(e); } }
    // the tape goes on from there
    this.n = i + 1; const a = this._before(this.when, i, (m) => m) + 1; this.when.length = a; this.data.length = a * N; this.last = a ? this.data.slice(-N) : new Array(N).fill(NaN); this.more.length = k + 1; this.was = k < 0 ? null : this.more[k].t; this.ties.length = j + 1; if (j >= 0 && this.ties[j].tie) this.ties[j].tie = e._stuck ?? e._held ?? null; this.marks = this.marks.filter((m) => m.i <= i);
  }
  toJSON() { return { secs: this.secs, when: this.when, data: this.data, clips: this.clips, marks: this.marks }; }
}
/** Many things on one tape: a list, one or more kinds, or all. Who comes and goes meanwhile is on it as well. */
export class Reel {
  constructor(game, who, o = {}) { this.game = game; this.who = who; this.o = o; this.keep = o.keep === true ? [...ALSO, "game", "world"] : [o.keep ?? []].flat(); this.most = Math.max(1, Math.round((o.secs ?? Infinity) * 60)); this.on = true; this.n = 0; this.from = 0; this.tapes = new Map(); this.marks = []; this.rules = []; this.past = this.keep.includes("world") ? new Past(game) : null; }
  get secs() { return (this.n - this.from) / 60; }
  _list() { const g = this.game; return this.who === "all" ? g.entities : this.who.flatMap((w) => (typeof w === "string" ? g.byKind.get(w) ?? [] : [w])); }
  _add() {
    if (!this.on) return; const i = this.n++; for (const e of this._list()) { if (e.gone) continue; let t = this.tapes.get(e); if (!t) { this.tapes.set(e, (t = new Tape(e, { secs: this.o.secs, keep: this.keep.filter((k) => k !== "game" && k !== "world") }, this.game))); t.from = t.born = i; } t.n = i; t._add(e); }
    this.past?.add(i); if (this.keep.includes("game")) { const t = JSON.stringify([this.game.state, this.game.random.state]); if (t !== this.rules.at(-1)?.t) this.rules.push({ i, t }); }
    if (this.n - this.from > this.most + 60) { this.from = this.n - this.most; this.past?.trim(this.from); for (const [e, t] of this.tapes) if (e.gone && t.n <= this.from) this.tapes.delete(e); while (this.rules.length > 1 && this.rules[1].i <= this.from) this.rules.shift(); this.marks = this.marks.filter((m) => m.i >= this.from); }
  }
  mark(name, data = null) { this.marks.push({ i: Math.max(0, this.n - 1), name, data }); return this; }
  /** The tape of one of them, to follow or to look into. */
  of(thing) { const t = this.tapes.get(typeof thing === "string" ? this.game.one(thing) : thing); if (!t) throw new GameError(`${thing?.name ?? thing} is not on this tape`); return t; }
  stop() { this.on = false; return this; }
  /** Sets them all back. Who came since goes again, who went since is there again. False when there is no more. */
  back(secs) {
    const g = this.game; if (this.n - this.from < 2) return false; const i = Math.max(this.from, this.n - 1 - Math.max(1, Math.round(secs * 60)));
    this.past?.ground(i); for (const [e, t] of [...this.tapes]) { if (t.born > i) { if (!e.gone) g._remove(e, true); this.tapes.delete(e); } else if (t.n > i) t._to(Math.max(i, t.from)); /* else: it was gone by then */ }
    this.past?.rest(i, this.n - 1); let k = this.rules.length - 1; while (k > 0 && this.rules[k].i > i) k--; if (k >= 0) { const [s, r] = JSON.parse(this.rules[k].t); for (const n of Object.keys(g.state)) if (!(n in s)) delete g.state[n]; Object.assign(g.state, s); g.random.state = r; this.rules.length = k + 1; } this.marks = this.marks.filter((m) => m.i <= i); this.n = i + 1; return i > this.from;
  }
}
/** One thing that follows a tape. */
export class Run {
  constructor(game, e, tape, { from, rate = 1, loop = false, mark, then } = {}) { if (!(tape instanceof Tape)) throw new GameError("follow() needs a tape of one thing", "const t = game.tape(thing); later e.follow(t.cut()). Of a tape of many: tape.of(thing)"); if (!rate) throw new GameError("follow() with rate 0 goes nowhere"); Object.assign(this, { game, e, tape, rate, loop, mark, then }); from ??= rate < 0 ? tape.secs : 0; this.t = from * 60 - (rate > 0 ? 1 : 0); this.size = null; this.seen = from * 60 - (rate > 0 ? 1e-6 : 0); }
  /** One tick further. False when it is over. */
  step() {
    const { tape: T, e } = this, n = T.n - T.from; if (!n) return false; this.t += this.rate; let over = this.rate > 0 ? this.t >= n : this.t < 0; if (over && this.loop) { this._marks(this.rate > 0 ? n : -1); this.t = this.rate > 0 ? 0 : n - 1; this.seen = this.rate > 0 ? -1e-6 : n; over = false; } if (this.t < 0 && this.rate > 0) this.t = 0; const q = T._tick(T.from + Math.max(0, Math.min(n - 1, Math.round(this.t)))), p = e.pos; this.size ??= e.scale / (q.scale || 1); e.speed = Math.hypot(q.x - p.x, q.z - p.z) * 60; p.x = q.x; p.y = q.y; p.z = q.z; e.turn = q.turn; e.tilt = q.tilt; e.shown = q.shown; e.scale = q.scale * this.size; if (q.rot || e.rot) { e.rot = q.rot; e._spun = true; } if (q.clip && e.def.info?.clips.some((c) => c.name === q.clip)) { e.clip = q.clip; e.clipAt = q.clipAt; }
    this._marks(this.t); if (over && this.then) this.game._call("follow then", e, this.then, e); return !over;
  }
  /** What was marked between the last tick and this one, whichever way it runs. */
  _marks(t) { const T = this.tape, a = Math.min(this.seen, t), b = Math.max(this.seen, t); if (this.mark && a !== b) { const l = T.marks.filter((m) => { const i = m.i - T.from; return this.rate > 0 ? i > a && i <= b : i < b && i >= a; }); if (this.rate < 0) l.reverse(); for (const m of l) this.game._call(`mark ${m.name}`, this.e, this.mark, this.e, m.name, m.data); } this.seen = t; }
}
