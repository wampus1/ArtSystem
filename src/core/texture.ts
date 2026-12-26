// Material textures, built the way pixel artists build them: from deliberate CLUSTERS (leaf
// clumps, rock facets, brick courses, wave dashes, craters), never from per-pixel noise. Every
// generator works in ramp steps relative to the pixel's current tone, so lighting set up by a
// gradient or shade survives underneath the texture. Hand-edited (locked) pixels are never
// touched. All randomness is seeded, so a document always renders the same.
//
// Why this exists: measured professional pieces carry their material in texture (leaf clusters,
// planes and cracks on rock, courses on walls, strokes on water) while form shading stays simple.
// A single "dome" shader applied to everything reads as plastic.

import { applyFloor } from "./floor.js";
import { Palette } from "./palette.js";
import { Layered, lightDir, pad, clampTone } from "./effects.js";
import { distanceInside } from "./raster.js";
import { rng, hash2 } from "./rng.js";
import { applyTileTexture } from "./tile.js";
export { rng, hash2 } from "./rng.js";
import { rgbToOklab, oklabToRgb } from "./color.js";

export const TEXTURE_KINDS = ["foliage", "rock", "bricks", "planks", "shingles", "waves", "craters", "grain", "grass", "stars", "cobble", "checker"] as const;
export type TextureKind = (typeof TEXTURE_KINDS)[number];

export interface TextureParams {
  kind: TextureKind;
  scale: number;
  density: number;
  seed: number;
  light: string;
  color: number | null; // stars
  tone: number; // grain: step offset of the clusters
  dir: "horizontal" | "vertical"; // planks
  tones?: number; // style tone budget (2..4)
  leafTicks?: boolean;
  /** the node's box is one period of a seamless tile (core/tile.ts) */
  tile?: boolean;
  /** ground seen at an angle (core/floor.ts) */
  horizon?: number; vanish?: number;
  auto?: boolean; // no scale= given: the tile may pick a bigger unit
}

/** Default feature size per kind (px). */
export const TEXTURE_DEFAULT_SCALE: Record<TextureKind, number> = { foliage: 5, rock: 8, bricks: 4, planks: 3, shingles: 3, waves: 4, craters: 4, grain: 2, grass: 3, stars: 1, cobble: 5, checker: 8 };

export function nameSeed(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return (h >>> 0) % 100000;
}

const N8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

/** Remove single-pixel islands from a step map (each takes its most common neighbor step). */
function cleanSteps(steps: Int8Array, active: Uint8Array, w: number, h: number, keep?: Uint8Array) {
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!active[i] || keep?.[i]) continue;
      const s = steps[i];
      let same = false, nb = 0;
      const cnt = [0, 0, 0, 0, 0, 0];
      for (const [dx, dy] of N8) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (!active[j]) continue;
        nb++;
        if (steps[j] === s) { same = true; break; }
        cnt[steps[j] + 3]++;
      }
      if (same || nb < 3) continue;
      let best = 0, bc = -1;
      for (let k = 0; k < 6; k++) if (cnt[k] > bc) { bc = cnt[k]; best = k - 3; }
      steps[i] = best;
    }
  }
}

function bboxOf(active: Uint8Array, w: number, h: number): [number, number, number, number] | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (active[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : [x0, y0, x1, y1];
}

export function applyTexture(l: Layered, pal: Palette, p: TextureParams, ownerId: number): Layered {
  if (p.horizon !== undefined || p.kind === "checker") return applyFloor(l, pal, { ...p, horizon: p.horizon ?? -1e5 });
  if (p.tile || p.kind === "cobble") return applyTileTexture(l, pal, p);
  switch (p.kind) {
    case "foliage": return foliage(l, pal, p, ownerId);
    case "grass": return grass(l, pal, p, ownerId);
    case "rock": rock(l, pal, p); return l;
    case "stars": stars(l, pal, p, ownerId); return l;
    default: pattern(l, pal, p); return l;
  }
}

function editable(l: Layered, pal: Palette): Uint8Array {
  const { data } = l.raster;
  const m = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) m[i] = data[i] && !(l.lock[i] & 1) && pal.rampOf(data[i]) ? 1 : 0;
  return m;
}

function applySteps(l: Layered, pal: Palette, steps: Int8Array, active: Uint8Array, tones = 4) {
  const d = l.raster.data;
  for (let i = 0; i < d.length; i++) if (active[i] && steps[i]) { const s = clampTone(steps[i], tones); if (s) d[i] = pal.shift(d[i], s); }
}

