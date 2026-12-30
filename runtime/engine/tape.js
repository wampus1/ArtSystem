// What a thing did, tick by tick, to be done again by another one: earlier selves, ghosts of a race, replays, going back in time.

import { GameError } from "./engine.js";

const N = 7; // x, y, z, turn, clip, time of the clip, shown
export class Tape {
  constructor(thing, { secs = Infinity } = {}) { this.thing = thing; this.most = Math.max(1, Math.round(secs * 60)); this.data = []; this.clips = []; this.marks = []; this.on = true; }
  /** How long it is, in seconds. */
  get secs() { return this.data.length / N / 60; }
  _add(e = this.thing) { if (!this.on || e.gone) return; if (this.data.length >= this.most * N) { this.data.splice(0, N * 60); this.marks = this.marks.map((m) => ({ ...m, i: m.i - 60 })).filter((m) => m.i >= 0); } let c = -1; if (e.clip) { c = this.clips.indexOf(e.clip); if (c < 0) c = this.clips.push(e.clip) - 1; } const p = e.pos; this.data.push(p.x, p.y, p.z, e.turn, c, e.clipAt, e.shown ? 1 : 0); }
  /** Writes down that something happened now; whoever plays the tape hears of it at the same moment. */
  mark(name, data = null) { this.marks.push({ i: Math.max(0, this.data.length / N - 1), name, data }); return this; }
  /** Where it was at a second of the tape. */
  at(secs) { const n = this.data.length / N; if (!n) return null; const i = Math.max(0, Math.min(n - 1, Math.round(secs * 60))) * N, d = this.data; return { x: d[i], y: d[i + 1], z: d[i + 2], turn: d[i + 3], clip: this.clips[d[i + 4]] ?? null, clipAt: d[i + 5], shown: !!d[i + 6] }; }
  stop() { this.on = false; return this; }
  /** Hands out what there is so far and begins anew with an empty one. */
  cut() { const t = new Tape(this.thing); Object.assign(t, { data: this.data, clips: this.clips, marks: this.marks, on: false }); this.data = []; this.clips = []; this.marks = []; return t; }
  /** Sets the thing back by so many seconds and forgets them. False when there is no more. */
  back(secs) { const n = this.data.length / N, i = Math.max(0, n - Math.max(1, Math.round(secs * 60))); if (n < 2) return false; const q = this.at(i / 60), e = this.thing; this.data.length = (i + 1) * N; this.marks = this.marks.filter((m) => m.i <= i); Object.assign(e.pos, { x: q.x, y: q.y, z: q.z }); e.turn = q.turn; e.shown = q.shown; e.vx = e.vz = 0; Object.assign(e.vel, { x: 0, y: 0, z: 0 }); return i > 0; }
  toJSON() { return { data: this.data, clips: this.clips, marks: this.marks }; }
}
/** One thing that follows a tape. */
export class Run {
  constructor(game, e, tape, { from = 0, rate = 1, loop = false, mark, then } = {}) { if (!(tape instanceof Tape)) throw new GameError("follow() needs a tape", "const t = game.tape(thing); later e.follow(t.cut())"); Object.assign(this, { game, e, tape, rate, loop, mark, then }); this.t = from * 60 - 1; this.k = 0; if (from) while (this.k < tape.marks.length && tape.marks[this.k].i < from * 60) this.k++; }
  /** One tick further. False when it is over. */
  step() {
    const { tape: T, e } = this, n = T.data.length / N; if (!n) return false; this.t += this.rate; let over = this.t >= n; if (over && this.loop) { this._marks(n); this.t = 0; this.k = 0; over = false; } if (this.t < 0) this.t = 0; const q = T.at(Math.min(n - 1, this.t) / 60), p = e.pos; e.speed = Math.hypot(q.x - p.x, q.z - p.z) * 60; p.x = q.x; p.y = q.y; p.z = q.z; e.turn = q.turn; e.shown = q.shown; if (q.clip && e.def.info?.clips.some((c) => c.name === q.clip)) { e.clip = q.clip; e.clipAt = q.clipAt; }
    this._marks(this.t); if (over && this.then) this.game._call("follow then", e, this.then, e); return !over;
  }
  _marks(t) { const M = this.tape.marks; while (this.k < M.length && M[this.k].i <= t) { const m = M[this.k++]; if (this.mark) this.game._call(`mark ${m.name}`, this.e, this.mark, this.e, m.name, m.data); } }
}
