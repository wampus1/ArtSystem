// Procedural first-pass effects. These produce a *starting point* that the model is expected to
// refine by hand; manual edits (overlay pixels, marked in `lock`) are never modified by effects.
//
// Shading model: the silhouette is "inflated" into a dome using a distance transform
// (height = circular profile of distance-to-edge), normals come from the height gradient, and
// a directional light is applied (Lambert). Because the light has a direction, the result is
// lit on one side and shadowed on the other — the opposite of "pillow shading", where tone
// simply follows the outline inward.

import { mixNearest } from "./texture.js";
import { Palette } from "./palette.js";
import { Raster, distanceInside, innerBoundary, outerRing } from "./raster.js";
import { rgbToOklab, oklabToRgb, deltaE } from "./color.js";
import { ArtError } from "./errors.js";

export interface Layered {
  raster: Raster; owner: Uint16Array; lock: Uint8Array; // bit 1: hand-set, no effect recolors it; bit 2: keep through style cleanup only
  /** see-through glass: canvas pixels (Y*8192+X) the scene pass replaces with what is behind, tinted */
  /** thin skin: canvas pixels (Y*8192+X) that keep their own color but let so much of what is behind through */
  veil?: { at: number[]; share: number[] };
  glass?: { holes: number[]; tint: number; amount: number };
}


const DIRS: Record<string, [number, number]> = {
  top_left: [-1, -1], top: [0, -1], top_right: [1, -1], left: [-1, 0], right: [1, 0],
  bottom_left: [-1, 1], bottom: [0, 1], bottom_right: [1, 1], front: [0, 0],
};

/** 2D light direction in screen space (y down), unit length (or zero for "front"). */
export function lightDir(spec: string): [number, number] {
  const d = DIRS[spec];
  if (d) { const l = Math.hypot(d[0], d[1]) || 1; return [d[0] / l, d[1] / l]; }
  const deg = Number(spec);
  if (Number.isFinite(deg)) { const r = (deg * Math.PI) / 180; return [Math.cos(r), -Math.sin(r)]; } // 0° = right, 90° = up
  throw new ArtError(`unknown light direction "${spec}"`, { hint: `use one of ${Object.keys(DIRS).join(", ")} or an angle in degrees (90 = from above)` });
}

/** Limit a shading step to the style's tone budget: 2 tones = shadow+base, 3 = +highlight, 4 = +core shadow. */
export function clampTone(s: number, tones: number): number {
  if (tones >= 4) return Math.max(-2, Math.min(1, s));
  if (tones === 3) return Math.max(-1, Math.min(1, s));
  return Math.max(-1, Math.min(0, s));
}

export function pad(l: Layered, p: number): Layered {
  const { raster: r } = l;
  const w = r.w + 2 * p, h = r.h + 2 * p;
  const out: Layered = { raster: { x: r.x - p, y: r.y - p, w, h, data: new Uint8Array(w * h) }, owner: new Uint16Array(w * h), lock: new Uint8Array(w * h) };
  for (let y = 0; y < r.h; y++) {
    const s = y * r.w, d = (y + p) * w + p;
    out.raster.data.set(r.data.subarray(s, s + r.w), d);
    out.owner.set(l.owner.subarray(s, s + r.w), d);
    out.lock.set(l.lock.subarray(s, s + r.w), d);
  }
  return out;
}

/**
 * Cylinder shading (towers, trunks, masts, pipes, columns): each row's run is a slice of a
 * vertical cylinder (axis=horizontal: each column's run of a horizontal one). Bands run along the
 * axis: core shadow on the far side with a 1-step reflected-light rim at its very edge, base tone,
 * and a highlight stripe toward the light — the classic pixel-art cylinder.
 */