// ---------------------------------------------------------------------------------------------
// Foliage: the canopy is rebuilt from overlapping leaf clumps (jittered grid). Clumps lower in the
// canopy are drawn over higher ones, so each clump's shadowed underside shows as a dark crescent
// where it overlaps the next: the scalloped look of hand-drawn trees. Each clump is lit on its own
// light-facing side AND by its place in the whole canopy. The silhouette becomes the clump union
// (bumpy), and sparse 2px leaf ticks break up the flat areas.
function foliage(l0: Layered, pal: Palette, p: TextureParams, ownerId: number): Layered {
  const s = Math.max(2, p.scale);
  const padN = Math.ceil(s * 0.5);
  const l = pad(l0, padN);
  const { w, h, data } = l.raster;
  // the canopy's material: the most common ramp of its pixels
  const hist = new Uint32Array(256);
  for (let i = 0; i < data.length; i++) if (data[i] && pal.rampOf(data[i])) hist[data[i]]++;
  let ref = 0;
  for (let c = 1; c < 256; c++) if (hist[c] > hist[ref]) ref = c;
  if (!ref) return l0;
  const ramp = pal.rampOf(ref)!;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i] && pal.rampOf(data[i]) === ramp ? 1 : 0;
  const bb = bboxOf(mask, w, h);
  if (!bb) return l0;
  const inv = new Uint8Array(w * h);
  for (let i = 0; i < inv.length; i++) inv[i] = mask[i] ? 0 : 1;
  const outDist = distanceInside(inv, w, h); // outside pixels: distance to the canopy
  const inDist = distanceInside(mask, w, h);
  const R = rng(p.seed);
  const sp = s * 1.3;
  const clumps: { cx: number; cy: number; r: number }[] = [];
  for (let gy = bb[1] - sp * 0.3; gy <= bb[3]; gy += sp * 0.85) {
    for (let gx = bb[0] - sp * 0.3; gx <= bb[2]; gx += sp) {
      const cx = gx + R() * sp, cy = gy + R() * sp * 0.85;
      const ix = Math.floor(cx), iy = Math.floor(cy);
      if (ix < 0 || iy < 0 || ix >= w || iy >= h || !mask[iy * w + ix]) continue;
      clumps.push({ cx, cy, r: s * (0.8 + 0.45 * R()) });
    }
  }
  if (!clumps.length) return l0;
  clumps.sort((a, b) => a.cy - b.cy || a.cx - b.cx);
  const cid = new Int32Array(w * h).fill(-1);
  clumps.forEach((c, k) => {
    const x0 = Math.max(0, Math.floor(c.cx - c.r - 1)), x1 = Math.min(w - 1, Math.ceil(c.cx + c.r + 1));
    const y0 = Math.max(0, Math.floor(c.cy - c.r - 1)), y1 = Math.min(h - 1, Math.ceil(c.cy + c.r + 1));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * w + x;
      const dx = x + 0.5 - c.cx, dy = (y + 0.5 - c.cy) / 0.85;
      if (dx * dx + dy * dy > c.r * c.r) continue;
      if (!mask[i] && (outDist[i] > padN || data[i])) continue; // grow only into empty space nearby
      cid[i] = k;
    }
  });
  const [lx, ly] = lightDir(p.light);
  const gcx = (bb[0] + bb[2] + 1) / 2, gcy = (bb[1] + bb[3] + 1) / 2;
  const gw = Math.max(1, (bb[2] - bb[0] + 1) / 2), gh = Math.max(1, (bb[3] - bb[1] + 1) / 2);
  const steps = new Int8Array(w * h);
  const active = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if ((l.lock[i] & 1)) continue;
    const k = cid[i];
    if (k < 0) {
      // canopy pixel no clump reaches: near the edge it is carved away (scallops); deeper in,
      // it is the shadowed gap between clumps
      if (mask[i]) {
        if (inDist[i] <= s * 0.6) { data[i] = 0; l.owner[i] = 0; }
        else { active[i] = 1; steps[i] = -2; }
      }
      continue;
    }
    const c = clumps[k];
    // each clump is a small lit ball: light-facing cap, body, shadowed underside. The canopy's
    // overall position only biases it by up to one step, so neighboring clumps stay separable.
    const dx = (x + 0.5 - c.cx) / c.r, dy = (y + 0.5 - c.cy) / c.r;
    const local = dx * lx + dy * ly; // -1..1, positive toward the light
    const glob = ((x + 0.5 - gcx) / gw) * lx + ((y + 0.5 - gcy) / gh) * ly;
    let st = local > 0.35 ? 1 : local > -0.3 ? 0 : -1;
    if (glob < -0.35) st -= 1; // the canopy's shadow side
    else if (glob > 0.45 && st < 1 && local > 0) st += 1;
    // underside crescent: the rim of the clump facing away from the light, where it sits on the
    // clump below, goes one step darker still
    if (dx * dx + dy * dy > 0.62 && local < -0.25) st -= 1;
    steps[i] = Math.max(-2, Math.min(1, st));
    active[i] = 1;
  }
  cleanSteps(steps, active, w, h);
  // leaf ticks: 2px marks one step lighter, sparse, never on the lightest band
  const n = p.leafTicks === false ? 0 : Math.round((p.density * clumps.length * s * s) / 12);
  const R2 = rng(p.seed + 17);
  const dirs = [[1, 0], [1, 0], [1, 1]];
  for (let t = 0; t < n; t++) {
    const x = Math.floor(R2() * w), y = Math.floor(R2() * h);
    const i = y * w + x;
    if (!active[i] || steps[i] >= 1) continue;
    const [dx, dy] = dirs[Math.floor(R2() * 3)];
    const xx = x + dx, yy = y + dy;
    if (xx >= w || yy < 0 || yy >= h) continue;
    const j = yy * w + xx;
    if (!active[j] || steps[j] !== steps[i]) continue;
    // keep marks apart from the next band so they read as leaves, not as band noise
    steps[i]++; steps[j]++;
  }
  const base = ramp.indices[Math.min(ramp.indices.length - 1, Math.max(0, ramp.baseStep))];
  for (let i = 0; i < data.length; i++) {
    if (!active[i] && !(cid[i] >= 0 && !(l.lock[i] & 1))) continue;
    if (!active[i]) continue;
    data[i] = pal.shift(base, clampTone(steps[i], p.tones ?? 4));
    l.owner[i] = l.owner[i] || ownerId;
  }
  void ref;
  return l;
}

