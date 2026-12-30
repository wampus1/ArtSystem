// Is it possible, how short, and where is one lost for good? Tries every order of the given moves in a game that plays the
// same each time, forgets orders that lead to where it has been already, and knows the shortest way when it is over.

import { Entity } from "./engine.js";

/** All that tells one situation from another: places to half a metre, states, doors, data, what the game knows. No clocks. */
export function situation(g) {
  const r = (v) => Math.round(v * 2) / 2, plain = (o) => JSON.stringify(o, (k, v) => (v instanceof Entity ? v.name : typeof v === "number" ? Math.round(v * 100) / 100 : typeof v === "function" || (Array.isArray(v) && v.length > 60) ? undefined : v)); let s = `${g.levelName}|${plain(g.state)}`;
  for (const e of g.entities) { if (e.gone || !(e === g.player || e.moved || e.def.live || e._door || Object.keys(e.data).length || e.state)) continue; s += `|${e.name}:${r(e.pos.x)},${r(e.pos.y)},${r(e.pos.z)}${e.state ?? ""}${e._door ? e._door.want + (e._locked ? "L" : "") : ""}${e.def.life !== undefined ? `h${Math.round(e.life)}` : ""}${e._stuck ? `>${e._stuck.to.name}` : e._held ? `^${e._held.by.name}` : ""}${Object.keys(e.data).length ? plain(e.data) : ""}`; } return s + shaped(g);
}
/** What was dug, cut, moved, poured and taken away, as one short word: to a quarter of a metre. */
function shaped(g) {
  const F = g.fluids.map((f) => f.stamp).join(), k = `${g.blockStamp}|${g.land?.stamp ?? 0}|${F}|${g.version}`, was = g._shaped; if (was?.k === k) return was.s; let h = 2166136261; const add = (v) => { h = Math.imul(h ^ (Math.round(v * 4) | 0), 16777619); }; const cut = (c) => { c.v.forEach(add); for (const v of c.m) add(v * 4); }; if (g.blockStamp !== g._stamp0) for (const b of g.blocks) { b.box.forEach(add); for (const c of b.cuts ?? []) cut(c); } for (const e of g.entities) if (e.cuts?.length) { add(e.cuts.length); for (const c of e.cuts) cut(c); } if (g.land?.stamp) for (const v of g.land.h) add(v);
  for (const f of g.fluids) for (let i = 0; i < f.d.length; i++) if (f.d[i] > 0.12) { add(i); add(f.d[i]); } let n = 0; for (const e of g.entities) if (!e.gone) { n++; add(e.id); } const s = `|${(h >>> 0).toString(36)}.${n}`; g._shaped = { k, s }; return s;
}
/** NAME* in a move stands for every thing of that kind. */
export function spreadMoves(g, moves) { return moves.flatMap((m) => { const q = /\b([A-Za-z_][\w-]*)\*/.exec(m); if (!q) return [m]; return (g.byKind.get(q[1]) ?? []).filter((e) => !e.gone).map((e) => m.replace(q[0], e.name)); }); }