export function applyCylinder(l: Layered, pal: Palette, light: string, highlight: boolean, axis: "vertical" | "horizontal", tones = 4) {
  const { w, h, data } = l.raster;
  const [lx, ly] = lightDir(light);
  const lat = axis === "vertical" ? lx : ly; // light component across the cylinder
  const ll = Math.hypot(lat, 0.85) || 1;
  const La = lat / ll, Lz = 0.85 / ll;
  const outer = axis === "vertical" ? h : w, inner = axis === "vertical" ? w : h;
  const idx = (o: number, k: number) => (axis === "vertical" ? o * w + k : k * w + o);
  const lams: number[] = [];
  for (let s = 0; s <= 64; s++) { const nx = -1 + s / 32; lams.push(nx * La + Math.sqrt(Math.max(0, 1 - nx * nx)) * Lz); }
  const lmin = Math.min(...lams), lmax = Math.max(...lams);
  for (let o = 0; o < outer; o++) {
    let k = 0;
    while (k < inner) {
      if (!data[idx(o, k)]) { k++; continue; }
      let e = k;
      while (e < inner && data[idx(o, e)]) e++;
      const n = e - k;
      if (n >= 3) {
        for (let q = k; q < e; q++) {
          const i = idx(o, q);
          if ((l.lock[i] & 1) || !pal.rampOf(data[i])) continue;
          const nx = (2 * (q - k + 0.5)) / n - 1;
          const lam = nx * La + Math.sqrt(Math.max(0, 1 - nx * nx)) * Lz;
          const t = (lam - lmin) / (lmax - lmin || 1);
          let st = t > 0.86 && highlight ? 1 : t > 0.5 ? 0 : t > 0.22 ? -1 : -2;
          if (st === -2 && n >= 8 && (q === k || q === e - 1) && Math.abs(nx) > 0.8) st = -1; // reflected light
          st = clampTone(st, tones);
          if (st) data[i] = pal.shift(data[i], st);
        }
      }
      k = e;
    }
  }
}