// ---------------------------------------------------------------------------------------------
// Rock: chiseled planes. Voronoi facets (slightly wider than tall, like strata) each get ONE flat
// tone from a normal that points outward from the rock's center plus a seeded tilt, so the rock
// reads as hard planes instead of a soft dome. Where two facets of the same tone meet, a 1px crack
// separates them (only on some facet pairs, so it doesn't look like a grid). Small pits break up
// large lit planes.
function rock(l: Layered, pal: Palette, p: TextureParams) {
  const { w, h } = l.raster;
  const act = editable(l, pal);
  const bb = bboxOf(act, w, h);
  if (!bb) return;
  const s = Math.max(3, p.scale);
  const R = rng(p.seed);
  const gx0 = bb[0], gy0 = bb[1];
  const cols = Math.ceil((bb[2] - bb[0] + 1) / s) + 1, rows = Math.ceil((bb[3] - bb[1] + 1) / (s * 0.75)) + 1;
  const sy = s * 0.75;
  const seeds: { x: number; y: number; tilt: [number, number]; r: number }[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) seeds.push({ x: gx0 + (c + R()) * s, y: gy0 + (r + R()) * sy, tilt: [R() - 0.5, R() - 0.5], r: R() });
  const fid = new Int32Array(w * h).fill(-1);
  const fsum = new Float64Array(seeds.length * 3);
  for (let y = bb[1]; y <= bb[3]; y++) for (let x = bb[0]; x <= bb[2]; x++) {
    const i = y * w + x;
    if (!act[i]) continue;
    const cc = Math.floor((x - gx0) / s), rr = Math.floor((y - gy0) / sy);
    let best = -1, bd = Infinity;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const r2 = rr + dr, c2 = cc + dc;
      if (r2 < 0 || c2 < 0 || r2 >= rows || c2 >= cols) continue;
      const k = r2 * cols + c2, sd = seeds[k];
      const dx = x + 0.5 - sd.x, dy = (y + 0.5 - sd.y) * 1.35;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = k; }
    }
    fid[i] = best;
    fsum[best * 3] += x; fsum[best * 3 + 1] += y; fsum[best * 3 + 2]++;
  }
  const [lx, ly] = lightDir(p.light);
  const gcx = (bb[0] + bb[2] + 1) / 2, gcy = (bb[1] + bb[3] + 1) / 2;
  const gw = Math.max(1, (bb[2] - bb[0] + 1) / 2), gh = Math.max(1, (bb[3] - bb[1] + 1) / 2);
  const fstep = new Int8Array(seeds.length);
  for (let k = 0; k < seeds.length; k++) {
    const n = fsum[k * 3 + 2];
    if (!n) continue;
    const ox = (fsum[k * 3] / n + 0.5 - gcx) / gw, oy = (fsum[k * 3 + 1] / n + 0.5 - gcy) / gh;
    const nx = ox * 1.0 + seeds[k].tilt[0] * 0.7, ny = oy * 1.0 + seeds[k].tilt[1] * 0.7 - 0.3; // planes tilt up a bit
    let v = nx * lx + ny * ly;
    v -= 0.45 * Math.max(0, oy - 0.35); // ground contact: the base sits in shadow
    fstep[k] = v > 0.5 ? 1 : v > -0.1 ? 0 : v > -0.6 ? -1 : -2;
  }
  const steps = new Int8Array(w * h);
  for (let i = 0; i < steps.length; i++) if (fid[i] >= 0) steps[i] = fstep[fid[i]];
  // Block edges, the way rock is drawn by hand: the edge of a facet facing the light catches a
  // 1px lit rim, the edge facing away sits in a 1px crack. Applied to most facet pairs (seeded), so
  // the rock reads as stacked, chiseled blocks rather than a mosaic.
  const out = steps.slice();
  const lxs = Math.sign(Math.round(lx * 1.4)), lys = Math.sign(Math.round(ly * 1.4)); // light side, -1/0/1 per axis
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const a = fid[i];
    if (a < 0) continue;
    let mark = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const b = fid[yy * w + xx];
      if (b < 0 || b === a) continue;
      const pair = hash2(Math.min(a, b), Math.max(a, b), p.seed);
      const facing = dx * lxs + dy * lys; // >0: the neighbor lies toward the light
      if (fstep[a] === fstep[b]) { if (facing < 0 && pair < 0.15 + 0.3 * p.density) mark = -1; } // occasional crack inside a plane
      else if (fstep[a] > fstep[b] && facing < 0 && pair < 0.75) { if (!mark) mark = 1; } // lit ridge where a lit plane turns away
      else if (fstep[a] < fstep[b] && facing > 0 && pair < 0.6) mark = -1; // shadow crack under a lit ledge
    }
    if (mark < 0) out[i] = Math.max(-2, fstep[a] - 1);
    else if (mark > 0 && fstep[a] < 1) out[i] = fstep[a] + 1;
  }
  // pits: small 2-3px clusters one step darker on the larger lit planes
  const R2 = rng(p.seed + 31);
  let area = 0;
  for (let k = 2; k < fsum.length; k += 3) area += fsum[k];
  const npits: number = Math.round((p.density * area) / 70);
  for (let t = 0; t < npits; t++) {
    const x: number = bb[0] + Math.floor(R2() * (bb[2] - bb[0] + 1)), y: number = bb[1] + Math.floor(R2() * (bb[3] - bb[1] + 1));
    const i: number = y * w + x;
    if (fid[i] < 0 || out[i] < 0 || x + 1 >= w) continue;
    const j = R2() < 0.5 ? i + 1 : i + w;
    if (j >= w * h || fid[j] !== fid[i] || out[j] !== out[i]) continue;
    out[i]--; out[j]--;
  }
  const active = new Uint8Array(w * h);
  for (let i = 0; i < active.length; i++) active[i] = fid[i] >= 0 ? 1 : 0;
  cleanSteps(out, active, w, h);
  applySteps(l, pal, out, active, p.tones);
}

