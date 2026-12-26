// What touches, what floats, what runs through something else. Boxes around things lie: a chair under a desk is no
// collision, a blade a finger's breadth off its hilt is not joined. So everything here is measured on the forms.
//
// A model holds hundreds of forms and most of what touches is meant to. Two rules keep the report short: what belongs
// to one thing (a part, or parts of the same smallest group) may overlap as it likes, and what is in order is not
// listed. A group is one thing to everything outside of it; to look inside, name it.

import { ArtDocument } from "../core/document.js";
import { ArtError } from "../core/errors.js";
import { around, inside, pathOf, resolve } from "../core/group.js";
import { FormIn, formsIn, project, readSculpt, Sculpt, solidField, stillPose } from "../core/sculpt.js";
import { cellInfo } from "../core/sculptnode.js";

type V = [number, number, number];
const r1 = (v: number) => +v.toFixed(1) + 0, pt = (v: V) => `(${v.map(r1).join(",")})`, K3 = [0, 1, 2], len = (a: V) => Math.hypot(...a), sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
/** Lies on others or is drawn onto them; hangs and moves by itself. */
const SKIN = /^\S\s+(cover|foliage|coat|hair|line|dot|groove|ridge|crack|wear|strap)\b/, HANGS = /^\S\s+(curtain|cloth|sheet|fan)\b/, FRAME = /^\S\s+(wall|roof|stairs|column|beams|fence|window|door)\b/, SPACE = /room|house|hall|street|village|town|yard|garden|floor|ground|land|scene|area|level|world|island|meadow|shell|walls?\b/, MEANT = /hover|float|orbit|levit|halo|rune|spark|smoke|flame|fire|cloud|bubble|star|magic|aura|ghost|wisp/i;
const THING = /^(bed|chest|table|desk|chair|stool|bench|sofa|wardrobe|cupboard|shelf|bookcase|barrel|crate|box|stove|oven|counter|cabinet|trunk|cart|statue|tree|well|lamp|plant|pot)s?\d*$/;

function world(m: Sculpt) { const o = project(m, stillPose(), [0, 0, 0]), pic = (v: V): V => { const q = project(m, stillPose(), v); return [q[0] - m.ox, m.oy - q[1], q[2]]; }; void o; return pic; }
const formsAll = (doc: ArtDocument, id: number, m: Sculpt) => formsIn(m, stillPose(), cellInfo(doc, doc.get(id).props)).filter((f) => !f.cut && f.lo[0] < 1e8 && f.R > 0);
/** The distance between two forms in units, and the two places that are nearest to each other, in picture space. */
function gapOf(a: FormIn, b: FormIn, S: number): { g: number; p: V; q: V } {
  const down = (f: FormIn, p: V): V => { let q = p; for (let i = 0; i < 6; i++) { const d = f.dist(q); if (d < 0.02) break; const e = 0.25, n: V = [f.dist([q[0] + e, q[1], q[2]]) - f.dist([q[0] - e, q[1], q[2]]), f.dist([q[0], q[1] + e, q[2]]) - f.dist([q[0], q[1] - e, q[2]]), f.dist([q[0], q[1], q[2] + e]) - f.dist([q[0], q[1], q[2] - e])], l = len(n); if (l < 1e-6) break; q = sub(q, mul(n, d / l)); } return q; };
  const seeds = [...a.skin.map((s) => ({ p: s.p, d: b.dist(s.p) - s.r })), ...b.skin.map((s) => ({ p: s.p, d: a.dist(s.p) - s.r }))].sort((u, v) => u.d - v.d).slice(0, 3); let best = { g: 1e9, p: a.c as V, q: b.c as V };
  for (const s of seeds) { let p = s.p as V, q = p; for (let i = 0; i < 10; i++) { p = down(a, q); const w = down(b, p); if (len(sub(w, q)) < 0.02 && i) { q = w; break; } q = w; } const g = Math.max(0, Math.max(len(sub(p, q)), b.dist(p), 0)) / S; if (g < best.g) best = { g, p, q }; if (g < 0.05) break; }
  return best;
}
const says = (t: string) => { const q = t.split(/\s+/); return `${q[0]} ${q[1]}`; };