export function applyShade(l: Layered, pal: Palette, light: string, strength: number, highlight: boolean, style: "cel" | "soft", dither = false, tones = 4) {
  const { w, h, data } = l.raster;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i] ? 1 : 0;
  const dist = distanceInside(mask, w, h);
  let dmax = 0;
  for (let i = 0; i < dist.length; i++) if (dist[i] > dmax) dmax = dist[i];
  if (dmax <= 1) return; // 1px-thick forms (lines, strands) have no volume to shade
  let area = 0;
  for (let i = 0; i < mask.length; i++) area += mask[i];
  if (area < 48) return; // tiny details (windows, studs, eyes): a dome over a few px is just noise
  const R = Math.max(1.5, dmax);
  const doDither = dither && dmax >= 6; // pros: dither suits large gradual areas, not small sprites
  const raw = new Float32Array(w * h);
  for (let i = 0; i < raw.length; i++) {
    if (!mask[i]) continue;
    const t = Math.min(1, dist[i] / R);
    raw[i] = Math.sqrt(1 - (1 - t) * (1 - t)); // circular dome profile
  }
  // Box blur (zero outside the mask and the raster) of the dome removes the creases and grid
  // quantization of the distance field. Small forms: one 3x3 pass. Large forms: the radius grows
  // with the form (two passes ≈ Gaussian), otherwise band edges come out ragged at high res.
  const W = w + 2;
  const rb = R < 12 ? 1 : Math.max(1, Math.round(R / 10));
  const passes = R < 4 ? 1 : 2; // one pass leaves the terminator of a 12 px ball ragged
  let cur: Float64Array = Float64Array.from(raw);
  const tmp = new Float64Array(w * h), pre = new Float64Array(Math.max(w, h) + 1);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) { // horizontal
      const r = y * w;
      for (let x = 0; x < w; x++) pre[x + 1] = pre[x] + cur[r + x];
      for (let x = 0; x < w; x++) tmp[r + x] = pre[Math.min(w, x + rb + 1)] - pre[Math.max(0, x - rb)];
    }
    for (let x = 0; x < w; x++) { // vertical
      for (let y = 0; y < h; y++) pre[y + 1] = pre[y] + tmp[y * w + x];
      for (let y = 0; y < h; y++) cur[y * w + x] = (pre[Math.min(h, y + rb + 1)] - pre[Math.max(0, y - rb)]) / ((2 * rb + 1) * (2 * rb + 1));
    }
    if (p < passes - 1) for (let i = 0; i < cur.length; i++) if (!mask[i]) cur[i] = 0;
  }
  const hp = new Float32Array(W * (h + 2)); // padded height
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (mask[i]) hp[(y + 1) * W + x + 1] = cur[i];
  }
  const [lx, ly] = lightDir(light);
  // 3D light: mostly from the viewer's side so flat interiors read as the base tone
  const lz = 1.0, ll = Math.hypot(lx, ly, lz);
  const Lx = lx / ll, Ly = ly / ll, Lz = lz / ll;
  const flat = Lz;
  const k = R * Math.max(0.1, strength);
  const hiT = style === "soft" ? 0.18 : 0.22, loT = style === "soft" ? 0.12 : 0.2, deepT = 0.5;
  const steps = new Int8Array(w * h);
  const active = new Uint8Array(w * h);
  const inRamp = new Uint8Array(256);
  for (let c = 1; c < 256; c++) inRamp[c] = pal.rampOf(c) ? 1 : 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i] || (l.lock[i] & 1) || !inRamp[data[i]]) continue;
      active[i] = 1;
      const pi = (y + 1) * W + x + 1;
      const gx = (hp[pi + 1] - hp[pi - 1]) / 2, gy = (hp[pi + W] - hp[pi - W]) / 2;
      let nx = -gx * k, ny = -gy * k, nz = 1;
      const nl = Math.sqrt(nx * nx + ny * ny + nz * nz); nx /= nl; ny /= nl; nz /= nl;
      const lam = nx * Lx + ny * Ly + nz * Lz;
      // ordered dithering (large forms only): jitter the light value with a 4x4 Bayer threshold so
      // tone transitions become checker bands instead of hard edges
      const q = (v: number) => (v > flat + hiT && highlight ? 1 : v < flat - deepT ? -2 : v < flat - loT ? -1 : 0);
      if (doDither) {
        // checker band: within ±m of a step boundary alternate the two steps in a 50% checker,
        // the clean single-pattern dither pixel artists use (no sparse ordered-dither dots)
        const a = q(lam - 0.035), b = q(lam + 0.035);
        steps[i] = a === b ? a : ((x + y) & 1 ? b : a);
      } else steps[i] = q(lam);
    }
  }
  // band thinning: a tone strip 1px wide squeezed between a darker and a lighter step (along x or
  // y) is "banding"; measured professional pieces have ~1% of such pixels, raw quantization ~5%.
  // Merge each such pixel into whichever neighboring step it shares more 8-neighbors with.
  const st2 = steps.slice();
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    if (!active[i]) continue;
    const s0 = steps[i];
    for (const [a, b] of [[i - 1, i + 1], [i - w, i + w]]) {
      if (!active[a] || !active[b]) continue;
      const sa = steps[a], sb = steps[b];
      if ((sa - s0) * (sb - s0) >= 0) continue;
      let ca = 0, cb = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = i + dy * w + dx; if (!active[j]) continue; if (steps[j] === sa) ca++; else if (steps[j] === sb) cb++; }
      st2[i] = ca >= cb ? sa : sb;
      break;
    }
  }
  steps.set(st2);
  // cleanup: a band pixel that shares its step with none of its 8 neighbors is quantization
  // noise (an orphan); give it the most common neighboring step. Two passes converge in practice.
  // (steps are -2..1, so counts live in a 4-slot array indexed by step+2: no allocation per pixel)
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!active[i]) continue;
      const si = steps[i];
      let same = 0, nb = 0, c0 = 0, c1 = 0, c2 = 0, c3 = 0; // counts of steps -2,-1,0,1
      for (let dy = -1; dy <= 1 && !same; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const j = yy * w + xx;
          if (!active[j]) continue;
          nb++;
          const sj = steps[j];
          if (sj === si) { same = 1; break; }
          if (sj === -2) c0++; else if (sj === -1) c1++; else if (sj === 0) c2++; else c3++;
        }
      }
      if (nb >= 3 && !same) {
        let best = si, bc = 0;
        if (c0 > bc) { bc = c0; best = -2; }
        if (c1 > bc) { bc = c1; best = -1; }
        if (c2 > bc) { bc = c2; best = 0; }
        if (c3 > bc) { bc = c3; best = 1; }
        steps[i] = best;
      }
    }
  }
  for (let i = 0; i < steps.length; i++) if (active[i] && steps[i]) { const st = clampTone(steps[i], tones); if (st) data[i] = pal.shift(data[i], st); }
}