// ---------------------------------------------------------------------------------------------
// Regular and semi-regular materials. They shift tones relative to the current color, so the
// course lines sit on top of whatever lighting the node already has.
function pattern(l: Layered, pal: Palette, p: TextureParams) {
  const { w, h } = l.raster;
  const act = editable(l, pal);
  const bb = bboxOf(act, w, h);
  if (!bb) return;
  const steps = new Int8Array(w * h);
  const keep = new Uint8Array(w * h); // deliberate small features the island cleanup must not eat
  const s = Math.max(1, Math.round(p.scale));
  const R = rng(p.seed);
  const set = (x: number, y: number, v: number, k = 0) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    const i = y * w + x;
    if (!act[i]) return false;
    steps[i] = v; if (k) keep[i] = 1;
    return true;
  };
  switch (p.kind) {
    case "bricks": {
      const bh = Math.max(3, s), bw = Math.max(4, Math.round(bh * 2.2));
      for (let y = bb[1]; y <= bb[3]; y++) for (let x = bb[0]; x <= bb[2]; x++) {
        const ly = y - bb[1], lx = x - bb[0];
        const row = Math.floor(ly / bh), yy = ly % bh;
        const off = row & 1 ? bw >> 1 : 0;
        const xx = (lx + off) % bw, col = Math.floor((lx + off) / bw);
        if (yy === bh - 1 || xx === bw - 1) { set(x, y, -1); continue; }
        const v = hash2(row, col, p.seed);
        if (v < p.density * 0.25) set(x, y, -1); // a few darker bricks
        else if (v > 1 - p.density * 0.15 && yy === 0) set(x, y, 1); // a lit top edge on some
      }
      break;
    }
    case "planks": {
      const vert = p.dir === "vertical";
      const ph = Math.max(2, s), L = ph * 7;
      for (let y = bb[1]; y <= bb[3]; y++) for (let x = bb[0]; x <= bb[2]; x++) {
        const a = vert ? x - bb[0] : y - bb[1], b = vert ? y - bb[1] : x - bb[0];
        const row = Math.floor(a / ph), aa = a % ph;
        if (aa === ph - 1) { set(x, y, -1); continue; }
        const off = Math.floor(hash2(row, 1, p.seed) * L);
        if ((b + off) % L === 0) { set(x, y, -1); continue; } // butt joint
        if (aa > 0 && hash2(Math.floor((b + off) / 4), a, p.seed + 5) < p.density * 0.12) set(x, y, -1, 1); // grain dash
      }
      break;
    }
    case "shingles": {
      const sh = Math.max(2, s), tw = Math.max(3, Math.round(sh * 1.7));
      for (let y = bb[1]; y <= bb[3]; y++) for (let x = bb[0]; x <= bb[2]; x++) {
        const ly = y - bb[1], lx = x - bb[0];
        const row = Math.floor(ly / sh), yy = ly % sh;
        const off = row & 1 ? tw >> 1 : 0;
        const xx = (lx + off) % tw, col = Math.floor((lx + off) / tw);
        if (yy === sh - 1) set(x, y, -1); // shadow under each course
        else if (xx === tw - 1 && yy >= sh - 2 - (sh > 3 ? 1 : 0)) set(x, y, -1); // splits
        else if (yy === 0 && hash2(row, col, p.seed) < p.density * 0.5) set(x, y, 1);
      }
      break;
    }
    case "waves": {
      // horizontal crest dashes, short and tight near the horizon (top), long and spaced in the
      // foreground: perspective. Some crests get a darker trough dash beneath them.
      const H = bb[3] - bb[1] + 1;
      let y = bb[1] + 1;
      while (y <= bb[3]) {
        const f = (y - bb[1]) / H;
        const base = s * (0.5 + 1.6 * f);
        let x = bb[0] + Math.floor(R() * base * 3);
        while (x <= bb[2]) {
          const len = Math.max(2, Math.round(base * (0.6 + 0.8 * R())));
          let ok = true;
          for (let k = 0; k < len; k++) if (x + k > bb[2] || !act[y * w + x + k]) { ok = false; break; }
          if (ok) {
            for (let k = 0; k < len; k++) set(x + k, y, 1, 1);
            if (len >= 4 && y + 1 <= bb[3] && R() < 0.45) for (let k = 1; k < len - 1; k++) set(x + k - 1, y + 1, -1, 1);
          }
          x += len + Math.max(2, Math.round(len * (1.2 + 3 * (1 - p.density)) * (0.5 + R())));
        }
        y += 2 + Math.round(f * 2.5 + R());
      }
      break;
    }
    case "craters": {
      const [lx, ly] = lightDir(p.light);
      const W = bb[2] - bb[0] + 1, H = bb[3] - bb[1] + 1, md = Math.min(W, H);
      const pick = (): [number, number] | null => {
        for (let t = 0; t < 20; t++) { const x = bb[0] + R() * W, y = bb[1] + R() * H; if (act[Math.floor(y) * w + Math.floor(x)]) return [x, y]; }
        return null;
      };
      // maria: large soft dark patches (unions of circles)
      const m = 2 + Math.floor(R() * 2);
      for (let k = 0; k < m; k++) {
        const c = pick();
        if (!c) continue;
        const rm = md * (0.12 + 0.1 * R());
        for (let q = 0; q < 3; q++) {
          const cx = c[0] + (R() - 0.5) * rm * 1.4, cy = c[1] + (R() - 0.5) * rm * 1.0, r = rm * (0.5 + 0.4 * R());
          for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
            if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) set(x, y, -1);
          }
        }
      }
      // craters: the bowl's wall nearest the light is in shadow, the far rim catches light
      const n = Math.max(1, Math.round((p.density * W * H) / 160));
      for (let k = 0; k < n; k++) {
        const c = pick();
        if (!c) continue;
        const rc = 1 + Math.floor(R() * R() * s);
        const cx = Math.floor(c[0]) + 0.5, cy = Math.floor(c[1]) + 0.5;
        for (let y = Math.floor(cy - rc - 1); y <= cy + rc + 1; y++) for (let x = Math.floor(cx - rc - 1); x <= cx + rc + 1; x++) {
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
          const facing = (dx * lx + dy * ly) / (d || 1);
          const i = y * w + x;
          if (d <= rc + 0.2) { if (facing > -0.2) set(x, y, Math.max(-2, steps[i] - 1), 1); }
          else if (d <= rc + 1.2 && facing < -0.3) set(x, y, Math.min(1, steps[i] + 1), 1);
        }
      }
      break;
    }
    case "grain": {
      const W = bb[2] - bb[0] + 1, H = bb[3] - bb[1] + 1;
      const n = Math.round((p.density * W * H) / 24);
      const shapes = [[[0, 0], [1, 0]], [[0, 0], [0, 1]], [[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 0], [2, 0]]];
      for (let t = 0; t < n; t++) {
        const x = bb[0] + Math.floor(R() * W), y = bb[1] + Math.floor(R() * H);
        const sh = shapes[Math.floor(R() * (s >= 3 ? 4 : 2))];
        if (!sh.every(([dx, dy]) => { const xx = x + dx, yy = y + dy; return xx < w && yy < h && act[yy * w + xx] && !steps[yy * w + xx]; })) continue;
        for (const [dx, dy] of sh) set(x + dx, y + dy, p.tone, 1);
      }
      break;
    }
  }
  cleanSteps(steps, act, w, h, keep);
  applySteps(l, pal, steps, act, p.tones);
}

