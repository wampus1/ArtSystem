// Purpose-built views for model vision. Principles from the research:
//  * one art pixel must cover at least one vision patch, so views are nearest-neighbor zoomed;
//  * coordinates are drawn as TEXT on the edges (models read text far better than they count);
//  * every view fits a token budget (Claude: ≈ width*height/750 tokens; long edge ≤ 1568px);
//  * specialized views isolate one question each (silhouette, values, palette keys, changes).

import { plainPerson } from "../perception/person.js";
import { lostIn, lostText, Side } from "./lost.js";
import { planOf } from "../perception/place.js";
import { describePlan, plansOf, solvePlan } from "../plan/plan.js";
import { drawPlan, roomShots } from "./planview.js";
import { clayOf } from "../perception/forms.js";
import { ArtDocument } from "../core/document.js";
import { render } from "../core/render.js";
import { lightness } from "../core/color.js";
import { ArtError } from "../core/errors.js";
import { encodeRGBA } from "./png.js";
import { animNames, frames } from "./frames.js";
import { dirsOf, facing } from "./targets.js";
import { boneEnds, posed, readPose, readRig, solve } from "../core/rig.js";
import { readSculpt, stillPose, extent, project, V3 } from "../core/sculpt.js";
import { moodOf } from "../core/portrait.js";
import { withMood } from "../core/portraitnode.js";
import { decodeLegend } from "../core/sprite.js";
import { sculptProps } from "../core/sculptnode.js";
import { mesh } from "../mesh/model.js";
import { report } from "../mesh/write.js";
import { Eye, shot, shots } from "./meshview.js";
import { inkShot } from "./inkview.js";
import { add, mul } from "../mesh/forms.js";
import { drawText, textWidth, GLYPH_H } from "./font.js";
import { Region } from "../perception/grid.js";
import { review, reviewText } from "../perception/review.js";

export const VIEW_KINDS = ["zoom", "overview", "actual", "silhouette", "value", "palette_map", "parts", "diff", "tile", "sprite", "rig", "anim", "sculpt", "dirs", "moods", "read", "review", "form", "plan", "mesh", "pixels", "room"] as const;
export type ViewKind = (typeof VIEW_KINDS)[number];

export interface ViewOptions {
  kind: ViewKind;
  region?: Region;
  budget?: number; // approx image tokens
  before?: ArtDocument; // for diff
  grid?: boolean;
  anim?: string; // for anim: which animation
  frames?: number; // for anim: only so many, evenly spread, for a quick look
  node?: string; // for rig and anim: which sprite
}

export interface ViewResult { png: Buffer; width: number; height: number; tokens: number; note: string }

const MAX_EDGE = 1568;
export const estimateTokens = (w: number, h: number) => Math.ceil((w * h) / 750);

export class Img {
  data: Uint8Array;
  constructor(public w: number, public h: number, bg: [number, number, number] = [255, 255, 255]) {
    this.data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) { this.data[i * 4] = bg[0]; this.data[i * 4 + 1] = bg[1]; this.data[i * 4 + 2] = bg[2]; this.data[i * 4 + 3] = 255; }
  }
  rect(x: number, y: number, w: number, h: number, c: [number, number, number]) {
    const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(this.w, x + w), y1 = Math.min(this.h, y + h);
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const i = (yy * this.w + xx) * 4; this.data[i] = c[0]; this.data[i + 1] = c[1]; this.data[i + 2] = c[2]; }
  }
  text(x: number, y: number, s: string, scale: number, c: [number, number, number] = [40, 40, 40]) { drawText(this.data, this.w, this.h, x, y, s, scale, c); }
  png() { return encodeRGBA(this.w, this.h, this.data); }
}

type Painter = (x: number, y: number) => [number, number, number] | null; // null = transparent

function checker(x: number, y: number, s: number, px: number, py: number): [number, number, number] {
  const q = Math.max(2, Math.floor(s / 2));
  return (Math.floor(px / q) + Math.floor(py / q)) % 2 ? [204, 204, 204] : [236, 236, 236];
}

/** Pick the largest integer cell scale whose image fits the budget and the max edge. */
function fitScale(cols: number, rows: number, budget: number, extraW: number, extraH: number, maxScale = 32): number {
  const maxArea = budget * 750;
  let s = maxScale;
  while (s > 1 && ((cols * s + extraW) * (rows * s + extraH) > maxArea || cols * s + extraW > MAX_EDGE || rows * s + extraH > MAX_EDGE)) s--;
  return s;
}

function labelStep(maxLabel: string, s: number, fs: number): number {
  for (const step of [1, 2, 4, 5, 8, 10, 16, 20, 32, 50, 64]) if (textWidth(maxLabel, fs) + 2 <= step * s) return step;
  return 100;
}

/** A zoomed, gridded, coordinate-labeled panel. */
function gridPanel(reg: Region, s: number, paint: Painter, opts: { grid: boolean; labels: boolean; cellText?: (x: number, y: number) => { t: string; dark: boolean } | null; unit?: number; origin?: [number, number] }): Img {
  const cols = reg.x1 - reg.x0 + 1, rows = reg.y1 - reg.y0 + 1;
  // unit/origin: cells stand for unit x unit canvas pixels starting at origin (overview); labels are canvas coordinates
  const unit = opts.unit ?? 1, [ox, oy] = opts.origin ?? [0, 0];
  const fs = s >= 14 ? 2 : 1;
  const left = opts.labels ? textWidth(String(oy + reg.y1 * unit), fs) + 6 : 0;
  const top = opts.labels ? GLYPH_H * fs + 6 : 0;
  const img = new Img(left + cols * s + (opts.labels ? 2 : 0), top + rows * s + (opts.labels ? 2 : 0), [255, 255, 255]);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const ax = reg.x0 + x, ay = reg.y0 + y;
    const c = paint(ax, ay);
    for (let py = 0; py < s; py++) for (let px = 0; px < s; px++) {
      const col = c ?? checker(ax, ay, s, px, py);
      const i = ((top + y * s + py) * img.w + left + x * s + px) * 4;
      img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2];
    }
  }
  if (opts.grid && s >= 4) {
    for (let x = 0; x <= cols; x++) {
      const major = (reg.x0 + x) % 8 === 0;
      img.rect(left + x * s - (x === cols ? 1 : 0), top, 1, rows * s, major ? [60, 60, 200] : [150, 150, 150]);
    }
    for (let y = 0; y <= rows; y++) {
      const major = (reg.y0 + y) % 8 === 0;
      img.rect(left, top + y * s - (y === rows ? 1 : 0), cols * s, 1, major ? [60, 60, 200] : [150, 150, 150]);
    }
  }
  if (opts.cellText) {
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const ct = opts.cellText(reg.x0 + x, reg.y0 + y);
      if (!ct) continue;
      const cfs = s >= 20 ? 2 : 1;
      const tw = textWidth(ct.t, cfs);
      img.text(left + x * s + Math.floor((s - tw) / 2) + 1, top + y * s + Math.floor((s - GLYPH_H * cfs) / 2) + 1, ct.t, cfs, ct.dark ? [0, 0, 0] : [255, 255, 255]);
    }
  }
  if (opts.labels) {
    const xs = labelStep(String(ox + reg.x1 * unit), s, fs), ys = Math.max(1, labelStep("0", s, fs) && Math.ceil((GLYPH_H * fs + 2) / s));
    for (let x = 0; x < cols; x++) {
      const ax = reg.x0 + x;
      if (ax % xs !== 0 && x !== 0) continue;
      const t = String(ox + ax * unit);
      img.text(left + x * s + Math.floor((s - textWidth(t, fs)) / 2), 2, t, fs);
    }
    for (let y = 0; y < rows; y++) {
      const ay = reg.y0 + y;
      if (ay % ys !== 0 && y !== 0) continue;
      const t = String(oy + ay * unit);
      img.text(left - 4 - textWidth(t, fs), top + y * s + Math.floor((s - GLYPH_H * fs) / 2), t, fs);
    }
  }
  return img;
}

