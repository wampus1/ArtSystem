// Things made of things. A room holds a desk, the desk holds a lamp and a drawer, the drawer holds a key; a knight
// wears an armor, the armor is a helmet and a breastplate. A group is a part without lines of its own: what lies in
// it says in=GROUP. If the group has a place, it is a joint, and all it holds is measured from there and goes with it.

import { ArtError, suggest } from "./errors.js";
import type { Sculpt, SJoint, SPart, V3 } from "./sculpt.js";

export const isGroup = (p: SPart) => !!p.group;
/** Everything inside a group, however deep, as places in s.parts; not the group itself. */
export function inside(parts: SPart[], name: string): number[] {
  const got = new Set([name]), l: number[] = []; for (let more = true; more; ) { more = false; parts.forEach((p, i) => { if (p.in && got.has(p.in) && !l.includes(i)) { l.push(i); got.add(p.name); more = true; } }); } return l.sort((a, b) => a - b);
}
/** The groups around a part, from the nearest outward. */
export function around(parts: SPart[], name: string | undefined): SPart[] { const l: SPart[] = []; let q = parts.find((p) => p.name === name)?.in; while (q) { const g = parts.find((p) => p.group && p.name === q); if (!g || l.includes(g)) break; l.push(g); q = g.in; } return l; }
/** The nearest group around it that has a place, or -1. */
export function carrier(parts: SPart[], i: number): number { const g = around(parts, parts[i].name).find((p) => p.piece === p.name); return g ? parts.indexOf(g) : -1; }
export const pathOf = (parts: SPart[], name: string): string => [name, ...around(parts, name).map((g) => g.name)].reverse().join(".");
/** "room.desk.lamp" or just "lamp" → the part or group. */
export function resolve(parts: SPart[], ref: string): SPart {
  const w = ref.toLowerCase().split("."), last = w[w.length - 1], fits = (name: string) => parts.find((p) => p.name === name && w.slice(0, -1).every((n) => around(parts, name).some((g) => g.name === n))), q = fits(last) ?? aliases(parts, w).map(fits).find((p) => p);
  if (!q) throw new ArtError(`there is no part or group "${ref}"`, { suggestions: suggest(last, parts.map((p) => p.name)), hint: `there are: ${parts.slice(0, 24).map((p) => pathOf(parts, p.name)).join(", ")}` }); return q;
}
/** In a copied group the lamp of desk2 is called desk2_lamp; "desk2.lamp" means that one. */
export function aliases(parts: SPart[], w: string[]): string[] { const last = w[w.length - 1], l: string[] = []; for (const n of w.slice(0, -1)) for (const g of [n, ...around(parts, n).map((q) => q.name)]) l.push(`${g}_${last}`); return l; }
/** What stands as one thing: a placed part, or a placed group with all it carries, less what has a place of its own in it. */
export function units(parts: SPart[]): { name: string; own: number[]; all: number[] }[] { return parts.flatMap((p, i) => (p.piece !== p.name ? [] : [{ name: p.name, own: parts.flatMap((q, k) => (k === i || q.piece === p.name ? [k] : [])), all: [i, ...inside(parts, p.name)] }])); }
/** What hide= switches off. */
export function hiddenParts(s: Sculpt): Set<string> { const h = new Set<string>(); for (const n of s.hidden ?? []) { h.add(n); for (const i of inside(s.parts, n)) h.add(s.parts[i].name); } return h; }

