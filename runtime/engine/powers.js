// What changes somebody for a while, and what he can do on purpose. An effect is written down once by name (slowed,
// burning, a potion, a curse, a level gained) and given to things; it changes their numbers as long as it lasts and gives
// them back by itself, however many of them overlap. An ability has a price, a time it takes and a time to wait.
//
// Nothing here is reckoned for who has no effect: the numbers of a kind are read as they are. Pools (mana, stamina, heat)
// are not filled tick by tick: how much there is follows from when it was last touched.

import { GameError, hintFor, only } from "./engine.js";

const EFFECT = ["secs", "stats", "every", "tick", "start", "end", "stack", "most", "look", "label", "tags", "stops", "blocks", "data"], ABILITY = ["key", "button", "label", "cost", "wait", "charges", "cast", "moves", "clip", "needs", "not", "when", "far", "begin", "do", "broken"], STACK = ["renew", "add", "more", "keep"];
/** A change of a number: 3 adds, "x2" or "*0.5" multiplies, "=0" sets. */
function change(name, stat, v) { if (typeof v === "number" && Number.isFinite(v)) return { add: v }; const m = /^\s*([*x=])\s*(-?[\d.]+)\s*$/.exec(String(v)); if (!m || !Number.isFinite(Number(m[2]))) throw new GameError(`effect "${name}": stats.${stat} is ${JSON.stringify(v)}`, "a number adds; \"x0.5\" multiplies; \"=0\" sets"); return m[1] === "=" ? { set: Number(m[2]) } : { by: Number(m[2]) }; }

export const Powers = {
  effect(name, o = {}) {
    only(`effect "${name}"`, o, EFFECT); if (this.effects.has(name)) throw new GameError(`the effect "${name}" is there already`); if (o.stack && !STACK.includes(o.stack)) throw new GameError(`effect "${name}": stack "${o.stack}"`, `${STACK.join(", ")}: begin its time anew, add the time, count one more, or leave the first as it is`); if (o.stats !== undefined && (typeof o.stats !== "object" || !o.stats)) throw new GameError(`effect "${name}": stats is a table`, 'stats: { walk: "x0.5", hurt: 2 }'); if (o.tick && !(o.every > 0)) throw new GameError(`effect "${name}" has a tick and no every`, "every: seconds between two");
    this.effects.set(name, { ...o, name, stack: o.stack ?? "renew", most: o.most ?? (o.stack === "more" ? 99 : 1), changes: new Map(Object.entries(o.stats ?? {}).map(([k, v]) => [k, change(name, k, v)])) });
  },
  ability(name, o = {}) {
    only(`ability "${name}"`, o, ABILITY); if (this.abilities.has(name)) throw new GameError(`the ability "${name}" is there already`); if (typeof o.do !== "function") throw new GameError(`ability "${name}" does nothing`, "do(e, target): what it does"); this.abilities.set(name, { charges: 1, wait: 0, cast: 0, ...o, name });
    if (o.key || o.button !== undefined) this.action(name, { key: o.key, button: o.button, label: o.label ?? name, do: (e) => { const s = this.sight({ far: o.far ?? 30 }); e.cast(name, s.thing ?? s.at); } });
  },
  _effectOf(name) { const F = this.effects.get(name); if (!F) throw new GameError(`there is no effect "${name}"`, hintFor(name, this.effects.keys())); return F; },
  /** Time goes on for all who are under an effect or in the middle of an ability. */
  _powers() {
    for (const e of this._powered) {
      if (e.gone) { this._powered.delete(e); continue; } if (e.fx) for (const q of [...e.fx]) { const F = this.effects.get(q.name); if (!F || !e.fx?.includes(q)) continue; while (F.tick && q.next <= this.time + 1e-9 && q.next <= q.end + 1e-9 && !e.gone && e.fx?.includes(q)) { q.next += F.every; this._call(`effect ${q.name}`, e, F.tick, e, q); } if (!e.gone && q.end <= this.time + 1e-9 && e.fx?.includes(q)) e.lift(q.name); }
      const c = e._cast; if (c && !e.gone) { if (e._dead || e.isLimp || (!c.A.moves && Math.hypot(e.pos.x - c.x, e.pos.z - c.z) > 0.25)) e.breakOff(); else if (this.time >= c.end - 1e-9) { e._cast = null; if (!(c.to?.gone)) this._deed(e, c.A, c.to); } }
      if (!e.fx?.length && !e._cast) this._powered.delete(e);
    }
  },
  _deed(e, A, to) { this.emit("cast", { thing: e, name: A.name, at: to?.name ?? null }); this._call(`ability ${A.name}`, e, A.do, e, to); },
};