/** fresh() → a new game; play(g, script) → { fails, error }. */
export async function solve({ fresh, play, moves, goal, same, first = "", secs = 40, most = 4000, deep = 40, clock = () => performance.now() }) {
  const t0 = clock(), root = fresh(), n0 = root.ticks; if (first) { const r = await play(root, first); if (r.error) return { error: `the script before the moves: ${r.error.message}`, moves }; } const all = spreadMoves(root, moves), key = (p, g) => (same ? JSON.stringify(p.value(same)) : situation(g)), won = (p, g) => (goal ? !!p.value(goal) : g.ended?.result === "won");
  const run = async (list) => { const g = fresh(); let p = null, r = null; for (const s of [first, ...list]) { if (!s) continue; if (g.ended) return { g, p, bad: "over" }; r = await play(g, s); p = r.p; if (r.error || r.fails.length) return { g, p, bad: r.error ? r.error.message : r.fails[0] }; } p ??= (await play(g, "wait 0")).p; return { g, p }; };
  const start = await run([]), nodes = [{ list: [], next: [], win: won(start.p, start.g), lost: false }], seen = new Map([[key(start.p, start.g), 0]]), use = new Map(all.map((m) => [m, { ok: 0, no: 0, nothing: 0, why: "" }])), wins = nodes[0].win ? [0] : []; let k = 0, plays = 0, full = true, ticks = 0; void n0;
  for (; k < nodes.length; k++) { const N = nodes[k]; if (N.win || N.lost) continue; if (N.list.length >= deep || nodes.length >= most || clock() - t0 > secs * 1000) { full = false; break; }
    for (const m of all) { const r = await run([...N.list, m]), u = use.get(m); plays++; ticks += r.g.ticks; if (r.bad && !r.g.ended) { u.no++; u.why ||= r.bad; continue; } const w = won(r.p, r.g), s = w ? `won ${N.list.length}` : key(r.p, r.g), old = seen.get(s); if (old === k) { u.nothing++; continue; } u.ok++; if (old !== undefined && !w) { N.next.push(old); continue; } const i = nodes.length; nodes.push({ list: [...N.list, m], next: [], win: w, lost: !w && !!r.g.ended, result: r.g.ended?.result }); if (!w) seen.set(s, i); else wins.push(i); N.next.push(i); }
  }
  // who can still win
  const back = nodes.map(() => []); nodes.forEach((n, i) => n.next.forEach((j) => back[j].push(i))); const can = new Set(wins), q = [...wins]; while (q.length) for (const j of back[q.pop()]) if (!can.has(j)) { can.add(j); q.push(j); }
  const least = wins.length ? Math.min(...wins.map((i) => nodes[i].list.length)) : null, best = wins.filter((i) => nodes[i].list.length === least), dead = full ? nodes.filter((n, i) => !can.has(i) && !n.lost).sort((a, b) => a.list.length - b.list.length) : [];
  return { full, moves: all, use: [...use], nodes: nodes.length, plays, ticks, secs: (clock() - t0) / 1000, least, best: best.map((i) => nodes[i].list), dead: dead.map((n) => n.list), lost: nodes.filter((n) => n.lost).map((n) => ({ list: n.list, result: n.result })), choice: nodes.filter((n) => n.next.length).reduce((a, n) => a + new Set(n.next).size, 0) / Math.max(1, nodes.filter((n) => n.next.length).length) };
}
/** The same in words. */
export function told(r, { goal } = {}) {
  if (r.error) return r.error; const l = [], line = (s) => (s.length ? s.join(" ; ") : "(nothing at all)"); const G = goal ? `(${goal})` : "the game being won"; if (r.least !== null) { l.push(`POSSIBLE: ${G} after ${r.least} move${r.least === 1 ? "" : "s"}, and not with fewer. ${r.best.length > 1 ? `${r.best.length} orders are that short` : "Only one order is that short"}:`); for (const s of r.best.slice(0, 3)) l.push(`  ${line(s)}`); } else l.push(r.full ? `IMPOSSIBLE: with these moves ${G} never comes; everything they lead to was tried` : `NOT FOUND in the time there was: ${G}. Fewer moves, same="EXPRESSION" (what tells two situations apart), or more secs`);
  l.push(`${r.nodes} situations, ${r.choice.toFixed(1)} different ways on from each, ${r.plays} plays in ${r.secs.toFixed(1)} s${r.full ? "; nothing is left to try" : "; NOT everything was tried"}`); if (r.lost.length) l.push(`Lost in ${r.lost.length}, soonest: ${line(r.lost[0].list)} → ${r.lost[0].result}`);
  if (r.full && r.least !== null) l.push(r.dead.length ? `DEAD ENDS: from ${r.dead.length} of ${r.nodes} situations it can no longer be won, though the game goes on. The nearest:\n${r.dead.slice(0, 3).map((s) => `  ${line(s)}`).join("\n")}` : "No dead ends: from everywhere it can still be won"); const never = r.use.filter(([, u]) => !u.ok); if (never.length) l.push(`Never of any use: ${never.slice(0, 8).map(([m, u]) => `${m}${u.no ? ` (not possible: ${u.why})` : " (changes nothing)"}`).join("; ")}`); if (r.best[0]?.length) l.push(`As a test:\n${r.best[0].map((s) => s.split(/\s*;\s*/).map((q) => `  ${q}`).join("\n")).join("\n")}\n  expect ${goal ?? 'ended?.result === "won"'}`); return l.join("\n");
}
