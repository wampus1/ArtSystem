// measure: precise facts on demand, as text. Each measurement answers a question a model
// cannot reliably answer by looking: "what's at this pixel", "how far apart", "is it symmetric",
// "which colors, how much", "do these read apart".

import { describePlan, plansOf, solvePlan } from "../plan/plan.js";
import { measureProfile } from "./profile.js";
import { layoutReport } from "./review.js";
import { ArtDocument } from "../core/document.js";
import { render } from "../core/render.js";
import { deltaE, lightness, toHex } from "../core/color.js";
import { ArtError } from "../core/errors.js";
import { lint } from "./lint.js";
import { silhouette, formatStyle } from "./style.js";
import { motionReport, spaceReport } from "./space.js";
import { measureContacts } from "./contacts.js";
import { measurePlace } from "./place.js";
import { measureWays } from "./ways.js";
import { measureSet } from "./set.js";
import { measurePortrait } from "./portrait.js";
import { measureCreature } from "./creature.js";

export const MEASURES = ["pixel", "bbox", "gap", "symmetry", "colors", "contrast", "hotspots", "silhouette", "style", "creature", "portrait", "space", "motion", "layout", "set", "place", "contacts", "ways", "profile", "plan"] as const;
export type MeasureKind = (typeof MEASURES)[number];