// ---------------------------------------------------------------------------------------------
// Grass: blades grow up out of the top surface (1px wide, 1..scale tall, lighter tips) and short
// darker ticks sit just under the surface. The silhouette gains a tufted top edge.
function grass(l0: Layered, pal: Palette, p: TextureParams, ownerId: number): Layered {
  const s = Math.max(1, Math.round(p.scale));
  const l = pad(l0, s);
  const { w, h, data } = l.raster;
  const act = editable(l, pal);
  const R = rng(p.seed);
  for (let x = 0; x < w; x++) {
    let ty = -1;
    for (let y = 0; y < h; y++) if (data[y * w + x]) { ty = y; break; }
    if (ty < 0 || !act[ty * w + x]) continue;
    const top = data[ty * w + x];
    if (R() < p.density) {
      const hb = 1 + Math.floor(R() * s);
      for (let k = 1; k <= hb && ty - k >= 0; k++) {
        const i = (ty - k) * w + x;
        data[i] = pal.shift(top, k === hb && hb > 1 ? 1 : 0);
        l.owner[i] = ownerId;
      }
    }
    // a darker tick under the surface every few columns
    if (R() < p.density * 0.35 && ty + 2 < h && act[(ty + 1) * w + x] && act[(ty + 2) * w + x]) {
      data[(ty + 1) * w + x] = pal.shift(data[(ty + 1) * w + x], -1);
      data[(ty + 2) * w + x] = pal.shift(data[(ty + 2) * w + x], -1);
    }
  }
  return l;
}

