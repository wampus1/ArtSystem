// Style consistency and silhouette perception. A scene reads as amateur when its objects are
// rendered at different levels — a flat 2-tone bridge next to a 5-tone rock next to a dome-shaded
// tree. These measurements compare every object against the scene (and the style profile), and
// describe silhouettes in words a model can act on.

import { ArtDocument, ROOT } from "../core/document.js";
import { render } from "../core/render.js";
import { ArtError } from "../core/errors.js";

export interface ObjStyle {
  name: string;
  id: number;
  px: number;
  tones: number; // steps of the main ramp in real use
  detail: number; // color changes per 100 neighbor pairs inside the object
  range: number; // value range (L, 5th..95th percentile)
  outline: number; // share of edge pixels in the object's darkest values
  backdrop: boolean;
}

function subtree(doc: ArtDocument, id: number): Set<number> {
  const s = new Set<number>([id]);
  const st = [id];
  while (st.length) for (const c of doc.get(st.pop()!).children) { s.add(c); st.push(c); }
  return s;
}

/** Per root object: tones, detail, value range, outline share, measured on what is visible. */
export function objectStyles(doc: ArtDocument): ObjStyle[] {
  const r = render(doc), W = doc.canvas.w, H = doc.canvas.h, pal = doc.palette, L = pal.lightnessTable();
  const top = new Map<number, number>();
  for (const id of doc.get(ROOT).children) if (!doc.get(id).hidden) for (const k of subtree(doc, id)) top.set(k, id);
  const pix = new Map<number, number[]>();
  for (let i = 0; i < W * H; i++) { const t = top.get(r.owner[i]); if (t !== undefined && r.canvas.data[i]) { let a = pix.get(t); if (!a) pix.set(t, (a = [])); a.push(i); } }
  const out: ObjStyle[] = [];
  for (const [id, list] of pix) {
    if (list.length < 24) continue;
    const n = doc.get(id);
    const own = (i: number) => top.get(r.owner[i]) === id;
    // main ramp and the steps in real use (≥4% of its pixels)
    const byRamp = new Map<string, Map<number, number>>();
    for (const i of list) { const e = pal.entries[r.canvas.data[i]]; if (!e || e.step < 0) continue; const m = byRamp.get(e.group) ?? new Map(); m.set(e.step, (m.get(e.step) ?? 0) + 1); byRamp.set(e.group, m); }
    let main: Map<number, number> | null = null, mainN = 0;
    for (const m of byRamp.values()) { const s = [...m.values()].reduce((a, b) => a + b, 0); if (s > mainN) { mainN = s; main = m; } }
    const tones = main ? [...main.values()].filter((c) => c >= mainN * 0.04).length : 1;
    let pairs = 0, diff = 0, edge = 0, darkEdge = 0;
    const ls = list.map((i) => L[r.canvas.data[i]]).sort((a, b) => a - b);
    const lo = ls[Math.floor(ls.length * 0.05)], hi = ls[Math.floor(ls.length * 0.95)];
    const darkCut = ls[Math.floor(ls.length * 0.15)];
    const isEdge = (i: number) => { const x = i % W, y = (i / W) | 0; return x === 0 || y === 0 || x === W - 1 || y === H - 1 || !own(i - 1) || !own(i + 1) || !own(i - W) || !own(i + W); };
    for (const i of list) {
      const x = i % W, y = (i / W) | 0;
      const e = isEdge(i);
      if (e) { edge++; if (L[r.canvas.data[i]] <= darkCut) darkEdge++; continue; }
      // detail counts color changes between interior pixels only (outlines would inflate small objects)
      if (x + 1 < W && own(i + 1) && !isEdge(i + 1)) { pairs++; if (r.canvas.data[i + 1] !== r.canvas.data[i]) diff++; }
      if (y + 1 < H && own(i + W) && !isEdge(i + W)) { pairs++; if (r.canvas.data[i + W] !== r.canvas.data[i]) diff++; }
    }
    const b = r.layout.boxes.get(id);
    const backdrop = n.props.layer === "sky" || n.props.layer === "far" || list.length > W * H * 0.3 || (!!b && b.w >= W * 0.9 && list.length > W * H * 0.12);
    out.push({ name: n.name, id, px: list.length, tones, detail: pairs ? (100 * diff) / pairs : 0, range: hi - lo, outline: edge ? darkEdge / edge : 0, backdrop });
  }
  return out.sort((a, b) => b.px - a.px);
}

