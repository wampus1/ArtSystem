// Purpose-built views for model vision. Principles from the research:
//  * one art pixel must cover at least one vision patch, so views are nearest-neighbor zoomed;
//  * coordinates are drawn as TEXT on the edges (models read text far better than they count);
//  * every view fits a token budget (Claude: ≈ width*height/750 tokens; long edge ≤ 1568px);
//  * specialized views isolate one question each (silhouette, values, palette keys, changes).

import { ArtDocument } from "../core/document.js";
import { render } from "../core/render.js";
import { lightness } from "../core/color.js";
import { ArtError } from "../core/errors.js";
import { encodeRGBA } from "./png.js";
import { drawText, textWidth, GLYPH_H } from "./font.js";
import { Region } from "../perception/grid.js";

export const VIEW_KINDS = ["zoom", "overview", "actual", "silhouette", "value", "palette_map", "parts", "diff", "tile", "sprite"] as const;
export type ViewKind = (typeof VIEW_KINDS)[number];

export interface ViewOptions {
  kind: ViewKind;
  region?: Region;
  budget?: number; // approx image tokens
  before?: ArtDocument; // for diff
  grid?: boolean;
}

export interface ViewResult { png: Buffer; width: number; height: number; tokens: number; note: string }

const MAX_EDGE = 1568;
export const estimateTokens = (w: number, h: number) => Math.ceil((w * h) / 750);

class Img {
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

function hstack(panels: Img[], captions: string[], gap = 12): Img {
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
      if (cols > 64 || rows > 64) throw new ArtError(`kind=sprite is for small art (up to 64x64); this is ${cols}x${rows}`, { hint: "view a region or node, or kind=actual" });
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