/** Returns the (possibly padded) layered raster with the outline applied. */
export function applyOutline(l0: Layered, pal: Palette, color: number, mode: "outer" | "inner" | "selective" | "tinted", corners: boolean, light: string, ownerId: number): Layered {
  const l = mode === "inner" ? l0 : pad(l0, 1);
  const { w, h, data } = l.raster;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i] ? 1 : 0;
  if (mode === "inner") {
    const b = innerBoundary(mask, w, h);
    for (let i = 0; i < b.length; i++) if (b[i] && !(l.lock[i] & 1)) { data[i] = color; l.owner[i] = ownerId; }
    return l;
  }
  const ring = outerRing(mask, w, h, corners);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  // pass 1: decide per ring pixel; selective outlines use ONE shade per material (the ramp's
  // darkest step) on the lit side, only where the form is at least 2px thick behind the edge.
  const choice = new Int16Array(w * h).fill(-1);
  const [lx, ly] = mode === "selective" ? lightDir(light) : [0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!ring[i]) continue;
    let c = color;
    if (mode === "tinted") {
      // every edge takes the darkest tone of the material it borders (the nearest 4-neighbor away
      // from the light first, so a corner between two materials takes the shadowed one's)
      for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        if (!inside(x + dx, y + dy)) continue;
        const ramp = pal.rampOf(data[(y + dy) * w + x + dx]);
        if (ramp) { c = ramp.indices[0]; break; }
      }
    }
    if (mode === "selective") {
      let nx = 0, ny = 0, adj = 0, thick = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (!inside(x + dx, y + dy)) continue;
        nx -= dx; ny -= dy;
        adj = data[(y + dy) * w + x + dx];
        if (inside(x + 2 * dx, y + 2 * dy)) thick = true;
      }
      const nl = Math.hypot(nx, ny);
      const ramp = adj ? pal.rampOf(adj) : null;
      if (ramp && thick && nl > 0 && (nx * lx + ny * ly) / nl > 0.3) c = ramp.indices[0];
    }
    choice[i] = c;
  }
  // pass 2: concave corners (before smoothing, so smoothing sees the final ring). Where the ring turns inward (two perpendicular ring neighbors, the
  // form on the other two sides) the corner pixel reads as a doubled line. Fill it with the
  // adjacent interior color instead: the outline stays 8-connected and the form gets a clean corner.
  const isRing = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && choice[y * w + x] >= 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (choice[i] < 0) continue;
    for (const [ax, ay, bx, by] of [[1, 0, 0, 1], [1, 0, 0, -1], [-1, 0, 0, 1], [-1, 0, 0, -1]] as const) {
      if (!isRing(x + ax, y + ay) || !isRing(x + bx, y + by)) continue;
      if (isRing(x + ax + bx, y + ay + by) || inside(x + ax + bx, y + ay + by)) continue; // must turn around empty space
      if (!inside(x - ax, y - ay) || !inside(x - bx, y - by)) continue; // form on the other two sides
      if ((l.lock[i] & 1)) continue;
      choice[i] = -2 - data[(y - ay) * w + (x - ax)]; // encode "interior color"
      break;
    }
  }
  // pass 3 (selective): remove isolated flips so the ring reads as continuous runs
  if (mode === "selective") {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (choice[i] < 0) continue;
      const cnt = new Map<number, number>();
      let same = 0, nb = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const v = choice[yy * w + xx];
        if (v < 0) continue;
        nb++;
        if (v === choice[i]) same++;
        cnt.set(v, (cnt.get(v) ?? 0) + 1);
      }
      if (nb >= 2 && same === 0) { let best = choice[i], bc = 0; for (const [v, n] of cnt) if (n > bc) { bc = n; best = v; } choice[i] = best; }
    }
  }
  for (let i = 0; i < choice.length; i++) {
    if (choice[i] >= 0) { data[i] = choice[i]; l.owner[i] = ownerId; }
    else if (choice[i] <= -2) { data[i] = -2 - choice[i]; l.owner[i] = ownerId; }
  }
  return l;
}

