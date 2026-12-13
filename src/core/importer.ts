// Import existing raster art (PNG) so the model can analyze, edit and extend it, or study a
// reference. Steps:
//  1. detect integer upscaling (sprites are often posted at 2x-8x) and undo it;
//  2. build palette indices: either EXTRACT the image's own colors (exact if few, else k-means in
//     OKLab) and organize them into hue-named ramps sorted dark→light, or MAP every pixel to the
//     nearest color of the current palette;
//  3. store the result as a `pixels` node whose overlay holds every opaque pixel.

import { ArtDocument, ArtNode, ROOT } from "./document.js";
import { Overlay } from "./overlay.js";
import { RGB, rgbToOklab, oklabToRgb, oklabToOklch, deltaE } from "./color.js";
import { ArtError } from "./errors.js";
import { DecodedImage } from "../render/png.js";

export interface ImportOptions {
  name: string;
  at?: [number, number];
  /** "extract" (default): add the image's colors as new ramps; "map": use the current palette. */
  palette?: "extract" | "map";
  maxColors?: number; // extract: cap (default 48)
  /** Integer downscale; "auto" (default) detects pixel-art upscaling. 1 = keep. */
  scale?: number | "auto";
  alphaThreshold?: number; // alpha below this is transparent (default 128)
  parent?: number;
}

export interface ImportResult { node: ArtNode; w: number; h: number; scale: number; colors: number; ramps: string[]; info: string[] }

/** Largest k such that the image is made of uniform k x k blocks (aligned at 0,0). */
export function detectUpscale(img: DecodedImage): number {
  const { w, h, rgba } = img;
  const px = new Uint32Array(rgba.buffer, rgba.byteOffset, w * h);
  // candidate: gcd of all horizontal and vertical run lengths (runs at the right/bottom edge excluded)
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  let g = 0;
  for (let y = 0; y < h && g !== 1; y++) {
    let run = 1;
    for (let x = 1; x < w; x++) { if (px[y * w + x] === px[y * w + x - 1]) run++; else { g = gcd(g, run); run = 1; if (g === 1) break; } }
  }
  for (let x = 0; x < w && g !== 1; x += Math.max(1, g || 1)) {
    let run = 1;
    for (let y = 1; y < h; y++) { if (px[y * w + x] === px[(y - 1) * w + x]) run++; else { g = gcd(g, run); run = 1; if (g === 1) break; } }
  }
  if (g <= 1) return 1;
  for (let k = g; k > 1; k--) {
    if (g % k || w % k || h % k) continue;
    let ok = true;
    for (let y = 0; y < h && ok; y++) for (let x = 0; x < w; x++) if (px[y * w + x] !== px[Math.floor(y / k) * k * w + Math.floor(x / k) * k]) { ok = false; break; }
    if (ok) return k;
  }
  return 1;
}

function downscale(img: DecodedImage, k: number): DecodedImage {
  if (k === 1) return img;
  const w = Math.floor(img.w / k), h = Math.floor(img.h / k), out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.set(img.rgba.subarray(((y * k) * img.w + x * k) * 4, ((y * k) * img.w + x * k) * 4 + 4), (y * w + x) * 4);
  return { w, h, rgba: out };
}

// OKLCH hue bounds (red ≈ 29°, yellow ≈ 110°, green ≈ 142°, blue ≈ 264°, magenta ≈ 328°)
const HUES: [number, string][] = [[12, "pink"], [45, "red"], [75, "orange"], [115, "yellow"], [135, "lime"], [170, "green"], [220, "teal"], [280, "blue"], [318, "purple"], [360, "pink"]];
export function hueName(rgb: RGB): string {
  const c = oklabToOklch(rgbToOklab(rgb));
  if (c.C < 0.035) return c.L < 0.2 ? "black" : c.L > 0.9 ? "white" : "gray";
  // orange-ish but dark and moderately saturated reads as brown
  if (c.h >= 40 && c.h < 100 && c.L < 0.6) return "brown";
  for (const [lim, n] of HUES) if (c.h < lim) return n;
  return "pink";
}

