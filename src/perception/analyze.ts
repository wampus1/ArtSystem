// analyze / compare: statistics that describe pixel-art CRAFT, computed pixel by pixel, so the
// model can compare its work with a reference (imported PNG) numerically instead of by eye.
//
// The metrics follow common professional guidance:
//  * clusters, not noise: mean cluster size, share of 1-2px clusters (singletons read as noise)
//  * clean lines: doubles / jaggies per 1000 px
//  * readable silhouette: how much of the silhouette edge is a dark outline, and in how many colors
//  * deliberate AA: in-between tones at edges between two clusters (used sparingly by pros)
//  * value structure: lightness range and number of distinct values
//  * hue shifting: hue rotation per ramp step, and whether lighter steps move warm
//  * avoid pure black/white; dither and 1px tonal bands ("banding") rates

import { ArtDocument } from "../core/document.js";
import { render } from "../core/render.js";
import { rgbToOklab, oklabToOklch } from "../core/color.js";
import { lint } from "./lint.js";
import { regionFor, Region } from "./grid.js";

export interface Stats {
  region: Region; px: number; opaque: number; colors: number;
  clusters: number; meanCluster: number; smallClusterShare: number; smallClusterPx: number; // share of clusters ≤ 2px / of pixels in them
  orphanPer1k: number; doublesPer1k: number; jaggiesPer1k: number;
  edgePx: number; outlineCoverage: number; outlineColors: number;
  aaShare: number; // in-between pixels among cluster-border pixels
  valueMin: number; valueMax: number; valueLevels: number;
  hueShiftPerStep: number; warmLightShare: number; chromaTrend: number; ramps: number;
  pureBlackWhite: number; ditherShare: number; bandingShare: number;
  detailDensity: number; // share of opaque px with a differently colored opaque 4-neighbor (texture + edges)
  flatShare: number; // share of opaque px in large single-color areas (≥ 400 px): untextured fills
}

