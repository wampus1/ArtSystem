// Checks for small art (up to 48 px): what goes wrong at 16x16 is different from what goes wrong
// in a picture. There is no room for banding or repetition; instead parts merge, outlines get cut
// off, forms stay flat, the thing vanishes on a dark floor, or a tile shows its seam. These checks
// describe problems of legibility only. They say nothing about style, proportions or subject.

import { ArtDocument } from "../core/document.js";
import type { Rendered } from "../core/render.js";
import { deltaE } from "../core/color.js";

export interface SmallFinding { pri: number; text: string }

export const isSmall = (doc: ArtDocument) => doc.canvas.w <= 48 && doc.canvas.h <= 48;

/** Cell size when the canvas is a sheet of several small pictures (spec cell=WxH), else null. */
export function sheetSize(doc: ArtDocument): { w: number; h: number } | null {
  const m = /^(\d+)(?:x(\d+))?$/.exec(String(doc.spec.cell ?? ""));
  if (!m) return null;
  const w = +m[1], h = +(m[2] ?? m[1]);
  return w && h && w <= 48 && h <= 48 && (doc.canvas.w > w || doc.canvas.h > h) && doc.canvas.w >= w && doc.canvas.h >= h ? { w, h } : null;
}

/** Every cell of a sheet judged as a picture of its own. */
export function sheetFindings(doc: ArtDocument, r: Rendered, cell: { w: number; h: number }): SmallFinding[] {
  const out: SmallFinding[] = [], W = doc.canvas.w;
  const lined = [...doc.nodes.values()].some((n) => n.effects.some((e) => e.type === "outline")); // drawings without outlines may fill their cell
  for (let cy = 0; (cy + 1) * cell.h <= doc.canvas.h; cy++) for (let cx = 0; (cx + 1) * cell.w <= W; cx++) {
    const data = new Uint8Array(cell.w * cell.h);
    for (let y = 0; y < cell.h; y++) { const o = (cy * cell.h + y) * W + cx * cell.w; data.set(r.canvas.data.subarray(o, o + cell.w), y * cell.w); }
    const full = data.every((v) => v !== 0); // a cell without holes is a tile
    const part = Object.create(doc, { canvas: { value: { ...doc.canvas, w: cell.w, h: cell.h } }, spec: { value: { ...doc.spec, tileable: full } } }) as ArtDocument;
    const rr = { ...r, canvas: { ...r.canvas, w: cell.w, h: cell.h, data } } as Rendered;
    const cut = full || !lined ? [] : cutSides(part, rr);
    if (cut.length) out.push({ pri: 3, text: `cell (${cx},${cy}): the drawing touches the ${cut.join("/")} of its cell without an outline there: it may be cut off or run into its neighbor` });
    for (const f of smallFindings(part, rr)) out.push({ pri: f.pri, text: `cell (${cx},${cy}): ${f.text}` });
  }
  return out;
}

/** Canvas sides where something other than the outline is cut by the edge. */
export function cutSides(doc: ArtDocument, r: Rendered): string[] {
  const { w, h } = doc.canvas, d = r.canvas.data, pal = doc.palette, L = pal.lightnessTable();
  const outlines = new Set<number>();
  for (const n of doc.nodes.values()) for (const e of n.effects) if (e.type === "outline" && pal.has(e.color)) outlines.add(pal.resolve(e.color));
  const tinted = [...doc.nodes.values()].some((n) => n.effects.some((e) => e.type === "outline" && e.mode !== "outer"));
  const bad = (i: number) => d[i] !== 0 && !outlines.has(d[i]) && !(tinted && pal.entry(d[i])?.step === 0) && L[d[i]] > 0.25;
  const out: string[] = [];
  const cnt = (n: number, f: (k: number) => number) => { let c = 0; for (let k = 0; k < n; k++) if (bad(f(k))) c++; return c; };
  if (cnt(w, (x) => x)) out.push("top");
  if (cnt(w, (x) => (h - 1) * w + x)) out.push("bottom");
  if (cnt(h, (y) => y * w)) out.push("left");
  if (cnt(h, (y) => y * w + w - 1)) out.push("right");
  return out;
}

