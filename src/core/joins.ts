// Pieces that touch nothing. Everything that is meant to hold together is looked at the way a hand would test it: does
// this hang on something, and does it still when the body moves? A sword that lies on a forearm looks worn in the still
// picture and is left behind at the first swing of the arm, so what only brushes a limb that swings by itself holds
// nothing. What is a little off is drawn up to what is next to it, a post or a rope that ends short goes on until it
// arrives; what is far off is named, with the word that repairs it.

import { ArtError, suggest } from "./errors.js";
import { around, inside, pathOf } from "./group.js";
import { CellInfo, FormIn, formsIn, JOINWORD, Nudge, project, Sculpt, SPose, stillPose, V3 } from "./sculpt.js";

type V = V3;
const K3 = [0, 1, 2], len = (a: V) => Math.hypot(...a), sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const r1 = (v: number) => +v.toFixed(1) + 0, pt = (v: V) => `(${v.map(r1).join(",")})`, says = (t: string) => t.split(/\s+/).slice(0, 2).join(" ");
/** Lies on others or is drawn onto them. Leaves and moss are no less a place to hang on. */
const SKIN = /^\S\s+(cover|coat|hair|line|dot|groove|ridge|crack|wear|strap)\b/, LEAFY = /^\S\s+(foliage|cover)\b/;
export const MEANT = /hover|float|orbit|levit|halo|rune|spark|smoke|flame|fire|cloud|bubble|star|magic|aura|ghost|wisp/i;
const plain = (): CellInfo => ({ finish: "matte" }) as never;

export interface Loose { /** units of air */ gap: number; text: string; part: number; /** opens only while it moves, in this pose or clip */ when?: string; /** the lines it is made of, as part:line */ lines: [number, number][]; /** the way to what is next to it */ move?: V; /** copies of the same line are held where they are: moving it would tear those off */ torn?: true; /** it lies on the mirrored side */ flip?: true; /** it hangs on this joint then */ hang?: string; /** a post or a rope that would get there by going on: part, line, which end, how far */ reach?: { part: number; line: number; i: number; v: V; l: number; name: string } }

/** The distance between two forms in units, and the two places that are nearest to each other, in picture space. */
export function gapOf(a: FormIn, b: FormIn, S: number): { g: number; p: V; q: V } {
  const down = (f: FormIn, p: V): V => { let q = p; for (let i = 0; i < 6; i++) { const d = f.dist(q); if (d < 0.02) break; const e = 0.25, n: V = [f.dist([q[0] + e, q[1], q[2]]) - f.dist([q[0] - e, q[1], q[2]]), f.dist([q[0], q[1] + e, q[2]]) - f.dist([q[0], q[1] - e, q[2]]), f.dist([q[0], q[1], q[2] + e]) - f.dist([q[0], q[1], q[2] - e])], l = len(n); if (l < 1e-6) break; q = sub(q, mul(n, d / l)); } return q; };
  const seeds = [...a.skin.map((s) => ({ p: s.p, d: b.dist(s.p) - s.r })), ...b.skin.map((s) => ({ p: s.p, d: a.dist(s.p) - s.r }))].sort((u, v) => u.d - v.d).slice(0, 3); let best = { g: 1e9, p: a.c as V, q: b.c as V };
  for (const s of seeds) { let p = s.p as V, q = p; for (let i = 0; i < 10; i++) { p = down(a, q); const w = down(b, p); if (len(sub(w, q)) < 0.02 && i) { q = w; break; } q = w; } const g = Math.max(0, Math.max(len(sub(p, q)), b.dist(p), 0)) / S; if (g < best.g) best = { g, p, q }; if (g < 0.05) break; }
  return best;
}
/** The axes of the model in picture space, one unit long. */
function axes(m: Sculpt): V[] { const pic = (v: V): V => { const q = project(m, stillPose(), v); return [q[0] - m.ox, m.oy - q[1], q[2]]; }, o = pic([0, 0, 0]); return ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V[]).map((e) => sub(pic(e), o)); }
/** Joints from one to the other. Up to two apart they move with each other; a forearm swings away from a hip. */
function stepsOf(m: Sculpt): (a: string, b: string) => number {
  const up = new Map(m.joints.map((j) => [j.name, j.parent])), known = new Map<string, number>(), chain = (n: string) => { const l: string[] = []; for (let k: string | undefined = n; k && l.length < 99; k = up.get(k)) l.push(k); return l; };
  return (a, b) => { if (a === b) return 0; const key = `${a}|${b}`; let n = known.get(key); if (n === undefined) { const A = chain(a), B = chain(b), i = A.findIndex((q) => B.includes(q)); n = i < 0 ? 99 : i + B.indexOf(A[i]); known.set(key, n); } return n; };
}
const near = (a: FormIn, b: FormIn, r: number) => K3.every((k) => a.lo[k] - r < b.hi[k] && b.lo[k] - r < a.hi[k]);
const usable = (f: FormIn) => !f.cut && f.lo[0] < 1e8 && f.R > 0 && !SKIN.test(f.text) && f.kind !== "coat" && f.kind !== "line" && f.kind !== "rubble";
export const solidForms = (m: Sculpt, pose: SPose = stillPose(), info: (l: string) => CellInfo = plain) => formsIn(m, pose, info).filter((f) => !f.cut && f.lo[0] < 1e8 && f.R > 0);
/** How high the uppermost skin lies over a place on the floor; below everything where there is nothing. */
export function topOf(m: Sculpt, F = solidForms(m)): (x: number, z: number) => number {
  const E = axes(m), S = m.scale, hi = Math.max(...F.map((f) => f.hi[1])) + 0.5, lo = Math.min(...F.map((f) => f.lo[1])); return (x, z) => { const near = F.filter((f) => x > f.lo[0] - 0.2 && x < f.hi[0] + 0.2 && z > f.lo[2] - 0.2 && z < f.hi[2] + 0.2); let y = hi; for (let n = 0; n < 80 && y > lo && near.length; n++) { const p = add(add(mul(E[0], x), mul(E[1], y)), mul(E[2], z)), d = Math.min(...near.map((f) => f.dist(p))) / S; if (d < 0.06) return y; y -= Math.max(0.05, d * 0.9); } return -Infinity; };
}
/** a form moved by d, without building it anew */
const moved = (f: FormIn, d: V, u: V): FormIn => ({ ...f, c: add(f.c, d), lo: add(f.lo, u), hi: add(f.hi, u), skin: f.skin.map((s) => ({ p: add(s.p, d), r: s.r })), dist: (p) => f.dist(sub(p, d)) });