/** What every thing gets for it. */
export const Powered = {
  /** A number of its kind (walk, run, jump, life, turnSpeed, or one of its own from stats) with all that is in effect on it. */
  stat(name) { const K = this.def, P = this.game.playerDef, v = K.stats?.[name] ?? (name === "hurt" ? 1 : this.kind === "player" && P?.[name] !== undefined ? P[name] : K[name]); if (typeof v !== "number") { if (!this.fx?.some((q) => this.game.effects.get(q.name)?.changes.has(name))) throw new GameError(`${this.kind} has no stat "${name}"`, `stats: { ${name}: NUMBER } in the kind; there are ${["walk", "run", "jump", "life", ...Object.keys(K.stats ?? {})].join(", ")}`); return this._stat(name, 0); } return this._stat(name, v); },
  _stat(name, base) { if (!this.fx?.length) return base; let add = 0, by = 1, set; for (const q of this.fx) { const c = this.game.effects.get(q.name)?.changes.get(name); if (!c) continue; if (c.add) add += c.add * q.n; if (c.by !== undefined) by *= c.by ** q.n; if (c.set !== undefined) set = c.set; } return set ?? (base + add) * by; },
  /** Puts an effect on it. secs: another time than usual; by: who did it; n: how many at once. */
  give(name, o = {}) {
    only("give", o, ["secs", "by", "n"]); const g = this.game, F = g._effectOf(name); if (this.gone || this._dead) return null; if (this.fx?.some((q) => g.effects.get(q.name)?.blocks?.some((s) => s === name || F.tags?.includes(s)))) return null; const secs = o.secs ?? F.secs ?? Infinity, n = o.n ?? 1; let q = this.fx?.find((v) => v.name === name); g.felt?.("picture");
    if (q) { if (F.stack === "keep") return q; if (F.stack === "add") q.end += secs; else q.end = Math.max(q.end, g.time + secs); q.n = Math.min(F.most, F.stack === "more" ? q.n + n : Math.max(q.n, n)); q.by = o.by ?? q.by; return q; }
    q = { name, n: Math.min(F.most, n), end: g.time + secs, next: F.every ? g.time + F.every : Infinity, by: o.by ?? null, data: structuredClone(F.data ?? {}) }; (this.fx ??= []).push(q); g._powered.add(this); for (const s of F.stops ?? []) for (const v of [...this.fx]) if (v !== q && (v.name === s || g.effects.get(v.name)?.tags?.includes(s))) this.lift(v.name); this._dressed(q, F); g.emit("gained", { thing: this, effect: name }); if (F.start) g._call(`effect ${name}`, this, F.start, this, q); return q;
  },
  _dressed(q, F) { if (F.look) q.seen = this.game.emitter(this, { ...F.look }); },
  /** Takes an effect off, or all of them that carry a tag. */
  lift(name) { const g = this.game, l = this.fx?.filter((q) => q.name === name || g.effects.get(q.name)?.tags?.includes(name)) ?? []; for (const q of l) { const i = this.fx.indexOf(q); if (i < 0) continue; this.fx.splice(i, 1); q.seen?.remove(); const F = g.effects.get(q.name); g.emit("lost", { thing: this, effect: q.name }); if (F?.end && !this.gone) g._call(`effect ${q.name}`, this, F.end, this, q); } if (l.length && this.def.life !== undefined && this.life > this.stat("life")) this.life = this.stat("life"); return l.length > 0; },
  /** Under this effect, or one with this tag? How many of it: 0 for none. */
  under(name) { let n = 0; for (const q of this.fx ?? []) if (q.name === name || this.game.effects.get(q.name)?.tags?.includes(name)) n += q.n; return n; },
  /** Seconds an effect still lasts. */
  lasts(name) { const q = this.fx?.find((v) => v.name === name); return q ? Math.max(0, q.end - this.game.time) : 0; },
  // ---- what is used up and comes back
  _poolOf(name) { const P = this.def.pools?.[name]; if (P === undefined) throw new GameError(`${this.kind} has no pool "${name}"`, this.def.pools ? hintFor(name, Object.keys(this.def.pools)) : `pools: { ${name}: { max, grow, start, rest } } in the kind`); return typeof P === "number" ? { max: P } : P; },
  pool(name) { const P = this._poolOf(name), q = this._pools?.[name], most = this._stat(`${name}.max`, P.max), grow = this._stat(`${name}.grow`, P.grow ?? 0), v = q ? q.v + Math.max(0, this.game.time - q.t) * grow : P.start ?? P.max; return Math.max(0, Math.min(most, v)); },
  /** Fills it, or takes from it below 0. False: there is not that much, and nothing was taken. */
  fill(name, n = Infinity) { const P = this._poolOf(name), v = this.pool(name); if (n === Infinity) n = this._stat(`${name}.max`, P.max) - v; if (!Number.isFinite(n)) throw new GameError(`fill("${name}") takes a number`); if (n < 0 && v + n < -1e-6) return false; (this._pools ??= {})[name] = { v: Math.max(0, Math.min(this._stat(`${name}.max`, P.max), v + n)), t: this.game.time + (n < 0 ? P.rest ?? 0 : 0) }; return true; },
  // ---- what it does on purpose
  /** Why it can't be done now, in words; null when it can. */
  whyNot(name, to = null) {
    const g = this.game, A = g.abilities.get(name); if (!A) throw new GameError(`there is no ability "${name}"`, hintFor(name, g.abilities.keys())); if (this.gone || this._dead || this.isLimp) return "not able to"; if (this._cast) return `busy with ${this._cast.A.name}`; if (this.waits(name) > 0) return `ready in ${this.waits(name).toFixed(1)} s`;
    for (const n of [A.needs ?? []].flat()) if (!this.under(n)) return `needs ${n}`; for (const n of [A.not ?? []].flat()) if (this.under(n)) return `not while ${n}`; for (const [k, v] of Object.entries(A.cost ?? {})) if ((k === "life" ? this.life - 0.001 : this.pool(k) + 1e-6) < v) return `not enough ${k}`; const p = to && (to.pos ?? to); if (A.far !== undefined && p && p.x !== undefined && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) > A.far + (to.radius ?? 0) && this.kind !== "player") return "too far"; const w = A.when ? g._call(`ability ${name}`, this, A.when, this, to) : true; return w === true || w === undefined ? null : typeof w === "string" ? w : "not now";
  },
  can(name, to) { return this.whyNot(name, to) === null; },
  /** Does it, or begins to. False when it can't be done; "refused" is sent then, with the reason. */
  cast(name, to = null) {
    const g = this.game, T = typeof to === "string" ? g.one(to) : to, no = this.whyNot(name, T), A = g.abilities.get(name); if (no) { g.emit("refused", { thing: this, name, why: no }); return false; } for (const [k, v] of Object.entries(A.cost ?? {})) if (k === "life") this.life -= v; else this.fill(k, -v); if (A.wait > 0) { const l = ((this._cool ??= {})[name] ??= []); while (l.length && l[0] <= g.time) l.shift(); l.push((A.charges > 1 && l.length ? l[l.length - 1] : g.time) + A.wait * this._stat("wait", 1)); }
    if (A.clip && this.def.info?.clips.length) this.play(A.clip); if (A.begin) g._call(`ability ${name}`, this, A.begin, this, T); if (A.cast > 0) { this._cast = { A, to: T, end: g.time + A.cast, x: this.pos.x, z: this.pos.z }; g._powered.add(this); } else g._deed(this, A, T); return true;
  },
  get casting() { return this._cast?.A.name ?? null; },
  breakOff() { const c = this._cast; if (!c) return false; this._cast = null; this.game.emit("broken", { thing: this, name: c.A.name }); if (c.A.broken) this.game._call(`ability ${c.A.name}`, this, c.A.broken, this, c.to); return true; },
  /** Seconds until it is ready again. */
  waits(name) { const A = this.game.abilities.get(name), l = this._cool?.[name]?.filter((t) => t > this.game.time) ?? []; return l.length < (A?.charges ?? 1) ? 0 : l[0] - this.game.time; },
  _powersSaved() { const t = this.game.time; return { ...(this.fx?.length ? { fx: this.fx.map((q) => ({ name: q.name, n: q.n, end: Number.isFinite(q.end) ? q.end - t : null, next: Number.isFinite(q.next) ? q.next - t : null, by: q.by?.name ?? null, data: q.data })) } : {}), ...(this._pools ? { pools: Object.fromEntries(Object.entries(this._pools).map(([k, q]) => [k, [q.v, q.t - t]])) } : {}), ...(this._cool ? { cool: Object.fromEntries(Object.entries(this._cool).map(([k, l]) => [k, l.filter((v) => v > t).map((v) => v - t)])) } : {}) }; },
  _powersBack(s, t) { for (const q of this.fx ?? []) q.seen?.remove(); this.fx = undefined; this._pools = this._cool = undefined; this._cast = null; const g = this.game; if (s.fx) { this.fx = s.fx.filter((q) => g.effects.has(q.name)).map((q) => ({ ...q, end: q.end === null ? Infinity : t + q.end, next: q.next === null ? Infinity : t + q.next, by: q.by ? g.byName.get(q.by) ?? null : null, data: structuredClone(q.data) })); for (const q of this.fx) this._dressed(q, g.effects.get(q.name)); g._powered.add(this); } if (s.pools) this._pools = Object.fromEntries(Object.entries(s.pools).map(([k, [v, d]]) => [k, { v, t: t + d }])); if (s.cool) this._cool = Object.fromEntries(Object.entries(s.cool).map(([k, l]) => [k, l.map((v) => t + v)])); },
};
