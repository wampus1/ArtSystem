// Figures: a creature (or any group of round parts) lit as ONE body with volume.
//
// Per-node dome shading lights each blob alone, as if every part were its own ball. That is what
// makes amoeba-shaped light patches, legs that merge into one bar and heads that cast no shadow.
// A figure instead builds a height field for the group:
//
//   1. every part is inflated from its silhouette (a circular cross-section from its distance
//      field, lightly smoothed so medial-axis creases do not become band edges) and raised by its
//      depth: `depth=` on a part, in steps of `unit` px toward the viewer (default 0)
//   2. the visible part at each pixel (drawing order) gives the surface; decals (parts with clip=
//      or decal=true: a bib, a muzzle patch, stripes) take the surface of the part under them
//   3. light: Lambert from the surface normal, quantized to ramp steps (the style's tone budget),
//      band islands under 3 px merged into their neighbors
//   4. cast shadow: a short march toward the light over the height field; a higher part (the head
//      over the chest, an ear over the skull, the near leg over the body) shades what is behind it
//   5. occlusion: where a nearer part meets a farther one, the farther one is a step darker;
//      parts behind the main (largest part's) plane recede a step darker all over
//   6. contact lines: a 1 px line on the farther part along the nearer part's edge, broken on the
//      side facing the light (a selective outline inside the figure). This is what separates a
//      near leg from a far leg or from the body.
//
// Shifts are relative (palette ramp steps), so parts keep their own materials and markings.

import { Layered, clampTone } from "./effects.js";
import { Palette } from "./palette.js";
import { distanceInside } from "./raster.js";
import { boxBlur } from "./shapes.js";
import { lightVolume, mergeSmallBands, VolumeForm } from "./volume.js";
import type { Finish, Surface } from "./materials.js";

export interface FigureOpts {
  light: [number, number]; // direction the light comes FROM, screen coords (y down)
  tones: number;
  shadow: number; // steps for cast shadow (0 = none)
  occlusion: boolean;
  contact: "auto" | "none" | "outline";
  outline: number; // palette index for contact=outline
  unit: number; // px per depth step
}

/** relief: round (inflated, default), flat (a plane facing the viewer: shields, sails, signs),
 *  membrane (concave, sagging between its edges: wings, webbing, a sail filled with wind). */
export interface FigurePart { id: number; l: Layered; depth: number; decal: boolean; lit: boolean; relief?: "round" | "flat" | "membrane" | "slab"; finish?: Finish; surface?: Surface }

