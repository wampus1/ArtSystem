// The parts of a picture as sets of pixels, whatever they were made with: nodes, letters of a map, parts
// of a sculpt, forms of a portrait. Everything that compares what was meant with what is there starts here.

import { ArtDocument, ROOT } from "../core/document.js";
import { ArtError } from "../core/errors.js";
import { render } from "../core/render.js";
import { oklabToOklch, rgbToOklab } from "../core/color.js";
import { formsIn, readSculpt } from "../core/sculpt.js";
import { cellInfo, posedAs, sculptProps } from "../core/sculptnode.js";
import { readPortrait } from "../core/portraitnode.js";
import type { PForm } from "../core/portrait.js";
import { clusterStats } from "./clusters.js";

export interface Region { name: string; node: string; kind: "node" | "letter" | "part"; /** what it is, for people */ label: string; cells: number[]; x0: number; y0: number; x1: number; y1: number; cx: number; cy: number }
const memo = new WeakMap<ArtDocument, { v: number; out: Region[] }>();

const WORDS: [string, (f: PForm) => (string | undefined)[]][] = [
  ["eyes", (f) => (f.kind === "eyes" ? [f.kv.white, f.kv.iris] : [])], ["face", (f) => (f.kind === "face" ? [f.letter, f.kv.blush] : [])], ["hair", (f) => (f.kind === "hair" ? [f.letter] : [])],
  ["hat", (f) => (f.kind === "lathe" && (f.kv.on ?? "head") === "head" ? [f.letter] : [])], ["clothes", (f) => (f.kind === "garment" ? [f.letter] : [])]];