// ---------------------------------------------------------------------------------------------
// Stars: mostly single dim points, some bright, a rare 5px cross. Placed by seeded rejection so
// no two stars touch.
function stars(l: Layered, pal: Palette, p: TextureParams, ownerId: number) {
  if (p.color === null) return;
  const { w, h, data } = l.raster;
  const R = rng(p.seed);
  const n = Math.max(p.density > 0 ? 2 : 0, Math.round((p.density * w * h) / 300));
  const dim = pal.shift(p.color, -1);
  const free = (x: number, y: number, r: number) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) return false;
      const i = yy * w + xx;
      if (!data[i] || (l.lock[i] & 1) || data[i] === p.color || data[i] === dim) return false;
    }
    return true;
  };
  for (let t = 0; t < n; t++) {
    const x = Math.floor(R() * w), y = Math.floor(R() * h);
    const big = R() < 0.07;
    if (!free(x, y, big ? 2 : 1)) continue;
    const c = big || R() < 0.35 ? p.color : dim;
    data[y * w + x] = c; l.owner[y * w + x] = ownerId;
    if (big) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i = (y + dy) * w + x + dx; data[i] = dim; l.owner[i] = ownerId; }
  }
}

// ---------------------------------------------------------------------------------------------
// Light effects that read another node: reflections in water and glows on a backdrop.

const mixMemo = new WeakMap<Palette, { v: number; m: Map<number, number> }>();
/** Palette color nearest to the OKLab mix of a and b (t = weight of b). */
/** `own`: only colors of the two materials being mixed (a small palette otherwise lends glass a
 *  skin tone, simply because that is the nearest color). */
export function mixNearest(pal: Palette, a: number, b: number, t: number, own = false): number {
  let mm = mixMemo.get(pal);
  if (!mm || mm.v !== pal.version) { mm = { v: pal.version, m: new Map() }; mixMemo.set(pal, mm); }
  const m = mm.m;
  const key = ((a << 16) | (b << 8) | Math.round(t * 100)) + (own ? 1 << 24 : 0);
  const hit = m.get(key);
  if (hit !== undefined) return hit;
  const ea = pal.entry(a), eb = pal.entry(b);
  if (!ea || !eb) return a;
  const A = rgbToOklab(ea.rgb), B = rgbToOklab(eb.rgb);
  const mix = oklabToRgb({ L: A.L + (B.L - A.L) * t, a: A.a + (B.a - A.a) * t, b: A.b + (B.b - A.b) * t });
  const r = pal.nearest(mix, own ? (e) => e.group === ea.group || e.group === eb.group : undefined)?.index ?? a;
  m.set(key, r);
  return r;
}

export interface ReflectParams { line: number; style: "mirror" | "column" | "wet"; mix: number; wobble: number; gaps: number; seed: number }

