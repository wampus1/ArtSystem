// What a sculpt loses on its way from the picture into 3D, in numbers: a form that is a needle there and a leaf here,
// fur that lies flat, a wing that goes black from behind. An eye on five small pictures misses it; counting does not.
import { ArtDocument } from "../core/document.js";
import { decodeLegend } from "../core/sprite.js";
import { Sculpt } from "../core/sculpt.js";

export interface Side { name: string; row: Int16Array; dark: Uint8Array }
export interface Lost { /** pixels of each color in the sprite and in the model from the same side */ parts: { letters: string; flat: number; solid: number }[]; /** share of the sprite's outline forms the model does not reach */ gone: number; /** letters that are nearly all in their darkest color from a side */ black: { letters: string; side: string; share: number }[] }

/** flat: the letters of the sprite. same: the model from there. sides: the model from elsewhere */
export function lostIn(doc: ArtDocument, legend: string, W: number, H: number, flat: string[], same: Side, sides: Side[], groups: string[]): Lost {
  const lg = decodeLegend(legend), group = new Map<string, string>(); for (const [k, e] of lg) group.set(k, doc.palette.entry(doc.palette.resolve(e.color))!.group);
  const names = new Map<string, string>(); for (const [k, g] of group) names.set(g, (names.get(g) ?? "") + k);
  const a = new Map<string, number>(), b = new Map<string, number>(); let all = 0, out = 0;
  // the two pictures are centered each on its own outline: slide one over the other until they fit
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && same.row[y * W + x] >= 0, full: [number, number][] = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (group.has(flat[y]?.[x] ?? ".")) full.push([x, y]);
  let dx = 0, dy = 0, best = -1; for (let v = -14; v <= 14; v++) for (let u = -14; u <= 14; u++) { let n = 0; for (let i = 0; i < full.length; i += 3) if (on(full[i][0] + u, full[i][1] + v)) n++; if (n > best || (n === best && u * u + v * v < dx * dx + dy * dy)) { best = n; dx = u; dy = v; } }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const g = group.get(flat[y]?.[x] ?? "."), i = y * W + x; if (same.row[i] >= 0) { const q = groups[same.row[i]]; b.set(q, (b.get(q) ?? 0) + 1); } if (!g) continue; a.set(g, (a.get(g) ?? 0) + 1); all++;
    let near = false; for (let v = -1; v < 2 && !near; v++) for (let u = -1; u < 2; u++) if (on(x + dx + u, y + dy + v)) { near = true; break; } if (!near) out++; }
  const parts = [...a].filter(([g]) => names.has(g)).map(([g, n]) => ({ letters: names.get(g)!, flat: n, solid: b.get(g) ?? 0 })), black: Lost["black"] = [];
  const own = new Map<string, [number, number]>(); for (let i = 0; i < same.row.length; i++) if (same.row[i] >= 0) { const g = groups[same.row[i]], q = own.get(g) ?? [0, 0]; q[0]++; q[1] += same.dark[i]; own.set(g, q); }
  for (const s of sides) { const n = new Map<string, [number, number]>(); for (let i = 0; i < s.row.length; i++) if (s.row[i] >= 0) { const q = n.get(groups[s.row[i]]) ?? [0, 0]; q[0]++; q[1] += s.dark[i]; n.set(groups[s.row[i]], q); } for (const [g, [k, d]] of n) if (k >= 60 && d > 0.7 * k && d / k > 0.25 + (own.get(g)?.[1] ?? 0) / (own.get(g)?.[0] ?? 1) /* meant to be dark */ && names.has(g)) black.push({ letters: names.get(g)!, side: s.name, share: d / k }); }
  return { parts, gone: all ? out / all : 0, black };
}
/** In words, with the lines of the model it is about; empty when nothing is lost. */
export function lostText(l: Lost, s: Sculpt): string {
  const lines = (letters: string) => { const k = s.parts.flatMap((p) => p.lines.filter((q) => letters.includes(q.text.trim()[0]) || [...letters].some((c) => new RegExp(`=\\[?\\(?${c.replace(/[^\w]/g, "\\$&")}\\b`).test(q.text))).map((q) => `${p.name}: ${q.text.trim().split(/\s+/)[1]}`)); return [...new Set(k)].slice(0, 3).join(", "); };
  const out: string[] = [];
  for (const p of l.parts) { const least = p.flat < 12 ? 0 : 0.55 * p.flat; if (p.flat >= 3 && p.solid <= least) out.push(`"${p.letters}" (${lines(p.letters)}) has ${p.flat} pixels in the sprite and ${p.solid} in the model from the same side: ${p.solid ? "too thin, or half sunk into what it stands on" : "it lies inside another form, or is smaller than a pixel"}`); }
  if (l.gone > 0.04) out.push(`${Math.round(100 * l.gone)}% of the sprite lies outside the outline of the model: thin ends are lost. Make them two pixels thick or longer`);
  for (const b of l.black.slice(0, 4)) out.push(`"${b.letters}" (${lines(b.letters)}) is ${Math.round(100 * b.share)}% in its darkest color ${b.side}: give it a lighter color, or a neighbor in another value, or it is a black patch`);
  return out.length ? ` LOST ON THE WAY INTO 3D: ${out.join(" · ")}.` : " Counted against the sprite, no material is lost and no side goes black.";
}