const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

/** Objects rendered outside the scene's style: { name, text } per finding. */
export function styleOutliers(doc: ArtDocument, objs = objectStyles(doc)): { name: string; text: string }[] {
  const fg = objs.filter((o) => !o.backdrop && o.px >= 80);
  if (fg.length < 3) return [];
  const mt = median(fg.map((o) => o.tones)), md = median(fg.map((o) => o.detail));
  const st = doc.style, out: { name: string; text: string }[] = [];
  for (const o of fg) {
    const why: string[] = [];
    if (st.preset !== "default" && o.tones > st.tones + 1) why.push(`${o.tones} tones where the style allows ${st.tones}`);
    else if (o.tones >= mt + 2) why.push(`${o.tones} tones vs scene median ${mt} (rendered rounder/more 3D than its neighbors)`);
    else if (o.tones <= mt - 2 && o.px >= 200) why.push(`${o.tones} tones vs scene median ${mt} (flatter than its neighbors)`);
    if (md > 0 && o.detail > md * 1.6 && o.px >= 150) why.push(`detail ${o.detail.toFixed(0)} vs median ${md.toFixed(0)} (busier — chunkier texture or a larger scale fits the scene)`);
    else if (md > 0 && o.detail < md * 0.45 && o.px >= 300) why.push(`detail ${o.detail.toFixed(0)} vs median ${md.toFixed(0)} (plainer than the rest: add texture or a material pattern)`);
    if (why.length) out.push({ name: o.name, text: why.join("; ") });
  }
  return out;
}

export function formatStyle(doc: ArtDocument): string {
  const objs = objectStyles(doc);
  const st = doc.style;
  const lines = [`style ${st.preset}: tones≤${st.tones}, detail×${st.detail}, ${st.projection}, outline ${st.outline}${st.cleanup ? ", cleanup" : ""}${st.separation ? ", separation" : ""}`,
    "object            px  tones detail range outline",
    ...objs.map((o) => `${(o.name + (o.backdrop ? " (backdrop)" : "")).padEnd(16).slice(0, 16)} ${String(o.px).padStart(5)}  ${String(o.tones).padStart(4)}  ${o.detail.toFixed(0).padStart(5)}  ${o.range.toFixed(2)}  ${(o.outline * 100).toFixed(0).padStart(4)}%`)];
  const bad = styleOutliers(doc, objs);
  lines.push(bad.length ? "outliers:" : "consistent: no object rendered outside the scene's style");
  for (const b of bad) lines.push(`  ${b.name}: ${b.text}`);
  return lines.join("\n");
}