/**
 * Remove single-pixel tone noise: a ramp pixel with no same-colored 8-neighbor but at least 3
 * neighbors of the same material takes the most common of those tones. Used after compositing
 * separately shaded parts, where seams between parts of one material leave stray tones.
 */
/** Fix single tone pixels at seams. `win` = raster-local [x0,y0,x1,y1) to limit the pass. */
export function cleanupToneOrphans(l: Layered, pal: Palette, win?: [number, number, number, number]) {
  const { w, h, data } = l.raster;
  const [wx0, wy0, wx1, wy1] = win ?? [0, 0, w, h];
  const { rampId } = pal.tables();
  const fix: number[] = [];
  const cnt = new Uint16Array(256), touched: number[] = [];
  for (let y = wy0; y < wy1; y++) for (let x = wx0; x < wx1; x++) {
    const i = y * w + x, c = data[i];
    if (!c || (l.lock[i] & 1)) continue;
    const ramp = rampId[c];
    if (!ramp) continue;
    let same = false, mat = 0;
    touched.length = 0;
    for (let dy = -1; dy <= 1 && !same; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx;
        if (xx < 0 || xx >= w) continue;
        const v = data[yy * w + xx];
        if (v === c) { same = true; break; }
        if (v && rampId[v] === ramp) { mat++; if (!cnt[v]++) touched.push(v); }
      }
    }
    if (!same && mat >= 3) {
      let best = c, bc = 0;
      for (const v of touched) if (cnt[v] > bc) { bc = cnt[v]; best = v; }
      fix.push(i, best);
    }
    for (const v of touched) cnt[v] = 0;
  }
  for (let k = 0; k < fix.length; k += 2) data[fix[k]] = fix[k + 1];
}

/**
 * Manual-style anti-aliasing (the pixel artist's AA, not a blur). In the notch of a stepped
 * edge between colors A and B — a B pixel whose two perpendicular neighbors and the diagonal
 * between them are A — place one in-between tone. Following professional advice to use AA
 * sparingly, notches on pure 1:1 diagonals (both runs 1px) are skipped, and only a tone that
 * really lies between A and B is used: the middle step when A and B share a ramp, otherwise the
 * palette color nearest their OKLab mix with lightness between theirs (within ΔE 0.09).
 * edges: inner = between opaque colors; outer = silhouette against `against` (transparent
 * pixels are treated as that color; needs against=). Locked (hand-edited) pixels are untouched.
 */