/** Every part that can be seen, largest first. Outlines belong to no part. */
export function regionsOf(doc: ArtDocument): Region[] {
  const hit = memo.get(doc); if (hit && hit.v === doc.version) return hit.out; const r = render(doc), W = doc.canvas.w, H = doc.canvas.h, out: Region[] = [], by = new Map<number, number[]>();
  for (let i = 0; i < W * H; i++) if (r.canvas.data[i] && r.owner[i]) { const l = by.get(r.owner[i]); if (l) l.push(i); else by.set(r.owner[i], [i]); }
  const add = (name: string, node: string, kind: Region["kind"], label: string, cells: number[]) => { if (!cells.length) return; let x0 = W, y0 = H, x1 = 0, y1 = 0, sx = 0, sy = 0; for (const i of cells) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sx += x; sy += y; } out.push({ name, node, kind, label, cells, x0, y0, x1, y1, cx: sx / cells.length, cy: sy / cells.length }); };
  for (const n of doc.nodes.values()) {
    if (n.id === ROOT || n.hidden) continue; const path = doc.path(n.id); if (n.kind === "group") { const all: number[] = [], walk = (id: number) => { for (const c of doc.get(id).children) { const l = by.get(c); if (l) for (const i of l) all.push(i); walk(c); } }; walk(n.id); add(path, path, "node", "group", all); continue; }
    const mine = by.get(n.id); if (!mine) continue; add(path, path, "node", n.kind === "sprite" ? (n.props.portrait ? "portrait" : n.props.sculpt ? "sculpt" : "sprite") : String(n.props.type ?? n.kind), mine); if (!n.props.rows || n.props.fx) continue;
    const rows = n.props.rows.split("/"), b = r.layout.boxes.get(n.id); if (!b) continue; const at = (i: number): [number, number] => [(i % W) - b.x, ((i / W) | 0) - b.y], cut = new Map<string, number[]>(); for (const i of mine) { const [x, y] = at(i), c = rows[y]?.[x]; if (c && c !== ".") { const l = cut.get(c); if (l) l.push(i); else cut.set(c, [i]); } }
    const P = readPortrait(n.props); for (const [c, cells] of cut) { const what = P ? [...new Set(P.forms.filter((f) => f.letter === c || f.kv.white === c || f.kv.iris === c).map((f) => f.kind))].join("+") : ""; add(`${path}/${c}`, path, "letter", what || "letter", cells); }
    if (P) for (const [word, pick] of WORDS) { const L = new Set(P.forms.flatMap(pick).filter((q): q is string => !!q)); if (L.size) add(`${path}/${word}`, path, "part", word, [...L].flatMap((c) => cut.get(c) ?? [])); }
    const m = readSculpt(n.props); if (m) { const pose = posedAs(n.props), s = sculptProps(doc, n.props, pose, m).r, forms = formsIn(m, pose, cellInfo(doc, n.props)), parts = new Map<string, number[]>(); for (const i of mine) { const [x, y] = at(i); if (x < 0 || y < 0 || x >= m.w || y >= m.h) continue; const f = forms[s.who[y * m.w + x]]; if (!f) continue; const k = m.parts[f.part].name, l = parts.get(k); if (l) l.push(i); else parts.set(k, [i]); } for (const [k, cells] of parts) add(`${path}/${k}`, path, "part", "part", cells); }
  }
  out.sort((a, b) => b.cells.length - a.cells.length); memo.set(doc, { v: doc.version, out }); return out;
}
/** A part by the shortest name that is clear: hat, hero/hat, b, hero/b. */
export function findRegion(doc: ArtDocument, name: string): Region | null {
  const all = regionsOf(doc), q = name.replace(/^\//, ""), exact = all.find((r) => r.name === q); if (exact) return exact; const end = all.filter((r) => r.name.endsWith(`/${q}`) || r.name.endsWith(`.${q}`)); if (new Set(end.map((r) => r.node)).size > 1 && end[0].kind !== "node") throw new ArtError(`"${name}" is in more than one figure`, { suggestions: end.map((r) => r.name) });
  if (end.length) return end[0]; if (doc.tryFind(q) !== null) return null; // it exists and nothing of it is seen
  const known = [...new Set(all.map((r) => r.name))]; throw new ArtError(`there is no part "${name}"`, { suggestions: known.filter((k) => k.includes(q)).concat(known).slice(0, 12), hint: "parts are nodes, NODE/LETTER of a map, NODE/PART of a sculpt, and NODE/face|eyes|hair|hat|clothes of a portrait (measure what=layout lists them)" });
}

export interface FormStats { /** tones that cover 4 % and more */ tones: number; /** share of the largest tone */ most: number; /** share a clear step darker / lighter than the middle tone */ dim: number; lit: number; /** does light grow toward the lamp, -1..1 */ lamp: number; /** does light grow toward the middle, -1..1 */ pillow: number; crumbs: number; range: number; /** hue turn from dark to light in degrees */ turn: number; L: number }
/** How light lies on one form. `lamp`: unit vector toward the light in the picture (y down). */
export function formStats(cells: number[], W: number, H: number, data: ArrayLike<number>, L: (c: number) => number, hue: (c: number) => { C: number; h: number }, lamp: [number, number]): FormStats {
  const n = cells.length, inn = new Uint8Array(W * H), cnt = new Map<number, number>(); for (const i of cells) { inn[i] = 1; cnt.set(data[i], (cnt.get(data[i]) ?? 0) + 1); } const tones = [...cnt].filter(([, k]) => k >= 0.04 * n).sort((a, b) => b[1] - a[1]), base = L(tones[0]?.[0] ?? data[cells[0]]); let dim = 0, lit = 0; for (const [c, k] of cnt) { if (L(c) < base - 0.035) dim += k; else if (L(c) > base + 0.035) lit += k; }
  const d = new Uint8Array(W * H); let ring = cells.filter((i) => { const x = i % W; return !x || x === W - 1 || i < W || i >= W * (H - 1) || !inn[i - 1] || !inn[i + 1] || !inn[i - W] || !inn[i + W]; }); for (const i of ring) d[i] = 1; for (let k = 2; ring.length && k < 40; k++) { const next: number[] = []; for (const i of ring) for (const j of [i - 1, i + 1, i - W, i + W]) if (j >= 0 && j < W * H && inn[j] && !d[j]) { d[j] = k; next.push(j); } ring = next; }
  let cx = 0, cy = 0; for (const i of cells) { cx += i % W; cy += (i / W) | 0; } cx /= n; cy /= n; const corr = (f: (i: number) => number) => { let sx = 0, sy = 0, xx = 0, yy = 0, xy = 0; for (const i of cells) { const a = L(data[i]), b = f(i); sx += a; sy += b; xx += a * a; yy += b * b; xy += a * b; } const u = xx - (sx * sx) / n, v = yy - (sy * sy) / n; return u < 1e-7 || v < 1e-7 ? 0 : (xy - (sx * sy) / n) / Math.sqrt(u * v); };
  const Lm = new Float32Array(W * H), key = new Int32Array(W * H); for (const i of cells) { Lm[i] = L(data[i]); key[i] = data[i]; } const cs = clusterStats(key, Lm, W, H, (i) => !!inn[i]), sorted = [...cnt].sort((a, b) => L(a[0]) - L(b[0])), at = (f: number) => { let s = 0; for (const [c, k] of sorted) { s += k; if (s >= f * n) return c; } return sorted[sorted.length - 1][0]; }, lo = at(0.06), hi = at(0.95), a = hue(lo), b = hue(hi); let turn = a.C > 0.03 && b.C > 0.03 ? Math.abs(b.h - a.h) : 99; if (turn > 180 && turn < 361) turn = 360 - turn;
  return { tones: tones.length, most: (tones[0]?.[1] ?? 0) / n, dim: dim / n, lit: lit / n, lamp: corr((i) => ((i % W) - cx) * lamp[0] + (((i / W) | 0) - cy) * lamp[1]), pillow: corr((i) => Math.min(d[i], 6)), crumbs: cs?.crumbs ?? 0, range: L(hi) - L(lo), turn, L: cells.reduce((s, i) => s + L(data[i]), 0) / n };
}
export const hueOf = (c: { r: number; g: number; b: number }) => { const q = oklabToOklch(rgbToOklab(c)); return { C: q.C, h: ((q.h % 360) + 360) % 360, L: q.L }; };