export function hstack(panels: Img[], captions: string[], gap = 12): Img {
  const capH = GLYPH_H * 2 + 6;
  const w = panels.reduce((a, p) => a + p.w, 0) + gap * (panels.length - 1);
  const h = Math.max(...panels.map((p) => p.h)) + capH;
  const out = new Img(w, h, [255, 255, 255]);
  let x = 0;
  panels.forEach((p, k) => {
    out.text(x, 2, captions[k] ?? "", 2);
    for (let y = 0; y < p.h; y++) out.data.set(p.data.subarray(y * p.w * 4, (y + 1) * p.w * 4), ((y + capH) * w + x) * 4);
    x += p.w + gap;
  });
  return out;
}

const PART_COLORS: [number, number, number][] = [[230, 25, 75], [60, 180, 75], [0, 130, 200], [245, 130, 48], [145, 30, 180], [70, 240, 240], [240, 50, 230], [210, 245, 60], [250, 190, 212], [0, 128, 128], [170, 110, 40], [128, 0, 0], [128, 128, 0], [0, 0, 128], [255, 225, 25], [128, 128, 128]];

export function view(doc: ArtDocument, opt: ViewOptions): ViewResult {
  const r = render(doc);
  const { w: W, h: H } = doc.canvas;
  const reg = opt.region ?? { x0: 0, y0: 0, x1: W - 1, y1: H - 1 };
  const cols = reg.x1 - reg.x0 + 1, rows = reg.y1 - reg.y0 + 1;
  const budget = opt.budget ?? 1200;
  const lut = doc.palette.lut();
  const bgIdx = doc.canvas.bg && doc.canvas.bg !== "transparent" ? (() => { try { return doc.palette.resolve(doc.canvas.bg); } catch { return 0; } })() : 0;
  const rgbAt = (data: Uint8Array) => (x: number, y: number): [number, number, number] | null => {
    if (x < 0 || y < 0 || x >= W || y >= H) return null;
    const v = data[y * W + x] || bgIdx;
    return v ? [lut[v * 4], lut[v * 4 + 1], lut[v * 4 + 2]] : null;
  };
  const paint = rgbAt(r.canvas.data);
  let img: Img, note = "";
  const needScale = (min: number, s: number) => {
    if (s < min) {
      const need = estimateTokens(cols * min + 40, rows * min + 20);
      throw new ArtError(`a ${cols}x${rows} region can't be shown at ≥${min}px per art pixel within ${budget} tokens`, { hint: `crop to a node/region, raise budget to ~${need}, or use kind=overview for the whole picture` });
    }
  };
  switch (opt.kind) {
    case "zoom": case "value": case "palette_map": case "parts": {
      let partIds: Map<number, number> | null = null;
      if (opt.kind === "parts") {
        partIds = new Map();
        for (let y = reg.y0; y <= reg.y1; y++) for (let x = reg.x0; x <= reg.x1; x++) { const o = r.owner[y * W + x]; if (o && !partIds.has(o)) partIds.set(o, partIds.size); }
      }
      const extraH = partIds ? (partIds.size + 1) * 14 : 0;
      const s = fitScale(cols, rows, budget, 40, 20 + extraH, opt.kind === "palette_map" ? 40 : 32);
      needScale(opt.kind === "palette_map" ? 10 : 4, s);
      if (opt.kind === "zoom") img = gridPanel(reg, s, paint, { grid: opt.grid ?? true, labels: true });
      else if (opt.kind === "value") {
        img = gridPanel(reg, s, (x, y) => { const c = paint(x, y); if (!c) return null; const v = Math.round(255 * Math.min(1, lightness({ r: c[0], g: c[1], b: c[2] }))); return [v, v, v]; }, { grid: opt.grid ?? true, labels: true });
        note = "grayscale = perceived lightness (OKLab L); check that forms separate by value alone";
      } else if (opt.kind === "palette_map") {
        img = gridPanel(reg, s, paint, {
          grid: true, labels: true,
          cellText: (x, y) => { const v = r.canvas.data[y * W + x]; if (!v) return null; const e = doc.palette.entry(v)!; return { t: e.key, dark: lightness(e.rgb) > 0.6 }; },
        });
        note = "each cell is labeled with its palette key";
      } else {
        const ids = partIds!;
        const panel = gridPanel(reg, s, (x, y) => { const o = r.owner[y * W + x]; return o ? PART_COLORS[ids.get(o)! % PART_COLORS.length] : null; }, { grid: opt.grid ?? false, labels: true });
        const legendH = (ids.size + 1) * 14;
        const legendW = Math.max(...[...ids.keys()].map((id) => 24 + textWidth(doc.path(id), 2)));
        img = new Img(Math.max(panel.w, legendW), panel.h + legendH, [255, 255, 255]);
        for (let y = 0; y < panel.h; y++) img.data.set(panel.data.subarray(y * panel.w * 4, (y + 1) * panel.w * 4), y * img.w * 4);
        let ly = panel.h + 4;
        for (const [id, k] of ids) { img.rect(4, ly, 10, 10, PART_COLORS[k % PART_COLORS.length]); img.text(20, ly + 1, doc.path(id), 2, [30, 30, 30]); ly += 14; }
        note = "each color is one node (who owns each pixel); legend below";
      }
      note = `${s}px per art pixel, gridlines every pixel (blue every 8)` + (note ? `; ${note}` : "");
      break;
    }
    case "overview": {
      // Downsample by an integer factor f: each cell is the most common color of its f x f block
      // (transparent only if most of the block is). Labels stay in canvas coordinates.
      let f = 1;
      while (fitScale(Math.ceil(cols / f), Math.ceil(rows / f), budget, 40, 20, 4) < 2 && f < 256) f++;
      const cw = Math.ceil(cols / f), ch = Math.ceil(rows / f);
      const cells = new Uint8Array(cw * ch);
      const cnt = new Uint32Array(256), seen: number[] = [];
      for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
        seen.length = 0;
        const bx = reg.x0 + cx * f, by = reg.y0 + cy * f;
        for (let y = by; y < Math.min(by + f, reg.y1 + 1); y++) for (let x = bx; x < Math.min(bx + f, reg.x1 + 1); x++) {
          const v = r.canvas.data[y * W + x];
          if (!cnt[v]++) seen.push(v);
        }
        let best = 0, bc = -1;
        for (const v of seen) { if (cnt[v] > bc || (cnt[v] === bc && v && !best)) { bc = cnt[v]; best = v; } cnt[v] = 0; }
        cells[cy * cw + cx] = best;
      }
      const s = fitScale(cw, ch, budget, 40, 20, 8);
      const vreg = { x0: 0, y0: 0, x1: cw - 1, y1: ch - 1 };
      img = gridPanel(vreg, s, (x, y) => { const v = cells[y * cw + x] || bgIdx; return v ? [lut[v * 4], lut[v * 4 + 1], lut[v * 4 + 2]] : null; }, { grid: false, labels: true, unit: f, origin: [reg.x0, reg.y0] });
      note = f === 1 ? `full resolution at ${s}x (no downsampling needed)` : `downsampled ${f}:1 (each cell = most common color of a ${f}x${f} block), ${s}px per cell; labels are canvas coordinates. Zoom into a region for exact pixels.`;
      break;
    }
    case "actual": {
      const panels: Img[] = [], caps: string[] = [];
      for (const s of [1, 2, 4]) {
        const pw = panels.reduce((a, p) => a + p.w + 12, 0) + cols * s;
        if (cols * s > MAX_EDGE || rows * s > MAX_EDGE || estimateTokens(pw, rows * s + 20) > budget) break;
        panels.push(gridPanel(reg, s, paint, { grid: false, labels: false })); caps.push(`${s}x`);
      }
      if (!panels.length) throw new ArtError(`a ${cols}x${rows} region is too large to show at 1x within ${budget} tokens`, { hint: "use kind=overview for the whole picture, or view a region" });
      img = hstack(panels, caps);
      note = "the art at its real display sizes (1x, 2x, 4x): this is what players see";
      break;
    }
    case "silhouette": {
      const s = fitScale(cols, rows, budget, 0, 0, 8);
      img = gridPanel(reg, s, (x, y) => (paint(x, y) ? [0, 0, 0] : [255, 255, 255]), { grid: false, labels: false });
      note = `solid silhouette at ${s}x: can you tell what it is from the shape alone?`;
      break;
    }
    case "sprite": {
      // everything one asks of small art in one picture: pixels, 1x-3x size, light/dark/mid
      // backgrounds, silhouette and values
      if (cols > 96 || rows > 96) throw new ArtError(`kind=sprite is for small art (up to 96x96); this is ${cols}x${rows}`, { hint: "view a region or node, or kind=actual" });
      const s = Math.max(4, Math.min(16, Math.floor((Math.max(cols, rows) > 20 ? 384 : 256) / Math.max(cols, rows))));
      const big = gridPanel(reg, s, paint, { grid: opt.grid ?? false, labels: true });
      const k = Math.max(1, Math.min(4, Math.floor(80 / Math.max(cols, rows)))), pad = 4;
      const cell = (bg: [number, number, number], z: number, f: (x: number, y: number) => [number, number, number] | null) => {
        const im = new Img(cols * z + 2 * pad, rows * z + 2 * pad, bg);
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const c = f(reg.x0 + x, reg.y0 + y); if (c) im.rect(pad + x * z, pad + y * z, z, z, c); }
        return im;
      };
      const gray = (x: number, y: number): [number, number, number] | null => { const c = paint(x, y); if (!c) return null; const v = Math.round(255 * Math.min(1, lightness({ r: c[0], g: c[1], b: c[2] }))); return [v, v, v]; };
      const DARK: [number, number, number] = [30, 28, 38], MID: [number, number, number] = [96, 128, 88], LIGHT: [number, number, number] = [232, 232, 226];
      const cells: [string, Img][] = [["dark", cell(DARK, k, paint)], ["mid", cell(MID, k, paint)], ["light", cell(LIGHT, k, paint)], ["shape", cell([255, 255, 255], k, (x, y) => (paint(x, y) ? [0, 0, 0] : null))], ["values", cell(LIGHT, k, gray)]];
      const cw = cells[0][1].w + 8, ch = cells[0][1].h + 18, per = 3;
      const ones = [1, 2, 3].map((z) => cell(MID, z, paint));
      const rightW = Math.max(cw * per, ones.reduce((a, o) => a + o.w + 8, 0)), rightH = ch * 2 + 18 + ones[2].h;
      img = new Img(big.w + 12 + rightW, Math.max(big.h, rightH), [255, 255, 255]);
      const blit = (im: Img, X: number, Y: number) => { for (let y = 0; y < im.h; y++) img.data.set(im.data.subarray(y * im.w * 4, (y + 1) * im.w * 4), ((Y + y) * img.w + X) * 4); };
      blit(big, 0, 0);
      const X0 = big.w + 12;
      cells.forEach(([t, im], i) => { const X = X0 + (i % per) * cw, Y = Math.floor(i / per) * ch; img.text(X, Y + 2, t, 1); blit(im, X, Y + 10); });
      img.text(X0, ch * 2 + 2, "1x 2x 3x", 1);
      let X = X0; for (const o of ones) { blit(o, X, ch * 2 + 10); X += o.w + 8; }
      note = `${s}px per art pixel; right: ${k}x on dark, mid and light backgrounds, silhouette, values, and real sizes 1x-3x. Ask: is it recognizable at 1x, does the silhouette alone say what it is, do the parts separate in values?`;
      break;
    }
    case "read": {
      // the tests painters make before they add detail: far away, in black, in three values, with half-closed eyes
      let bx0 = reg.x1, by0 = reg.y1, bx1 = reg.x0, by1 = reg.y0; for (let y = reg.y0; y <= reg.y1; y++) for (let x = reg.x0; x <= reg.x1; x++) if (r.canvas.data[y * W + x]) { bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); }
      if (bx1 < bx0) throw new ArtError("nothing is drawn there"); const w = bx1 - bx0 + 1, h = by1 - by0 + 1; if (w > 384 || h > 384) throw new ArtError(`kind=read is for figures up to 384 px, this is ${w}x${h}`, { hint: "view a node or region" });
      const k = Math.max(1, Math.min(4, Math.round(290 / Math.max(w, h)))), pad = 6, MID: [number, number, number] = [118, 128, 122], L = (c: [number, number, number]) => lightness({ r: c[0], g: c[1], b: c[2] });
      const cell = (z: number, bg: [number, number, number], f: (x: number, y: number) => [number, number, number] | null) => { const im = new Img(w * z + 2 * pad, h * z + 2 * pad, bg); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f(bx0 + x, by0 + y); if (c) im.rect(pad + x * z, pad + y * z, z, z, c); } return im; };
      const all: number[] = []; for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) { const c = paint(x, y); if (c) all.push(L(c)); } all.sort((a, b) => a - b); let g = [all[Math.floor(all.length * 0.15)], all[Math.floor(all.length * 0.5)], all[Math.floor(all.length * 0.88)]]; // three groups that fit this figure
      for (let t = 0; t < 12; t++) { const s = [0, 0, 0], n = [0, 0, 0]; for (const v of all) { const i = v < (g[0] + g[1]) / 2 ? 0 : v < (g[1] + g[2]) / 2 ? 1 : 2; s[i] += v; n[i]++; } g = g.map((v, i) => (n[i] ? s[i] / n[i] : v)); }
      const group = (v: number) => (v < (g[0] + g[1]) / 2 ? 0 : v < (g[1] + g[2]) / 2 ? 1 : 2), share = [0, 0, 0]; for (const v of all) share[group(v)]++; const tone = [26, 128, 232];
      const three = (x: number, y: number): [number, number, number] | null => { const c = paint(x, y); if (!c) return null; const v = tone[group(L(c))]; return [v, v, v]; };
      const f = Math.max(3, Math.round(Math.max(w, h) / 20)), blur = (x: number, y: number): [number, number, number] | null => { const X = Math.floor((x - bx0) / f) * f + bx0, Y = Math.floor((y - by0) / f) * f + by0; let n = 0, s = 0; const a = [0, 0, 0]; for (let v = 0; v < f; v++) for (let u = 0; u < f; u++) { const c = X + u <= bx1 && Y + v <= by1 ? paint(X + u, Y + v) : null; s++; if (c) { n++; a[0] += c[0]; a[1] += c[1]; a[2] += c[2]; } } return n * 3 > s ? [a[0] / n, a[1] / n, a[2] / n] : null; };
      const panels = [cell(1, MID, paint), cell(k, MID, paint), cell(k, [255, 255, 255], (x, y) => (paint(x, y) ? [0, 0, 0] : null)), cell(k, [150, 160, 190], three), cell(k, MID, blur)];
      img = hstack(panels, ["1x", `${k}x`, "black", "3 values", "squint"]);
      note = `values: ${share.map((v, i) => `${Math.round((100 * v) / all.length)}% ${["dark", "middle", "light"][i]}`).join(", ")}. Ask, from left to right: does 1x say what it is? Does black alone say what it is and what it does (count its limbs, find its head)? Do the three values make large connected shapes, one of them leading, or crumbs? With half-closed eyes, where do you look first, and is that the face or the weapon? A no means: change the big forms, not the details${["idea", "shape", "focus", "values"].some((q) => doc.spec[q]) ? `. Your plan: ${["idea", "shape", "focus", "values"].filter((q) => doc.spec[q]).map((q) => `${q}: ${doc.spec[q]}`).join(" · ")}. Does the picture keep it?` : ""}`;
      break;
    }
    case "review": {
      // one round of looking: numbers on the picture, the same numbers in the text, and the views that show what habit hides
      const q = review(doc), f = q.figure; if (!f) throw new ArtError("nothing is drawn yet"); const m = 2, X0 = Math.max(0, f[0] - m), Y0 = Math.max(0, f[1] - m), X1 = Math.min(W - 1, f[2] + m), Y1 = Math.min(H - 1, f[3] + m), w = X1 - X0 + 1, h = Y1 - Y0 + 1;
      if (w > 512 || h > 512) throw new ArtError(`kind=review is for pictures up to 512 px, this is ${w}x${h}`, { hint: "critique and view kind=overview for big scenes" }); const s = Math.max(1, Math.min(14, Math.floor(640 / Math.max(w, h)))), big = gridPanel({ x0: X0, y0: Y0, x1: X1, y1: Y1 }, s, paint, { grid: false, labels: true }), ox = big.w - 2 - w * s, oy = big.h - 2 - h * s, HOT: [number, number, number] = [235, 0, 90];
      const taken: [number, number][] = []; q.points.forEach((p, i) => { if (!p.box) return; const bx = ox + (Math.max(X0, p.box[0]) - X0) * s, by = oy + (Math.max(Y0, p.box[1]) - Y0) * s, ex = ox + (Math.min(X1, p.box[2]) - X0 + 1) * s, ey = oy + (Math.min(Y1, p.box[3]) - Y0 + 1) * s, L = Math.max(6, Math.min(22, Math.round((ex - bx) / 4))); for (const [cx, cy, sx, sy] of [[bx, by, 1, 1], [ex, by, -1, 1], [bx, ey, 1, -1], [ex, ey, -1, -1]]) { big.rect(sx > 0 ? cx : cx - L, sy > 0 ? cy : cy - 2, L, 2, HOT); big.rect(sx > 0 ? cx : cx - 2, sy > 0 ? cy : cy - L, 2, L, HOT); } // corners only: a full frame would hide the edge it is about
        let tx = Math.min(big.w - 20, Math.max(ox, bx + 3)), ty = Math.min(big.h - 20, Math.max(oy, by + 3)); while (taken.some(([a, b]) => Math.abs(a - tx) < 19 && Math.abs(b - ty) < 19)) { tx += 20; if (tx > big.w - 20) { tx = ox + 3; ty += 20; } } taken.push([tx, ty]); big.rect(tx, ty, 18, 18, [255, 255, 255]); big.rect(tx + 1, ty + 1, 16, 16, HOT); big.text(tx + 5, ty + 3, String(i + 1), 2, [255, 255, 255]); });
      const k = Math.max(1, Math.min(4, Math.floor(200 / Math.max(w, h)))), pad = 4, cell = (z: number, bg: [number, number, number], g: (x: number, y: number) => [number, number, number] | null) => { const im = new Img(w * z + 2 * pad, h * z + 2 * pad, bg); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = g(X0 + x, Y0 + y); if (c) im.rect(pad + x * z, pad + y * z, z, z, c); } return im; }, MID: [number, number, number] = [118, 128, 122];
      const small: [string, Img][] = [["1x", cell(1, MID, paint)], ["values", cell(k, [150, 160, 190], (x, y) => { const c = paint(x, y); if (!c) return null; const v = Math.round(255 * Math.min(1, lightness({ r: c[0], g: c[1], b: c[2] }))); return [v, v, v]; })], ["mirrored", cell(k, MID, (x, y) => paint(X1 - (x - X0), y))]]; const rw = Math.max(...small.map(([, q]) => q.w)), rh = small.reduce((a, [, q]) => a + q.h + 14, 0); img = new Img(big.w + 12 + rw, Math.max(big.h, rh), [255, 255, 255]); const blit = (im: Img, X: number, Y: number) => { for (let y = 0; y < im.h; y++) img.data.set(im.data.subarray(y * im.w * 4, (y + 1) * im.w * 4), ((Y + y) * img.w + X) * 4); };
      blit(big, 0, 0); let Y = 0; for (const [t, im] of small) { img.text(big.w + 12, Y + 2, t, 1); blit(im, big.w + 12, Y + 10); Y += im.h + 14; }
      note = `${s}px per art pixel, numbers as below; right: real size, values, and mirrored (what is crooked shows there).\n${reviewText(doc, q)}`; break;
    }
    case "anim": {
      // every frame in reading order, then all of them on top of each other: arcs, slipping feet and
      // parts that jump show there at once
      const f = frames(doc, opt.anim, opt.node, opt.frames), n = f.frames.length, lut = doc.palette.lut(), at = (d: Uint8Array) => (x: number, y: number): [number, number, number] | null => { const v = d[y * W + x]; return v ? [lut[v * 4], lut[v * 4 + 1], lut[v * 4 + 2]] : null; };
      let best = { s: 0, per: 1, off: 0 };
      for (let per = 1; per <= n + 1; per++) { const rs = Math.ceil((n + 1) / per); let s = 1; while (s < 12 && (cols * (s + 1) + 6) * per <= MAX_EDGE && (rows * (s + 1) + 16) * rs <= MAX_EDGE && (cols * (s + 1) + 6) * per * (rows * (s + 1) + 16) * rs <= budget * 750) s++; const off = Math.abs(Math.log((cols * per) / (rows * rs) / 1.4)); if (s > best.s || (s === best.s && off < best.off)) best = { s, per, off }; }
      const { s, per } = best, cw = cols * s + 6, ch = rows * s + 16;
      img = new Img(cw * per, ch * Math.ceil((n + 1) / per), [255, 255, 255]);
      f.frames.forEach((d, k) => { const X = (k % per) * cw, Y = Math.floor(k / per) * ch, p = at(d); img.text(X + 1, Y + 2, String(f.index[k]), 1); img.rect(X, Y + 11, cols * s, rows * s, [120, 144, 112]); for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const c = p(reg.x0 + x, reg.y0 + y); if (c) img.rect(X + x * s, Y + 11 + y * s, s, s, c); } });
      const X = (n % per) * cw, Y = Math.floor(n / per) * ch; img.text(X + 1, Y + 2, "all", 1);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { let q = 0; for (const d of f.frames) if (d[(reg.y0 + y) * W + reg.x0 + x]) q++; const v = Math.round(255 - (225 * q) / n); img.rect(X + x * s, Y + 11 + y * s, s, s, [v, v, q && q < n ? Math.min(255, v + 30) : v]); }
      note = `${f.name}: ${n < f.anim.frames ? `${n} of ${f.anim.frames}` : n} frames at ${f.anim.fps} fps (${f.anim.mode}), ${s}px per art pixel; "all" = every frame on top of each other (dark = always covered: planted feet and the body should be dark, tips fan out evenly). Ask: does each frame read on its own, are the extremes clearly different, does the last lead into the first?`;
      break;
    }
    case "dirs": {
      // how a character of a top-down or side-view game faces: standing, then its walk, one row per way
      const names = animNames(doc, opt.node), want = opt.anim ?? names.find((q) => /^walk/.test(q)) ?? names[0], ways = dirsOf("4"), lut = doc.palette.lut();
      const lines = ways.map((w) => { const d = facing(doc, w); return [render(d).canvas.data, ...(want ? frames(d, want, opt.node, Math.min(opt.frames ?? 8, 8)).frames : [])]; }), per = lines[0].length, s = Math.max(1, Math.min(8, Math.floor(MAX_EDGE / (cols * per + 8)), Math.floor((MAX_EDGE - 50) / (rows * 4)), Math.floor(Math.sqrt((budget * 750) / (cols * per * rows * 4))))), cw = cols * s + 4, ch = rows * s + 13; img = new Img(cw * per, ch * 4, [255, 255, 255]);
      lines.forEach((l, j) => { img.text(1, j * ch + 2, ways[j], 1); l.forEach((d, k) => { const X = k * cw, Y = j * ch + 11; img.rect(X, Y, cols * s, rows * s, [120, 144, 112]); for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const v = d[(reg.y0 + y) * W + reg.x0 + x]; if (v) img.rect(X + x * s, Y + y * s, s, s, [lut[v * 4], lut[v * 4 + 1], lut[v * 4 + 2]]); } }); });
      note = `the four ways to face, standing first${want ? `, then ${want}` : ""}, ${s}px per art pixel. Ask: is it the same person in every row (hair, belt, bag), does the face look out of the front row, do left and right hold things in the same hand? Export all of it: target=... dirs=4`;
      break;
    }
    case "moods": {
      const n = [...doc.nodes.values()].find((q) => q.props.portrait && (!opt.node || q.id === doc.find(opt.node))); if (!n) throw new ArtError("there is no portrait here", { hint: "help portrait" });
      const list = (n.props.moods ?? "calm,joy,sad,anger,surprise,fear").split(",").slice(0, 12), per = Math.min(list.length, 4), nr = Math.ceil(list.length / per), s = Math.max(1, Math.min(6, Math.floor(MAX_EDGE / (cols * per + 8)), Math.floor((MAX_EDGE - 13 * nr) / (rows * nr)), Math.floor(Math.sqrt((budget * 750) / (cols * per * rows * nr))))), cw = cols * s + 4, ch = rows * s + 13, lut = doc.palette.lut(); img = new Img(cw * per, ch * nr, [255, 255, 255]);
      list.forEach((m, k) => { const d = doc.clone(), q = d.get(n.id); q.props = withMood(d, q.props, moodOf(m)); d.touch(); const v = render(d).canvas.data, X = (k % per) * cw, Y = Math.floor(k / per) * ch; img.text(X + 1, Y + 2, m, 1); img.rect(X, Y + 11, cols * s, rows * s, [96, 92, 104]); for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const c = v[(reg.y0 + y) * W + reg.x0 + x]; if (c) img.rect(X + x * s, Y + 11 + y * s, s, s, [lut[c * 4], lut[c * 4 + 1], lut[c * 4 + 2]]); } });
      note = `${n.name} in ${list.length} moods${n.props.moods ? "" : " (none are stored: portrait NAME moods=...)"}, ${s}px per art pixel. Ask: does each face say its word without the label, and is it still the same person?`; break;
    }
    case "rig": {
      // the bones over the faded sprite, and every part on its own with what the others hide
      const n = [...doc.nodes.values()].find((q) => q.props.rig && (!opt.node || q.id === doc.find(opt.node)));
      if (!n) throw new ArtError("there is no rigged sprite here", { hint: "help rig" });
      const rig = readRig(n.props)!, pose = readPose(n.props), b = r.layout.boxes.get(n.id)!, s = Math.max(3, Math.min(12, Math.floor(420 / Math.max(cols, rows))));
      const big = gridPanel(reg, s, (x, y) => { const c = paint(x, y); return c ? (c.map((v) => Math.round(v * 0.45 + 140)) as [number, number, number]) : null; }, { grid: false, labels: true }), ox = big.w - 2 - cols * s, oy = big.h - 2 - rows * s;
      const COL: [number, number, number][] = [[200, 30, 60], [20, 90, 200], [10, 130, 70], [170, 60, 180], [190, 100, 0], [0, 130, 150]];
      boneEnds(rig, solve(rig, pose)).forEach((q, i) => {
        const P = ([x, y]: [number, number]) => [ox + (x + b.x - reg.x0 + 0.5) * s, oy + (y + b.y - reg.y0 + 0.5) * s], [x0, y0] = P(q.a), [x1, y1] = P(q.b), L = Math.hypot(x1 - x0, y1 - y0), c = COL[i % COL.length];
        for (let t = 0; t <= L; t++) { const e = Math.max(1, Math.round(3 * (1 - t / L))); big.rect(Math.round(x0 + ((x1 - x0) * t) / L - e / 2), Math.round(y0 + ((y1 - y0) * t) / L - e / 2), e, e, c); }
        big.rect(Math.round(x0) - 3, Math.round(y0) - 3, 7, 7, c); big.rect(Math.round(x0) - 1, Math.round(y0) - 1, 3, 3, [255, 255, 255]);
        const tw = textWidth(q.name, 1), tx = Math.max(0, Math.min(big.w - tw - 2, Math.round((x0 + x1) / 2) + 4)), ty = Math.round((y0 + y1) / 2) - 3; big.rect(tx - 1, ty - 1, tw + 2, GLYPH_H + 2, [255, 255, 255]); big.text(tx, ty, q.name, 1, c);
      });
      // parts cropped to their shape, all at one scale
      const tiles = rig.parts.map((p) => {
        const d = doc.clone(), m = d.nodes.get(n.id)!; m.effects = m.effects.filter((e) => e.type === "outline");
        m.props = posed(m.props, { ...pose, off: Object.fromEntries(rig.parts.map((q) => [q.name, q !== p])) }); d.touch();
        const l = render(d).nodes.get(n.id)!.raster; let x0 = l.w, y0 = l.h, x1 = 0, y1 = 0;
        for (let i = 0; i < l.data.length; i++) if (l.data[i]) { const x = i % l.w, y = (i / l.w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        return { p, l, x0, y0, w: Math.max(1, x1 - x0 + 1), h: Math.max(1, y1 - y0 + 1) };
      });
      const k = Math.max(1, Math.min(6, Math.floor(130 / Math.max(...tiles.map((t) => Math.max(t.w, t.h)))))), wide = Math.min(MAX_EDGE - big.w - 12, Math.max(300, Math.round(Math.sqrt(tiles.reduce((q, t) => q + (t.w * k + 10) * (t.h * k + 22), 0) * 1.5))));
      let X = 0, Y = 0, line = 0; const spot = tiles.map((t) => { const tw = Math.max(t.w * k, textWidth(t.p.name + " (off)", 1)) + 10, th = t.h * k + 20; if (X && X + tw > wide) { X = 0; Y += line; line = 0; } const q = [X, Y]; X += tw; line = Math.max(line, th); return q; });
      img = new Img(big.w + 12 + wide, Math.max(big.h, Y + line), [255, 255, 255]);
      for (let y = 0; y < big.h; y++) img.data.set(big.data.subarray(y * big.w * 4, (y + 1) * big.w * 4), y * img.w * 4);
      const lut = doc.palette.lut();
      tiles.forEach((t, i) => {
        const X = big.w + 12 + spot[i][0], Y = spot[i][1]; img.text(X, Y + 2, `${t.p.name}${t.p.off ? " (off)" : ""}`, 1); img.rect(X, Y + 11, t.w * k, t.h * k, [226, 230, 222]);
        for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) { const v = t.l.data[(y + t.y0) * t.l.w + x + t.x0]; if (v) img.rect(X + x * k, Y + 11 + y * k, k, k, [lut[v * 4], lut[v * 4 + 1], lut[v * 4 + 2]]); }
      });
      note = `left: bones over ${n.name} (square = joint); right: each part alone. Every part must be a finished shape: a chest without a bite where the arm lies, limbs that run past their joint`;
      break;
    }
    case "form": {
      // grey clay, three tones, outline: is it well built before it is well colored?
      const c = clayOf(doc, opt.node), { w, h } = c.m; let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let i = 0; i < w * h; i++) if (c.r.rows[(i / w) | 0][i % w] !== ".") { x0 = Math.min(x0, i % w); x1 = Math.max(x1, i % w); y0 = Math.min(y0, (i / w) | 0); y1 = Math.max(y1, (i / w) | 0); }
      const cw = x1 - x0 + 3, ch = y1 - y0 + 3, s = Math.max(1, Math.min(8, Math.floor(Math.sqrt((budget * 750) / 3 / (cw * ch))), Math.floor(MAX_EDGE / 3 / cw))), T = [26, 52, 82, 116, 152, 190, 226];
      img = new Img((cw * s + 6) * 3, ch * s + 12, [255, 255, 255]);
      ["clay: the forms alone", "light, half, shade", "outline"].forEach((t, k) => { const X = k * (cw * s + 6); img.text(X + 1, 2, t, 1); img.rect(X, 11, cw * s, ch * s, k === 2 ? [255, 255, 255] : [150, 164, 146]); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const d = c.r.tones[y * w + x]; if (c.r.rows[y][x] === ".") continue; const v = d === "." ? 3 : +d, g = k === 0 ? T[Math.min(6, v)] : k === 1 ? (v >= 4 ? 230 : v >= 2 ? 128 : 34) : 0; img.rect(X + (x - x0 + 1) * s, 11 + (y - y0 + 1) * s, s, s, [g, g, g]); } });
      note = `${c.text}\nJudge the build here, not the colors: does each form turn from light to shade, does one lie over the other, would the outline alone tell what it is?`;
      break;
    }
    case "sculpt": {
      // a turnaround: mistakes in depth hide in one view and show in the next
      const n = [...doc.nodes.values()].find((q) => q.props.sculpt && (!opt.node || q.id === doc.find(opt.node)));
      if (!n) throw new ArtError("there is no sculpt here", { hint: "help sculpt" });
      const m = readSculpt(n.props)!, lut = doc.palette.lut(), side = (Math.ceil(Math.max(m.w, m.h) / 8) + 1) * 8;
      const tiles = ([["now", m.yaw, m.pitch], ["side", 0, 0], ["front", 90, 0], ["top", 0, 90], ["other side", m.yaw + 180, m.pitch], ["3/4 front", 60, 15]] as const).map(([t, yaw, pitch]) => {
        const q = { ...m, yaw, pitch, w: side, h: side, shadow: undefined, ...(m.place ? { draft: true, lights: undefined, graded: undefined, lit: undefined, colors: undefined } : {}) }, e = extent(q, stillPose()); q.scale = m.scale * Math.min(1, (side - 2) / Math.max(e[2] - e[0], e[3] - e[1])); const f = extent(q, stillPose());
        q.ox = Math.round(side / 2 - (f[0] + f[2]) / 2); q.oy = Math.round(side / 2 + (f[1] + f[3]) / 2);
        return { t, joints: t === "side" || t === "front" || t === "top", r: { ...sculptProps(doc, n.props, stillPose(), q), q } };
      });
      const s = Math.max(2, Math.min(8, Math.floor(Math.sqrt((budget * 750) / 6) / side), Math.floor(MAX_EDGE / 3 / side) - 0)), cw = side * s + 6, ch = side * s + 14; img = new Img(cw * 3, ch * 2, [255, 255, 255]);
      const lg = decodeLegend(n.props.legend);
      tiles.forEach(({ t, joints, r }, k) => {
        const X = (k % 3) * cw, Y = Math.floor(k / 3) * ch; img.text(X + 1, Y + 2, t, 1); img.rect(X, Y + 11, side * s, side * s, [150, 164, 146]);
        r.r.rows.forEach((row, y) => { for (let x = 0; x < side; x++) { const c = row[x]; if (c === ".") continue; const e = doc.palette.entry(doc.palette.resolve(lg.get(c)!.color))!, d = r.r.tones[y * side + x], v = d === "." ? e.index : doc.palette.ramps.get(e.group)!.indices[+d] ?? e.index; img.rect(X + x * s, Y + 11 + y * s, s, s, [lut[v * 4], lut[v * 4 + 1], lut[v * 4 + 2]]); } });
        if (joints) { // a ruler in the creature's own units, so that a place in the picture can be read as (x,y,z)
          const q = { ...m, yaw: t === "side" ? 0 : t === "front" ? 90 : 0, pitch: t === "top" ? 90 : 0, w: side, h: side, scale: r.q.scale, ox: r.q.ox, oy: r.q.oy }, step = side / q.scale > 160 ? 40 : 20, axes: [number, string][] = t === "side" ? [[0, "x"], [1, "y"]] : t === "front" ? [[2, "z"], [1, "y"]] : [[0, "x"], [2, "z"]];
          axes.forEach(([k, name]) => { for (let u = -400; u <= 400; u += step) { const v: V3 = [0, 0, 0]; v[k] = u; const p = project(q, stillPose(), v), up = k === axes[1][0], at = up ? p[1] : p[0]; if (at < 1 || at > side - 1) continue; const a = Math.round(at * s); for (let i = 0; i < side * s; i += u ? 6 : 3) up ? img.rect(X + i, Y + 11 + a, 2, 1, [96, 108, 96]) : img.rect(X + a, Y + 11 + i, 1, 2, [96, 108, 96]); img.text(up ? X + 2 : X + a + 2, up ? Y + 11 + a + 2 : Y + 11 + side * s - 8, `${u ? "" : name}${u}`, 1); } });
        }
        if (joints) for (const j of r.r.joints) { const x = X + Math.round(j.x * s), y = Y + 11 + Math.round(j.y * s); if (j.x < 0 || j.y < 0 || j.x > side || j.y > side) continue; img.rect(x - 2, y - 2, 5, 5, [255, 255, 255]); img.rect(x - 1, y - 1, 3, 3, [210, 20, 60]); }
      });
      note = `${n.name} from six sides (red = joints; lines = every 20 units (40 for large ones), x forward, y up, z its left), ${s}px per pixel; side and front are level, top looks straight down. Check: limbs attached and not inside the body, both sides present, weight over the feet, eyes and claws on the surface`;
      break;
    }
    case "mesh": {
      // the finished 3D model as a game shows it
      const n = [...doc.nodes.values()].find((q) => q.props.sculpt && (!opt.node || q.id === doc.find(opt.node))); if (!n) throw new ArtError("only a sculpt becomes a 3D model, and there is none here", { hint: "help sculpt" });
      const m = mesh(doc, n), clip = opt.anim ? m.clips.find((c) => c.name === opt.anim) : m.clips[0]; if (opt.anim && !clip) throw new ArtError(`${n.name} has no clip ${opt.anim}`, { suggestions: m.clips.map((c) => c.name) }); const W = Math.max(200, Math.min(500, Math.floor(Math.sqrt((budget * 750) / 6 / 0.75)))), H = Math.round(W * 0.75), big = Math.max(1, Math.round(W / 210)), tiles = shots(m, !!readSculpt(n.props)!.place, clip?.name); img = new Img(W * 3 + 8, (H + 14) * 2, [255, 255, 255]);
      tiles.forEach((t, k) => { const e = t.wire ? 1 : big, w0 = Math.ceil(W / e), q = shot(m, w0, Math.ceil(H / e), t.eye, { wire: t.wire, clip: t.clip, time: t.time }), p = e === 1 ? q : new Uint8Array(W * H * 4), X = (k % 3) * (W + 4), Y = Math.floor(k / 3) * (H + 14); img.text(X + 1, Y + 2, t.name, 1); if (e > 1) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = (((y / e) | 0) * w0 + ((x / e) | 0)) * 4, d = (y * W + x) * 4; p[d] = q[s]; p[d + 1] = q[s + 1]; p[d + 2] = q[s + 2]; p[d + 3] = q[s + 3]; } for (let y = 0; y < H; y++) img.data.set(p.subarray(y * W * 4, (y + 1) * W * 4), ((Y + 11 + y) * img.w + X) * 4); });
      note = `${report(m, `${n.name} as target=glb`)}\nShown in the coarse pixels of the game, not as a smooth model: that is how it will be seen, so judge it like that and add nothing that only a close look would find. To judge here: does the form hold from every side, also where a flat view never looks (behind, below)? Do eyes and marks sit where they should? Is anything open, or flat like paper? The numbers count for a whole room of such things.`;
      break;
    }
    case "pixels": {
      // the model in a game drawn as 3D pixels
      const n = [...doc.nodes.values()].find((q) => q.props.sculpt && (!opt.node || q.id === doc.find(opt.node))); if (!n) throw new ArtError("only a sculpt becomes a 3D model, and there is none here", { hint: "help sculpt" });
      const m = mesh(doc, n), clip = opt.anim ? m.clips.find((c) => c.name === opt.anim) : undefined; if (opt.anim && !clip) throw new ArtError(`${n.name} has no clip ${opt.anim}`, { suggestions: m.clips.map((c) => c.name) });
      // as many pixels as a thing has in a game where it stands a few steps away, and from the sides a flat view never shows
      const S = readSculpt(n.props)!, place = !!S.place; let lost = ""; const H = place ? 180 : 120, W = place ? 240 : 120, all = shots(m, place, clip?.name), time = clip ? clip.seconds / 2 : 0, pics: { name: string; p: Uint8Array }[] = [];
      const lamps = m.lamps.map((l) => ({ at: l.at, color: l.color.map((v) => v * l.power * 1.6) as V3, reach: l.reach }));
      if (place) for (const t of [all[4], clip ? all[5] : all[2]]) pics.push({ name: `${t.name}, as 3D pixels`, p: inkShot(m, W, H, t.eye, { clip: t.clip ?? clip?.name, time: t.time ?? time, sun: [0.46, 0.83, 0.32], follow: 0, shadow: !lamps.length && t !== all[4], lamps, ...(lamps.length ? { sunlight: [0.45, 0.48, 0.6] as V3, sky: [0.6, 0.62, 0.75] as V3 } : {}) }) });
      else { // first the picture the author knows, then the model from the same place: what differs is lost on the way into 3D
        const q = { ...S, w: W, h: H, shadow: undefined }, e = extent(q, stillPose()); q.scale = S.scale * Math.min(1, (H - 6) / Math.max(e[2] - e[0], e[3] - e[1])); const f = extent(q, stillPose()); q.ox = Math.round(W / 2 - (f[0] + f[2]) / 2); q.oy = Math.round(H / 2 + (f[1] + f[3]) / 2);
        const R = sculptProps(doc, n.props, stillPose(), q).r, lut = doc.palette.lut(), lg = decodeLegend(n.props.legend), flat = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) flat.set([70, 74, 92, 255], i * 4);
        R.rows.forEach((row, y) => { for (let x = 0; x < W; x++) { const c = row[x]; if (c === "." || !lg.get(c)) continue; const e = doc.palette.entry(doc.palette.resolve(lg.get(c)!.color))!, d = R.tones[y * W + x], v = d === "." ? e.index : doc.palette.ramps.get(e.group)!.indices[+d] ?? e.index; flat.set([lut[v * 4], lut[v * 4 + 1], lut[v * 4 + 2], 255], (y * W + x) * 4); } });
        const mid = mul(add(m.lo, m.hi), 0.5), a = ((90 - S.yaw) * Math.PI) / 180, h = (S.pitch * Math.PI) / 180, far = H / 2 / Math.tan((6 * Math.PI) / 180) / q.scale, same: Eye = { at: add(mid, mul([Math.cos(a) * Math.cos(h), Math.sin(h), Math.sin(a) * Math.cos(h)], far)), to: mid, fov: 12 };
        const side = (name: string): Side => ({ name, row: new Int16Array(W * H).fill(-1), dark: new Uint8Array(W * H) }), first = side("from the same side"), rest: Side[] = [];
        pics.push({ name: "the sprite", p: flat }, { name: "3D, same side", p: inkShot(m, W, H, same, { seen: first }) }); for (const t of [all[4], all[1], all[2], ...(clip ? [all[5]] : [])]) { const q = side(t.name); rest.push(q); pics.push({ name: t.name, p: inkShot(m, W, H, t.eye, { clip: t.clip ?? clip?.name, time: t.time ?? time, seen: q }) }); }
        lost = lostText(lostIn(doc, n.props.legend, W, H, R.rows as string[], first, rest, m.ink.groups), S); const dummy = plainPerson(S); if (dummy) lost = ` ${dummy}.${lost}`;
      }
      const s = Math.max(1, Math.min(3, Math.floor(Math.sqrt((budget * 750) / pics.length / (W * H))))); img = new Img((W * s + 4) * pics.length, H * s + 14, [255, 255, 255]);
      pics.forEach(({ name, p }, k) => { const X = k * (W * s + 4); img.text(X + 1, 2, name, 1); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; img.rect(X + x * s, 13 + y * s, s, s, [p[i], p[i + 1], p[i + 2]]); } });
      note = `${n.name} as a game with pixels=true shows it: ${H} pixels high${place ? " over the whole screen" : ", a few steps away"}, lit by the ink shader in the colors of its ramps (help ink).${place ? "" : " First the flat sprite, then the model from the same side: if the model falls behind there, a material or a form is missing, not light."}${lost} To judge here: is it known at once from EVERY side? Does each mass have a top, a side and an underside, or is it a balloon? Do limbs grow out of the trunk, or are they stuck on (a dark groove around them)? Is the heel narrower than the ball of the foot? What is smaller than two pixels of this picture is noise. The same in numbers: measure what=profile. More: help space, help pixels3d.`;
      break;
    }
    case "room": {
      // the interior of a plan, furnished, as who walks through it sees it
      const l = Object.keys(plansOf(doc)), [n, room] = (opt.node ?? l[0] ?? "").toLowerCase().split("."); if (!l.length) throw new ArtError("view kind=room shows a plan with its things in it, and there is no plan here", { hint: "help interiors. A single sculpt that is a room: view kind=pixels" }); const P = solvePlan(doc, n); if (room && !P.rooms.some((r) => r.name === room)) throw new ArtError(`${n} has no room "${room}"`, { suggestions: P.rooms.map((r) => r.name) });
      const W = 320, H = 200, { shots: S, note: more } = roomShots(doc, P, W, H, room), cols2 = S.length < 2 ? 1 : 2, s = Math.max(1, Math.min(3, Math.floor(Math.sqrt((budget * 750) / S.length / (W * H))))); img = new Img((W * s + 4) * cols2, (H * s + 14) * Math.ceil(S.length / cols2), [255, 255, 255]);
      S.forEach(({ name, p }, k) => { const X = (k % cols2) * (W * s + 4), Y = Math.floor(k / cols2) * (H * s + 14); img.text(X + 1, Y + 2, name, 1); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; img.rect(X + x * s, Y + 13 + y * s, s, s, [p[i], p[i + 1], p[i + 2]]); } });
      note = `${n}: ${S.map((q) => q.name).join(" · ")}, in the pixels of a game with pixels=true, from the eyes of the player (${P.player.h} units high).${more} node=${n}.ROOM shows one room from two sides.${P.faults.length ? ` To repair: ${P.faults.slice(0, 6).join(" · ")}` : ""} To judge here: is it known at once what the room is for? Is there one place the eye goes first? Are sizes right beside each other and beside the door? Does one see something of the next room? Is any corner or wall forgotten?`; break;
    }
    case "plan": {
      const drawn = plansOf(doc), pn = opt.node?.toLowerCase() ?? (Object.keys(drawn).length && ![...doc.nodes.values()].some((q) => q.props.sculpt && readSculpt(q.props)!.place) ? Object.keys(drawn)[0] : undefined); if (pn && drawn[pn]) { const P = solvePlan(doc, pn), w = P.map.nz * P.map.cell, h = P.map.nx * P.map.cell, s = Math.min(Math.sqrt((budget * 750) / (w * h)), (MAX_EDGE - 30) / Math.max(w, h)); img = new Img(Math.ceil(w * s) + 30, Math.ceil(h * s) + 30, [255, 255, 255]); drawPlan(P, img, s); note = `The plan ${pn} from above: front (+x) is up, left (+z) is left. Green: the player gets there; orange: free, but too tight; red: to repair. The light mark shows where a thing looks.\n${describePlan(P)}`; break; }
      // what an architect draws: the floor cut open from above, then every wall straight on, with rulers and names
      const n = [...doc.nodes.values()].filter((q) => q.props.sculpt && (!opt.node || q.id === doc.find(opt.node))).sort((a, b) => Number(!!readSculpt(b.props)!.place) - Number(!!readSculpt(a.props)!.place))[0]; if (!n) throw new ArtError("view kind=plan needs a sculpt: a room, a building, a piece of land", { hint: "help places" });
      const m = readSculpt(n.props)!, P = planOf(doc, n.id, m), T = P.tiles, cols2 = T.length < 2 ? 1 : 2, rowsN = Math.ceil(T.length / cols2), lut = doc.palette.lut(), lg = decodeLegend(n.props.legend), side = 140, s = Math.max(2, Math.min(5, Math.floor(Math.sqrt((budget * 750 * 1.3) / T.length) / side), Math.floor(MAX_EDGE / cols2 / side))), cw = side * s + 8, ch = side * s + 18; img = new Img(cw * cols2, ch * rowsN, [255, 255, 255]);
      T.forEach((v, k) => {
        const X = (k % cols2) * cw, Y = Math.floor(k / cols2) * ch, Z: Region = { x0: X, y0: Y + 15, x1: X + side * s, y1: Y + 15 + side * s }, q = { ...m, yaw: v.yaw, pitch: v.pitch, w: side, h: side, shadow: undefined, place: true, draft: true, lights: undefined, graded: undefined, lit: undefined, colors: undefined, parts: v.parts }, u = v.axes, reach = Math.max(v.hi[u[0]] - v.lo[u[0]], v.hi[u[1]] - v.lo[u[1]], 8); q.scale = (side - 26) / reach; q.ox = q.oy = 0; const mid = project(q, stillPose(), [0, 1, 2].map((a) => (v.lo[a] + v.hi[a]) / 2) as V3); q.ox = Math.round(side / 2 + 4 - mid[0]); q.oy = Math.round(side / 2 - 3 - mid[1]);
        const R = sculptProps(doc, n.props, stillPose(), q).r, at = (p: V3): [number, number] => { const w = project(q, stillPose(), p); return [X + Math.round(w[0] * s), Y + 15 + Math.round(w[1] * s)]; }; img.text(X + 2, Y + 3, v.title, 1); img.rect(Z.x0, Z.y0, side * s, side * s, [226, 230, 224]);
        R.rows.forEach((row, y) => { for (let x = 0; x < side; x++) { const c = row[x]; if (c === "." || !lg.get(c)) continue; const e = doc.palette.entry(doc.palette.resolve(lg.get(c)!.color))!, d = R.tones[y * side + x], w = d === "." ? e.index : doc.palette.ramps.get(e.group)!.indices[+d] ?? e.index; img.rect(X + x * s, Z.y0 + y * s, s, s, [0, 1, 2].map((a) => Math.round(lut[w * 4 + a] * 0.72 + 70)) as [number, number, number]); } });
        const step = [5, 10, 20, 40].find((a) => (a * q.scale * s) >= 34) ?? 80, line = (a: [number, number], b: [number, number], c: [number, number, number], dash = 0) => { const L = Math.max(1, Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); for (let i = 0; i <= L; i++) if (!dash || i % (2 * dash) < dash) { const x = Math.round(a[0] + ((b[0] - a[0]) * i) / L), y = Math.round(a[1] + ((b[1] - a[1]) * i) / L); if (x >= Z.x0 && x < Z.x1 && y >= Z.y0 && y < Z.y1) img.rect(x, y, 1, 1, c); } };
        u.forEach((a, i) => { for (let g = Math.ceil(v.lo[a] / step) * step; g <= v.hi[a]; g += step) { const p0 = [...v.lo] as V3, p1 = [...v.hi] as V3; p0[a] = p1[a] = g; for (let b = 0; b < 3; b++) if (!u.includes(b)) p1[b] = p0[b]; const A = at(p0), B = at(p1); line(A, B, g ? [120, 134, 150] : [40, 60, 160], 3); const w = `${g ? "" : "xyz"[a]}${g}`, low = A[i === 0 ? 1 : 0] > B[i === 0 ? 1 : 0] === (i === 0) ? A : B; if (i === 0) img.text(low[0] - Math.floor(textWidth(w, 1) / 2), Math.min(Z.y1 - 8, low[1] + 4), w, 1, [40, 60, 160]); else img.text(Math.max(Z.x0 + 1, low[0] - textWidth(w, 1) - 4), low[1] - 3, w, 1, [40, 60, 160]); } });
        const taken: Region[] = []; for (const b of v.marks) { const c = [0, 1].flatMap((i) => [0, 1].map((j) => { const p = [...b.lo] as V3; if (i) p[u[0]] = b.hi[u[0]]; if (j) p[u[1]] = b.hi[u[1]]; return at(p); })), col: [number, number, number] = b.open ? [20, 80, 220] : [200, 30, 40]; line(c[0], c[1], col); line(c[0], c[2], col); line(c[3], c[1], col); line(c[3], c[2], col); const w = textWidth(b.name, 1), x = Math.max(Z.x0 + 1, Math.min(Z.x1 - w - 2, Math.round((c[0][0] + c[3][0] - w) / 2))); let y = Math.max(Z.y0 + 1, Math.min(...c.map((e) => e[1])) + 3); while (y < Z.y1 - 10 && taken.some((e) => x < e.x1 && x + w > e.x0 && y < e.y1 && y + 8 > e.y0)) y += 9; taken.push({ x0: x, y0: y, x1: x + w + 2, y1: y + 9 }); img.rect(x - 1, y - 1, w + 2, 9, [255, 255, 255]); img.text(x, y, b.name, 1, col); }
      });
      note = `${n.name} as a plan: ${T.map((v) => v.title).join(" · ")}. Red = things, blue = openings, dashed lines every so many units with their numbers: read places from them. ${P.note}`;
      break;
    }
    case "tile": {
      const s = fitScale(cols * 3, rows * 3, budget, 0, 0, 8);
      img = new Img(cols * 3 * s, rows * 3 * s);
      for (let ty = 0; ty < 3; ty++) for (let tx = 0; tx < 3; tx++) for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const c = paint(reg.x0 + x, reg.y0 + y) ?? [236, 236, 236];
        img.rect((tx * cols + x) * s, (ty * rows + y) * s, s, s, c);
      }
      note = `3x3 tiling at ${s}x: look for seams and repeating artifacts`;
      break;
    }
    case "diff": {
      if (!opt.before) throw new ArtError("diff view needs a checkpoint to compare against");
      const rb = render(opt.before);
      const before = rgbAt(rb.canvas.data);
      const changed = (x: number, y: number) => rb.canvas.data[y * W + x] !== r.canvas.data[y * W + x];
      const s = fitScale(cols * 3, rows, budget, 120, 40, 24);
      needScale(3, s);
      const p1 = gridPanel(reg, s, before, { grid: false, labels: true });
      const p2 = gridPanel(reg, s, paint, { grid: false, labels: true });
      const p3 = gridPanel(reg, s, (x, y) => (changed(x, y) ? [255, 0, 200] : (() => { const c = paint(x, y); return c ? [Math.round(c[0] * 0.25 + 180), Math.round(c[1] * 0.25 + 180), Math.round(c[2] * 0.25 + 180)] : null; })()) as any, { grid: false, labels: true });
      img = hstack([p1, p2, p3], ["before", "after", "changed"]);
      note = "magenta = changed pixels";
      break;
    }
  }
  const png = img!.png();
  return { png, width: img!.w, height: img!.h, tokens: estimateTokens(img!.w, img!.h), note };
}

