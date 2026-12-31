// Several people in one world. Each has a seat: his body, his look, his keys, his panels, what is said to him. One seat
// at a time sits in the game itself (game.player, game.look, game.input ...), so everything that was written for one
// player goes on working: what a player sets off runs with him in the seat, what a thing does by itself with the player
// nearest to it. With one player nothing of this costs anything.

import { GameError, Entity } from "./engine.js";

const FIELDS = ["player", "input", "look", "playerNow", "drive", "_spawn", "ui", "aim", "point", "_opened", "seen", "_eyeRun"];
export const hands = () => ({ move: [0, 0], look: [0, 0], held: new Set(), pressed: new Set(), ray: null, down: false, acts: [] });
const fresh = () => ({ player: null, input: hands(), look: { yaw: 180, pitch: 0 }, playerNow: undefined, drive: null, _spawn: null, ui: { say: null, ask: null, notes: [] }, aim: null, point: null, _opened: new Map(), seen: null, _eyeRun: null });
const LIMIT = (v, m) => (Number.isFinite(v) ? Math.max(-m, Math.min(m, v)) : 0);

export const Seats = {
  /** Who sits there from now on. */
  _sit(S) { const at = this._seat; if (S === at) return; for (const f of FIELDS) at[f] = this[f]; for (const f of FIELDS) this[f] = S[f]; this._seat = S; },
  _each(f) { if (this.seats.length < 2) { f(); return; } const at = this._seat, was = this._cause; for (const S of [...this.seats]) { this._sit(S); this._cause = S; try { f(S); } finally { this._cause = was; } } this._sit(this.seats.includes(at) ? at : this.seats[0]); },
  _seatOf(e) { return this._seat.player !== e && this.player === e ? this._seat : this.seats.find((S) => (S === this._seat ? this.player : S.player) === e); },
  /** f, with that player in the seat and everything it sets off his doing. */
  _as(e, f) { const S = e instanceof Entity ? this._seatOf(e) : e; if (!S || this.seats.length < 2) return f(); const at = this._seat, was = this._cause; this._sit(S); this._cause = S; try { return f(); } finally { this._cause = was; this._sit(this.seats.includes(at) ? at : this.seats[0]); } },
  /** The player nearest to a thing sits while it does something. */
  _callNear(label, e, f, args) { const p = e?.pos; let S = this.seats[0], d = Infinity; if (p) for (const q of this.seats) { const b = (q === this._seat ? this.player : q.player)?.pos; if (!b) continue; const l = (b.x - p.x) ** 2 + (b.y - p.y) ** 2 + (b.z - p.z) ** 2; if (l < d) { d = l; S = q; } } const at = this._seat; this._sit(S); try { return this._call1(label, e, f, args); } finally { this._sit(this.seats.includes(at) ? at : this.seats[0]); } },
  get players() { const l = []; for (const S of this.seats) { const e = S === this._seat ? this.player : S.player; if (e && !e.gone) l.push(e); } return l; },
  _forget() { for (const S of this.seats ?? []) if (S !== this._seat) { const { input } = S; Object.assign(S, fresh(), { input }); } },

  /** Another player comes in. Ids count from 0, the first one is there from the start. */
  seat(id, name = "") {
    if (this.seats.some((S) => S.id === id)) throw new GameError(`seat ${id} is taken`); const S = { id, name: String(name).slice(0, 24), ...fresh() }; this.seats.push(S); for (const p of this.panels.all) if (p.first) S._opened.set(p.id, 1); if (this.playerDef) this._as(S, () => { this._enterPlayer(); if (this.player) { this.emit("joined", { thing: this.player, name: S.name }); } }); this._note("joined", this._nameOf(S), ""); return S;
  },
  /** One goes; his body and what he holds with him. */
  unseat(id) { const S = this.seats.find((q) => q.id === id); if (!S) return; if (this.seats.length < 2) return; this._as(S, () => { const e = this.player; if (e && !e.gone) { this.emit("left", { thing: e, name: S.name }); for (const h of [...(e.holds ?? [])]) this._remove(h); if (!e.gone) this._remove(e, true); } }); this._note("left", this._nameOf(S), ""); if (this._seat === S) this._sit(this.seats.find((q) => q !== S)); this.seats.splice(this.seats.indexOf(S), 1); },
  _nameOf(S) { return S.id ? `player${S.id + 1}` : "player"; },
  /** A free place near the start for those who come later. */
  _spot(p, k) { const d = this.playerDef.body, W = this._world, side = this.playerDef.view === "side", ok = (x, y, z) => W.free(x, y + 0.05, z, { r: d.r, tall: d.tall, step: 0.38 }) && this.players.every((q) => q === this.player || Math.hypot(q.pos.x - x, q.pos.z - z) > d.r * 2 + 0.3); if (k === 0 || (ok(p.x, p.y, p.z) && !this.players.some((q) => q !== this.player))) return p; for (let n = 0; n < 60; n++) { const a = n * 2.4, r = 0.9 + n * 0.08, x = p.x + (side ? (n % 2 ? r : -r) : Math.cos(a) * r), z = p.z + (side ? 0 : Math.sin(a) * r); if (this.land && !this.land.inside(x, z, d.r)) continue; const y = this._top(x, z, p.y + 0.4); if (Number.isFinite(y) && Math.abs(y - p.y) < 1 && ok(x, y, z)) return { x, y, z }; } return p; },

  /** What one did in one tick, as it comes over the wire: { m: move, h: "held keys", l: look, p: [pressed], r: ray, a: [acts] }. What is not there is as before. */
  feed(id, q) {
    const S = this.seats.find((s) => s.id === id); if (!S || !q || typeof q !== "object") return; const I = S === this._seat ? this.input : S.input; if (Array.isArray(q.m)) { I.move[0] = LIMIT(q.m[0], 1); I.move[1] = LIMIT(q.m[1], 1); } if (typeof q.h === "string") { I.held.clear(); for (const k of q.h.split(" ")) if (k) I.held.add(k); } if (Array.isArray(q.l)) { I.look[0] += LIMIT(q.l[0], 720); I.look[1] += LIMIT(q.l[1], 180); } if (Array.isArray(q.p)) for (const k of q.p.slice(0, 16)) I.pressed.add(String(k)); if (Array.isArray(q.r)) { const r = q.r.map((v) => LIMIT(v, 1e5)); I.ray = { from: { x: r[0], y: r[1], z: r[2] }, dir: { x: r[3], y: r[4], z: r[5] } }; I.down = !!r[6]; } if (Array.isArray(q.a)) I.acts.push(...q.a.slice(0, 8));
  },
  /** What was pressed in panels and answered, in the order it was. */
  _acts() { const l = this.input.acts; if (!l?.length) return; this.input.acts = []; for (const a of l) { if (!Array.isArray(a)) continue; const [k, x, y] = a; if (k === "answer") { if (this.ui.ask?.choices[x]) this.answer(x); } else if (k === "again") { if (this.ended) this._again = true; } else if (k === "show") { if (this.panels.all.some((p) => p.id === x)) this.panels.show(x, !!y); } else if (k === "press") { this.panels.panels(); const A = this.panels.acts, i = A.findIndex((q) => q.panel === x && q.n === y); if (i >= 0) this.panels.do(i); } } },

  /** Where the one in the seat will be after these inputs, if nothing gets in the way that is not there yet. Nothing in the world changes. */
  foresee(list, dt) {
    const e = this.player; if (!e || e.gone) return null; const keep = { input: this.input, look: this.look, drive: this.drive, player: e, aim: this.aim, seen: this.seen, _eyeRun: this._eyeRun }; this.look = { ...this.look }; let body = e; const G = Object.create(e); G.pos = { ...e.pos }; G.vel = { ...e.vel }; G._ghost = true; const I = { ...hands(), move: [...this.input.move], held: new Set(this.input.held) }; this.input = I; this._ghost = true; const still = e.isLimp || !!e._stuck || !!e._mount || this.drive || !!this.playerDef.rolls;
    try { for (const q of list) { if (q.m) I.move = q.m; if (q.h !== undefined) I.held = new Set(q.h.split(" ")); I.look = q.l ? [...q.l] : [0, 0]; I.pressed = new Set((q.p ?? []).filter((k) => k === "jump" || k === "dash" || k === "crouch")); if (still) { this.look.yaw += I.look[0]; this.look.pitch = Math.max(-85, Math.min(85, this.look.pitch + I.look[1])); } else { this.player = G; body = G; this._player(dt); } } return { x: body.pos.x, y: body.pos.y, z: body.pos.z, turn: body.turn, yaw: this.look.yaw, pitch: this.look.pitch }; } finally { this._ghost = false; Object.assign(this, keep); }
  },
  _seatsSaved() { const l = []; this._each((S) => l.push({ id: (S ?? this._seat).id, name: (S ?? this._seat).name, look: { ...this.look }, spawn: this._spawn, open: [...this._opened], drives: !!this.drive })); return l; },
  _seatsBack(l) { this._each(() => { const q = l.find((s) => s.id === this._seat.id); if (!q) return; this.look = { ...q.look }; if (q.spawn) this._spawn = { ...q.spawn }; this._opened = new Map(q.open.filter(([k]) => this.panels.all.some((p) => p.id === k))); }); },
  /** The same seats as there: what comes over the wire is put on this. */
  _seatsAs(l) { const me = this._seat.id; for (const q of l) if (!this.seats.some((S) => S.id === q.id)) this.seats.push({ id: q.id, name: q.name ?? "", ...fresh() }); this.seats.sort((a, b) => a.id - b.id); const to = this.seats.find((S) => S.id === me && l.some((q) => q.id === me)) ?? this.seats.find((S) => l.some((q) => q.id === S.id)); this._sit(to); this.seats = this.seats.filter((S) => l.some((q) => q.id === S.id)); },
  /** A few numbers that are the same wherever the same was played. */
  sum() { let x = 0, z = 0, n = 0; for (const e of this.entities) if (!e.gone) { n++; x += e.pos.x + e.pos.y; z += e.pos.z + e.turn / 90; } const t = JSON.stringify(this.state); let h = 0; for (let i = 0; i < t.length && i < 4000; i++) h = (Math.imul(h, 31) + t.charCodeAt(i)) | 0; return [n, +x.toFixed(3), +z.toFixed(3), this.random.state, h]; },
};