export function smallFindings(doc: ArtDocument, r: Rendered): SmallFinding[] {
  if (!isSmall(doc)) return [];
  const out: SmallFinding[] = [];
  const { w, h } = doc.canvas, d = r.canvas.data, pal = doc.palette, L = pal.lightnessTable();
  let area = 0;
  for (const v of d) if (v) area++;
  if (area < 20) return out;
  const g = (i: number) => pal.entry(d[i])?.group ?? "";
  const dE = (a: number, b: number) => deltaE(pal.entry(a)!.rgb, pal.entry(b)!.rgb);

  if (doc.spec.tileable) {
    if (area < w * h) out.push({ pri: 1, text: `tile has ${w * h - area} transparent pixels: they become holes when it repeats` });
    // a seam is a line of color changes stronger than any line of changes inside the tile
    const rate = (n: number, pair: (k: number) => [number, number]) => { let c = 0; for (let k = 0; k < n; k++) { const [a, b] = pair(k); if (!d[a] !== !d[b] || (d[a] && dE(d[a], d[b]) > 0.08)) c++; } return c / n; };
    const jump = (n: number, pair: (k: number) => [number, number]) => { let s = 0; for (let k = 0; k < n; k++) { const [a, b] = pair(k); if (d[a] && d[b]) s += dE(d[a], d[b]); } return s / n; };
    const rows: number[] = [], cols: number[] = [], rj: number[] = [], cj: number[] = [];
    for (let y = 0; y < h; y++) { const p = (x: number): [number, number] => [y * w + x, ((y + 1) % h) * w + x]; rows.push(rate(w, p)); rj.push(jump(w, p)); }
    for (let x = 0; x < w; x++) { const p = (y: number): [number, number] => [y * w + x, y * w + ((x + 1) % w)]; cols.push(rate(h, p)); cj.push(jump(h, p)); }
    for (const [name, l, j, how] of [["top/bottom", rows, rj, "last row and first row"], ["left/right", cols, cj, "last column and first column"]] as const) {
      const seam = l[l.length - 1], inner = Math.max(...l.slice(0, -1));
      // more pixels change than anywhere inside, or they change much more strongly (a gradient)
      const strong = j[j.length - 1] > 1.6 * Math.max(...j.slice(0, -1));
      if (seam > 0.3 && (seam > inner + 0.2 || strong)) out.push({ pri: 1, text: `visible ${name} seam: ${Math.round(seam * 100)}% of the pixels change color between the ${how}, more or more strongly than anywhere inside the tile. Look at view kind=tile; texture ... tile=true wraps by itself` });
    }
    return out;
  }

  // two materials that merge where they touch
  const pairs = new Map<string, { n: number; s: number; x: number; y: number }>();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    for (const j of [x + 1 < w ? i + 1 : -1, y + 1 < h ? i + w : -1]) {
      if (j < 0 || !d[i] || !d[j]) continue;
      const a = g(i), b = g(j);
      if (a === b) continue;
      const k = a < b ? `${a}|${b}` : `${b}|${a}`, e = pairs.get(k) ?? { n: 0, s: 0, x, y };
      e.n++; e.s += dE(d[i], d[j]); pairs.set(k, e);
    }
  }
  const merge = [...pairs].filter(([, e]) => e.n >= 4 && e.s / e.n < 0.09).sort((a, b) => b[1].n - a[1].n);
  for (const [k, e] of merge.slice(0, 3)) { const [a, b] = k.split("|"); out.push({ pri: 2, text: `${a} and ${b} merge where they touch (${e.n} px near (${e.x},${e.y}), color difference ${(e.s / e.n).toFixed(2)}; at 1x that is one blob). Move one of them a step lighter or darker, or put a line (#) between them` }); }

  // big areas without any form
  const seen = new Uint8Array(w * h);
  const flat: string[] = [];
  const tones = new Map<string, Set<number>>();
  for (let i = 0; i < d.length; i++) if (d[i]) { const k = g(i); if (!tones.has(k)) tones.set(k, new Set()); tones.get(k)!.add(d[i]); }
  const tonesOf = (k: string) => tones.get(k)!.size;
  for (let i = 0; i < w * h; i++) {
    if (!d[i] || seen[i]) continue;
    const st = [i]; seen[i] = 1; let n = 0;
    while (st.length) {
      const j = st.pop()!; n++;
      const x = j % w, y = (j / w) | 0;
      for (const k of [x > 0 ? j - 1 : -1, x + 1 < w ? j + 1 : -1, y > 0 ? j - w : -1, y + 1 < h ? j + w : -1]) if (k >= 0 && !seen[k] && d[k] === d[i]) { seen[k] = 1; st.push(k); }
    }
    if (n >= Math.max(24, area * 0.3) && tonesOf(pal.entry(d[i])!.group) < 2) flat.push(`${pal.entry(d[i])!.name} (${n} px from (${i % w},${(i / w) | 0}))`);
  }
  if (flat.length) out.push({ pri: 3, text: `large areas in a single tone: ${flat.join(", ")}: fine for a flat style; otherwise give them light and shadow or a detail` });

  if (Math.max(w, h) >= 24 && area >= 150) {
    // enlarged 16x16: nearly everything sits in even 2x2 blocks
    let best = 0;
    for (const oy of [0, 1]) for (const ox of [0, 1]) {
      let all = 0, same = 0;
      for (let y = oy; y + 1 < h; y += 2) for (let x = ox; x + 1 < w; x += 2) { const i = y * w + x, c = [d[i], d[i + 1], d[i + w], d[i + w + 1]]; if (!c.some((v) => v)) continue; all++; if (c.every((v) => v === c[0])) same++; }
      best = Math.max(best, all ? same / all : 0);
    }
    if (best > 0.9) out.push({ pri: 1, text: `${Math.round(best * 100)}% of it is even 2x2 blocks: this is 16x16 art enlarged. Use the extra pixels: 1 px steps in the contour, smaller parts, a surface on the big forms` });
    // big forms on short ramps cannot show volume
    const byGroup = new Map<string, number>();
    for (let i = 0; i < d.length; i++) if (d[i]) byGroup.set(g(i), (byGroup.get(g(i)) ?? 0) + 1);
    const short = [...byGroup].filter(([k, n]) => n >= area * 0.2 && pal.ramps.has(k) && pal.ramps.get(k)!.indices.length < 5).map(([k]) => k);
    if (short.length) out.push({ pri: 3, text: `large forms use short ramps (${short.join(", ")}): at this size 5-6 steps show volume better, unless a few-tone look is the point (palette ramp NAME #dark ... #light with 6 colors)` });
  }

  // does it survive on a dark or a light floor?
  let bright = 0, dark = 0, band = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!d[i]) continue;
    let near = false; // within 2 px of the silhouette's edge
    for (let k = 1; k <= 2 && !near; k++) for (const [dx, dy] of [[k, 0], [-k, 0], [0, k], [0, -k]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h || !d[yy * w + xx]) { near = true; break; } }
    if (!near) continue;
    band++; if (L[d[i]] > 0.42) bright++; if (L[d[i]] < 0.75) dark++;
  }
  if (band && bright / band < 0.15) out.push({ pri: 2, text: `only ${Math.round((100 * bright) / band)}% of the rim is lighter than a dark floor: it will vanish on dark backgrounds. Lighten the outer forms or add a lit edge on the light side` });
  if (band && dark / band < 0.1) out.push({ pri: 2, text: "the rim is almost white: it will vanish on light backgrounds; add an outline or a shadow side" });

  const used = new Set<number>(), groups = new Set<string>();
  for (let i = 0; i < d.length; i++) if (d[i]) { used.add(d[i]); groups.add(g(i)); }
  const cap = Math.max(w, h) <= 16 ? 18 : Math.max(w, h) <= 32 ? 24 : 32;
  if (used.size > cap) out.push({ pri: 3, text: `${used.size} colors at ${w}x${h}: with so few pixels per color nothing reads as a material; share ramps between parts` });
  return out;
}