export interface Loose { /** units of air */ gap: number; text: string; part: number }
/** Pieces that touch nothing that stands or is held. */
export function floating(doc: ArtDocument, id: number, m: Sculpt, all = formsAll(doc, id, m)): Loose[] {
  const S = m.scale, F = all.filter((f) => !SKIN.test(f.text) && f.kind !== "coat" && f.kind !== "line" && f.kind !== "rubble"), tol = Math.max(0.45, 0.6 / S), out: Loose[] = []; if (F.length < 2) return out;
  const free = (i: number) => { const p = m.parts[i]; return !!p.float || around(m.parts, p.name).some((g) => g.float) || MEANT.test(p.name); }, near = (a: FormIn, b: FormIn, r: number) => K3.every((k) => a.lo[k] - r < b.hi[k] && b.lo[k] - r < a.hi[k]);
  const top = F.map((_, i) => i), find = (i: number): number => (top[i] === i ? i : (top[i] = find(top[i])));
  for (let i = 0; i < F.length; i++) for (let k = i + 1; k < F.length; k++) if (find(i) !== find(k) && near(F[i], F[k], tol + 0.3) && gapOf(F[i], F[k], S).g < tol) top[find(i)] = find(k);
  const sets = new Map<number, number[]>(); F.forEach((_, i) => sets.set(find(i), [...(sets.get(find(i)) ?? []), i]));
  const mass = (l: number[]) => l.reduce((t, i) => t + Math.max(F[i].mass, 0.01), 0), L = [...sets.values()].sort((a, b) => mass(b) - mass(a)), low = Math.min(...F.map((f) => f.lo[1])), stood = (l: number[]) => l.some((i) => F[i].lo[1] < Math.max(low, Math.min(0, low + 1)) + 1), total = mass(F.map((_, i) => i));
  const held = L.filter((l, i) => !i || stood(l)), loose = L.filter((l) => !held.includes(l) && !l.every((i) => free(F[i].part)) && mass(l) > 0.0004 * total), rest = new Set(held.flat());
  const seen = new Map<string, { n: number; at: number }>();
  for (const l of loose) {
    let best = { g: 1e9, p: [0, 0, 0] as V, q: [0, 0, 0] as V }, a = l[0], b = -1; const others = F.map((_, i) => i).filter((i) => !l.includes(i)); for (const only of [rest, null]) { for (const i of l) for (const k of others) { if (only && !only.has(k)) continue; const c = Math.hypot(...K3.map((q) => Math.max(0, F[i].lo[q] - F[k].hi[q], F[k].lo[q] - F[i].hi[q]))); if (c > best.g + 0.5) continue; const g = gapOf(F[i], F[k], S); if (g.g < best.g) { best = g; a = i; b = k; } } if (b >= 0) break; } if (b < 0) continue;
    const move = back(m, sub(best.q, best.p)), parts = [...new Set(l.map((i) => F[i].part))], whole = parts.every((p) => F.every((f, i) => f.part !== p || l.includes(i))), P = m.parts[F[a].part], other = m.parts[F[b].part], key = `${F[a].part}:${F[a].line}:${F[b].part}:${F[b].line}`, was = seen.get(key); if (was) { was.n++; continue; } seen.set(key, { n: 1, at: out.length });
    const who = whole ? (parts.length > 1 ? `${parts.slice(0, 3).map((p) => m.parts[p].name).join(", ")}${parts.length > 3 ? ` and ${parts.length - 3} more parts` : ""}` : pathOf(m.parts, P.name)) : `${pathOf(m.parts, P.name)}, line ${F[a].line} (${says(F[a].text)})${l.length > 1 ? ` with ${l.length - 1} form${l.length > 2 ? "s" : ""} on it` : ""}`;
    out.push({ gap: best.g, part: F[a].part, text: `${who} floats: ${r1(best.g)} units of air to ${other === P ? "" : `${other.name}, `}line ${F[b].line} (${says(F[b].text)}). Moving it by ${pt(add(move, mul(move, Math.min(0.5, 0.4 / Math.max(0.2, best.g)))))} joins them` });
  }
  for (const s of seen.values()) if (s.n > 1) out[s.at].text += `; ${s.n} pieces of this line do`;
  // a blade beside its hilt: both may lie on a table, so nothing floats, and still the sword is in two
  for (const a of F) { const d = K3.map((k) => a.hi[k] - a.lo[k]), s = [...d].sort((x, y) => y - x), k = d.indexOf(s[0]); if (free(a.part) || out.some((o) => o.text.includes(`line ${a.line} (`)) || !(a.kind === "blade" || s[0] > 3.5 * s[1])) continue;
    const mates = F.filter((b) => b !== a && b.line !== a.line && (b.part === a.part || (m.parts[a.part].in && m.parts[b.part].in === m.parts[a.part].in && /blade|sword|hilt|grip|handle|guard|shaft|haft|head|tip/.test(m.parts[a.part].name + m.parts[b.part].name)))); if (!mates.length || mates.some((b) => near(a, b, tol + 0.3) && gapOf(a, b, S).g < tol)) continue;
    for (const b of mates) { if (says(b.text) === says(a.text)) continue; const e = K3.map((q) => Math.max(0, a.lo[q] - b.hi[q], b.lo[q] - a.hi[q])); if (!(e[k] > tol && e[k] < 0.35 * s[0] && K3.every((q) => q === k || e[q] < 0.3))) continue; const g = gapOf(a, b, S); if (g.g < tol || g.g > 0.35 * s[0]) continue; const w = back(m, sub(g.q, g.p)); if (Math.abs(w[k]) < 0.85 * len(w)) continue; out.push({ gap: g.g, part: a.part, text: `${pathOf(m.parts, m.parts[a.part].name)}: line ${a.line} (${says(a.text)}) ends ${r1(g.g)} units before line ${b.line} (${says(b.text)}): the two are not joined. Moving it by ${pt(add(w, mul(w, Math.min(0.5, 0.4 / g.g))))} joins them` }); break; } }
  return out.sort((a, b) => b.gap - a.gap);
}
/** A way in picture space → the same way in units of the model. */
function back(m: Sculpt, v: V): V { const pic = world(m), o = pic([0, 0, 0]), E = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V[]).map((e) => sub(pic(e), o)); return E.map((e) => (e[0] * v[0] + e[1] * v[1] + e[2] * v[2]) / (m.scale * m.scale)) as V; }