/** k-means in OKLab (deterministic init: most frequent colors, spread by distance). */
function quantize(colors: { rgb: RGB; n: number }[], k: number): { centers: RGB[]; assign: number[] } {
  const lab = colors.map((c) => rgbToOklab(c.rgb));
  const order = colors.map((_, i) => i).sort((a, b) => colors[b].n - colors[a].n);
  const centers = [lab[order[0]]];
  const dist = (a: { L: number; a: number; b: number }, b: { L: number; a: number; b: number }) => (a.L - b.L) ** 2 + (a.a - b.a) ** 2 + (a.b - b.b) ** 2;
  while (centers.length < k) { // farthest-point weighted by frequency
    let best = -1, bs = -1;
    for (const i of order) { const d = Math.min(...centers.map((c) => dist(c, lab[i]))) * Math.sqrt(colors[i].n); if (d > bs) { bs = d; best = i; } }
    if (bs <= 0) break;
    centers.push(lab[best]);
  }
  const assign = new Array(colors.length).fill(0);
  for (let it = 0; it < 12; it++) {
    for (let i = 0; i < lab.length; i++) { let b = 0, bd = Infinity; for (let j = 0; j < centers.length; j++) { const d = dist(lab[i], centers[j]); if (d < bd) { bd = d; b = j; } } assign[i] = b; }
    const acc = centers.map(() => ({ L: 0, a: 0, b: 0, n: 0 }));
    for (let i = 0; i < lab.length; i++) { const A = acc[assign[i]], n = colors[i].n; A.L += lab[i].L * n; A.a += lab[i].a * n; A.b += lab[i].b * n; A.n += n; }
    acc.forEach((A, j) => { if (A.n) centers[j] = { L: A.L / A.n, a: A.a / A.n, b: A.b / A.n }; });
  }
  return { centers: centers.map((c) => oklabToRgb(c)), assign };
}