/** Silhouette in words: size, fill, symmetry, lean, bumps along the top, thin parts, top profile. */
export function silhouette(doc: ArtDocument, ref: string): string {
  const r = render(doc), W = doc.canvas.w, H = doc.canvas.h;
  const id = doc.find(ref);
  const mine = subtree(doc, id);
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < W * H; i++) if (r.canvas.data[i] && mine.has(r.owner[i])) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new ArtError(`${ref} has nothing visible`);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const m = new Uint8Array(w * h);
  let area = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y0 + y) * W + x0 + x; if (r.canvas.data[i] && mine.has(r.owner[i])) { m[y * w + x] = 1; area++; } }
  let same = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x] && m[y * w + (w - 1 - x)]) same++;
  const cx = (ya: number, yb: number) => { let s = 0, n = 0; for (let y = ya; y < yb; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { s += x; n++; } return n ? s / n : w / 2; };
  const lean = cx(0, Math.ceil(h / 2)) - cx(Math.ceil(h / 2), h);
  const tops: number[] = [];
  for (let x = 0; x < w; x++) { let t = h; for (let y = 0; y < h; y++) if (m[y * w + x]) { t = y; break; } tops.push(t); }
  const sm = tops.map((_, i) => { let s = 0, n = 0; for (let k = -2; k <= 2; k++) if (tops[i + k] !== undefined && tops[i + k] < h) { s += tops[i + k]; n++; } return n ? s / n : h; });
  let bumps = 0;
  for (let i = 1; i < sm.length - 1; i++) if (sm[i] < sm[i - 1] - 0.01 && sm[i] <= sm[i + 1]) { let j = i; while (j + 1 < sm.length && Math.abs(sm[j + 1] - sm[i]) < 0.01) j++; if (j + 1 < sm.length && sm[j + 1] > sm[i]) bumps++; i = j; }
  let thin = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!m[y * w + x]) continue;
    const g = (dx: number, dy: number) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < w && Y < h && m[Y * w + X] === 1; };
    if ((!g(-1, 0) && !g(1, 0)) || (!g(0, -1) && !g(0, 1))) thin++;
  }
  const prof = Array.from({ length: Math.min(12, w) }, (_, k) => { const x = Math.min(w - 1, Math.round((k + 0.5) * w / Math.min(12, w) - 0.5)); return tops[x] >= h ? "-" : String(h - tops[x]); });
  const fill = area / (w * h), sym = area ? same / area : 0;
  const words: string[] = [];
  words.push(fill > 0.9 ? "boxy (fills its bounds: reads as a rectangle — break the outline)" : fill < 0.45 ? "sparse/branching" : "solid mass");
  words.push(sym > 0.95 ? "mirror-symmetric (natural objects look stiff when perfectly symmetric)" : sym > 0.8 ? "nearly symmetric" : "asymmetric");
  if (Math.abs(lean) >= Math.max(1.5, w * 0.06)) words.push(`leans ${lean > 0 ? "right" : "left"} ${Math.abs(lean).toFixed(1)}px`);
  words.push(bumps === 0 ? "smooth top (no lumps)" : `${bumps} bump${bumps > 1 ? "s" : ""} along the top`);
  if (thin > area * 0.08) words.push(`${thin} px in 1px-thin parts (fragile at 1x)`);
  return [
    `silhouette ${ref}: ${w}x${h} at (${x0},${y0}), ${area} px visible`,
    `  fill ${(fill * 100).toFixed(0)}% of bounds · symmetry ${(sym * 100).toFixed(0)}% · lean ${lean >= 0 ? "+" : ""}${lean.toFixed(1)}px · top bumps ${bumps} · thin px ${thin}`,
    `  top profile (height above bottom, left→right): ${prof.join(" ")}`,
    `  reads as: ${words.join("; ")}`,
  ].join("\n");
}

/** Tiny clusters (≤2 px of one color, 4-connected) per root object: where the "speckle" comes
 *  from. Professional scenes measured 27-37% of clusters ≤2 px; noisy renders 75%+. */
export function speckles(doc: ArtDocument): { share: number; clusters: number; tiny: number; by: { name: string; tiny: number; px: number }[] } {
  const r = render(doc), W = doc.canvas.w, H = doc.canvas.h, d = r.canvas.data;
  const top = new Map<number, number>();
  for (const id of doc.get(ROOT).children) for (const k of subtree(doc, id)) top.set(k, id);
  const diag = W <= 96 && H <= 96; // in a sprite a diagonal 1 px line is one drawn stroke, not a row of specks
  const seen = new Uint8Array(W * H);
  const stack: number[] = [];
  let clusters = 0, tiny = 0;
  const by = new Map<number, number>(), px = new Map<number, number>();
  for (let i = 0; i < W * H; i++) { const t = top.get(r.owner[i]); if (t !== undefined && d[i]) px.set(t, (px.get(t) ?? 0) + 1); }
  for (let i = 0; i < W * H; i++) {
    if (seen[i] || !d[i]) continue;
    const c = d[i];
    let n = 0;
    const members: number[] = [];
    stack.push(i); seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!; n++; if (members.length < 3) members.push(j);
      const x = j % W, y = (j / W) | 0;
      for (const k of [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, y > 0 ? j - W : -1, y < H - 1 ? j + W : -1, ...(diag ? [x > 0 && y > 0 ? j - W - 1 : -1, x < W - 1 && y > 0 ? j - W + 1 : -1, x > 0 && y < H - 1 ? j + W - 1 : -1, x < W - 1 && y < H - 1 ? j + W + 1 : -1] : [])]) if (k >= 0 && !seen[k] && d[k] === c) { seen[k] = 1; stack.push(k); }
    }
    clusters++;
    if (n <= 2) { tiny++; for (const j of members) { const t = top.get(r.owner[j]); if (t !== undefined) by.set(t, (by.get(t) ?? 0) + 1 / members.length); } }
  }
  return { share: clusters ? tiny / clusters : 0, clusters, tiny, by: [...by].map(([id, n]) => ({ name: doc.get(id).name, tiny: Math.round(n), px: px.get(id) ?? 0 })).sort((a, b) => b.tiny - a.tiny) };
}
