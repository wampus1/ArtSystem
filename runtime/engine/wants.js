// Somebody who decides for himself. States say what follows on what; wants say what matters more right now: each one gives
// a number, the highest is done. Adding one more never means touching the others, which is why it holds up better than a
// chain of ifs. Senses are what he knows: who he sees or hears, and where he saw them last.

import { GameError, only } from "./engine.js";

const WANT = ["score", "start", "do", "stop", "least", "rest", "over"];
export function checkWants(name, K) {
  if (K.wants) { for (const [n, w] of Object.entries(K.wants)) { only(`wants.${n} of kind "${name}"`, w, WANT); if (w.score === undefined) throw new GameError(`wants.${n} of kind "${name}" has no score`, "score: (e) => 0 to 1, how much it matters now; or a number for what is done when nothing else is"); } }
  if (K.senses) { only(`senses of kind "${name}"`, K.senses, ["of", "far", "wide", "close", "forget", "every"]); }
}
/** What one knows of others: { sees, at, ago }. */
function sense(g, e, S) {
  const M = (e._knows ??= new Map()), far = S.far ?? 12, of = [S.of ?? "player"].flat(), seen = new Set(); for (const k of of) for (const o of k === "player" ? g.players : g.has(k) || g.kinds.has(k) ? g.all(k) : []) { if (o === e || o.gone || o._dead) continue; const d = Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z); if (d > far) continue; if (!(d < (S.close ?? 1.2) ? g._open(e, o) : e.sees(o, { far, wide: S.wide ?? 110 }))) continue; seen.add(o); const q = M.get(o), fresh = !q; M.set(o, { sees: true, at: { ...o.pos }, t: g.time }); if (fresh || !q.sees) g.emit("spotted", { thing: e, who: o, again: !fresh }); }
  for (const [o, q] of M) { if (seen.has(o)) continue; if (q.sees) { q.sees = false; if (!o.gone) g.emit("hid", { thing: e, who: o }); } if (o.gone || g.time - q.t > (S.forget ?? 8)) { M.delete(o); if (!o.gone) g.emit("forgot", { thing: e, who: o }); } }
}
export function think(g, e, dt) {
  const K = e.def, m = (e._mind ??= { now: null, since: 0, done: new Map(), scores: {}, at: g.time + (e.id % 12) * dt }); if (g.time >= m.at) {
    m.at = g.time + (K.senses?.every ?? 0.2); if (K.senses) sense(g, e, K.senses); if (e.gone) return;
    if (K.wants) { let best = null, most = 0; for (const [n, w] of Object.entries(K.wants)) { const s = typeof w.score === "number" ? w.score : Number(g._call(`${K.name}.wants.${n}`, e, w.score, e)) || 0, own = n === m.now; m.scores[n] = Math.round(s * 100) / 100; if (!own && w.rest && g.time - (m.done.get(n) ?? -1e9) < w.rest) continue; const v = own ? s * 1.1 + (s > 0 ? 0.02 : 0) : s; /* who has begun stays with it unless something else is clearly better */ if (v > most) { most = v; best = n; } } const W = m.now && K.wants[m.now]; if (best !== m.now && !(W?.least && g.time - m.since < W.least && m.scores[m.now] > 0)) turn(g, e, m, best); }
  }
  const w = m.now && K.wants?.[m.now]; if (w?.do && !e.gone) { const r = g._call(`${K.name}.wants.${m.now}`, e, w.do, e, dt); if (r === "done" && !e.gone) turn(g, e, m, null); }
}
function turn(g, e, m, to) { const K = e.def, W = m.now && K.wants[m.now]; if (W) { m.done.set(m.now, g.time); if (W.stop) g._call(`${K.name}.wants.${m.now}`, e, W.stop, e); } if (e.gone) return; g._note("wants", e.name, `${m.now ?? "-"} → ${to ?? "-"}`, e); m.now = to; m.since = g.time; if (to === null) m.at = g.time; else if (K.wants[to].start) g._call(`${K.name}.wants.${to}`, e, K.wants[to].start, e); }

export const Minded = {
  /** What it knows of somebody: { sees, at, ago }, or null. Without a name: whoever it knows best. */
  knows(who) { const M = this._knows; if (!M?.size) return null; const g = this.game, l = who === undefined ? [...M] : [...M].filter(([o]) => o === who || o.name === who || o.kind === who || o.tags.includes(who)); if (!l.length) return null; const [o, q] = l.sort((a, b) => b[1].t - a[1].t || this.distance(a[1].at) - this.distance(b[1].at))[0]; return { who: o, sees: q.sees, at: q.at, ago: g.time - q.t }; },
  /** It learns where somebody is without seeing him: told, heard, felt. */
  learn(who, at = who) { const o = typeof who === "string" ? this.game.one(who) : who; (this._knows ??= new Map()).set(o, { sees: false, at: { ...this.game._point(at) }, t: this.game.time }); return this; },
  /** What it is doing of its wants, since when, and how much each counted when it last thought. */
  get mind() { const m = this._mind; return { now: m?.now ?? null, secs: m ? this.game.time - m.since : 0, scores: { ...(m?.scores ?? {}) } }; },
};