/** Several figures side by side on one ground line, each in color and in black: a family shows whether its members differ. */
export function lineupSheet(items: { name: string; w: number; h: number; rgba: Uint8Array }[]): { png: Buffer; width: number; height: number } {
  const cut = items.map((q) => { let x0 = q.w, y0 = q.h, x1 = -1, y1 = -1; for (let i = 0; i < q.w * q.h; i++) if (q.rgba[i * 4 + 3] > 40) { const x = i % q.w, y = (i / q.w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { ...q, x0, y0, bw: Math.max(1, x1 - x0 + 1), bh: Math.max(1, y1 - y0 + 1) }; });
  const f = Math.ceil(Math.max(...cut.map((q) => Math.max(q.bw, q.bh))) / 256), W = (q: (typeof cut)[number]) => Math.max(Math.ceil(q.bw / f), textWidth(q.name, 1)) + 14, MAX = 1200, rows: (typeof cut)[] = [[]]; let run = 0; for (const q of cut) { if (run + W(q) > MAX && rows[rows.length - 1].length) { rows.push([]); run = 0; } rows[rows.length - 1].push(q); run += W(q); }
  const z = rows.length === 1 && run * 2 <= MAX && f === 1 ? 2 : 1, high = rows.map((r) => Math.ceil(Math.max(...r.map((q) => q.bh)) / f)), img = new Img(z * Math.max(...rows.map((r) => r.reduce((a, q) => a + W(q), 0))), high.reduce((a, h) => a + z * (2 * h + 12) + 18, 0), [118, 128, 122]); let Y = 0;
  rows.forEach((r, k) => { let X = 0; const h = high[k]; img.rect(0, Y + z * (h + 6), img.w, z * (h + 6), [240, 240, 236]); for (const q of r) { const dx = X + z * 7; for (let y = 0; y < Math.floor(q.bh / f); y++) for (let x = 0; x < Math.floor(q.bw / f); x++) { const i = ((q.y0 + y * f) * q.w + q.x0 + x * f) * 4; if (q.rgba[i + 3] <= 40) continue; const top = h - Math.floor(q.bh / f) + y + 3; img.rect(dx + x * z, Y + top * z, z, z, [q.rgba[i], q.rgba[i + 1], q.rgba[i + 2]]); img.rect(dx + x * z, Y + (top + h + 6) * z, z, z, [0, 0, 0]); } img.text(dx, Y + z * (2 * h + 12) + 4, q.name, 1); X += z * W(q); } Y += z * (2 * h + 12) + 18; });
  return { png: encodeRGBA(img.w, img.h, img.data), width: img.w, height: img.h };
}