export function measure(doc: ArtDocument, what: MeasureKind, args: { a?: string; b?: string; x?: number; y?: number; axis?: "vertical" | "horizontal" }): string {
  const r = render(doc);
  const { w, h } = doc.canvas;
  const pal = doc.palette;
  const visual = (ref: string) => {
    const id = doc.find(ref);
    const l = r.nodes.get(id);
    if (!l || !l.raster.w) throw new ArtError(`${ref} has nothing drawn`);
    // tight bounds of non-transparent pixels
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let y = 0; y < l.raster.h; y++) for (let x = 0; x < l.raster.w; x++) if (l.raster.data[y * l.raster.w + x]) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { id, l, x0: l.raster.x + x0, y0: l.raster.y + y0, x1: l.raster.x + x1, y1: l.raster.y + y1 };
  };
  switch (what) {
    case "silhouette": {
      if (!args.a) throw new ArtError("measure silhouette needs a=NODE");
      return silhouette(doc, args.a);
    }
    case "style": return formatStyle(doc);
    case "creature": return measureCreature(doc, args.a);
    case "portrait": return measurePortrait(doc, args.a);
    case "set": return measureSet(doc, args.a);
    case "place": return measurePlace(doc, args.a);
    case "plan": { const l = Object.keys(plansOf(doc)); if (!args.a && !l.length) throw new ArtError("there is no plan in this file", { hint: "help interiors" }); return describePlan(solvePlan(doc, (args.a ?? l[0]).toLowerCase())); }
    case "contacts": return measureContacts(doc, args.a, args.b);
    case "profile": return measureProfile(doc, args.a, args.b);
    case "ways": return measureWays(doc, args.a);
    case "layout": return layoutReport(doc, args.a);
    case "space": return spaceReport(doc, args.a, args.b, args.x, args.y);
    case "motion": return motionReport(doc, args.a, args.b);
    case "hotspots": {
      // where to look on a big canvas: tiles ranked by open lint warnings, with the rules involved
      const T = Math.max(16, 2 ** Math.ceil(Math.log2(Math.max(w, h) / 8)));
      const tiles = new Map<string, { n: number; rules: Map<string, number> }>();
      for (const f of lint(doc)) {
        if (f.severity === "info" || f.x === undefined || f.y === undefined) continue;
        const k = `${Math.floor(f.x / T)},${Math.floor(f.y / T)}`;
        const t = tiles.get(k) ?? { n: 0, rules: new Map() };
        t.n++; t.rules.set(f.rule, (t.rules.get(f.rule) ?? 0) + 1);
        tiles.set(k, t);
      }
      if (!tiles.size) return `hotspots: no located lint warnings on the ${w}x${h} canvas`;
      const top = [...tiles].sort((a, b) => b[1].n - a[1].n).slice(0, 8);
      return [`hotspots (${T}x${T} tiles, by open lint warnings):`, ...top.map(([k, t]) => {
        const [tx, ty] = k.split(",").map(Number);
        const x0 = tx * T, y0 = ty * T, x1 = Math.min(w, x0 + T) - 1, y1 = Math.min(h, y0 + T) - 1;
        return `  x=${x0}..${x1} y=${y0}..${y1}: ${t.n} (${[...t.rules].map(([r, n]) => `${r} ${n}`).join(", ")}) → inspect_region x0=${x0} y0=${y0} x1=${x1} y1=${y1}${T * T > 1024 ? " format=blocks" : ""}`;
      })].join("\n");
    }
    case "pixel": {
      const { x, y } = args;
      if (x === undefined || y === undefined) throw new ArtError("pixel needs x and y");
      if (x < 0 || y < 0 || x >= w || y >= h) throw new ArtError(`(${x},${y}) is outside the ${w}x${h} canvas`);
      const v = r.canvas.data[y * w + x];
      const o = r.owner[y * w + x];
      const e = pal.entry(v);
      let edited = false;
      if (o) {
        const b = r.layout.boxes.get(o);
        if (b) edited = doc.get(o).overlay.has(x - b.x, y - b.y);
      }
      return `(${x},${y}): ${e ? `${e.key} = ${e.name} ${toHex(e.rgb)} (lightness ${lightness(e.rgb).toFixed(2)})` : "transparent"} · owner ${o ? doc.path(o) : "none"}${edited ? " · manual edit" : ""}`;
    }
    case "bbox": {
      if (!args.a) throw new ArtError("bbox needs a=NODE");
      const v = visual(args.a);
      const b = r.layout.boxes.get(v.id)!;
      let n = 0;
      for (const p of v.l.raster.data) if (p) n++;
      return `${doc.path(v.id)}: layout box (${b.x},${b.y}) ${b.w}x${b.h} [edges x ${b.x}..${b.x + b.w} y ${b.y}..${b.y + b.h}] · drawn pixels (${v.x0},${v.y0})-(${v.x1},${v.y1}) ${v.x1 - v.x0 + 1}x${v.y1 - v.y0 + 1} · ${n} px`;
    }
    case "gap": {
      if (!args.a || !args.b) throw new ArtError("gap needs a=NODE b=NODE");
      const A = visual(args.a), B = visual(args.b);
      const gx = Math.max(B.x0 - A.x1 - 1, A.x0 - B.x1 - 1);
      const gy = Math.max(B.y0 - A.y1 - 1, A.y0 - B.y1 - 1);
      // exact minimum pixel distance (Chebyshev) between drawn pixels
      const pts = (v: typeof A) => { const out: [number, number][] = []; const L = v.l.raster; for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) if (L.data[y * L.w + x]) out.push([L.x + x, L.y + y]); return out; };
      const pa = pts(A), pb = pts(B);
      let best = Infinity;
      if (pa.length * pb.length <= 4_000_000) for (const p of pa) for (const q of pb) { const d = Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])); if (d < best) best = d; }
      const rel = best === 0 ? "overlap" : best === 1 ? "touching (adjacent pixels)" : `${best - 1} px of empty space between them at the closest point`;
      return `${args.a} ↔ ${args.b}: ${rel} · horizontal gap ${gx < 0 ? "none (overlap in x)" : gx} · vertical gap ${gy < 0 ? "none (overlap in y)" : gy}`;
    }
    case "symmetry": {
      const axis = args.axis ?? "vertical";
      let x0 = 0, y0 = 0, x1 = w - 1, y1 = h - 1;
      let data = r.canvas.data, W = w;
      if (args.a) { const v = visual(args.a); x0 = v.x0; y0 = v.y0; x1 = v.x1; y1 = v.y1; }
      const mism: string[] = [];
      let tot = 0, bad = 0, shapeBad = 0;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const mx = axis === "vertical" ? x0 + x1 - x : x, my = axis === "vertical" ? y : y0 + y1 - y;
        if (axis === "vertical" ? mx < x : my < y) continue;
        const a = data[y * W + x], b = data[my * W + mx];
        if (!a && !b) continue;
        tot++;
        if (!a !== !b) shapeBad++;
        if (a !== b) { bad++; if (mism.length < 12) mism.push(`(${x},${y})=${a ? pal.entry(a)!.key : "."} vs (${mx},${my})=${b ? pal.entry(b)!.key : "."}`); }
      }
      const axisPos = axis === "vertical" ? `x=${(x0 + x1 + 1) / 2}` : `y=${(y0 + y1 + 1) / 2}`;
      const pct = (k: number) => (tot ? ((100 * (tot - k)) / tot).toFixed(1) : "100");
      return `${axis} symmetry of ${args.a ?? "canvas"} about ${axisPos}: shape ${pct(shapeBad)}% (${shapeBad} silhouette mismatches) · color ${pct(bad)}% (${bad} mismatched pairs; directional shading is expected to break color symmetry)${mism.length ? "\n  " + mism.join("\n  ") + (bad > mism.length ? `\n  … ${bad - mism.length} more` : "") : ""}`;
    }
    case "colors": {
      const counts = new Map<number, number>();
      const src = args.a ? visual(args.a).l.raster.data : r.canvas.data;
      let total = 0;
      for (const v of src) if (v) { counts.set(v, (counts.get(v) ?? 0) + 1); total++; }
      const rows = [...counts].sort((a, b) => b[1] - a[1]).map(([i, n]) => { const e = pal.entry(i)!; return `  ${e.key.padEnd(4)} ${e.name.padEnd(14)} ${toHex(e.rgb)} L=${lightness(e.rgb).toFixed(2)} ${String(n).padStart(5)} px ${((100 * n) / total).toFixed(1)}%`; });
      return `${counts.size} colors in ${args.a ?? "canvas"} (${total} px):\n${rows.join("\n")}`;
    }
    case "contrast": {
      if (!args.a || !args.b) throw new ArtError("contrast needs a= and b= (nodes or palette colors)");
      const dom = (ref: string) => { if (doc.tryFind(ref) === null && pal.has(ref)) return pal.resolve(ref); const c = new Map<number, number>(); for (const v of visual(ref).l.raster.data) if (v) c.set(v, (c.get(v) ?? 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0][0]; };
      const ea = pal.entry(dom(args.a))!, eb = pal.entry(dom(args.b))!;
      const dl = Math.abs(lightness(ea.rgb) - lightness(eb.rgb));
      const de = deltaE(ea.rgb, eb.rgb);
      const verdict = dl >= 0.2 ? "strong value contrast" : dl >= 0.1 ? "moderate value contrast" : de >= 0.12 ? "low value contrast but distinct hue (may merge in grayscale/small sizes)" : "LOW contrast: these will merge";
      return `${args.a} (${ea.name}) vs ${args.b} (${eb.name}): Δlightness ${dl.toFixed(3)}, ΔE ${de.toFixed(3)} → ${verdict}`;
    }
  }
}