export function analyze(doc: ArtDocument, spec: { node?: string } = {}): Stats {
  const r = render(doc), W = doc.canvas.w;
  const reg = regionFor(doc, { node: spec.node });
  const rw = reg.x1 - reg.x0 + 1, rh = reg.y1 - reg.y0 + 1;
  const owner = spec.node ? doc.find(spec.node) : null;
  // pixels of the subject: in the region and (if a node was given) owned by it or its descendants
  const desc = new Set<number>();
  if (owner !== null) { const st = [owner]; while (st.length) { const n = st.pop()!; desc.add(n); st.push(...doc.get(n).children); } }
  const g = new Uint8Array(rw * rh);
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
    const i = (reg.y0 + y) * W + reg.x0 + x;
    if (owner === null || desc.has(r.owner[i])) g[y * rw + x] = r.canvas.data[i];
  }
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= rw || y >= rh ? 0 : g[y * rw + x]);
  const pal = doc.palette;
  const L = pal.lightnessTable();
  const lch = new Array<{ L: number; C: number; h: number } | null>(256).fill(null);
  for (let i = 1; i < 256; i++) { const e = pal.entry(i); if (e) lch[i] = oklabToOklch(rgbToOklab(e.rgb)); }

  let opaque = 0;
  const used = new Set<number>();
  for (const v of g) if (v) { opaque++; used.add(v); }
  // clusters (4-connected, same color)
  const lab = new Int32Array(rw * rh).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  let lattice = 0;
  for (let i = 0; i < g.length; i++) {
    if (!g[i] || lab[i] >= 0) continue;
    const id = sizes.length, c = g[i];
    let n = 0; lab[i] = id; stack.push(i);
    while (stack.length) {
      const j = stack.pop()!; n++;
      const x = j % rw, y = (j - x) / rw;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= rw || yy >= rh) continue;
        const k = yy * rw + xx;
        if (lab[k] < 0 && g[k] === c) { lab[k] = id; stack.push(k); }
      }
    }
    sizes.push(n);
    // a single pixel with ≥2 same-color diagonal neighbors is part of a dither lattice (texture),
    // not noise: keep it out of the cluster statistics
    if (n === 1) {
      const x = i % rw, y = (i - x) / rw;
      let dg = 0;
      for (const [dx, dy] of [[1, 1], [-1, -1], [1, -1], [-1, 1]]) if (at(x + dx, y + dy) === c) dg++;
      if (dg >= 2) { sizes.pop(); lattice++; }
    }
  }
  // lint-derived rates inside the subject
  const fs = lint(doc).filter((f) => f.x !== undefined && f.y !== undefined && f.x >= reg.x0 && f.x <= reg.x1 && f.y >= reg.y0 && f.y <= reg.y1 && at(f.x - reg.x0, f.y - reg.y0));
  const per1k = (rule: string) => (opaque ? (1000 * fs.filter((f) => f.rule === rule && f.severity !== "info").length) / opaque : 0);
  // silhouette edge & outline: an edge pixel is opaque with a transparent 4-neighbor
  let edge = 0, darkEdge = 0;
  const edgeColors = new Map<number, number>();
  // AA, dither, banding, pure black/white
  let border = 0, aa = 0, dither = 0, band = 0, rampPx = 0, pbw = 0;
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
    const c = at(x, y);
    if (!c) continue;
    const e = pal.entry(c)!;
    if ((e.rgb.r < 8 && e.rgb.g < 8 && e.rgb.b < 8) || (e.rgb.r > 247 && e.rgb.g > 247 && e.rgb.b > 247)) pbw++;
    const n4 = [at(x + 1, y), at(x - 1, y), at(x, y + 1), at(x, y - 1)];
    if (n4.includes(0)) {
      edge++;
      edgeColors.set(c, (edgeColors.get(c) ?? 0) + 1);
    }
    // in-between tone: neighbors of two other colors, this pixel's lightness strictly between them
    const others = [...new Set(n4.filter((v) => v && v !== c))];
    if (others.length >= 2 && !n4.includes(0)) {
      border++;
      let between = false;
      for (let a = 0; a < others.length && !between; a++) for (let b = a + 1; b < others.length; b++) {
        const la = L[others[a]], lb = L[others[b]], lc = L[c];
        if (Math.min(la, lb) + 0.02 < lc && lc < Math.max(la, lb) - 0.02) { between = true; break; }
      }
      if (between) aa++;
    }
    // checkerboard dither: 4-neighbors all one other color, diagonals all this color
    const d4 = [at(x + 1, y + 1), at(x - 1, y - 1), at(x + 1, y - 1), at(x - 1, y + 1)];
    if (n4[0] && n4[0] !== c && n4.every((v) => v === n4[0]) && d4.every((v) => v === c)) dither++;
    // 1px tonal band: a ramp tone squeezed between a darker and a lighter tone of the same ramp
    const ramp = pal.rampOf(c);
    if (ramp) {
      rampPx++;
      for (const [p, q] of [[n4[0], n4[1]], [n4[2], n4[3]]]) {
        if (p && q && pal.rampOf(p) === ramp && pal.rampOf(q) === ramp) {
          const sp = pal.entry(p)!.step, sq = pal.entry(q)!.step;
          if ((sp - e.step) * (sq - e.step) < 0) { band++; break; }
        }
      }
    }
  }
  // outline: the darkest edge color(s) covering the silhouette
  let outlineColors = 0;
  for (const [c, n] of edgeColors) if (L[c] < 0.32) { darkEdge += n; outlineColors++; }
  // value structure
  const vals = [...used].map((v) => L[v]).sort((a, b) => a - b);
  let levels = 0, last = -1;
  for (const v of vals) if (v - last > 0.04) { levels++; last = v; }
  // hue shift along ramps actually used
  let shift = 0, steps = 0, warm = 0, warmN = 0, chroma = 0, chromaN = 0, rampsUsed = 0;
  for (const rp of pal.ramps.values()) {
    if (!rp.indices.some((i) => used.has(i)) || rp.indices.length < 2) continue;
    rampsUsed++;
    for (let s = 1; s < rp.indices.length; s++) {
      const a = lch[rp.indices[s - 1]]!, b = lch[rp.indices[s]]!;
      if (a.C < 0.02 || b.C < 0.02) continue;
      let dh = b.h - a.h; if (dh > 180) dh -= 360; if (dh < -180) dh += 360;
      shift += Math.abs(dh); steps++;
      // lighter step closer to yellow (~100°) than the darker one = warm light
      const toY = (h: number) => Math.abs(((h - 100 + 540) % 360) - 180);
      warmN++; if (toY(b.h) < toY(a.h)) warm++;
    }
    const lo = lch[rp.indices[0]]!, hi = lch[rp.indices[rp.indices.length - 1]]!;
    chroma += hi.C - lo.C; chromaN++;
  }
  const small = sizes.filter((n) => n <= 2).length;
  let detail = 0, flat = 0;
  for (let i = 0; i < g.length; i++) {
    if (!g[i]) continue;
    if (sizes[lab[i]] >= 400) flat++;
    const x = i % rw, y = (i - x) / rw;
    if ((x + 1 < rw && g[i + 1] && g[i + 1] !== g[i]) || (x > 0 && g[i - 1] && g[i - 1] !== g[i]) || (y + 1 < rh && g[i + rw] && g[i + rw] !== g[i]) || (y > 0 && g[i - rw] && g[i - rw] !== g[i])) detail++;
  }
  return {
    region: reg, px: rw * rh, opaque, colors: used.size,
    clusters: sizes.length, meanCluster: sizes.length ? (opaque - lattice) / sizes.length : 0, smallClusterShare: sizes.length ? small / sizes.length : 0, smallClusterPx: opaque - lattice ? sizes.filter((n) => n <= 2).reduce((a, n) => a + n, 0) / (opaque - lattice) : 0,
    orphanPer1k: per1k("orphan_pixel"), doublesPer1k: per1k("doubles"), jaggiesPer1k: per1k("jaggies"),
    edgePx: edge, outlineCoverage: edge ? darkEdge / edge : 0, outlineColors,
    aaShare: border ? aa / border : 0,
    valueMin: vals[0] ?? 0, valueMax: vals[vals.length - 1] ?? 0, valueLevels: levels,
    hueShiftPerStep: steps ? shift / steps : 0, warmLightShare: warmN ? warm / warmN : 0, chromaTrend: chromaN ? chroma / chromaN : 0, ramps: rampsUsed,
    pureBlackWhite: opaque ? pbw / opaque : 0, ditherShare: opaque ? dither / opaque : 0, bandingShare: rampPx ? band / rampPx : 0,
    detailDensity: opaque ? detail / opaque : 0, flatShare: opaque ? flat / opaque : 0,
  };
}