/** Reflect `src` into this node's pixels below canvas row `line`. mirror: a flipped, rippled copy
 *  (row offsets grow with distance, some rows drop out); column: a broken column of horizontal
 *  dashes under the source (moon/sun/lamp on water). Colors are the palette color nearest the mix
 *  of the source color and the water color under it. */
export function applyReflect(l: Layered, pal: Palette, src: Layered, e: ReflectParams) {
  const { x: ox, y: oy, w, h, data } = l.raster;
  const sr = src.raster;
  if (!sr.w || !sr.h) return;
  if (e.style === "column") {
    let x0 = Infinity, x1 = -Infinity, bright = 0, bl = -1;
    const Lt = pal.lightnessTable();
    for (let y = 0; y < sr.h; y++) for (let x = 0; x < sr.w; x++) {
      const c = sr.data[y * sr.w + x];
      if (!c) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      if (Lt[c] > bl) { bl = Lt[c]; bright = c; }
    }
    if (!bright) return;
    const cx = sr.x + (x0 + x1 + 1) / 2, sw = x1 - x0 + 1;
    const span = Math.max(1, oy + h - e.line);
    for (let Y = Math.max(oy, e.line); Y < oy + h; Y++) {
      const d = Y - e.line;
      if (hash2(Y, 11, e.seed) < e.gaps) continue;
      const hw = sw * 0.5 * (0.3 + 0.7 * Math.min(1, d / (span * 0.7))) * (0.55 + 0.5 * hash2(Y, 7, e.seed));
      if (hw < 1) continue;
      const jit = Math.round((hash2(Y, 3, e.seed) - 0.5) * 2 * e.wobble);
      for (let X = Math.round(cx - hw + jit); X < Math.round(cx + hw + jit); X++) {
        const lx = X - ox, ly = Y - oy;
        if (lx < 0 || lx >= w) continue;
        const i = ly * w + lx;
        if (!data[i] || (l.lock[i] & 1)) continue;
        data[i] = mixNearest(pal, bright, data[i], e.mix);
      }
    }
    return;
  }
  if (e.style === "wet") { // still water, wet stone: whole runs of the picture above, one or two steps darker in their own ramps. Nothing is averaged, so nothing turns to mud
    const Lt = pal.lightnessTable(), down = (c: number, n: number) => { const q = pal.entry(c); if (!q || q.step < 0) return c; const R = pal.ramps.get(q.group)!.indices; return q.step < 2 ? 0 : R[Math.max(1, q.step - n)]; }; // what is dark up there leaves the water its own color
    for (let Y = Math.max(oy, e.line); Y < oy + h; Y++) { const d = Y - e.line, run = Math.floor((d * 3) / 2), wave = Math.round(e.wobble * Math.min(1, d / 14) * Math.sin(d * 1.05 + e.seed % 7)), far = 1 + Math.floor(e.mix * 2 + d / 50);
      for (let lx = 0; lx < w; lx++) { const i = (Y - oy) * w + lx; if (!data[i] || (l.lock[i] & 1)) continue; const sx = ox + lx - wave - sr.x; if (sx < 0 || sx >= sr.w) continue;
        // light runs down farther than shade does
        let c = 0; for (let k = 0; k <= Math.min(5, d >> 3); k++) { const sy = e.line - 1 - run - sr.y - k; if (sy < 0 || sy >= sr.h) continue; const q = sr.data[sy * sr.w + sx]; if (q && (!c || Lt[q] > Lt[c] + 0.06)) c = q; } if (!c) continue;
        const ripple = hash2(Math.floor(d / (1 + d / 24)), Math.floor((lx + 40 * hash2(d, 5, e.seed)) / 26), e.seed) < e.gaps * Math.min(1, 0.3 + d / 22); if (!ripple) data[i] = down(c, far) || data[i]; } }
    return;
  }
  for (let Y = Math.max(oy, e.line); Y < oy + h; Y++) {
    const d = Y - e.line;
    if (hash2(Y, 11, e.seed) < e.gaps * Math.min(1, 0.25 + d / 30)) continue;
    const sy = e.line - 1 - d - sr.y;
    if (sy < 0 || sy >= sr.h) continue;
    const wob = Math.round(e.wobble * Math.sin(Y * 1.7 + e.seed) * Math.min(1, (d + 2) / 10));
    for (let lx = 0; lx < w; lx++) {
      const i = (Y - oy) * w + lx;
      if (!data[i] || (l.lock[i] & 1)) continue;
      const sx = ox + lx - wob - sr.x;
      if (sx < 0 || sx >= sr.w) continue;
      const c = sr.data[sy * sr.w + sx];
      if (c) data[i] = mixNearest(pal, c, data[i], e.mix);
    }
  }
}