/** Parents before children, and no group inside itself. */
export function ordered(parts: SPart[], joints: SJoint[]): { parts: SPart[]; joints: SJoint[] } {
  for (const p of parts) { let q = p.in, n = 0; while (q) { if (q === p.name || n++ > 40) throw new ArtError(`${p.name} would lie inside itself`); const g = parts.find((k) => k.name === q); if (!g?.group) throw new ArtError(`in=${q}: there is no group "${q}"${g ? ` (${q} is a part: a group is made with a line \`group ${q}\`)` : ""}`, { suggestions: suggest(q, parts.filter(isGroup).map((k) => k.name)) }); q = g.in; } }
  for (const p of parts) { // what lies in a placed group is carried by it
    const c = carrier(parts, parts.indexOf(p)); if (p.piece === p.name) continue; const now = c >= 0 && !p.group ? parts[c].name : undefined; if (now) p.piece = now; else delete p.piece;
  }
  const by = new Map(joints.map((j) => [j.name, j])), out: SJoint[] = [], open = new Set<string>();
  const put = (j: SJoint) => { if (out.includes(j)) return; if (open.has(j.name)) throw new ArtError(`joint ${j.name} hangs on itself`); open.add(j.name); if (j.parent) { const u = by.get(j.parent); if (u) put(u); } open.delete(j.name); out.push(j); };
  const root = joints[0]; if (root) put(root); joints.forEach(put); return { parts, joints: out };
}

const KEYED = "name|on|in|against|below|align|beside|before|at|through|to|parent|like|rod";
/** The same line with other names: in relations, in the first place of a tuple, and as the name of an opening. */
export function renamed(t: string, names: Map<string, string>): string {
  const sub = (w: string) => w.replace(/[a-z_][a-z0-9_]*/gi, (n) => names.get(n.toLowerCase()) ?? n), first = (w: string) => w.replace(/^([a-z_][a-z0-9_]*)/i, (n) => names.get(n.toLowerCase()) ?? names.get(`${n.toLowerCase()}_l`)?.replace(/_l$/, "") ?? n);
  return t.replace(new RegExp(`(^|\\s)(${KEYED})=(\\([^)]*\\)|\\S+)`, "gi"), (_, a: string, k: string, v: string) => `${a}${k}=${/^.$/.test(v) || (k === "rod" && v.length < 2) ? v : sub(v)}`)
    .replace(/(holes=\[)([^\]]*)/i, (_, a: string, b: string) => a + b.replace(/,\s*([a-z_][a-z0-9_]*)\s*\)/gi, (m, n: string) => (names.has(n.toLowerCase()) ? `,${names.get(n.toLowerCase())})` : m)))
    .replace(/\(([a-z_][a-z0-9_]*)/gi, (_, n: string) => `(${first(n)}`);
}
const shifted = (p: SPart) => p.lines.filter((l) => !l.made).map((l) => l.src ?? l.text);
/** A second one of a group: all of its parts, groups and joints under new names. */
export function copyGroup(parts: SPart[], joints: SJoint[], from: string, to: string, line: number): { parts: SPart[]; joints: SJoint[] } {
  const l = inside(parts, from), J = joints.filter((j) => j.in && (j.in === from || l.some((i) => parts[i].name === j.in))), names = new Map<string, string>([[from, to]]), other = (n: string) => (n.startsWith(`${from}_`) ? `${to}${n.slice(from.length)}` : `${to}_${n}`);
  for (const i of l) names.set(parts[i].name, other(parts[i].name)); for (const j of J) names.set(j.name, other(j.name));
  for (const i of l) for (const t of shifted(parts[i])) { const n = /(?:^|\s)name=([a-z_]\w*)/i.exec(t)?.[1].toLowerCase(); if (n && !names.has(n)) names.set(n, other(n)); for (const q of (/holes=\[([^\]]*)/i.exec(t)?.[1] ?? "").matchAll(/,\s*([a-z_]\w*)\s*\)/gi)) if (!["square", "arch", "pointed", "round"].includes(q[1].toLowerCase()) && !names.has(q[1].toLowerCase())) names.set(q[1].toLowerCase(), other(q[1].toLowerCase())); }
  const N = (n?: string) => (n === undefined ? undefined : names.get(n) ?? n);
  for (const i of l) if (parts.some((p) => p.name === N(parts[i].name))) throw new ArtError(`line ${line}: like=${from} needs the name "${N(parts[i].name)}", which is taken`);
  return { parts: l.map((i) => { const p = parts[i]; return { ...p, name: N(p.name)!, in: N(p.in), ...(p.piece ? { piece: N(p.piece) } : {}), ...(p.rule ? { rule: { line, text: renamed(p.rule.text, names).replace(/^(\s*\w+\s+)\S+/, `$1${N(p.name)}`) } } : {}), lines: shifted(p).map((t) => ({ text: renamed(t, names), line })) }; }),
    joints: [...J, ...joints.filter((j) => l.some((i) => parts[i].piece === j.name && parts[i].name === j.name))].map((j) => ({ ...j, name: N(j.name)!, parent: N(j.parent), ...(j.in ? { in: N(j.in) } : {}) })) };
}
/** Takes a part or a group with everything in it out of the model. */
export function dropped(parts: SPart[], joints: SJoint[], name: string): { parts: SPart[]; joints: SJoint[] } {
  const out = new Set([name, ...inside(parts, name).map((i) => parts[i].name)]), gone = new Set(joints.filter((j) => (j.in && out.has(j.in)) || parts.some((p) => out.has(p.name) && p.piece === p.name && p.name === j.name)).map((j) => j.name));
  return { parts: parts.filter((p) => !out.has(p.name)), joints: joints.filter((j) => !gone.has(j.name)) };
}
/** One group as a model of its own, standing where its own coordinates begin. */
export function alone(s: Sculpt, name: string): Sculpt {
  const g = resolve(s.parts, name), pick = new Set([g.name, ...inside(s.parts, g.name).map((i) => s.parts[i].name)]), parts = s.parts.filter((p) => pick.has(p.name)).map((p) => ({ ...p, lines: p.lines.map((l) => ({ ...l })) }));
  const uses = new Set<string>(); for (const p of parts) for (const l of p.lines) for (const m of (l.src ?? l.text).matchAll(/\(([a-z_]\w*)|(?:^|\s)at=([a-z_]\w*)/gi)) uses.add((m[1] ?? m[2]).toLowerCase());
  const keep = new Set<string>(), add = (n?: string) => { while (n && !keep.has(n)) { const j = s.joints.find((q) => q.name === n); if (!j) return; keep.add(n); n = n === g.name && g.piece === n ? undefined : j.parent; } }; for (const j of s.joints) if ((j.in && pick.has(j.in)) || uses.has(j.name) || uses.has(j.name.replace(/_[lr]$/, "")) || (pick.has(j.name) && parts.some((p) => p.piece === j.name))) add(j.name); keep.add(s.joints[0].name);
  const me = parts.find((p) => p.name === g.name)!; delete me.in; delete me.rule; if (me.piece === me.name) me.loc = { v: [0, 0, 0], deg: 0 }; else delete me.piece;
  const joints = s.joints.filter((j) => keep.has(j.name)).map((j) => ({ ...j, ...(j.name === g.name && me.piece ? { p: [0, 0, 0] as V3, turned: undefined, parent: s.joints[0].name === j.name ? undefined : s.joints[0].name } : {}) }));
  return { ...s, joints, parts, lights: undefined, hidden: undefined, levels: undefined, tint: undefined, lit: undefined, colors: undefined, graded: undefined };
}