export function applyAA(l0: Layered, pal: Palette, edges: "inner" | "outer" | "both", against: number | null, ownerId: number): Layered {
  const outer = edges !== "inner" && against !== null;
  const l = outer ? pad(l0, 1) : l0;
  const { w, h, data } = l.raster;
  const src = data.slice();
  const L = pal.lightnessTable();
  const memo = new Map<number, number>();
  const between = (a: number, b: number): number => {
    const k = a * 256 + b;
    let v = memo.get(k);
    if (v !== undefined) return v;
    v = 0;
    const ea = pal.entry(a), eb = pal.entry(b);
    if (ea && eb) {
      const ra = pal.rampOf(a);
      if (ra && ra === pal.rampOf(b)) {
        if (Math.abs(ea.step - eb.step) >= 2) v = ra.indices[Math.round((ea.step + eb.step) / 2)];
      } else if (ra || pal.rampOf(b)) {
        // two materials, one of them a ramp (typically outline vs fill): use the ramp tone whose
        // lightness is closest to the midpoint, strictly between the two — the pixel artist's
        // choice ("AA with the fill's darker shade"), keeping the palette tight
        const rr = pal.rampOf(b) ?? ra!;
        const lo = Math.min(L[a], L[b]) + 0.02, hi = Math.max(L[a], L[b]) - 0.02, mid = (L[a] + L[b]) / 2;
        let bd = Infinity;
        for (const i of rr.indices) if (i !== a && i !== b && L[i] > lo && L[i] < hi && Math.abs(L[i] - mid) < bd) { bd = Math.abs(L[i] - mid); v = i; }
      }
      if (!v && !(ra && ra === pal.rampOf(b))) {
        const A = rgbToOklab(ea.rgb), B = rgbToOklab(eb.rgb);
        const mix = oklabToRgb({ L: (A.L + B.L) / 2, a: (A.a + B.a) / 2, b: (A.b + B.b) / 2 });
        let bd = 0.09;
        const lo = Math.min(L[a], L[b]) + 0.02, hi = Math.max(L[a], L[b]) - 0.02;
        for (let i = 1; i < 256; i++) {
          const e = pal.entry(i);
          if (!e || i === a || i === b || L[i] <= lo || L[i] >= hi) continue;
          const d = deltaE(e.rgb, mix);
          if (d < bd) { bd = d; v = i; }
        }
      }
    }
    memo.set(k, v);
    return v;
  };
  const col = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return outer ? against! : -1;
    const v = src[y * w + x];
    return v === 0 && outer ? against! : v;
  };
  const touchesTransparent = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h || src[yy * w + xx] === 0) return true;
    }
    return false;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if ((l.lock[i] & 1)) continue;
    const isBg = src[i] === 0;
    if (isBg && !outer) continue;
    const b = col(x, y);
    if (b <= 0 && !(isBg && outer)) continue;
    for (const [dx, dy] of [[1, -1], [-1, -1], [1, 1], [-1, 1]] as const) {
      const a = col(x, y + dy);
      if (a <= 0 || a === b || a === against && isBg) continue;
      if (col(x + dx, y) !== a || col(x + dx, y + dy) !== a) continue;
      if (col(x - dx, y) === a || col(x, y - dy) === a) continue; // more than a step corner
      const realA = src[(y + dy) * w + x] !== 0, realB = !isBg;
      if (edges === "inner" && !(realA && realB)) continue;
      if (realB && touchesTransparent(x, y)) continue; // never recolor the silhouette edge / outline from inside
      if (edges === "outer" && realA && realB) continue;
      // skip 1:1 diagonals: at least one arm of the step must be ≥2px long
      if (col(x - dx, y + dy) !== a && col(x + dx, y - dy) !== a) continue;
      const m = between(a, b);
      if (!m) continue;
      data[i] = m;
      if (isBg) l.owner[i] = ownerId;
      break;
    }
  }
  return l;
}

/**
 * Linear gradient: each ramp color is replaced by the ramp step chosen by the pixel's position
 * along `from` → opposite side (from=top: lightest at the top). With dither, a 50% checker band
 * straddles each step boundary: the classic pixel-art sky/water treatment.
 * range = [lo, hi] limits the ramp steps used (default: the whole ramp).
 */