/** Brighten this node's ramp tones around `src` (moonlight on the sky, a lamp's halo, window light
 *  on a wall): +strength steps at the center falling to 0 at `radius`, with a checker band at each
 *  step boundary. */
export function applyGlow(l: Layered, pal: Palette, src: Layered, radius: number, strength: number, mode: "radial" | "area" = "radial", color = 0, fade?: "top" | "bottom" | "left" | "right") {
  const sr = src.raster;
  // colored light (aurora, a red sunset haze, a green lantern): mix toward `color` by an amount
  // instead of stepping the backdrop's own ramp up; the result is always an existing palette color
  const mixAmt = (amt: number) => Math.min(1, Math.max(0, amt));
  if (mode === "area" && color) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let y = 0; y < sr.h; y++) for (let x = 0; x < sr.w; x++) if (sr.data[y * sr.w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x0 === Infinity) return;
    // per-column extent of the source, so a fade follows the shape's own wavy top/bottom
    const colTop = new Int32Array(sr.w).fill(-1), colBot = new Int32Array(sr.w).fill(-1);
    for (let x = 0; x < sr.w; x++) for (let y = 0; y < sr.h; y++) if (sr.data[y * sr.w + x]) { if (colTop[x] < 0) colTop[x] = y; colBot[x] = y; }
    const { x: ox, y: oy, w, h, data } = l.raster;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!data[i] || (l.lock[i] & 1)) continue;
      const sx = ox + x - sr.x, sy = oy + y - sr.y;
      if (sx < 0 || sy < 0 || sx >= sr.w || sy >= sr.h || !sr.data[sy * sr.w + sx]) continue;
      let f = 1;
      if (fade === "top" || fade === "bottom") { const a = colTop[sx], b = colBot[sx]; const u = b > a ? (sy - a) / (b - a) : 1; f = fade === "top" ? u : 1 - u; }
      else if (fade) { const u = (sx - x0) / Math.max(1, x1 - x0); f = fade === "left" ? u : 1 - u; }
      // quantize the fade into a few clean levels (no checker: on thin rays it only makes specks)
      const q = Math.round(f * 3) / 3;
      const amt = mixAmt(strength * q);
      if (amt > 0.05) data[i] = mixNearest(pal, data[i], color, amt);
    }
    return;
  }
  if (mode === "area") {
    // light shaped by the source's silhouette (a beam, a window's light on the floor): +strength
    // steps inside it, softened by a checker on its outer pixel ring. The source is usually hidden.
    const { x: ox, y: oy, w, h, data } = l.raster;
    const at = (X: number, Y: number) => { const x = X - sr.x, y = Y - sr.y; return x >= 0 && y >= 0 && x < sr.w && y < sr.h && sr.data[y * sr.w + x] !== 0; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!data[i] || (l.lock[i] & 1) || !pal.rampOf(data[i])) continue;
      const X = ox + x, Y = oy + y;
      if (!at(X, Y)) continue;
      const edge = !at(X - 1, Y) || !at(X + 1, Y) || !at(X, Y - 1) || !at(X, Y + 1);
      let b = Math.round(strength);
      if (edge && ((X + Y) & 1)) b--;
      if (b > 0) data[i] = pal.shift(data[i], b);
    }
    return;
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let y = 0; y < sr.h; y++) for (let x = 0; x < sr.w; x++) if (sr.data[y * sr.w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x0 === Infinity) return;
  const cx = sr.x + (x0 + x1 + 1) / 2, cy = sr.y + (y0 + y1 + 1) / 2;
  const { x: ox, y: oy, w, h, data } = l.raster;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!data[i] || (l.lock[i] & 1) || !pal.rampOf(data[i])) continue;
    const X = ox + x, Y = oy + y;
    const t = 1 - Math.hypot(X + 0.5 - cx, Y + 0.5 - cy) / radius;
    if (t <= 0) continue;
    if (color) {
      // colored halo: a few clean rings mixing toward the light color
      const lv = t * 3, k = Math.floor(lv);
      const q = (k + ((lv - k) > 0.7 && ((X + Y) & 1) ? 1 : 0)) / 3;
      const amt = mixAmt(strength * q);
      if (amt > 0.05) data[i] = mixNearest(pal, data[i], color, amt);
      continue;
    }
    // the light at a joint has no size of its own: a weak one still lifts what is near it by one step (rounded down it would never be seen)
    const lamp = strength <= 1 && sr.w === 1 && sr.h === 1, k = lamp ? Math.min(1, strength * t * 2) : strength * t;
    let b = Math.floor(k);
    // a 2px checker seam just inside each step boundary (not a wide dithered ring)
    if ((b + 1 - k) * (radius / strength) < 2 && (!lamp || !b) && ((X + Y) & 1)) b++;
    if (b) data[i] = pal.shift(data[i], b);
  }
}