export function lightFigure(g: Layered, parts: FigurePart[], pal: Palette, o: FigureOpts) {
  const G = g.raster, W = G.w, H = G.h, N = W * H;
  if (!N || !parts.length) return;
  // 1. which part is the surface (and which is on top) at each pixel
  const surf = new Int16Array(N).fill(-1), top = new Int16Array(N).fill(-1);
  parts.forEach((p, pi) => {
    const R = p.l.raster;
    for (let y = 0; y < R.h; y++) for (let x = 0; x < R.w; x++) {
      if (!R.data[y * R.w + x]) continue;
      const gx = R.x + x - G.x, gy = R.y + y - G.y;
      if (gx < 0 || gy < 0 || gx >= W || gy >= H) continue;
      const gi = gy * W + gx;
      top[gi] = pi;
      if (!p.decal) surf[gi] = pi;
    }
  });
  if (W <= 48 && H <= 48) return smallFigure(g, parts, pal, o, surf, top);
  // 2. heights per part, in the group's frame
  const zs: (Float32Array | null)[] = parts.map((p) => {
    if (p.decal) return null;
    const R = p.l.raster, m = new Uint8Array(R.w * R.h);
    for (let i = 0; i < m.length; i++) m[i] = R.data[i] ? 1 : 0;
    const d = distanceInside(m, R.w, R.h);
    let Rm = 0;
    for (let i = 0; i < d.length; i++) if (d[i] > Rm) Rm = d[i];
    const z = new Float32Array(R.w * R.h);
    const relief = p.relief ?? "round";
    // a membrane sags: the edges (bones, rim) stay up, the middle dips, at half the depth a
    // round part would bulge; a flat part has no relief at all
    const k = relief === "flat" || relief === "slab" ? 0 : relief === "membrane" ? -0.5 : 1;
    for (let i = 0; i < z.length; i++) if (m[i]) { const t = Math.min(d[i], Rm); z[i] = k * Math.sqrt(Math.max(0, t * (2 * Rm - t))) + (k < 0 ? 0.5 * Rm : 0); }
    const zb = Rm >= 3 ? boxBlur(z, R.w, R.h, 1, 2) : z;
    for (let i = 0; i < zb.length; i++) if (!m[i]) zb[i] = 0;
    return zb;
  });
  const zAt = (pi: number, gx: number, gy: number): number => {
    const z = zs[pi]; if (!z) return 0;
    const R = parts[pi].l.raster, x = gx + G.x - R.x, y = gy + G.y - R.y;
    return x < 0 || y < 0 || x >= R.w || y >= R.h ? 0 : z[y * R.w + x];
  };
  const ztot = (gi: number) => { const p = surf[gi]; return p < 0 ? -1e9 : parts[p].depth * o.unit + zAt(p, gi % W, (gi / W) | 0); };
  // light vector toward the light, 45 degrees up
  const [lx, ly] = o.light;
  const ll = Math.hypot(lx, ly) || 1;
  const L = [lx / ll * 0.7071, ly / ll * 0.7071, 0.7071];
  const flat = L[2];
  // 3. Lambert, quantized
  const off = new Int8Array(N);
  for (let gi = 0; gi < N; gi++) {
    const p = surf[gi];
    if (p < 0) continue;
    const x = gi % W, y = (gi / W) | 0;
    const dzdx = (zAt(p, x + 1, y) - zAt(p, x - 1, y)) / 2, dzdy = (zAt(p, x, y + 1) - zAt(p, x, y - 1)) / 2;
    const nl = Math.hypot(dzdx, dzdy, 1);
    const lam = (-dzdx * L[0] - dzdy * L[1] + L[2]) / nl;
    // relative to a surface facing the viewer: brighter than it toward the light, darker away
    const s = lam > flat + 0.2 ? 1 : lam > flat - 0.22 ? 0 : lam > flat - 0.55 ? -1 : -2;
    off[gi] = clampTone(s, o.tones);
  }
  // 4. cast shadow over the height field
  if (o.shadow > 0) {
    const m = Math.max(Math.abs(lx), Math.abs(ly)) || 1;
    const sx = lx / m, sy = ly / m, stepLen = Math.hypot(sx, sy);
    const shade = new Uint8Array(N);
    for (let gi = 0; gi < N; gi++) {
      if (surf[gi] < 0) continue;
      const x = gi % W, y = (gi / W) | 0, z0 = ztot(gi);
      for (let t = 1; t <= 12; t++) {
        const qx = Math.round(x + sx * t), qy = Math.round(y + sy * t);
        if (qx < 0 || qy < 0 || qx >= W || qy >= H) break;
        const qi = qy * W + qx;
        if (surf[qi] < 0) continue;
        if (ztot(qi) > z0 + t * stepLen + 1.5) { shade[gi] = 1; break; }
      }
    }
    for (let gi = 0; gi < N; gi++) if (shade[gi]) off[gi] = Math.min(off[gi], clampTone(-o.shadow, o.tones));
  }
  // 5. occlusion where a nearer part meets a farther one
  const nearer = (gi: number, qi: number) => surf[qi] >= 0 && surf[gi] >= 0 && parts[surf[qi]].depth > parts[surf[gi]].depth;
  if (o.occlusion) {
    const occ = new Uint8Array(N);
    for (let gi = 0; gi < N; gi++) {
      if (surf[gi] < 0) continue;
      const x = gi % W, y = (gi / W) | 0;
      for (let dy = -1; dy <= 1 && !occ[gi]; dy++) for (let dx = -1; dx <= 1; dx++) {
        const qx = x + dx, qy = y + dy;
        if (qx < 0 || qy < 0 || qx >= W || qy >= H || (!dx && !dy)) continue;
        if (nearer(gi, qy * W + qx)) { occ[gi] = 1; break; }
      }
    }
    for (let gi = 0; gi < N; gi++) if (occ[gi]) off[gi] = clampTone(Math.min(off[gi], 0) - 1, o.tones);
    // recession: parts behind the figure's main plane — the depth of its largest part, usually
    // the torso — sit a step darker all over: the far legs, the far wing, the far ear. This is
    // what makes a far limb read as far even where its edge meets the near limb's shadow side.
    const area = new Map<number, number>();
    for (let gi = 0; gi < N; gi++) if (surf[gi] >= 0) area.set(surf[gi], (area.get(surf[gi]) ?? 0) + 1);
    let big = -1, bigA = 0;
    for (const [pi, a] of area) if (a > bigA) { big = pi; bigA = a; }
    const main = big >= 0 ? parts[big].depth : 0;
    for (let gi = 0; gi < N; gi++) if (surf[gi] >= 0 && parts[surf[gi]].depth < main) off[gi] = clampTone(Math.min(off[gi], 0) - 1, o.tones);
  }
  // band islands under 3 px join their neighbors (per surface part)
  mergeSmallBands(off, surf, W, H, 3);
  // apply as ramp shifts on what each part drew
  const d = G.data;
  for (let gi = 0; gi < N; gi++) {
    const t = top[gi];
    if (t < 0 || !d[gi] || (g.lock[gi] & 1) || !parts[t].lit || surf[gi] < 0) continue;
    if (off[gi]) d[gi] = pal.shift(d[gi], off[gi]);
  }
  // 6. contact lines on the farther part, open toward the light
  if (o.contact !== "none") {
    const line = new Uint8Array(N);
    for (let gi = 0; gi < N; gi++) {
      if (surf[gi] < 0 || (g.lock[gi] & 1)) continue;
      const x = gi % W, y = (gi / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const qx = x + dx, qy = y + dy;
        if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
        if (!nearer(gi, qy * W + qx)) continue;
        // v points from the nearer part into this pixel; facing the light means the near part's lit rim
        const vx = -dx, vy = -dy;
        if (vx * lx / ll + vy * ly / ll > 0.35) continue;
        line[gi] = 1;
      }
    }
    for (let gi = 0; gi < N; gi++) if (line[gi] && d[gi]) d[gi] = o.contact === "outline" ? o.outline : pal.shift(d[gi], -2);
  }
}

