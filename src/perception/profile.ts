// What a model looks like from the side and from the front, as text with numbers. Whoever builds in space from numbers
// can't turn the thing in their head: from any view but their own they guess. Two flat outlines with a ruler need no
// turning, and the numbers read off them are the very numbers a hull takes (up, down, wide).
//
// Below them: what makes a body look like balloons. Masses that meet in a bare groove, and forms as thick as wide.

import { ArtDocument } from "../core/document.js";
import { ArtError } from "../core/errors.js";
import { formsIn, inner3, readSculpt, Sculpt, Solid, solidField, stillPose, V3 } from "../core/sculpt.js";
import { cellInfo } from "../core/sculptnode.js";

const r1 = (v: number) => +v.toFixed(1) + 0, sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V3) => Math.hypot(...a);

export interface Groove { a: number; b: number; /** what would fill it */ blend: number }
/** Two masses of one skin that meet at a steep angle with next to nothing between them. */
export function grooves(doc: ArtDocument, id: number, m: Sculpt): Groove[] {
  const L = inner3.build(m, stillPose(), cellInfo(doc, doc.get(id).props)).solids.filter((o) => !o.cuts && !o.paint && !o.ghost && !o.hosts && ["limb", "ball", "hull"].includes(o.s.kind) && !o.s.toe && !o.s.apart && !o.s.facet && !o.s.grow && o.rad > 3.2), out = new Map<string, Groove>();
  const g = (o: Solid, p: V3): V3 => { const e = 0.3, n = [0, 1, 2].map((k) => { const a = [...p] as V3, b = [...p] as V3; a[k] += e; b[k] -= e; return inner3.sdPrims(o, ...a, 1e9) - inner3.sdPrims(o, ...b, 1e9); }) as V3; return mul(n, 1 / (len(n) || 1)); };
  for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) { const a = L[i], b = L[j]; if (a.low !== b.low || a.s.line === b.s.line || (a.sep && b.sep && a.sep !== b.sep) || len(sub(a.c, b.c)) > a.R + b.R) continue; const key = `${a.s.line},${b.s.line}`, thin = Math.min(a.rad, b.rad); if (out.has(key) || a.k > thin * 0.3) continue;
    let sharp = 0, met = 0; for (const s of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as V3[]) { let p = [0, 1, 2].map((k) => (a.c[k] + b.c[k]) / 2 + s[k] * thin) as V3; for (let t = 0; t < 14; t++) { const x = inner3.sdPrims(a, ...p, 1e9), y = inner3.sdPrims(b, ...p, 1e9); p = sub(p, mul(g(a, p), x * 0.6)); p = sub(p, mul(g(b, p), y * 0.6)); } if (Math.abs(inner3.sdPrims(a, ...p, 1e9)) > 0.3 || Math.abs(inner3.sdPrims(b, ...p, 1e9)) > 0.3) continue; met++; if (dot(g(a, p), g(b, p)) < 0.35) sharp++; }
    if (met > 1 && sharp > met / 2) out.set(key, { a: b.s.line, b: a.s.line, blend: r1((thin * 0.6) / m.scale) }); }
  return [...out.values()];
}