const ROWS: [keyof Stats, string, (v: number) => string, string][] = [
  ["opaque", "opaque px", (v) => String(v), ""],
  ["colors", "colors used", (v) => String(v), ""],
  ["meanCluster", "mean cluster size (px)", (v) => v.toFixed(1), "bigger = cleaner color areas (dither lattices excluded)"],
  ["smallClusterShare", "clusters of 1-2 px", pct, "pro reference pieces: 39-64% (AA, highlights, detail)"],
  ["smallClusterPx", "pixels in 1-2 px clusters", pct, "pro references: 2.4-2.9%"],
  ["orphanPer1k", "orphan pixels /1000px", (v) => v.toFixed(2), ""],
  ["doublesPer1k", "doubles /1000px", (v) => v.toFixed(2), ""],
  ["jaggiesPer1k", "jaggies /1000px", (v) => v.toFixed(2), ""],
  ["outlineCoverage", "dark outline on silhouette", pct, "share of silhouette edge in dark colors (L<0.32)"],
  ["outlineColors", "outline colors", (v) => String(v), "1 = uniform outline; several = selective/colored"],
  ["aaShare", "in-between tones at color borders", pct, "AA / tonal transitions; pro references: 34-42%"],
  ["valueMin", "darkest value (L)", (v) => v.toFixed(2), "near 0 = pure black"],
  ["valueMax", "lightest value (L)", (v) => v.toFixed(2), ""],
  ["valueLevels", "distinct value levels", (v) => String(v), ""],
  ["hueShiftPerStep", "hue shift per ramp step", (v) => `${v.toFixed(1)}°`, "0 = flat ramps; ~8-25° typical with hue shifting"],
  ["warmLightShare", "ramp steps lighter→warmer", pct, "100% = consistent warm light / cool shadow"],
  ["chromaTrend", "chroma lightest-darkest", (v) => v.toFixed(3), "negative = highlights desaturate"],
  ["pureBlackWhite", "pure black/white px", pct, "some pros use pure black outlines/shadows; most tint their darkest color"],
  ["ditherShare", "checker-dither px", pct, ""],
  ["bandingShare", "1px tonal bands (banding)", pct, "tone strips 1px wide between darker and lighter tones of a ramp"],
  ["detailDensity", "detail density", pct, "px touching another color (edges + texture)"],
  ["flatShare", "large flat areas (≥400px one color)", pct, "untextured fills; high = material carried by shading alone"],
];
function pct(v: number) { return `${(v * 100).toFixed(1)}%`; }