/** Creatures up to 48 px use the sprite solver (core/volume.ts): a distance field has creases at
 *  every bend, which at this size become the bands themselves. */
function smallFigure(g: Layered, parts: FigurePart[], pal: Palette, o: FigureOpts, surf: Int16Array, top: Int16Array) {
  const { w: W, h: H, data: d } = g.raster, N = W * H;
  const up = new Uint8Array(N), down = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const e = pal.entry(d[i]); if (e && e.step >= 0) { down[i] = e.step; up[i] = pal.ramps.get(e.group)!.indices.length - 1 - e.step; } }
  const forms: VolumeForm[] = parts.map((p) => ({ finish: p.finish ?? "matte", surface: p.surface, relief: p.relief, depth: p.depth, seed: 7 + p.id }));
  // the light that reaches a part drawn later but at the same depth: drawing order decides
  const order = forms.map((f, k) => ({ ...f, depth: f.depth + k * 1e-3 }));
  const { steps } = lightVolume({ w: W, h: H, form: surf, forms: order, light: o.light, up, down, above: false, shadow: o.shadow });
  const area = new Map<number, number>();
  for (let i = 0; i < N; i++) if (surf[i] >= 0) area.set(surf[i], (area.get(surf[i]) ?? 0) + 1);
  const main = parts[[...area].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0].depth;
  const src = d.slice();
  for (let i = 0; i < N; i++) {
    const t = top[i], s = surf[i];
    if (t < 0 || s < 0 || !d[i] || (g.lock[i] & 1) || !parts[t].lit) continue;
    let k = steps[i];
    if (o.occlusion && parts[s].depth < main) k = Math.max(-2, Math.min(k, 0) - 1); // far limbs recede
    d[i] = pal.shift(src[i], k);
  }
  if (o.contact === "none") return;
  // contact lines, only where the two parts would otherwise merge: the farther one goes darker
  const L = pal.lightnessTable(), lit = d.slice();
  for (let i = 0; i < N; i++) {
    if (surf[i] < 0 || !lit[i] || (g.lock[i] & 1)) continue;
    const x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const qx = x + dx, qy = y + dy; if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
      const q = qy * W + qx;
      if (surf[q] < 0 || surf[q] === surf[i] || parts[surf[q]].depth <= parts[surf[i]].depth) continue;
      if (Math.abs(L[lit[i]] - L[lit[q]]) >= 0.1) continue;
      d[i] = o.contact === "outline" ? o.outline : pal.shift(lit[i], -1); break;
    }
  }
}