/** Pieces that touch nothing that stands or is held. With frames also what comes off in them. */
export function looseIn(m: Sculpt, all: FormIn[] = solidForms(m), frames: { name: string; pose: SPose }[] = []): Loose[] {
  const S = m.scale, F = all.filter(usable), tol = Math.max(0.45, 0.6 / S), out: Loose[] = []; if (F.length < 2) return out;
  const E = axes(m), pic = (u: V): V => add(add(mul(E[0], u[0]), mul(E[1], u[1])), mul(E[2], u[2])), back = (v: V): V => E.map((e) => (e[0] * v[0] + e[1] * v[1] + e[2] * v[2]) / (S * S)) as V;
  const free = (i: number) => { const p = m.parts[i]; return !!p.float || around(m.parts, p.name).some((g) => g.float) || MEANT.test(p.name); }, steps = stepsOf(m), body = !m.place && m.joints.length > 3 && !m.parts.some((p) => p.piece);
  const low = Math.min(...F.map((f) => f.lo[1])), high = Math.max(...F.map((f) => f.hi[1])), H = Math.max(high - low, ...[0, 2].map((k) => Math.max(...F.map((f) => f.hi[k])) - Math.min(...F.map((f) => f.lo[k])))), mass = (l: number[]) => l.reduce((t, i) => t + Math.max(F[i].mass, 0.01), 0), total = mass(F.map((_, i) => i));
  /** they touch at p: does the one carry the other there? */
  const mates = (a: FormIn, b: FormIn, p: V) => !body || steps(a.on(p), b.on(p)) <= 2;
  // --- at rest ---
  const pairs: { i: number; k: number; hard: boolean }[] = [], top = F.map((_, i) => i), find = (i: number): number => (top[i] === i ? i : (top[i] = find(top[i]))), brushed = new Map<number, string>();
  for (let i = 0; i < F.length; i++) for (let k = i + 1; k < F.length; k++) { if (find(i) === find(k) && !frames.length) continue; if (!near(F[i], F[k], tol + 0.3)) continue; const leafy = LEAFY.test(F[i].text) || LEAFY.test(F[k].text), one = F[i].joint === F[k].joint && F[i].on === F[k].on; if (find(i) === find(k) && one) continue; const g = gapOf(F[i], F[k], S); if (g.g >= (leafy ? Math.max(tol, 1.5) : tol)) continue; const a = F[i].on(g.p), b = F[k].on(g.p); if (!mates(F[i], F[k], g.p)) { brushed.set(i, b); brushed.set(k, a); continue; } pairs.push({ i, k, hard: a === b }); top[find(i)] = find(k); }
  // --- in motion: only what is held by a neighbor joint can come off ---
  let when: Map<number, string> | undefined;
  if (frames.length && body) {
    const T = F.map((_, i) => i), get = (i: number): number => (T[i] === i ? i : (T[i] = get(T[i]))); for (const p of pairs) if (p.hard) T[get(p.i)] = get(p.k);
    let left = pairs.filter((p) => !p.hard && get(p.i) !== get(p.k)); const lost = new Map<string, string>();
    for (const f of frames) { if (!left.length) break; const G = solidForms(m, f.pose).filter(usable); if (G.length !== F.length) continue; left = left.filter((p) => { const a = G[p.i], b = G[p.k]; if (gapOf(a, b, S).g < Math.max(tol * 2, 0.012 * H)) return true; lost.set(`${p.i}:${p.k}`, f.name); return false; }); }
    for (const p of left) T[get(p.i)] = get(p.k); when = new Map(); for (const p of pairs) { const n = lost.get(`${p.i}:${p.k}`); if (n && get(p.i) !== get(p.k)) { when.set(get(p.i), n); when.set(get(p.k), n); } } F.forEach((_, i) => (top[i] = get(i)));
  }
  const sets = new Map<number, number[]>(); F.forEach((_, i) => sets.set(find(i), [...(sets.get(find(i)) ?? []), i]));
  const L = [...sets.values()].sort((a, b) => mass(b) - mass(a)), hi = (l: number[]) => Math.max(...l.map((i) => F[i].hi[1])), lo = (l: number[]) => Math.min(...l.map((i) => F[i].lo[1]));
  // what stands on the ground needs nothing else; next to a body only what lies flat on it does
  const stood = (l: number[]) => lo(l) < Math.max(low, Math.min(0, low + 1)) + 1 && (!body || hi(l) - lo(l) < 0.12 * H || mass(l) > 0.2 * total);
  /** feet under a robe or a skirt: the hem covers what holds them */
  const under = (l: number[]) => lo(l) < low + 0.08 * H && hi(l) - lo(l) < 0.2 * H && F.some((f, i) => !l.includes(i) && f.hi[1] > hi(l) + 0.1 * H && f.lo[1] < hi(l) + 0.12 * H && l.some((q) => K3.every((k) => k === 1 || (F[q].c3[k] > f.lo[k] && F[q].c3[k] < f.hi[k]))));
  /** a figure over its plinth: what stands on the ground stays, and the figure comes down to it */
  const base = !body ? lo(L[0]) > low + 1 && L.slice(1).some((l) => lo(l) < low + 1 && l.some((q) => L[0].some((g) => K3.every((k) => k === 1 || (F[q].lo[k] < F[g].hi[k] && F[q].hi[k] > F[g].lo[k]))))) : lo(L[0]) > low + 1 && L.slice(1).some((l) => lo(l) < low + 1 && mass(l) > 0.03 * total && !under(l) && l.some((q) => K3.every((k) => k === 1 || (F[q].lo[k] < F[L[0][0]].c3[k] && F[q].hi[k] > F[L[0][0]].c3[k]))));
  const held = L.filter((l, i) => (!i && !base) || (base && i && lo(l) < low + 1) || stood(l) || (m.joints.length > 3 && under(l))), loose = L.filter((l) => !held.includes(l) && !l.every((i) => free(F[i].part)) && mass(l) > 0.0004 * total), rest = held.flat();
  // a hilt a hair off its scabbard: one thing, and it goes one way
  for (let i = 0; i < loose.length; i++) for (let k = i + 1; k < loose.length; k++) { const [a, b] = [loose[i], loose[k]], j = F[a[0]].joint; if (F[a[0]].part !== F[b[0]].part || ![...a, ...b].every((q) => F[q].joint === j) || (!body && rest.some((q) => F[q].joint === j))) continue; if (a.some((x) => b.some((y) => near(F[x], F[y], Math.max(1.5, 0.02 * H)) && gapOf(F[x], F[y], S).g < Math.max(1.5, 0.02 * H)))) { a.push(...b); loose.splice(k, 1); k = i; } }
  const seen = new Map<string, { n: number; at: number }>();
  for (const l of loose) {
    let best = { g: 1e9, p: [0, 0, 0] as V, q: [0, 0, 0] as V }, a = l[0], b = -1; const others = F.map((_, i) => i).filter((i) => !l.includes(i)), want = joinOf(m, F[l[0]].part, l.map((i) => F[i]));
    const hosts = want ? others.filter((k) => want(F[k])) : []; for (const only of [hosts, rest, others]) { for (const i of l) for (const k of only) { if (l.includes(k)) continue; const c = Math.hypot(...K3.map((q) => Math.max(0, F[i].lo[q] - F[k].hi[q], F[k].lo[q] - F[i].hi[q]))); if (c > best.g + 0.5) continue; const g = gapOf(F[i], F[k], S); if (g.g < best.g && (want || mates(F[i], F[k], g.p))) { best = g; a = i; b = k; } } if (b >= 0) break; } if (b < 0) continue;
    // straight ways first: a shortest way under a roof runs askew, and nobody builds like that
    const mine = l.map((i) => F[i]), to = (hosts.length ? hosts : held.some((h) => h.includes(b)) ? rest : others).filter((k) => !l.includes(k)), short = back(sub(best.q, best.p)); let move = mul(short, (best.g + 0.45) / Math.max(0.1, len(short)));
    { let far = 2.6 * best.g + 1; for (const u of [[0, -1, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as V[]) { let t = 0, ok = false; const line = mine.filter((f) => to.some((k) => K3.every((q) => (u[q] ? (u[q] > 0 ? F[k].hi[q] > f.lo[q] && F[k].lo[q] < f.hi[q] + far : F[k].lo[q] < f.hi[q] && F[k].hi[q] > f.lo[q] - far) : f.lo[q] < F[k].hi[q] && F[k].lo[q] < f.hi[q])))); if (!line.length) continue;
        for (let n = 0; n < 14 && t < far; n++) { let g = 1e9; const d = pic(mul(u, t)); for (const f of line) { const w = moved(f, d, mul(u, t)); for (const k of to) { const c = Math.hypot(...K3.map((q) => Math.max(0, w.lo[q] - F[k].hi[q], F[k].lo[q] - w.hi[q]))); if (c < g) { const h = gapOf(w, F[k], S); if (h.g < g && mates(f, F[k], h.p)) g = h.g; } } } if (g < 0.08) { ok = true; break; } t += g; } if (ok && t < far) { move = mul(u, t + Math.min(0.6, 0.35 + 0.02 * H)); far = t * (u[1] < 0 ? 0.75 : 0.95); } } }
    // or a post, a rope, a chain that points at it goes on until it is there
    let reach: Loose["reach"]; for (const [from, goal] of [[rest.map((i) => F[i]), mine], [mine, rest.map((i) => F[i])]] as const) for (const f of from) for (const [i, e] of (/^\S\s+limb\b/.test(f.text) ? f.ends ?? [] : []).entries()) { const u = back(e.d), n = len(u) || 1; if (Math.abs(u[1]) < 0.85 * n || (reach && reach.l < 1)) continue; const line = goal.filter((g) => [0, 2].every((k) => e.p && f.lo[k] < g.hi[k] + 1 && g.lo[k] < f.hi[k] + 1)); if (!line.length) continue; let t = 0, ok = false, p = e.p; const most = 0.3 * H * S; for (let k = 0; k < 24 && t < most; k++) { const g = Math.min(...line.map((q) => q.dist(p))); if (g < 0.78 * e.r) { ok = true; break; } t += Math.max(0.05, g - 0.74 * e.r); p = add(e.p, mul(e.d, t)); } if (!ok) continue; const go = t + 0.05 * S, v = back(mul(e.d, go)); if (!reach || go / S < reach.l) reach = { part: f.part, line: f.line, i: i ? -1 : 0, v, l: go / S, name: says(f.text) }; }
    const parts = [...new Set(l.map((i) => F[i].part))], whole = parts.every((p) => F.every((f, i) => f.part !== p || l.includes(i))), P = m.parts[F[a].part], other = m.parts[F[b].part], key = `${F[a].part}:${F[a].line}:${F[b].part}:${F[b].line}`, was = seen.get(key); if (was) { was.n++; if (reach && !out[was.at].reach) out[was.at].reach = reach; continue; } seen.set(key, { n: 1, at: out.length });
    const name = whole ? (parts.length > 1 ? `${parts.slice(0, 3).map((p) => m.parts[p].name).join(", ")}${parts.length > 3 ? ` and ${parts.length - 3} more parts` : ""}` : pathOf(m.parts, P.name)) : `${pathOf(m.parts, P.name)}, line ${F[a].line} (${says(F[a].text)})${l.length > 1 ? ` with ${l.length - 1} form${l.length > 2 ? "s" : ""} on it` : ""}`, to2 = `${other === P ? "" : `${other.name}, `}line ${F[b].line} (${says(F[b].text)})`, clip = when && l.map((i) => when!.get(find(i))).find(Boolean), brush = !clip && l.map((i) => brushed.get(i)).find(Boolean);
    out.push({ gap: best.g, part: F[a].part, ...(clip ? { when: clip } : {}), ...(F.some((f, i) => !l.includes(i) && rest.includes(i) && l.some((q) => F[q].part === f.part && F[q].line === f.line)) ? { torn: true as const } : {}), ...(F[a].side < 0 ? { flip: true as const } : {}), lines: [...new Set(l.map((i) => `${F[i].part}:${F[i].line}`))].map((q) => q.split(":").map(Number) as [number, number]), move, ...(body && !F[a].side && new Set(l.map((i) => F[i].joint)).size === 1 && steps(F[a].joint, F[b].on(best.q)) > 2 ? { hang: F[b].on(best.q) } : {}), ...(reach ? { reach } : {}),
      text: `${name} floats: ${clip ? `it comes off ${to2} in ${clip}` : `${r1(best.g)} units of air to ${to2}`}${brush ? `; it only brushes ${brush}, which swings away from it` : ""}. Moving it by ${pt(move)} joins them` });
  }
  for (const s of seen.values()) if (s.n > 1) out[s.at].text += `; ${s.n} pieces of this line do`;
  // a blade beside its hilt: both may lie on a table, so nothing floats, and still the sword is in two
  for (const a of F) { const d = K3.map((k) => a.hi[k] - a.lo[k]), s = [...d].sort((x, y) => y - x), k = d.indexOf(s[0]); if (free(a.part) || out.some((o) => o.text.includes(`line ${a.line} (`)) || !(a.kind === "blade" || s[0] > 3.5 * s[1])) continue;
    const mates2 = F.filter((b) => b !== a && b.line !== a.line && (b.part === a.part || (m.parts[a.part].in && m.parts[b.part].in === m.parts[a.part].in && /blade|sword|hilt|grip|handle|guard|shaft|haft|head|tip/.test(m.parts[a.part].name + m.parts[b.part].name)))); if (!mates2.length || mates2.some((b) => near(a, b, tol + 0.3) && gapOf(a, b, S).g < tol)) continue;
    for (const b of mates2) { if (says(b.text) === says(a.text)) continue; const e = K3.map((q) => Math.max(0, a.lo[q] - b.hi[q], b.lo[q] - a.hi[q])); if (!(e[k] > tol && e[k] < 0.35 * s[0] && K3.every((q) => q === k || e[q] < 0.3))) continue; const g = gapOf(a, b, S); if (g.g < tol || g.g > 0.35 * s[0]) continue; const w = back(sub(g.q, g.p)); if (Math.abs(w[k]) < 0.85 * len(w)) continue; const move = add(w, mul(w, Math.min(0.5, 0.4 / g.g))); out.push({ gap: g.g, part: a.part, lines: [[a.part, a.line]], move, text: `${pathOf(m.parts, m.parts[a.part].name)}: line ${a.line} (${says(a.text)}) ends ${r1(g.g)} units before line ${b.line} (${says(b.text)}): the two are not joined. Moving it by ${pt(move)} joins them` }); break; } }
  return out.sort((a, b) => b.gap - a.gap);
}

/** What a join=NAME stands for: a part, a group, a line with that name, a letter, a joint. */
function wanted(m: Sculpt, ref: string, line: number): (f: FormIn) => boolean {
  const n = ref.toLowerCase(), i = m.parts.findIndex((p) => p.name === n); if (i >= 0) { const l = m.parts[i].group ? inside(m.parts, n) : [i]; return (f) => l.includes(f.part); }
  const named = m.parts.flatMap((p, k) => p.lines.filter((l) => new RegExp(`\\sname=${n}(\\s|$)`, "i").test(l.src ?? l.text)).map((l) => `${k}:${l.line}`)); if (named.length) return (f) => named.includes(`${f.part}:${f.line}`);
  if (ref.length === 1 && m.parts.some((p) => p.lines.some((l) => l.text[0] === ref))) return (f) => f.letter === ref;
  if (m.joints.some((j) => j.name === n || j.name === `${n}_l`)) return (f) => f.joint === n || f.joint === `${n}_l` || f.joint === `${n}_r`;
  throw new ArtError(`line ${line}: nothing here is called "${ref}"`, { suggestions: suggest(n, [...m.parts.map((p) => p.name), ...m.joints.map((j) => j.name)]), hint: "join=NAME and reach=NAME take a part, a group, a line with name=, a letter or a joint; the bare word takes what is nearest" });
}
const WORD = /\s(join|reach)(?:=(\S+))?(?=\s|$)/i, wordOf = (t: string, w: string) => { const q = [...t.matchAll(new RegExp(WORD, "gi"))].find((k) => k[1].toLowerCase() === w); return q ? q[2] ?? "" : undefined; };
function joinOf(m: Sculpt, part: number, l: FormIn[]): ((f: FormIn) => boolean) | undefined { const P = m.parts[part], up = [P, ...around(m.parts, P.name)].find((p) => p.join !== undefined), t = l.map((f) => m.parts[f.part].lines.find((q) => q.line === f.line)?.text ?? "").map((q) => wordOf(q, "join")).find((q) => q !== undefined), n = t ?? up?.join; return n ? wanted(m, n, l[0].line) : undefined; }

/** The frames to look at when a model has poses and clips. */
export function framesOf(poses: Record<string, SPose>, clips: Record<string, { frames: number }>, at: (name: string, f: number) => SPose, most = 12): { name: string; pose: SPose }[] {
  const C = Object.entries(clips).slice(0, 8), each = Math.max(1, Math.min(4, Math.floor(most / Math.max(1, C.length)))); return [...C.flatMap(([n, c]) => Array.from({ length: Math.min(each, c.frames) }, (_, i) => { const f = Math.round(((i + 0.5) * (c.frames - 1)) / Math.min(each, c.frames)); return { name: `${n}, frame ${f}`, pose: at(n, f) }; })), ...(C.length ? [] : Object.entries(poses).slice(0, most).map(([name, pose]) => ({ name, pose })))];
}

/** Draws up what hangs in the air and says so. The lines keep what the author wrote; the shift stands beside them. */
export function joinUp(m: Sculpt, frames: { name: string; pose: SPose }[] = []): { said: string[]; left: Loose[] } {
  const said: string[] = []; for (const p of m.parts) p.lines = p.lines.map(({ nudge: _n, ...l }) => l); const P = m.parts, local = (i: number, v: V): V => { let d = 0; for (let k = P[i].piece && m.joints.find((j) => j.name === P[i].piece); k; k = m.joints.find((j) => k && j.name === k.parent)) d += k.turned ?? 0; const a = (-d * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return d ? [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c] : v; };
  const put = (i: number, line: number, g: Nudge) => { P[i].lines = P[i].lines.map((l) => (l.line !== line ? l : { ...l, nudge: { ...l.nudge, ...g, ...(g.v ? { v: l.nudge?.v ? add(l.nudge.v, g.v) : g.v } : {}) } })); }, tidy = (v: V): V => v.map((q) => +q.toFixed(2) + 0) as V;
  for (const p of P) for (const l of p.lines) { const r = wordOf(l.text, "reach"); if (r !== undefined && !/^\S\s+limb\b/.test(l.text)) throw new ArtError(`line ${l.line}: reach makes a limb go on until it touches something; this is a ${l.text.split(/\s+/)[1]}`, { hint: "for other forms: join, which moves the whole line" }); }
  // said outright: this end goes on until it arrives
  const spoken = P.flatMap((p, i) => p.lines.flatMap((l) => { const r = wordOf(l.text, "reach"); return r === undefined ? [] : [{ i, l, r }]; }));
  if (spoken.length) { const F = solidForms(m).filter(usable), E = axes(m), S = m.scale, back = (v: V): V => E.map((e) => (e[0] * v[0] + e[1] * v[1] + e[2] * v[2]) / (S * S)) as V, size = Math.max(...K3.map((k) => Math.max(...F.map((f) => f.hi[k])) - Math.min(...F.map((f) => f.lo[k]))));
    for (const { i, l, r } of spoken) { const own = F.filter((f) => f.part === i && f.line === l.line), goal = F.filter((f) => !own.includes(f) && (!r || wanted(m, r, l.line)(f))); let best: { v: V; i: number; l: number } | undefined;
      for (const f of own) for (const [k, e] of (f.ends ?? []).entries()) { if (goal.some((g) => g.dist(e.p) < 0.78 * e.r)) { if (r) best = { v: [0, 0, 0], i: 0, l: 0 }; continue; } let t = 0, p = e.p, ok = false; for (let n = 0; n < 60 && t < 0.8 * size * S; n++) { const g = Math.min(...goal.map((q) => q.dist(p))); if (g < 0.78 * e.r) { ok = true; break; } t += Math.max(0.05, g - 0.74 * e.r); p = add(e.p, mul(e.d, t)); } if (ok && (!best || t / S < best.l) && (f === own[0] || !best || best.i === (k ? -1 : 0))) best = { v: back(mul(e.d, t + 0.05 * S)), i: k ? -1 : 0, l: t / S }; }
      if (!best) throw new ArtError(`line ${l.line}: neither end of this limb points at ${r || "anything"}: it would go on for ever`, { hint: "a limb goes on straight, the way its last two points show" }); if (best.l) { put(i, l.line, { end: { i: best.i, v: tidy(local(i, best.v)) } }); said.push(`line ${l.line} (${says(l.text)}) goes on by ${r1(best.l)} units until it touches ${r || "what is there"}`); } } }
  if (m.join === "off" && !P.some((p) => p.join !== undefined || p.lines.some((l) => WORD.test(l.text)))) return { said, left: looseIn(m, solidForms(m), frames) };
  // said outright: this belongs to that, whatever else it touches, and it hangs where that hangs
  const asks = P.flatMap((p, i) => (p.join ? [{ name: p.name, ref: p.join, line: p.lines[0]?.line ?? 0, lines: (p.group ? inside(P, p.name) : [i]).flatMap((k) => P[k].lines.map((l): [number, number] => [k, l.line])) }] : p.group ? [] : p.lines.flatMap((l) => { const w = wordOf(l.text, "join"); return w ? [{ name: `line ${l.line} (${says(l.text)})`, ref: w, line: l.line, lines: [[i, l.line]] as [number, number][] }] : []; })));
  for (const a of asks) { const F = solidForms(m).filter((f) => usable(f) || LEAFY.test(f.text)), own = F.filter((f) => a.lines.some(([i, l]) => f.part === i && f.line === l)), hit = wanted(m, a.ref, a.line), host = F.filter((f) => !own.includes(f) && hit(f)), S = m.scale; if (!own.length) continue; if (!host.length) throw new ArtError(`line ${a.line}: ${a.ref} holds no solid form that ${a.name} could be joined to`);
    let best = { g: 1e9, p: [0, 0, 0] as V, q: [0, 0, 0] as V }, to = host[0]; for (const f of own) for (const h of host) { const g = gapOf(f, h, S); if (g.g < best.g) { best = g; to = h; } } const E = axes(m), d = sub(best.q, best.p), w = E.map((e) => (e[0] * d[0] + e[1] * d[1] + e[2] * d[2]) / (S * S)) as V, go = best.g > 0.3 ? mul(w, (best.g + 0.4) / best.g) : ([0, 0, 0] as V), turned = m.joints.some((j) => j.turned || j.az), on = to.on(best.q), hang = !turned && own.every((f) => f.joint === own[0].joint) && own[0].joint !== on ? on : undefined;
    if (best.g > 0.3 || hang) { for (const [i, l] of a.lines) put(i, l, { ...(best.g > 0.3 ? { v: tidy(local(i, go)) } : {}), ...(hang ? { hang } : {}) }); said.push(`${a.name} ${best.g > 0.3 ? `moved by ${pt(go)} ` : ""}${best.g > 0.3 && hang ? "and " : ""}${hang ? `hangs on ${hang} with ` : "until it touches "}${a.ref}`); } }
  let left: Loose[] = []; const body = !m.place && m.joints.length > 3 && !P.some((p) => p.piece);
  for (let round = 0; round < 4; round++) {
    const F = solidForms(m); left = looseIn(m, F, frames); if (!left.length || m.join === "off" || round === 3) break; const U = F.filter(usable), H = Math.max(...K3.map((k) => Math.max(...U.map((f) => f.hi[k])) - Math.min(...U.map((f) => f.lo[k])))); let n = 0; const ends = new Set<string>();
    for (const q of left) { const asked = m.join === "all" || q.lines.some(([i, l]) => WORD.test(P[i].lines.find((k) => k.line === l)?.text ?? "") || [P[i], ...around(P, P[i].name)].some((g) => g.join !== undefined)), ruled = q.lines.some(([i]) => P[i].rule), name = q.text.split(/ floats:| ends /)[0];
      if (q.reach && q.reach.l < (asked ? 0.35 : body ? 0 : 0.25) * H && !q.when) { const R = q.reach, key = `${R.part}:${R.line}`; if (!ends.has(key)) { ends.add(key); n++; put(R.part, R.line, { end: { i: R.i, v: tidy(add(local(R.part, R.v), P[R.part].lines.find((l) => l.line === R.line)?.nudge?.end?.v ?? [0, 0, 0])) } }); said.push(`${name} hung in the air: line ${R.line} (${R.name}) goes on by ${r1(R.l)} units and holds it`); } continue; }
      if (!q.move || q.torn || (ruled && !asked)) continue; const l = len(q.move), side = Math.hypot(q.move[0], q.move[2]) > 0.5 * l; if (!asked && Math.min(l, q.gap) > Math.max(0.8, (side && m.place ? 0.045 : 0.055) * H)) continue; n++; for (const [i, line] of q.lines) put(i, line, { v: tidy(local(i, q.flip ? [q.move[0], q.move[1], -q.move[2]] : q.move)), ...(q.hang ? { hang: q.hang } : {}) }); said.push(`${name} ${q.when ? `came off in ${q.when.split(",")[0]}` : `stood ${r1(q.gap)} units off`} and was moved by ${pt(q.move)}${q.hang ? `, to hang on ${q.hang}` : ""}`); }
    if (!n) break;
  }
  return { said, left };
}
export const hasJoinWord = (t: string) => new RegExp(JOINWORD.source, "i").test(t);

/** Small forms of another color that lie (nearly) whole inside what they were meant to sit on. In the picture a dot of
 *  them may still show; the model has only the skin of their host there. Says how far out they have to go. */
export function sunkIn(m: Sculpt, all: FormIn[] = solidForms(m)): string[] {
  const S = m.scale, F = all.filter((f) => usable(f) && f.kind !== "foliage"), out: string[] = [], big = Math.max(0, ...F.map((f) => f.R)), dirs: V[] = []; for (let i = 0; i < 26; i++) { const y = 1 - (2 * i + 1) / 26, r = Math.sqrt(1 - y * y), a = i * 2.39996; dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  const said = new Set<number>(), E = axes(m); // boxes lie along the axes of the model, distances are asked in those of the eye
  // points of its skin whatever its form: from all around its box to the nearest skin
  const skin = (f: FormIn): V[] => { const h = [0, 1, 2].map((k) => (f.hi[k] - f.lo[k]) * 0.6 + 0.2) as V, e = 0.05 * S; return dirs.map((d) => { let p = f.c; E.forEach((a, k) => { p = add(p, mul(a, (d[k] * h[k]) / S)); }); for (let i = 0; i < 6; i++) { const g = f.dist(p); if (Math.abs(g) < 0.05 * S) break; const n = [0, 1, 2].map((k) => { const q = [...p] as V; q[k] += e; return (f.dist(q) - g) / e; }) as V, l = len(n); if (l < 1e-6) break; p = add(p, mul(n, -g / l)); } return p; }); };
  for (const f of F) { if (f.R > 0.5 * big || said.has(f.line)) continue; const by = F.filter((h) => h.letter !== f.letter && h.line < f.line && h.R > 2 * f.R && near(f, h, 0)); if (!by.length) continue; // written after its host: a detail put on it; before it: a filling
    let top = -1e9, at = f.c, of = by[0]; for (const p of skin(f)) { let g = 1e9, h = by[0]; for (const b of by) { const q = b.dist(p); if (q < g) { g = q; h = b; } } if (g > top) { top = g; at = p; of = h; if (top / S >= 0.45) break; } }
    if (top / S >= 0.45) continue; said.add(f.line); const d = sub(at, f.c), v = E.map((e) => (e[0] * d[0] + e[1] * d[1] + e[2] * d[2]) / (S * S)) as V, l = len(v) || 1, go = mul(v, (0.55 * l + Math.max(0, -top / S)) / l);
    out.push(`line ${f.line} (${says(f.text)}) ${top <= 0 ? "lies wholly inside" : `stands only ${r1(top / S)} units out of`} line ${of.line} (${says(of.text)}): a model does not show it. Out by about ${pt(go)}, or put it on the skin: (JOINT@up,...)`); }
  return out;
}