// --- what runs through what ---
export interface Item { name: string; parts: number[]; forms: FormIn[]; lo: V; hi: V; placed: boolean; hung: boolean; frame: boolean; field?: ((p: V) => number) | null }
/** What stands as one thing in a group, or in the whole model. A group that is a space (a room, a street) is looked into. */
export function itemsOf(m: Sculpt, F: FormIn[], of?: string): Item[] {
  const P = m.parts, out: Item[] = [], isSpace = (n: string) => SPACE.test(n) || P.some((p) => p.in === n && p.lines.some((l) => FRAME.test(l.text)) && P.some((q) => q !== p && q.in === n && q.piece === q.name));
  const visit = (up: string | undefined) => P.forEach((p, i) => { if (p.in !== up) return; if (p.group && isSpace(p.name)) return visit(p.name); const parts = p.group ? inside(P, p.name) : [i], forms = F.filter((f) => parts.includes(f.part) && !SKIN.test(f.text)); if (!forms.length) return; out.push({ name: p.name, parts, forms, lo: K3.map((k) => Math.min(...forms.map((f) => f.lo[k]))) as V, hi: K3.map((k) => Math.max(...forms.map((f) => f.hi[k]))) as V, placed: p.piece === p.name, hung: forms.every((f) => HANGS.test(f.text)) || forms.some((f) => /^\S\s+curtain\b/.test(f.text)), frame: forms.some((f) => FRAME.test(f.text) && !/^\S\s+(window|door)\b/.test(f.text)) || /^(ground|floor|land|meadow|terrain|walls?|shell|room|house|street|road)\d*$/.test(p.name) }); });
  visit(of); return out;
}
const fieldOf = (m: Sculpt, a: Item) => (a.field !== undefined ? a.field : (a.field = solidField({ ...m, lights: undefined, parts: m.parts.map((p, i) => ({ ...p, lines: a.parts.includes(i) ? p.lines.filter((l) => l.text && !SKIN.test(l.text)) : [] })) })));
/** Where two things share space, with the first one moved by d. */
function shared(m: Sculpt, a: Item, b: Item, d: V, fine: boolean): { n: number; lo: V; hi: V } | null {
  const A = fieldOf(m, a), B = fieldOf(m, b); if (!A || !B) return null; const lo: V = [1e9, 1e9, 1e9], hi: V = [-1e9, -1e9, -1e9]; let n = 0, budget = fine ? 24000 : 9000;
  const boxes: { lo: V; hi: V; v: number }[] = []; for (const f of a.forms) for (const g of b.forms) { const l = K3.map((k) => Math.max(f.lo[k] + d[k], g.lo[k])) as V, h = K3.map((k) => Math.min(f.hi[k] + d[k], g.hi[k])) as V; if (K3.every((k) => h[k] - l[k] > 0.3)) boxes.push({ lo: l, hi: h, v: K3.reduce((t, k) => t * (h[k] - l[k]), 1) }); }
  for (const q of boxes.sort((x, y) => y.v - x.v).slice(0, 24)) { const c = K3.map((k) => Math.max(2, Math.min(fine ? 14 : 9, Math.ceil((q.hi[k] - q.lo[k]) / 0.45)))); if ((budget -= c[0] * c[1] * c[2]) < 0) break; for (let i = 0; i < c[0]; i++) for (let j = 0; j < c[1]; j++) for (let k = 0; k < c[2]; k++) { const p = [i, j, k].map((t, e) => q.lo[e] + ((t + 0.5) / c[e]) * (q.hi[e] - q.lo[e])) as V; if (B(p) > (b.hung ? 0.12 : -0.15) || A(sub(p, d)) > (a.hung ? 0.12 : -0.15)) continue; /* cloth is thinner than any tolerance */ n++; for (const e of K3) { lo[e] = Math.min(lo[e], p[e]); hi[e] = Math.max(hi[e], p[e]); } } }
  return n ? { n, lo, hi } : null;
}
export interface Clip { a: string; b: string; /** how far one of them has to move */ by: number; text: string }
export function clipping(doc: ArtDocument, id: number, m: Sculpt, F = formsAll(doc, id, m), of?: string): Clip[] {
  const I = itemsOf(m, F, of).filter((q) => (of ? true : !q.frame)), P = m.parts, out: Clip[] = [], word = (n: string) => n.split("_")[0].replace(/\d+$/, ""), meant = (n: string) => { const p = P.find((q) => q.name === n)!; return !!p.pierce || around(P, n).some((g) => g.pierce); };
  /** it was set onto the other one by a relation: what it does there is meant */
  const rests = (a: Item, b: Item) => { const r = P.find((p) => p.name === a.name)?.rule?.text; const n = r && /\bon=([a-z_]\w*)/i.exec(r)?.[1].toLowerCase(); return !!n && (n === b.name || b.parts.some((i) => P[i].name === n || P[i].lines.some((l) => new RegExp(`\\bname=${n}\\b`, "i").test(l.src ?? l.text)))); };
  const flat = (q: Item) => q.hi[1] - q.lo[1] < 1.6 && Math.min(q.hi[0] - q.lo[0], q.hi[2] - q.lo[2]) > 6, soft = (q: Item) => q.forms.every((f) => /^\S\s+cushion\b/.test(f.text)), thing = (q: Item) => q.placed || THING.test(q.name) || q.name.split("_").some((w) => THING.test(w)), found: { a: Item; b: Item; s: { lo: V; hi: V } }[] = [];
  for (let i = 0; i < I.length; i++) for (let k = i + 1; k < I.length; k++) {
    const a = I[i], b = I[k]; if (!K3.every((q) => a.lo[q] < b.hi[q] - 0.5 && b.lo[q] < a.hi[q] - 0.5) || meant(a.name) || meant(b.name) || flat(a) || flat(b) || rests(a, b) || rests(b, a)) continue;
    if (!of && !((thing(a) || a.hung) && (thing(b) || b.hung)) || (a.hung && b.hung)) continue; if (!a.placed && !b.placed && word(a.name) === word(b.name)) continue; const s = shared(m, a, b, [0, 0, 0], false); if (s) found.push({ a, b, s }); }
  const size = (q: Item) => K3.reduce((t, k) => t * Math.max(0.5, q.hi[k] - q.lo[k]), 1);
  for (const { a: A, b: B, s } of found.slice(0, 12)) { // the smaller one makes way; what hangs stays where it hangs
    const [a, b] = A.hung !== B.hung ? (A.hung ? [B, A] : [A, B]) : size(A) <= size(B) ? [A, B] : [B, A], ways: { d: V; l: number }[] = [];
    for (const u of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]] as V[]) { const k = u.findIndex((v) => v), reach = u[k] > 0 ? b.hi[k] - a.lo[k] : a.hi[k] - b.lo[k]; let lo = 0, hi = reach + 0.3; for (let t = 0; t < 6 && hi - lo > 0.2; t++) { const c = (lo + hi) / 2; if (shared(m, a, b, mul(u, c), false)) lo = c; else hi = c; } ways.push({ d: mul(u, hi), l: hi }); }
    ways.sort((x, y) => x.l - y.l); const need = ways[0].l; if (need < (soft(A) || soft(B) ? 3 : 1) || (ways[0].d[1] && need < Math.min(2, 0.2 * (a.hi[1] - a.lo[1])))) continue; // it sinks in a little, as things do that stand on each other
    const all = I.filter((q) => q !== a && q !== b), walls = of ? [] : itemsOf(m, F).filter((q) => q.frame), good = ways.find((w) => !(w.d[1] && a.placed && a.lo[1] < b.lo[1] + 1) && ![...all, ...walls].some((q) => K3.every((k) => a.lo[k] + w.d[k] < q.hi[k] - 0.5 && q.lo[k] < a.hi[k] + w.d[k] - 0.5) && !shared(m, a, q, [0, 0, 0], false) && shared(m, a, q, w.d, false)));
    const mid = K3.map((k) => (s.lo[k] + s.hi[k]) / 2) as V, at = P.find((p) => p.name === a.name)!; out.push({ a: a.name, b: b.name, by: need, text: `${a.name} and ${b.name} run through each other by ${r1(need)} units, around ${pt(mid)}. ${good ? `Moving ${a.name} by ${pt(good.d)} frees them${at.rule ? " (gap= or spot= on its line)" : at.loc ? `: at=${pt(add(at.loc.v, good.d))}` : ""}${b.hung ? `; or make ${b.name} shorter or narrower` : ""}` : `There is no free place right beside it: make one of them smaller, or move both`}` }); }
  return out.sort((a, b) => b.by - a.by);
}

