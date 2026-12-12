// Procedural first-pass effects. These produce a *starting point* that the model is expected to
// refine by hand; manual edits (overlay pixels, marked in `lock`) are never modified by effects.
//
// Shading model: the silhouette is "inflated" into a dome using a distance transform
// (height = circular profile of distance-to-edge), normals come from the height gradient, and
// a directional light is applied (Lambert). Because the light has a direction, the result is
// lit on one side and shadowed on the other — the opposite of "pillow shading", where tone
// simply follows the outline inward.

import { Palette } from "./palette.js";
import { Raster, distanceInside, innerBoundary, outerRing } from "./raster.js";
import { ArtError } from "./errors.js";

export interface Layered { raster: Raster; owner: Uint16Array; lock: Uint8Array }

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

export function applyShade(l: Layered, pal: Palette, light: string, strength: number, highlight: boolean, style: "cel" | "soft") {
  const { w, h, data } = l.raster;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i] ? 1 : 0;
  const dist = distanceInside(mask, w, h);
  let dmax = 0;
  for (let i = 0; i < dist.length; i++) if (dist[i] > dmax) dmax = dist[i];
  if (dmax <= 1) return; // 1px-thick forms (lines, strands) have no volume to shade
  const R = Math.max(1.5, dmax);
  const raw = new Float32Array(w * h);
  for (let i = 0; i < raw.length; i++) {
    if (!mask[i]) continue;
    const t = Math.min(1, dist[i] / R);
    raw[i] = Math.sqrt(1 - (1 - t) * (1 - t)); // circular dome profile
  }
  // 3x3 blur inside the mask removes the diagonal creases a chamfer distance field leaves
  const height = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!mask[i]) continue;
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) { n++; continue; }
      s += raw[yy * w + xx]; n++;
    }
    height[i] = s / n;
  }
  const [lx, ly] = lightDir(light);
  // 3D light: mostly from the viewer's side so flat interiors read as the base tone
  const lz = 1.0, ll = Math.hypot(lx, ly, lz);
  const Lx = lx / ll, Ly = ly / ll, Lz = lz / ll;
  const flat = Lz;
  const k = R * Math.max(0.1, strength);
  const H = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : height[y * w + x]);
  const hiT = style === "soft" ? 0.18 : 0.22, loT = style === "soft" ? 0.12 : 0.2, deepT = 0.5;
  const steps = new Int8Array(w * h);
  const active = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i] || l.lock[i] || !pal.rampOf(data[i])) continue;
      active[i] = 1;
      const gx = (H(x + 1, y) - H(x - 1, y)) / 2, gy = (H(x, y + 1) - H(x, y - 1)) / 2;
      let nx = -gx * k, ny = -gy * k, nz = 1;
      const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
      const lam = nx * Lx + ny * Ly + nz * Lz;
      steps[i] = lam > flat + hiT && highlight ? 1 : lam < flat - deepT ? -2 : lam < flat - loT ? -1 : 0;
    }
  }
  // cleanup: a band pixel that shares its step with none of its 8 neighbors is quantization
  // noise (an orphan); give it the most common neighboring step. Two passes converge in practice.
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!active[i]) continue;
      const cnt = new Map<number, number>();
      let same = 0, nb = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (!active[j]) continue;
        nb++;
        if (steps[j] === steps[i]) same++;
        cnt.set(steps[j], (cnt.get(steps[j]) ?? 0) + 1);
      }
      if (nb >= 3 && same === 0) { let best = steps[i], bc = 0; for (const [v, c] of cnt) if (c > bc) { bc = c; best = v; } steps[i] = best; }
    }
  }
  for (let i = 0; i < steps.length; i++) if (active[i] && steps[i]) data[i] = pal.shift(data[i], steps[i]);
}

/** Returns the (possibly padded) layered raster with the outline applied. */
export function applyOutline(l0: Layered, pal: Palette, color: number, mode: "outer" | "inner" | "selective", corners: boolean, light: string, ownerId: number): Layered {
  const l = mode === "inner" ? l0 : pad(l0, 1);
  const { w, h, data } = l.raster;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i] ? 1 : 0;
  if (mode === "inner") {
    const b = innerBoundary(mask, w, h);
    for (let i = 0; i < b.length; i++) if (b[i] && !l.lock[i]) { data[i] = color; l.owner[i] = ownerId; }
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
      if (l.lock[i]) continue;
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
export function cleanupToneOrphans(l: Layered, pal: Palette) {
  const { w, h, data } = l.raster;
  const fix: [number, number][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, c = data[i];
    if (!c || l.lock[i]) continue;
    const ramp = pal.rampOf(c);
    if (!ramp) continue;
    let same = false, mat = 0;
    const cnt = new Map<number, number>();
    for (let dy = -1; dy <= 1 && !same; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const v = data[yy * w + xx];
      if (v === c) { same = true; break; }
      if (v && pal.rampOf(v) === ramp) { mat++; cnt.set(v, (cnt.get(v) ?? 0) + 1); }
    }
    if (same || mat < 3) continue;
    let best = c, bc = 0;
    for (const [v, n] of cnt) if (n > bc) { bc = n; best = v; }
    fix.push([i, best]);
  }
  for (const [i, v] of fix) data[i] = v;
}