export function formatStats(s: Stats, label: string): string {
  const lines = [`analysis of ${label} (${s.region.x1 - s.region.x0 + 1}x${s.region.y1 - s.region.y0 + 1} at ${s.region.x0},${s.region.y0}):`];
  for (const [k, name, f, hint] of ROWS) lines.push(`  ${name.padEnd(36)} ${f(s[k] as number).padStart(8)}${hint ? `   ${hint}` : ""}`);
  return lines.join("\n");
}

/** Side-by-side comparison with plain-language flags where the work departs from the reference. */
export function formatCompare(a: Stats, b: Stats, la: string, lb: string): string {
  const lines = [`compare ${la} (yours) vs ${lb} (reference):`, `  ${"metric".padEnd(36)} ${la.slice(0, 10).padStart(10)} ${lb.slice(0, 10).padStart(10)}`];
  for (const [k, name, f] of ROWS) lines.push(`  ${name.padEnd(36)} ${f(a[k] as number).padStart(10)} ${f(b[k] as number).padStart(10)}`);
  const flags: string[] = [];
  const ratio = (x: number, y: number) => (y > 0 ? x / y : x > 0 ? Infinity : 1);
  if (ratio(a.smallClusterPx, b.smallClusterPx) > 1.8 && a.smallClusterPx > 0.08) flags.push("more tiny clusters than the reference: merge stray pixels into larger shapes (lint orphan_pixel)");
  if (a.meanCluster < b.meanCluster * 0.6) flags.push("color areas are much smaller than the reference's: simplify shading into fewer, larger clusters");
  if (a.outlineCoverage + 0.2 < b.outlineCoverage) flags.push("the reference outlines its silhouette more fully: add/complete the outline");
  if (a.outlineCoverage > b.outlineCoverage + 0.25) flags.push("the reference uses less dark outline (selective or colored outlines): try outline mode=selective");
  if (a.hueShiftPerStep + 5 < b.hueShiftPerStep) flags.push(`the reference shifts hue ~${b.hueShiftPerStep.toFixed(0)}° per step; raise hue_shift on your ramps`);
  if (a.valueLevels + 2 < b.valueLevels) flags.push("the reference uses more distinct values: add a shadow or highlight step");
  if (a.valueMin < 0.06 && b.valueMin >= 0.1) flags.push("you use (near-)pure black; the reference's darkest color is a tinted dark");
  if (a.bandingShare > b.bandingShare * 2 && a.bandingShare > 0.04) flags.push("more 1px tonal bands than the reference: widen or merge shading steps (banding)");
  if (a.aaShare > b.aaShare * 2 && a.aaShare > 0.1) flags.push("more in-between edge pixels than the reference: AA may be blurring shapes");
  if (a.doublesPer1k + a.jaggiesPer1k > (b.doublesPer1k + b.jaggiesPer1k) * 2 + 0.5) flags.push("rougher lines than the reference (doubles/jaggies): run lint and apply fixes");
  if (a.flatShare > b.flatShare + 0.2) flags.push("much more of the picture is large flat single-color areas than in the reference: give materials texture (texture kind=rock|foliage|bricks|planks|shingles|waves|grain) instead of relying on shading");
  if (a.detailDensity < b.detailDensity * 0.6) flags.push("less detail per pixel than the reference: add material texture and secondary forms");
  if (a.colors > b.colors * 1.6 && a.colors > 12) flags.push("many more colors than the reference: consolidate ramps");
  lines.push(flags.length ? "flags:\n" + flags.map((f) => `  - ${f}`).join("\n") : "flags: none — the craft statistics are in line with the reference");
  lines.push("(statistics describe craft, not subject or composition; compare like with like: similar size and style)");
  return lines.join("\n");
}