/** The few worst, for a receipt; the rest is a number. */
export function contactFaults(doc: ArtDocument, id: number, m: Sculpt, most = 3): string[] {
  const l = clipping(doc, id, m).map((q) => q.text); return l.length > most ? [...l.slice(0, most), `${l.length - most} more pairs run through each other: measure what=contacts`] : l;
}
/** measure what=contacts a=SCULPT b=GROUP */
export function measureContacts(doc: ArtDocument, a?: string, b?: string): string {
  const list = [...doc.nodes.values()].filter((n) => n.props.sculpt), id = a ? doc.find(a) : list[0]?.id, m = id === undefined ? null : readSculpt(doc.get(id).props); if (id === undefined || !m) throw new ArtError("measure what=contacts needs a sculpt: a=NAME");
  let F = formsAll(doc, id, m), of: string | undefined; if (b) { const g = resolve(m.parts, b); if (g.group) of = g.name; const pick = new Set(g.group ? inside(m.parts, g.name) : [m.parts.indexOf(g)]); F = F.filter((f) => pick.has(f.part)); if (!F.length) throw new ArtError(`${b} holds no forms`); }
  const up = floating(doc, id, m, F), cut = b && !of ? [] : clipping(doc, id, m, F, of), I = itemsOf(m, F, of), show = (l: string[], n: number) => [...l.slice(0, n).map((t) => `  - ${t}`), ...(l.length > n ? [`  ... and ${l.length - n} more; b=GROUP looks at one group only`] : [])];
  const groups = m.parts.filter((p) => p.group && p.in === of).map((p) => p.name);
  return [`${b ? `${doc.get(id).name}.${b}` : doc.get(id).name}: ${F.length} forms in ${I.length} thing${I.length === 1 ? "" : "s"}, measured on the forms themselves.`, up.length ? `not joined to anything (${up.length}):` : "nothing floats.", ...show(up.map((q) => q.text), 10), ...(b && !of ? [] : [cut.length ? `run through each other (${cut.length}):` : `no two things run through each other${of ? "" : m.place || I.some((q) => q.placed) ? "" : " (parts of one body may)"}.`, ...show(cut.map((q) => q.text), 10)]), ...(!of && groups.length ? [`what overlaps inside one group is not listed; b=${groups.slice(0, 6).join("|")} compares the things in it.`] : []), up.length || cut.length ? "meant that way? `part NAME float` may hang in the air, `part NAME pierce` may run through others." : ""].filter((t) => t).join("\n");
}