export function applyGradient(l: Layered, pal: Palette, from: string, dither: boolean, range: [number, number] | null, ease = 1, graded = false, seam = 3, wave = 0) {
  const { w, h, data } = l.raster;
  const [dx, dy] = lightDir(from);
  // projection of each pixel onto the direction pointing AWAY from `from`
  let pmin = Infinity, pmax = -Infinity;
  for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) { const p = -(x * dx + y * dy); pmin = Math.min(pmin, p); pmax = Math.max(pmax, p); }
  const span = pmax - pmin || 1;
  // wavy band boundaries: each boundary is displaced along the bands by its own smooth wave (two
  // sines, phase per boundary), so bands read as streaks of sky rather than ruler-straight stripes.
  // The offset is whole pixels, so boundaries stay clean pixel runs (long steps, no specks).
  const qlen = Math.abs(dx) > Math.abs(dy) ? h : w; // length along the bands
  const waveAt = (q: number, b: number) => Math.round(wave * (0.65 * Math.sin((q / Math.max(24, qlen * 0.55)) * 6.283 + b * 2.1) + 0.35 * Math.sin((q / Math.max(10, qlen * 0.18)) * 6.283 + b * 4.7)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, c = data[i];
    if (!c || (l.lock[i] & 1)) continue;
    const ramp = pal.rampOf(c);
    if (!ramp) continue;
    const n = ramp.indices.length;
    const lo = range ? Math.max(0, Math.min(n - 1, range[0])) : 0, hi = range ? Math.max(lo, Math.min(n - 1, range[1])) : n - 1;
    let t = (-(x * dx + y * dy) - pmin) / span; // 0 at the `from` side
    if (ease !== 1) t = Math.pow(t, ease); // >1: light bands stay wide near `from`; <1: they hug it
    let f = hi + 1 - t * (hi - lo + 1); // lightest at the from side; step = floor(f)
    if (wave) {
      // shift by the nearest boundary's wave, converted from pixels to steps at this pixel's rate
      let t1 = (-((x + dx) * dx + (y + dy) * dy) - pmin) / span;
      if (ease !== 1) t1 = Math.pow(Math.max(0, t1), ease);
      const rate = Math.abs((t1 - t) * (hi - lo + 1)) || 1e-6;
      const q = Math.abs(dx) > Math.abs(dy) ? y : x;
      f += waveAt(q, Math.round(f)) * rate;
    }
    let k = Math.floor(f);
    if (dither) {
      // the transition is a short seam measured in PIXELS from the step boundary (pros dither a
      // few rows at each seam, never half of every band: that is what fills skies with specks)
      let t1 = (-((x + dx) * dx + (y + dy) * dy) - pmin) / span;
      if (ease !== 1) t1 = Math.pow(Math.max(0, t1), ease);
      const rate = Math.abs((t1 - t) * (hi - lo + 1)) || 1e-6; // steps per pixel
      const px = (f - k) / rate; // pixels above the boundary into the lighter step
      // 50% checker band straddling each step boundary (a third of each step's span on each side
      // is solid): clean pattern dithering without isolated dots
      const fr = f - k;
      if (graded) {
        // graded transition over half a band: 75% → 50% → 25% of the darker step, using the 2x2
        // ordered pattern (thresholds 0,2,3,1 /4) so each density is a clean regular lattice
        const b = [0, 2, 3, 1][((y & 1) << 1) | (x & 1)] / 4;
        void fr;
        const cover = px < seam ? 0.75 * (1 - Math.floor(px) / seam) : 0; // 75% → 25% over `seam` px
        if (b < cover) k -= 1;
      } else if (px < Math.max(1, seam - 1) && ((x + y) & 1)) k -= 1;
    }
    data[i] = ramp.indices[Math.max(lo, Math.min(hi, k))];
  }
}

/**
 * Glass with liquid (bottles, potions, jars, lamps), as pros draw it: above the liquid level the
 * empty glass is dark and see-through-ish (a dark tone with a lighter edge); the liquid's top is a
 * lighter meniscus line; small lighter bubbles sit in the liquid; a sharp 2-3px specular highlight
 * sits on the lit shoulder of the widest part, with a thin shine line up the empty neck; reflected
 * light brightens the far lower edge. Only pixels of the node's own fill ramp change (labels stay).
 */
