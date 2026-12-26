// What a machine, vehicle or building still lacks. It has no elbows and no stance, so none of the advice for creatures helps it.

import { ArtDocument } from "../core/document.js";
import { placeFaults } from "./place.js";
import { decodeLegend } from "../core/sprite.js";
import { formsOf, plainRows, Sculpt } from "../core/sculpt.js";

const HARD = /^\S\s+(box|disc|roof|wall|stairs|column|curtain|cushion|window|door|vent|wheel|dial|tiles|panel|strap|lathe)\b/, FIT = /^\S\s+(window|door|vent|wheel|dial|tiles)\b/, LIVING = /^\S\s+(head|torso|arm|leg|hair|hand|foot|muscle|coat|wing|paw|ear|digits|fan|flesh|body|eye|bone|ribs)\b/;
const lines = (m: Sculpt) => m.parts.flatMap((p) => p.lines.map((l) => l.text));
export function isBuilt(m: Sculpt): boolean { const t = lines(m); if (t.some((q) => LIVING.test(q))) return false; if (m.place || m.player) return true; const solid = t.filter((q) => !/^\S\s+(dot|line|groove|ridge|cover|foliage|roots|crack|spikes)\b/.test(q)); return t.some((q) => FIT.test(q)) || (solid.length >= 5 && solid.filter((q) => HARD.test(q)).length >= 0.6 * solid.length); }

/** Fittings make it a building or a machine, also when a lamp in it is a turned form. */
export const hasFittings = (m: Sculpt) => !!m.place || lines(m).some((q) => FIT.test(q));
export function reviewBuilt(doc: ArtDocument, id: number, m: Sculpt): string[] {
  const n = doc.get(id), out: string[] = m.place || m.player ? placeFaults(doc, id, m).filter((t) => !/touches nothing: it floats/.test(t)).slice(0, 6) : [], text = lines(m), L = plainRows(m, n.props.rows).split("/"), T = n.props.tones ?? "", w = L[0].length, all = L.join(""), px = all.replace(/\./g, "").length; if (px < 300) return out;
  const legend = decodeLegend(n.props.legend), fixed = (c: string) => !!legend.get(c)?.fixed;
  // the same line again and again, a step apart
  const groups = new Map<string, number[][]>(); for (const t of text) { const q = /^(\S\s+(?:box|ball|disc|window|door|vent|wheel|dial|dot|limb))\s+\(([^()]*)\)\s*(.*)$/.exec(t); if (!q || /\brow=/.test(t)) continue; const p = q[2].split(","), named = /^[a-z_]/i.test(p[0].trim()), v = p.slice(named ? 1 : 0).map(Number); if (v.length < 3) continue; const k = `${q[1]}|${named ? p[0].trim() : ""}|${v.slice(3).join(",")}|${q[3]}`; groups.set(k, [...(groups.get(k) ?? []), v.slice(0, 3)]); }
  for (const [k, g] of groups) { if (g.length < 4) continue; const d = g[1].map((v, i) => +(v - g[0][i]).toFixed(2)); if (!g.every((q, j) => q.every((v, i) => Math.abs(v - g[0][i] - d[i] * j) < 0.6))) continue; out.push(`${g.length} lines draw the same ${k.split("|")[0].split(/\s+/)[1]} again: one line with row=${g.length} by=(${d.join(",")}) keeps them equal and moves them together (row=NxM by= up= for a grid, skip=[3] for a gap)`); break; }
  const boxes = formsOf(m).filter((o) => o.kind === "box" && fixed(o.letter)); if (boxes.length >= 3 && !text.some((t) => /^\S\s+window\b/.test(t))) out.push(`${boxes.length} glowing boxes stand for windows and come out unequal. LETTER window (PLACE,hw,hh) frame=LETTER bars=NxM lit sits on whole pixels, with frame, panes and shade; give its glass a normal color, not a fixed one, so that it can have a bright top and a darker foot`);
  if (!text.some((t) => /^\S\s+wheel\b/.test(t)) && formsOf(m).filter((o) => o.kind === "disc" && !o.set && o.axis === "z" && o.pts.some((p) => p.v[p.v.length - 2] >= 3 && p.v[p.v.length - 1] < p.v[p.v.length - 2] * 0.6)).length >= 2) out.push("the wheels are blank discs: LETTER wheel (PLACE,R,H) n=SPOKES rim=LETTER hub=LETTER has a tire, a lip that catches light, spokes and a hub");
  // the largest area of one single tone
  const seen = new Uint8Array(all.length), h = L.length; let big = { n: 0, c: "", x0: 0, y0: 0, x1: 0, y1: 0 };
  for (let s = 0, k = 0; s < h * w; s++) { void k; const c = L[(s / w) | 0][s % w]; if (seen[s] || c === "." || c === "/" ) continue; const st = [s], a = { n: 0, c, x0: w, y0: h, x1: 0, y1: 0 }; seen[s] = 1; while (st.length) { const i = st.pop()!, x = i % w, y = (i / w) | 0; a.n++; a.x0 = Math.min(a.x0, x); a.x1 = Math.max(a.x1, x); a.y0 = Math.min(a.y0, y); a.y1 = Math.max(a.y1, y); for (const [X, Y] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) { const j = Y * w + X; if (X < 0 || Y < 0 || X >= w || Y >= h || seen[j] || L[Y][X] !== c || T[j] !== T[i]) continue; seen[j] = 1; st.push(j); } } if (a.n > big.n) big = a; }
  if (big.n > Math.max(220, 0.075 * px)) out.push(`the largest blank is ${big.n} px of one tone of "${big.c}" (${big.x1 - big.x0 + 1}x${big.y1 - big.y0 + 1} px from ${big.x0},${big.y0}). Calm is good, a hole is not: tell how it was made (one or two groove seams where sheets or boards meet, dot row= for rivets along a seam, a surface such as :wood or :stone, a stripe or a number), and leave the rest of it calm`);
  const rows = L.map((r) => [r.search(/[^.]/), r.search(/\.*$/)]).filter((q) => q[0] >= 0), x0 = Math.min(...rows.map((q) => q[0])), x1 = Math.max(...rows.map((q) => q[1])), full = px / ((x1 - x0) * rows.length); if (full > 0.86 && !m.place) out.push(`the outline fills ${Math.round(full * 100)}% of its rectangle: a crate. Let parts leave it (a roof that stands over the wall, a chimney, a lamp on an arm, steps) and let others stand back`);
  const kinds = new Set(text.map((t) => t.split(/\s+/)[1])); if (px > 2500 && text.length < 14 && kinds.size < 5) out.push(`${text.length} lines for ${px} px is a block-out. Next come what people touch and what does the work: door, step, handle, lamp, pipe, hinge, number`);
  return out;
}