export function importImage(doc: ArtDocument, src: DecodedImage, opt: ImportOptions): ImportResult {
  const info: string[] = [];
  const k = opt.scale === undefined || opt.scale === "auto" ? detectUpscale(src) : Math.max(1, Math.floor(opt.scale));
  const img = downscale(src, k);
  if (k > 1) info.push(`detected ${k}x upscaling: imported at ${img.w}x${img.h} (from ${src.w}x${src.h})`);
  const { w, h, rgba } = img;
  const thr = opt.alphaThreshold ?? 128;
  // unique opaque colors
  const counts = new Map<number, number>();
  let semi = 0;
  for (let i = 0; i < w * h; i++) {
    const a = rgba[i * 4 + 3];
    if (a < thr) continue;
    if (a < 255) semi++;
    const key = (rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (semi) info.push(`${semi} semi-transparent pixels made opaque (alpha ≥ ${thr}); pixel art has no partial alpha`);
  const uniq = [...counts].map(([key, n]) => ({ rgb: { r: key >> 16, g: (key >> 8) & 255, b: key & 255 }, n, key }));
  const colorIndex = new Map<number, number>(); // rgb key -> palette index
  const ramps: string[] = [];
  const pal = doc.palette;
  if ((opt.palette ?? "extract") === "map") {
    const entries = [...Array(256).keys()].map((i) => pal.entry(i)).filter((e) => e) as NonNullable<ReturnType<typeof pal.entry>>[];
    if (!entries.length) throw new ArtError("palette=map needs a palette; the current one is empty", { hint: "use palette=extract, or define a palette first" });
    let worst = 0;
    for (const u of uniq) {
      let best = entries[0], bd = Infinity;
      for (const e of entries) { const d = deltaE(u.rgb, e.rgb); if (d < bd) { bd = d; best = e; } }
      colorIndex.set(u.key, best.index); worst = Math.max(worst, bd);
    }
    info.push(`mapped ${uniq.length} colors onto the current palette (worst ΔE ${worst.toFixed(3)}${worst > 0.08 ? ": some colors changed noticeably" : ""})`);
  } else {
    const max = Math.min(opt.maxColors ?? 48, 255 - pal.size);
    if (max < 1) throw new ArtError("palette is full; use palette=map");
    let reps: RGB[], assign: number[];
    if (uniq.length <= max) { reps = uniq.map((u) => u.rgb); assign = uniq.map((_, i) => i); }
    else { const q = quantize(uniq, max); reps = q.centers; assign = q.assign; info.push(`${uniq.length} colors reduced to ${reps.length} (k-means in OKLab)`); }
    // Group representatives into ramps: hue-shifted ramps cross hue names by design, so group by
    // how the art USES colors — two colors join a ramp if they touch in the image and are close in
    // the chroma plane (OKLab a,b) while differing mostly in lightness. Near-black colors (outlines)
    // stay single. Each ramp is sorted dark→light and named after its middle color's hue.
    const repOf = new Map<number, number>(); uniq.forEach((u, i) => repOf.set(u.key, assign[i]));
    const pixRep = new Int32Array(w * h).fill(-1);
    for (let i = 0; i < w * h; i++) if (rgba[i * 4 + 3] >= thr) pixRep[i] = repOf.get((rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2])!;
    const R = reps.length, adj = new Map<number, number>();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = pixRep[y * w + x]; if (a < 0) continue;
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        if (x + dx >= w || y + dy >= h) continue;
        const b = pixRep[(y + dy) * w + x + dx];
        if (b >= 0 && b !== a) { const k2 = Math.min(a, b) * R + Math.max(a, b); adj.set(k2, (adj.get(k2) ?? 0) + 1); }
      }
    }
    const labs = reps.map((c) => rgbToOklab(c));
    const dark = (j: number) => labs[j].L < 0.24 && Math.hypot(labs[j].a, labs[j].b) < 0.06;
    const parent = reps.map((_, j) => j);
    const find = (j: number): number => (parent[j] === j ? j : (parent[j] = find(parent[j])));
    const pairs = [...adj].map(([k2, n]) => ({ a: Math.floor(k2 / R), b: k2 % R, n })).sort((p, q) => q.n - p.n);
    for (const { a, b, n } of pairs) {
      if (n < 2 || dark(a) || dark(b)) continue;
      const A = labs[a], B = labs[b];
      const dab = Math.hypot(A.a - B.a, A.b - B.b), dL = Math.abs(A.L - B.L);
      if (dab < 0.075 && dL < 0.4 && dab < dL + 0.03) parent[find(a)] = find(b);
    }
    const groups = new Map<number, number[]>();
    reps.forEach((_, j) => { const r = find(j); const g = groups.get(r) ?? []; g.push(j); groups.set(r, g); });
    const repIndex = new Array<number>(reps.length);
    const prefix = opt.name.replace(/[^a-z0-9_]/g, "_");
    for (const js of groups.values()) {
      js.sort((a, b) => labs[a].L - labs[b].L);
      const hue = hueName(reps[js[Math.floor(js.length / 2)]]);
      let name = `${prefix}_${hue}`, s = 2;
      while (pal.groupNames().includes(name)) name = `${prefix}_${hue}${s++}`;
      const idx = pal.addRamp(name, js.map((j) => reps[j]), Math.floor((js.length - 1) / 2));
      js.forEach((j, t) => (repIndex[j] = idx[t]));
      ramps.push(`${name}(${js.length})`);
    }
    uniq.forEach((u, i) => colorIndex.set(u.key, repIndex[assign[i]]));
  }
  const data = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (rgba[i * 4 + 3] < thr) continue;
    data[i] = colorIndex.get((rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2])!;
  }
  const [ax, ay] = opt.at ?? [0, 0];
  const node = doc.addNode(opt.parent ?? ROOT, opt.name, "pixels", { w: String(w), h: String(h) }, { mode: "at", at: `(${ax},${ay})` });
  node.overlay = Overlay.fromDense(data, w, h, 0);
  node.note = `imported ${w}x${h}`;
  doc.touch();
  return { node, w, h, scale: k, colors: new Set(colorIndex.values()).size, ramps, info };
}