export function applyGlass(l: Layered, pal: Palette, o: { level: number; glass: number; shine: number; fillRamp: number; light: [number, number]; bubbles: number; seed: number; clear?: number }) {
  const { w, h, data } = l.raster;
  const rampOfIdx = (c: number) => pal.rampOf(c);
  const fill = rampOfIdx(o.fillRamp);
  const isLiquid = (c: number) => !!c && !!fill && rampOfIdx(c) === fill;
  let y0 = -1, y1 = -1;
  const spans: [number, number][] = [];
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (data[y * w + x]) { if (a < 0) a = x; b = x; }
    spans.push([a, b]);
    if (a >= 0) { if (y0 < 0) y0 = y; y1 = y; }
  }
  if (y0 < 0) return;
  const top = y0 + Math.round((1 - o.level) * (y1 - y0 + 1));
  const litLeft = o.light[0] <= 0;
  const holes: number[] = [];
  const hash = (x: number, y: number) => { let k = Math.imul(x + 1, 374761393) ^ Math.imul(y + 7, 668265263) ^ Math.imul(o.seed, 1442695041); k = Math.imul(k ^ (k >>> 13), 1274126177); return ((k ^ (k >>> 16)) >>> 0) / 4294967296; };
  // widest liquid row (the bulb) for the highlight
  let wy = -1, ww = 0;
  for (let y = Math.max(top, y0); y <= y1; y++) { const [a, b] = spans[y]; if (a >= 0 && b - a + 1 > ww) { ww = b - a + 1; wy = y; } }
  for (let y = y0; y <= y1; y++) {
    const [a, b] = spans[y];
    if (a < 0) continue;
    for (let x = a; x <= b; x++) {
      const i = y * w + x, c = data[i];
      if (!isLiquid(c) || (l.lock[i] & 1)) continue;
      const edge = x === a || x === b;
      if (y < top) {
        if (o.clear) {
          // clear glass: the edges are thin light lines, the inside shows what is behind it
          // (filled in by the scene pass, tinted toward the glass color)
          if (edge) data[i] = mixNearest(pal, o.glass, o.shine, 0.45, true);
          else { data[i] = o.glass; holes.push((l.raster.y + y) * 8192 + l.raster.x + x); }
        } else data[i] = edge || (litLeft ? x === a + 1 : x === b - 1) && b - a >= 4 ? pal.shift(o.glass, 1) : o.glass;
      }
      else if (y === top && !edge) data[i] = pal.shift(c, 1);
      else if (y > top + 1 && !edge && hash(x, y) < o.bubbles * 0.05 && x > a + 1 && x < b - 1) data[i] = pal.shift(c, 1);
      // reflected light: the far side's lower half, one pixel in
      if (y >= top + (y1 - top) / 2 && (litLeft ? x === b - 1 : x === a + 1) && b - a >= 5) data[i] = pal.shift(data[i], 1);
    }
    // shine line up the empty neck, on the lit side
    if (y < top && b - a >= 2) {
      const x = litLeft ? a + 1 : b - 1; const i = y * w + x;
      if (data[i] && !(l.lock[i] & 1) && (y - y0) % 4 !== 3) {
        data[i] = o.shine;
        if (o.clear) { const k = holes.indexOf((l.raster.y + y) * 8192 + l.raster.x + x); if (k >= 0) holes.splice(k, 1); }
      }
    }
  }
  if (o.clear && holes.length) l.glass = { holes, tint: o.glass, amount: o.clear };
  if (wy >= 0 && ww >= 6) {
    const [a, b] = spans[wy];
    const x = litLeft ? a + Math.max(1, Math.round(ww * 0.2)) : b - Math.max(1, Math.round(ww * 0.2));
    const r0 = Math.max(top + 1, wy - Math.round(ww * 0.35));
    // a compact specular: 1x2 on small vessels, a 2x2 block with a 1px tail on bigger ones
    const d = litLeft ? 1 : -1;
    const pts: [number, number][] = ww >= 12 ? [[x, r0], [x + d, r0], [x, r0 + 1], [x + d, r0 + 1], [x, r0 + 2]] : [[x, r0], [x, r0 + 1]];
    for (const [px, py] of pts) { if (px < 0 || py < 0 || px >= w || py >= h) continue; const i = py * w + px; if (data[i] && !(l.lock[i] & 1)) data[i] = o.shine; }
  }
}