export function measureProfile(doc: ArtDocument, a?: string, part?: string): string {
  const id = a ? doc.find(a) : [...doc.nodes.values()].find((q) => q.props.sculpt)?.id; if (id === undefined) throw new ArtError("measure profile needs a sculpt"); const n = doc.get(id), m0 = readSculpt(n.props); if (!m0) throw new ArtError(`${n.name} is not a sculpt`, { hint: "measure what=profile a=SCULPT [b=PART]" });
  const only = part?.toLowerCase(); if (only && !m0.parts.some((p) => p.name === only)) throw new ArtError(`there is no part ${only}`, { hint: `parts: ${m0.parts.map((p) => p.name).join(", ")}` }); const m: Sculpt = only ? { ...m0, parts: m0.parts.map((p) => (p.name === only ? p : { ...p, lines: [] })) } : m0;
  const F = formsIn(m, stillPose(), cellInfo(doc, n.props)).filter((f) => !f.cut && f.lo[0] < 1e8), f = solidField(m); if (!f || !F.length) throw new ArtError(`${only ?? n.name} has no body to measure`);
  const lo = [0, 1, 2].map((k) => Math.min(...F.map((q) => q.lo[k]))) as V3, hi = [0, 1, 2].map((k) => Math.max(...F.map((q) => q.hi[k]))) as V3, H = hi[1] - lo[1], step = Math.max(0.5, H / 18, (hi[0] - lo[0]) / 72, (hi[2] - lo[2]) / 56), rows = Math.ceil(H / step);
  /** Does a line of sight through this place meet the body? It is walked in steps as long as the way is free. */
  const seen = (k: 0 | 2, u: number, y: number) => { const d = 2 - k, p: V3 = [0, y, 0]; p[k] = u; for (let t = lo[d] - 1, i = 0; t < hi[d] + 1 && i < 80; i++) { p[d] = t; const v = f(p); if (v < 0.05) return true; t += Math.max(0.3, v * 0.9); } return false; };
  const cols = (k: 0 | 2) => Math.ceil((hi[k] - lo[k]) / (step / 2)), Wx = cols(0), Wz = cols(2), out: string[] = [], per: { y: number; side: string; front: string; x: [number, number] | null; z: [number, number] | null; free: number }[] = [];
  for (let r = 0; r < rows; r++) { const y = hi[1] - (r + 0.5) * step, one = (k: 0 | 2, W: number) => Array.from({ length: W }, (_, i) => seen(k, lo[k] + ((i + 0.5) * step) / 2, y)), s = one(0, Wx), z = one(2, Wz), ext = (l: boolean[], k: 0 | 2): [number, number] | null => (l.includes(true) ? [lo[k] + (l.indexOf(true) * step) / 2, lo[k] + ((l.lastIndexOf(true) + 1) * step) / 2] : null), txt = (l: boolean[]) => l.map((v) => (v ? "#" : ".")).join(""); per.push({ y, side: txt(s), front: txt(z), x: ext(s, 0), z: ext(z, 2), free: 0 }); }
  out.push(`${n.name}${only ? ` · ${only}` : ""}: ${r1(hi[0] - lo[0])} long, ${r1(H)} high, ${r1(hi[2] - lo[2])} wide. One row = ${r1(step)} units, one sign = ${r1(step / 2)}. x runs to the right (forward); in the front view its left side (z above 0) is on the right.`, "", `   y  ${"SIDE".padEnd(Wx)}  ${"FRONT".padEnd(Wz)}   x from..to   z from..to`);
  for (const q of per) out.push(`${String(Math.round(q.y)).padStart(4)}  ${q.side}  ${q.front}   ${q.x ? `${Math.round(q.x[0])}..${Math.round(q.x[1])}` : "-"}   ${q.z ? `${Math.round(q.z[0])}..${Math.round(q.z[1])}` : "-"}`);
  const notes: string[] = [], G = only ? [] : grooves(doc, id, m); for (const q of G.slice(0, 3)) notes.push(`line ${q.a} and line ${q.b} meet in a bare groove: blend=${q.blend} on line ${q.b} fills it, or let one hull run through both`); if (G.length > 3) notes.push(`${G.length - 3} more grooves like that: these are balls stuck together. One hull with a section at each of them`);
  const both = per.filter((q) => q.x && q.z), wave = (l: number[]) => { const a = Math.max(...l), b = Math.min(...l); return a ? (a - b) / a : 0; }; if (both.length > 6 && wave(both.slice(1, -1).map((q) => q.x![1] - q.x![0])) < 0.2 && wave(both.slice(1, -1).map((q) => q.z![1] - q.z![0])) < 0.2) notes.push("equally thick from top to bottom in both views: a post. Say where it is widest and where narrowest, and let those differ by a third at least");
  out.push("", notes.length ? notes.join("\n") : "No bare grooves.", "Use it: cover the names. Is the outline alone the thing you mean, in BOTH views? Change the one number that is wrong: a hull takes up, down and half width straight from these rows."); return out.join("\n");
}
