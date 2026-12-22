// Volume lighting for sprites of about 24 to 64 px. At 16x16 a form is lit from its run lengths
// (core/sprite.ts); from 24 px up a form has room for a real surface, and run lengths show as
// blocky, stair-stepped bands. Here every form is inflated into a solid:
//
//   1. solve Laplace(z) = -4 inside the form with z = 0 outside. For a disc z = R² - r², so
//      sqrt(z) is exactly a hemisphere; a limb becomes a tube, a torso a smooth cushion. The
//      surface normal is (-grad z / 2, sqrt(z)), which stays finite at the silhouette;
//   2. where a NEARER form covers this one the surface continues underneath (no rounding there):
//      a face under hair, a chest behind an arm;
//   3. light comes from 50 degrees up; the finish turns it into ramp steps, using as many steps
//      as the ramp really has on each side of the base color;
//   4. nearer forms cast a short shadow away from the light;
//   5. a surface texture (folds, fur, scales, ...) bends the light before it is quantized. So it
//      shows where light turns into shadow and stays quiet in the lit middle, as artists place it.

import { lightDir } from "./effects.js";
import type { Finish, Relief, Surface } from "./materials.js";
import { hash2, rng } from "./rng.js";

export interface VolumeForm { finish: Finish; surface?: Surface; relief?: Relief; depth: number; seed: number; group?: string; whole?: WholeForm }
export interface Planes { pts: number[]; nr: number[][] }
/** Rigged sprites know every form completely, also where another part covers it. */
export interface WholeForm {
  cells: number[]; // all its cells, hidden ones included
  local: Int16Array; // the forms of its own layer, as if nothing lay in front
  order: number; // layer, back to front
  rest: { cells: number[]; at: (x: number, y: number) => [number, number]; angle: (x: number, y: number) => number;
    step?: (x: number, y: number) => number | undefined;
    planes?: Planes; // facets as cut in the drawing
    body?: (x: number, y: number) => [number, number, number] | undefined }; // the tone this cell has in the drawing, when known
  // where a cell was in the drawing: texture sticks to the form
}
export interface VolumeInput {
  w: number; h: number;
  form: Int16Array; // form per cell, -1 = empty
  forms: VolumeForm[];
  light: string | [number, number];
  up: Uint8Array; down: Uint8Array; // ramp steps available above and below each cell's base
  noCast?: Uint8Array; // cells that cast no shadow (drawn details)
  above?: boolean; // forms of one depth: the upper one covers and shades the lower (maps; default true)
  joins?: number[][]; // circles (x, y, r) inside which forms of one color group share one surface
  whole?: boolean; // light the figure as a whole too: parts far from the light and far away stay darker
  span?: [number, number]; // top and bottom row of the figure (animations: the same in every frame)
  shadow?: number; // cast shadow strength (1 = normal)
}

const DRAWN = new Set<Surface>(["bricks", "cracks", "stone"]); // joints show in full light too
const STILL = 0.12;
const LZ = 0.766, LXY = 0.643; // 50 degrees of elevation

export function lightVolume(v: VolumeInput): { steps: Int8Array; nearer: (a: number, b: number) => boolean; joined: (a: number, b: number) => boolean; seamless: Uint8Array; planes: (Planes | undefined)[]; body: Float32Array | null } {
  const { w, h, form, forms } = v, N = w * h;
  const [lx0, ly0] = typeof v.light === "string" ? lightDir(v.light) : v.light, ll = Math.hypot(lx0, ly0) || 1;
  const lx = lx0 / ll, ly = ly0 / ll;
  const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  const inlay = new Set<number>(); // a * F + b: form a lies on form b
  const F = forms.length;
  const seen: number[][] = forms.map(() => []); // visible cells; `cells` has the covered ones too
  for (let i = 0; i < N; i++) if (form[i] >= 0) seen[form[i]].push(i);
  const cells = forms.map((q, f) => q.whole?.cells ?? seen[f]);

  // regions: a form plus what lies on it (an eye, a badge), so it keeps one surface
  const regions: Uint8Array[] = forms.map(() => new Uint8Array(N));
  for (let f = 0; f < F; f++) {
    const R = regions[f];
    for (const i of cells[f]) R[i] = 1;
    if (cells[f].length < 6) continue;
    const form = forms[f].whole?.local ?? v.form;
    const cover = new Map<number, number>(), add: number[] = [];
    for (let i = 0; i < N; i++) {
      if (form[i] < 0 || form[i] === f) continue;
      const x = i % w, y = (i / w) | 0; let sides = 0;
      for (const [dx, dy] of D4) for (let xx = x + dx, yy = y + dy; xx >= 0 && yy >= 0 && xx < w && yy < h && form[yy * w + xx] >= 0; xx += dx, yy += dy) if (form[yy * w + xx] === f) { sides++; break; }
      if (sides >= 3 && forms[form[i]].depth >= forms[f].depth) { add.push(i); cover.set(form[i], (cover.get(form[i]) ?? 0) + 1); }
    }
    for (const i of add) { R[i] = 1; const g = form[i]; if (cover.get(g)! > cells[g].length * 0.6) inlay.add(g * F + f); }
  }
  // soft forms (a muscle, a knuckle, a cheek; "dent" = the hollow version) grow out of their host:
  // the form of the same body they touch most. The host's surface runs on underneath them.
  const host = new Int16Array(F).fill(-1);
  for (let f = 0; f < F; f++) {
    if (forms[f].relief !== "soft" && forms[f].relief !== "dent") continue;
    const cnt = new Map<number, number>(), form = forms[f].whole?.local ?? v.form;
    for (const i of cells[f]) for (const [dx, dy] of D4) { const x = (i % w) + dx, y = ((i / w) | 0) + dy, o = x < 0 || y < 0 || x >= w || y >= h ? -1 : form[y * w + x]; if (o >= 0 && o !== f && forms[o].relief !== "soft" && forms[o].relief !== "dent" && !v.noCast?.[y * w + x]) cnt.set(o, (cnt.get(o) ?? 0) + 1); }
    let bn = 0; for (const [o, n] of cnt) if (n > bn) { bn = n; host[f] = o; }
    if (host[f] >= 0) for (const i of cells[f]) regions[host[f]][i] = 1;
  }
  const field: Float32Array[] = [], planes: (Planes | undefined)[] = [];
  const order = forms.map((_, i) => i).sort((a, b) => +(host[a] >= 0) - +(host[b] >= 0));
  const layered = (a: number, b: number) => !!forms[a].whole && !!forms[b].whole && forms[a].whole!.order !== forms[b].whole!.order;
  /** Is form a in front of form b (as far as known)? */
  const front = (a: number, b: number) => host[a] === b || host[b] === a || (host[a] >= 0 && host[a] === host[b]) ? false : layered(a, b) ? forms[a].whole!.order > forms[b].whole!.order : forms[a].depth !== forms[b].depth ? forms[a].depth > forms[b].depth : inlay.has(a * F + b) && !inlay.has(b * F + a);

  const steps = new Int8Array(N), seamless = new Uint8Array(N);
  for (const [cx, cy, r] of v.joins ?? []) for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, cx + r); x++) {
    // a limb grows out of the body on its lit side; on the side away from the light the edge of its
    // muscle stays visible as a thin line, or shoulder and haunch vanish into one sausage
    const d = Math.hypot(x - cx, y - cy); if (d > r) continue;
    const away = r >= 3 && d > r * 0.6 && ((x - cx) * lx + (y - cy) * ly) / d < -0.25; if (!away) seamless[y * w + x] = 1; else if (!seamless[y * w + x]) seamless[y * w + x] = 2;
  }
  // around a joint the line between the parts comes in gradually (2 = a thin line only)
  for (const [cx, cy, r] of v.joins ?? []) { const R = r * 1.7 + 1; for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(h - 1, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(w - 1, cx + R); x++) if (!seamless[y * w + x] && Math.hypot(x - cx, y - cy) <= R) seamless[y * w + x] = 2; }
  const flows = (i: number, j: number) => seamless[i] === 1 && seamless[j] === 1 && forms[form[i]].group !== undefined && forms[form[i]].group === forms[form[j]].group;
  // the silhouette as one body: its normals pull every part toward one light
  const bodyN = v.whole && forms.filter((_, f) => cells[f].length > 5).length > 1 ? wholeNormals(form, w, h) : null;
  let top = h, bot = 0; for (let i = 0; i < N; i++) if (form[i] >= 0) { const y = (i / w) | 0; top = Math.min(top, y); bot = Math.max(bot, y); }
  if (v.span) [top, bot] = v.span;
  const NX = new Float32Array(N), NY = new Float32Array(N), NZ = new Float32Array(N), later: (() => void)[] = [];
  const unit = Math.max(1, Math.min(1.8, Math.max(w, h) / 36));
  const spec0 = (f: number) => forms[f].whole;
  for (const f of order) {
    const C = seen[f], all = cells[f], own = spec0(f)?.local ?? form, hid = !!spec0(f); if (!C.length && !(hid && all.length)) continue;
    const R = regions[f], spec = forms[f];
    const list: number[] = []; for (let i = 0; i < N; i++) if (R[i]) list.push(i);
    // neighbor index, or -1 = silhouette (z = 0), -2 = covered by something nearer (open)
    const nb = new Int32Array(list.length * 4);
    list.forEach((i, k) => D4.forEach(([dx, dy], q) => {
      const x = (i % w) + dx, y = ((i / w) | 0) + dy, j = y * w + x;
      if (x < 0 || y < 0 || x >= w || y >= h || (own[j] < 0 && (!hid || form[j] < 0))) nb[k * 4 + q] = -1;
      else if (R[j]) nb[k * 4 + q] = j;
      else if ((!hid || form[i] === f || (own[i] >= 0 && form[i] === own[i])) && form[j] >= 0 && flows(i, j)) nb[k * 4 + q] = -2;
      else if (own[j] < 0) nb[k * 4 + q] = -1;
      else nb[k * 4 + q] = ["glow", "glass", "gem"].includes(spec.finish) ? -1 : front(own[j], f) || (v.above !== false && dy === -1 && ly <= 0 && !front(f, own[j])) ? -2 : -1;
    }));
    const z = new Float32Array(N);
    const iters = Math.min(400, 30 + list.length), om = 1.7;
    for (let it = 0; it < iters; it++) {
      let ch = 0;
      for (let k = 0; k < list.length; k++) {
        const i = list[k]; let s = 4, n = 0;
        for (let q = 0; q < 4; q++) { const j = nb[k * 4 + q]; if (j === -2) continue; n++; if (j >= 0) s += z[j]; }
        const t = n ? s / n : z[i], d = om * (t - z[i]);
        z[i] = Math.max(0, z[i] + d); ch = Math.max(ch, Math.abs(d));
      }
      if (ch < 0.02) break;
    }
    field[f] = z;
    const hz = host[f] >= 0 ? field[host[f]] : null, hR = hz ? regions[host[f]] : null, hk = spec.relief === "dent" ? -1 : 0.65;
    let zm = 0; for (const i of all) zm = Math.max(zm, z[i]);
    const rad = Math.sqrt(zm); // about the half width in px
    const at = new Map(list.map((i, k) => [i, k]));
    let bump = spec.surface && rad >= 2 ? surfaceBump(spec.surface, spec.whole?.rest.cells ?? C, w, h, spec.seed, lx, ly, unit) : null;
    if (bump && spec.whole) { // look the texture up where this cell was in the drawing
      const src = bump, at0 = spec.whole.rest.at; bump = new Float32Array(N);
      for (const i of C) { const [a, b] = at0(i % w, (i / w) | 0), x = Math.round(a), y = Math.round(b); if (x >= 0 && y >= 0 && x < w && y < h) bump[i] = src[y * w + x]; }
    }
    const PX = hid ? new Float32Array(N) : NX, PY = hid ? new Float32Array(N) : NY, PZ = hid ? new Float32Array(N) : NZ;
    for (const i of all) {
      const k = at.get(i)! * 4, g = (q: number) => { const j = nb[k + q]; return j === -2 ? z[i] : j === -1 ? 0 : z[j]; };
      const gx = (g(0) - g(1)) / 2, gy = (g(2) - g(3)) / 2;
      let nx = -gx / 2, ny = -gy / 2, nz = Math.sqrt(Math.max(0.05, z[i]));
      if (hz) {
        const x = i % w, y = (i / w) | 0, s = (a: number, b: number) => { const xx = x + a, yy = y + b; return xx < 0 || yy < 0 || xx >= w || yy >= h || !hR![yy * w + xx] ? 0 : hz[yy * w + xx]; };
        const rh = 2 * Math.sqrt(Math.max(0.6, hz[i])), ro = 2 * Math.sqrt(Math.max(0.6, z[i]));
        nx = -(s(1, 0) - s(-1, 0)) / 2 / rh - (hk * gx) / ro; ny = -(s(0, 1) - s(0, -1)) / 2 / rh - (hk * gy) / ro; nz = 1;
      }
      if (spec.relief === "flat") { nx = 0; ny = 0; nz = 1; }
      if (spec.relief === "membrane") { nx *= -0.6; ny *= -0.6; }
      const nl = Math.hypot(nx, ny, nz) || 1; PX[i] = nx / nl; PY[i] = ny / nl; PZ[i] = nz / nl;
    }
    if (spec.relief === "planes") planes[f] = facet(all, w, PX, PY, PZ, spec.seed, unit, lx, ly, spec.whole?.rest);
    if (hid) for (const i of C) { NX[i] = PX[i]; NY[i] = PY[i]; NZ[i] = PZ[i]; }
    later.push(() => { for (const i of C) {
      const k = at.get(i)! * 4; let nx = NX[i], ny = NY[i], nz = NZ[i];
      if (bodyN && spec.relief !== "slab" && BODY.has(spec.finish)) { const q = spec.finish === "metal" ? 0.35 : 0.75; const B = spec.whole?.rest.body?.(i % w, (i / w) | 0) ?? [bodyN[i * 3], bodyN[i * 3 + 1], bodyN[i * 3 + 2]]; nx += q * B[0]; ny += q * B[1]; nz += q * B[2]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; }
      const x = i % w, y = (i / w) | 0;
      // cast shadow: something nearer between here and the light
      let sh = 0;
      const reach = spec.finish === "skin" ? (rad > 8 ? 2 : 1) : rad > 9 ? 3 : rad > 5.5 ? 2 : 1;
      for (let t = 1; t <= reach && !sh; t++) {
        const m = Math.max(Math.abs(lx), Math.abs(ly)), qx = x + Math.round((lx / m) * t), qy = y + Math.round((ly / m) * t);
        for (const [cx, cy] of [[qx, qy], [x, y + Math.sign(ly) * t]] as const) {
          if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue;
          const j = cy * w + cx, o = form[j];
          if (o < 0 || o === f || flows(i, j) || v.noCast?.[j] || host[o] === f || host[f] === o || (host[f] >= 0 && host[f] === host[o])) continue;
          if ((front(o, f) && !(!layered(o, f) && Math.abs(forms[o].depth - spec.depth) < 0.5 && forms[o].depth !== spec.depth)) || (v.above !== false && ly < 0 && cy < y && cx === x && !front(f, o))) { sh = inlay.has(o * F + f) && t > 1 ? 0 : 1; if (sh) break; }
        }
      }
      if (spec.relief === "slab") {
        // a plate facing the viewer: lit edges toward the light, dark edges away from it
        let e = 0;
        for (let q = 0; q < 4; q++) if (nb[k + q] === -1) { const c = D4[q][0] * lx + D4[q][1] * ly; if (Math.abs(c) > 0.3) e += Math.sign(c); }
        const c = spec.finish === "metal" ? glare(x, y, w, h, lx, ly, spec.seed) : 0;
        steps[i] = clamp((e > 0 ? 1 : e < 0 ? -1 : c + (bump && bump[i] < -0.2 ? -1 : 0)) - (sh && (v.shadow ?? 1) > 0 ? 1 : 0), v.down[i], v.up[i]);
        continue;
      }
      const lam = nx * lx * LXY + ny * ly * LXY + nz * LZ;
      let d = lam + (bump ? bump[i] * (lam > 0.82 && !DRAWN.has(spec.surface!) ? 0.55 : 1) : 0);
      if (bodyN && spec.finish !== "glow") {
        d -= 0.16 * Math.max(0, (y - top) / Math.max(1, bot - top) - 0.35); // less light reaches the lower half
        if (spec.depth < 0) d -= 0.16 + 0.16 * Math.min(2, -spec.depth); // far limbs sink back
      }
      if (sh) d = Math.min(d, 0.76) - 0.4 * (v.shadow ?? 1);
      const tone = (q: number) => toStep(spec.finish, q, { nx, ny, nz, lx, ly, rad, z: z[i] / (zm || 1), sh: !!sh, bump: bump ? bump[i] : 0, tex: !!bump }, v.down[i], v.up[i]);
      steps[i] = tone(d);
      if (v.whole && spec.relief === "membrane") steps[i] = Math.min(0, steps[i]); // skin stretched thin has no shine: single bright cells would flash as a wing beats
      // a cell near the border of two tones keeps the one it has in the drawing: without this the
      // bands crawl from frame to frame although hardly anything moved
      const was = spec.whole?.rest.step?.(x, y);
      if (was !== undefined && was !== steps[i] && !(spec.relief === "membrane" && was > 0)) { const a = tone(d - STILL), b = tone(d + STILL); if (was >= Math.min(a, b) && was <= Math.max(a, b)) steps[i] = was; }
    } });
  }
  // inside a joint both surfaces turn into each other
  if (v.joins?.length) for (let pass = 0; pass < Math.round(5 * unit); pass++) {
    const X = NX.slice(), Y = NY.slice(), Z = NZ.slice();
    for (let i = 0; i < N; i++) {
      if (seamless[i] !== 1 || form[i] < 0) continue;
      const x = i % w, y = (i / w) | 0; let a = X[i], b = Y[i], c = Z[i];
      for (const [dx, dy] of D4) { const xx = x + dx, yy = y + dy, j = yy * w + xx; if (xx < 0 || yy < 0 || xx >= w || yy >= h || form[j] < 0 || (form[j] !== form[i] && !flows(i, j))) continue; a += X[j]; b += Y[j]; c += Z[j]; }
      const l = Math.hypot(a, b, c) || 1; NX[i] = a / l; NY[i] = b / l; NZ[i] = c / l;
    }
  }
  for (const go of later) go();
  for (let r = 0; r < 2; r++) mergeSmallBands(steps, form, w, h, r ? 2 : unit > 1.4 ? 5 : 3, (f) => forms[f].finish === "glow" || forms[f].finish === "gem" || forms[f].relief === "slab");
  return { steps, seamless, planes, body: bodyN, nearer: (a, b) => front(a, b), joined: (a, b) => host[a] === b || host[b] === a || (host[a] >= 0 && host[a] === host[b]) };
}

const BODY = new Set<Finish>(["matte", "skin", "wet", "metal"]);

/** Normals of the whole silhouette as one cushion. */
function wholeNormals(form: Int16Array, w: number, h: number): Float32Array {
  const N = w * h, z = new Float32Array(N), out = new Float32Array(N * 3);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h || form[y * w + x] < 0 ? 0 : z[y * w + x]);
  for (let it = 0; it < 240; it++) { let ch = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (form[i] < 0) continue; const d = 1.75 * ((4 + at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1)) / 4 - z[i]); z[i] = Math.max(0, z[i] + d); ch = Math.max(ch, Math.abs(d)); } if (ch < 0.05) break; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (form[i] < 0) continue; const nx = -(at(x + 1, y) - at(x - 1, y)) / 4, ny = -(at(x, y + 1) - at(x, y - 1)) / 4, nz = Math.sqrt(Math.max(0.05, z[i])), l = Math.hypot(nx, ny, nz); out[i * 3] = nx / l; out[i * 3 + 1] = ny / l; out[i * 3 + 2] = nz / l; }
  return out;
}

/** Cut a form into flat planes with straight edges: rock, armor, carapace, horn. */
function facet(C: number[], w: number, NX: Float32Array, NY: Float32Array, NZ: Float32Array, seed: number, u: number, lx: number, ly: number, given?: WholeForm["rest"]): Planes {
  const rest = given?.planes ? given : undefined, S = C; // the planes are cut once, in the drawing, and turn with the part
  const R = rng(seed * 7 + 3), n = Math.max(1, Math.round(S.length / (24 * u * u))), own = new Map<number, number>(), pts: number[] = rest ? [...rest.planes!.pts] : [];
  if (!rest) for (let k = 0; k < n; k++) { let best = S[0], bd = -1; for (let t = 0; t < 24; t++) { const i = S[Math.floor(R() * S.length)]; let d = 1e9; for (const p of pts) d = Math.min(d, Math.hypot((p % w) - (i % w), ((p / w) | 0) - ((i / w) | 0))); if (d > bd) { bd = d; best = i; } } pts.push(best); }
  if (rest) for (const i of C) { const [x, y] = rest.at(i % w, (i / w) | 0); let b = 0, bd = 1e9; pts.forEach((p, k) => { const d = Math.hypot((p % w) - x, ((p / w) | 0) - y); if (d < bd) { bd = d; b = k; } }); own.set(i, b); }
  // where a plane is now: the middle of its cells
  const forward = (q: number): [number, number] => { let X = 0, Y = 0, n = 0; for (const [i, k] of own) if (k === q) { X += i % w; Y += (i / w) | 0; n++; } return [X / (n || 1), Y / (n || 1)]; };
  const nr = pts.map((p, q) => {
    if (rest) { const [x, y, z] = rest.planes!.nr[q], a = (rest.angle(...forward(q)) * Math.PI) / 180; return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z]; }
    const x = NX[p] * 1.25 + (R() - 0.5) * 0.5, y = NY[p] * 1.25 + (R() - 0.5) * 0.5, z = NZ[p], l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; });
  if (!rest) for (const i of C) { const x = i % w, y = (i / w) | 0; let b = 0, bd = 1e9; pts.forEach((p, k) => { const d = Math.hypot((p % w) - x, ((p / w) | 0) - y);  if (d < bd) { bd = d; b = k; } }); own.set(i, b); }
  const lam = nr.map(([x, y, z]) => (x * lx + y * ly) * LXY + z * LZ);
  for (const i of C) {
    // mostly the plane, a little of the round form underneath, so a big rock still turns
    const b = own.get(i)!, m = 0.7; let x = nr[b][0] * m + NX[i] * (1 - m), y = nr[b][1] * m + NY[i] * (1 - m), z = nr[b][2] * m + NZ[i] * (1 - m);
    // a ridge: the last pixel before a plane that turns away catches the light
    const q = own.get(i + (Math.abs(lx) >= Math.abs(ly) ? -Math.sign(lx) : -Math.sign(ly) * w)), q2 = own.get(i - Math.sign(ly) * w);
    if ([q, q2].some((k) => k !== undefined && k !== b && lam[k] < lam[b] - 0.12)) { x += lx * 0.3; y += ly * 0.3; }
    const l = Math.hypot(x, y, z) || 1; NX[i] = x / l; NY[i] = y / l; NZ[i] = z / l;
  }
  return { pts, nr };
}

const clamp = (s: number, down: number, up: number) => Math.max(-down, Math.min(up, s));

/** Two parallel diagonal streaks on polished plates. */
function glare(x: number, y: number, w: number, h: number, lx: number, ly: number, seed: number): number {
  const t = (((x * (ly || 1) - y * (lx || 1)) * 0.9 + (seed % 7)) % 11 + 11) % 11;
  return t < 2.2 ? 1 : t > 3.4 && t < 4.3 ? 1 : 0;
}

interface Pt { nx: number; ny: number; nz: number; lx: number; ly: number; rad: number; z: number; sh: boolean; bump: number; tex: boolean }

function toStep(fin: Finish, d: number, p: Pt, down: number, up: number): number {
  const matte = (hi0: number, base: number, mid: number, deep: number) => {
    const hi = p.rad < 2.6 && !p.sh ? hi0 - 0.07 : hi0; // a thin part has few pixels to turn: let one side catch the light
    if (p.rad >= 5 && up >= 2 && down >= 3) {
      // a big form on a long ramp: every step gets its band, so it turns gradually
      const s = d > 0.975 && !p.tex ? 2 : d > hi0 - 0.05 ? 1 : d > base + 0.12 ? 0 : d > mid + 0.1 ? -1 : d > deep + 0.05 ? -2 : -3;
      return Math.max(-down, s);
    }
    if (d > hi) return up >= 2 && d > hi + (1 - hi) * 0.72 && p.rad >= 3.5 && !p.tex ? 2 : Math.min(1, up);
    if (d > base) return 0;
    if (down <= 1) return -Math.min(1, down);
    if (down === 2) return d > (mid + deep) / 2 ? -1 : -2;
    return d > mid ? -1 : d > deep ? -2 : -3;
  };
  switch (fin) {
    case "flat": return 0;
    case "skin": return Math.max(-2, matte(0.94, 0.4, 0.02, -0.4));
    case "metal": {
      // polished: a hard highlight, a dark band beside the light one, light bouncing off the ground
      if (p.rad < 1.8) return clamp(d > 0.8 ? 1 : d > 0.42 ? 0 : d > 0.05 ? -1 : -2, down, up); // a rim or wire: no room for reflections
      const s = d > 0.965 ? 2 : d > 0.86 ? 1 : d > 0.55 ? 0 : d > 0.26 ? -1 : d > -0.12 ? -2 : p.rad >= 2.5 ? -1 : -2;
      return clamp(s, down, up);
    }
    case "wet": {
      const hl = p.nx * p.lx * 0.45 + p.ny * p.ly * 0.45 + p.nz * 0.89; // toward the viewer more than the light
      if (!p.sh && p.rad >= 2 && hl > (p.rad > 5 ? 0.985 : 0.96)) return up;
      const s = matte(0.92, 0.45, 0.1, -0.2);
      return d < -0.2 && p.rad >= 3 ? clamp(s + 1, down, up) : s;
    }
    case "glass": {
      // a clear ball: dark rim, lighter heart where the light leaves it, a window highlight
      const hl = p.nx * p.lx * 0.55 + p.ny * p.ly * 0.55 + p.nz * 0.83;
      if (hl > 0.965 && p.rad >= 2) return up;
      const side = p.nx * p.lx + p.ny * p.ly;
      if (p.nz < 0.42) return clamp(side > 0.3 ? 0 : -2, down, up);
      if (side < -0.38) return clamp(p.nz < 0.72 ? 1 : 0, down, up);
      return clamp(side > 0.25 ? -1 : p.nz > 0.9 ? -1 : -1 + (side < -0.15 ? 1 : 0), down, up);
    }
    case "gem": {
      // a cut stone: a table in the middle, eight flat side facets, a glint where table meets edge
      const c0 = p.nx * p.lx + p.ny * p.ly;
      if (p.rad >= 2.5) {
        if (p.z > 0.66) return clamp(c0 > 0.02 ? 1 : 0, down, up);
        if (p.z > 0.52 && c0 > 0.25) return up;
      }
      const a = Math.round(Math.atan2(p.ny, p.nx) / (Math.PI / 4)), c = Math.cos(a * Math.PI / 4) * p.lx + Math.sin(a * Math.PI / 4) * p.ly, alt = a & 1;
      if (Math.hypot(p.nx, p.ny) < 0.15) return 0;
      return clamp(c > 0.8 ? 1 : c > 0.3 ? (alt ? 1 : 0) : c > -0.3 ? (alt ? -2 : -1) : c > -0.8 ? (alt ? -2 : -3) : -1, down, up);
    }
    case "glow": { const q = p.rad < 1.6 ? 0.5 : p.z; return clamp((q > 0.92 ? 2 : q > 0.64 ? 1 : q > 0.25 ? 0 : -1) + (p.bump < -0.2 ? -1 : 0), down, up); }
    case "matte": {
      const s = matte(p.tex ? 0.95 : 0.92, 0.45, 0.1, -0.2);
      // light coming back from the ground lifts the very edge of a big form's shadow side
      if (down >= 3 && p.rad >= 6 && s <= -2 && p.nz < 0.3 && p.ny > 0.35 && !p.sh) return s + 1;
      return s;
    }
    default: return matte(p.tex ? 0.95 : 0.92, 0.45, 0.1, -0.2);
  }
}

/** Light offsets that draw a surface. Positive = turned to the light. */
function surfaceBump(kind: Surface, C: number[], w: number, h: number, seed: number, lx: number, ly: number, u: number): Float32Array { // u = unit size: 1 at 32 px, 1.8 at 64
  const b = new Float32Array(w * h), R = rng(seed);
  let mx = 0, my = 0;
  for (const i of C) { mx += i % w; my += (i / w) | 0; }
  mx /= C.length; my /= C.length;
  let xx = 0, yy = 0, xy = 0;
  for (const i of C) { const x = (i % w) - mx, y = ((i / w) | 0) - my; xx += x * x; yy += y * y; xy += x * y; }
  // main axis: the long direction of the form; a compact form uses the vertical
  const th = 0.5 * Math.atan2(2 * xy, xx - yy), mean = (xx + yy) / 2, dif = Math.hypot((xx - yy) / 2, xy), long = (mean + dif) / Math.max(1, mean - dif) > 2.6;
  let ax = long ? Math.cos(th) : 0, ay = long ? Math.sin(th) : 1; if (ay < 0) { ax = -ax; ay = -ay; }
  const pos = (i: number): [number, number] => { const x = (i % w) - mx, y = ((i / w) | 0) - my; return [x * ay - y * ax, x * ax + y * ay]; }; // across, along
  const side = lx * ay - ly * ax >= 0 ? 1 : -1; // which way across the form the light is
  const sites = (n: number): [number, number][] => { // evenly spread cells of the form
    const pts: [number, number][] = [];
    for (let k = 0; k < n; k++) { let best = C[0], bd = -1; for (let t = 0; t < 16; t++) { const i = C[Math.floor(R() * C.length)]; let d = 1e9; for (const [a, c] of pts) d = Math.min(d, Math.hypot(a - (i % w), c - ((i / w) | 0))); if (d > bd) { bd = d; best = i; } } pts.push([best % w, (best / w) | 0]); }
    return pts;
  };
  switch (kind) {
    case "folds": {
      let lo = 1e9, hi = -1e9, ul = 1e9, uh = -1e9;
      for (const i of C) { const [u, v] = pos(i); lo = Math.min(lo, v); hi = Math.max(hi, v); ul = Math.min(ul, u); uh = Math.max(uh, u); }
      const n = Math.max(1, Math.round((uh - ul) / (4.5 * u))), len = hi - lo || 1;
      for (let k = 0; k < n; k++) {
        const u0 = ((k + 0.5) / n - 0.5) * 0.7 + (R() - 0.5) * 0.08, start = 0.12 + R() * 0.45;
        for (const i of C) {
          const [u, v] = pos(i), t = (v - lo) / len; if (t < start) continue;
          const c = (ul + uh) / 2 + u0 * (uh - ul) * (0.55 + 0.75 * t), d = (u - c) * side, wd = 0.55 + 0.9 * (t - start);
          if (Math.abs(d) < wd) b[i] -= 0.42; else if (d < 0 && d > -wd - 1.1) b[i] += 0.12;
        }
      }
      break;
    }
    case "fur": case "feathers": {
      const P = Math.round((kind === "fur" ? 4 : 5) * u), wd = Math.round((kind === "fur" ? 3 : 4) * u);
      for (const i of C) {
        const [u, v] = pos(i), r0 = Math.floor(v / P);
        const col = u + ((r0 & 1) * wd) / 2 + (hash2(r0, 0, seed) - 0.5) * 1.5, c = Math.floor(col / wd), fr = Math.abs((((col % wd) + wd) % wd) / wd - 0.5) * 2;
        const tip = P - 1 - fr * (P - 2), q = ((v % P) + P) % P; // a lock hangs lowest in its middle
        if (hash2(c, r0, seed) < 0.22) continue;
        if (Math.abs(q - tip) < 0.6) b[i] = -0.44; else if (q < tip && q > tip - 1.7) b[i] = 0.08;
      }
      break;
    }
    case "scales": {
      for (const i of C) {
        const x = i % w, y = (i / w) | 0, sh = Math.round(3 * u), sw = 2 * Math.round(2 * u), r0 = Math.floor(y / sh), q = y - r0 * sh, c = (((x + (r0 & 1) * (sw / 2)) % sw) + sw) % sw;
        const half = sw / 2, e = Math.min(c, sw - c), rim = sh - 1 - Math.round(((half - e) / half) ** 2 * (sh - 1)); // the lower rim is a U
        const id = Math.floor((x + (r0 & 1) * half) / sw);
        if (sh > 3) { if (hash2(id, r0, seed) < 0.5) b[i] = q === rim ? -0.32 : q === rim - 1 && e >= half - 1 ? 0.14 : 0; }
        else b[i] = q === 2 ? (e === 0 ? 0 : -0.3) : e === 0 ? -0.3 : q === 0 && e === half ? 0.12 : 0;
      }
      break;
    }
    case "stone": case "leaves": {
      const leaf = kind === "leaves", pts = sites(Math.max(2, Math.round(C.length / ((leaf ? 20 : 26) * u * u)))), tone = pts.map(() => (R() - 0.5) * 0.44);
      for (const i of C) {
        const x = i % w, y = (i / w) | 0; let a = -1, d1 = 1e9, d2 = 1e9, bb = -1;
        pts.forEach(([px, py], k) => { const d = Math.hypot(px - x, py - y); if (d < d1) { d2 = d1; bb = a; d1 = d; a = k; } else if (d < d2) { d2 = d; bb = k; } });
        const nx = (x - pts[a][0]) / (3.4 * u), ny = (y - pts[a][1]) / (3.4 * u), c = nx * lx + ny * ly;
        if (leaf) b[i] = 0.3 * Math.max(-1.2, Math.min(1, c)) - (d2 - d1 < 0.7 && c < 0 ? 0.15 : 0);
        else b[i] = tone[a] + (d2 - d1 < 1.1 && hash2(Math.min(a, bb), Math.max(a, bb), seed) < 0.75 ? (c < 0 ? -0.55 : 0.14) : 0);
      }
      break;
    }
    case "bricks": {
      // courses follow the form's long axis, so a round tower or arm keeps its volume
      const bh = Math.round(4 * u), bw = Math.round(6 * u);
      for (const i of C) {
        const [p, q] = pos(i), r0 = Math.floor(q / bh), y = Math.floor(q - r0 * bh), xx = p + ((r0 & 1) * bw) / 2, c = Math.floor(xx / bw), x = Math.floor(xx - c * bw);
        b[i] = y === bh - 1 || x === bw - 1 ? -0.42 : y === 0 || x === 0 ? 0.13 : (hash2(c, r0, seed) - 0.6) * 0.2;
      }
      break;
    }
    case "wood": {
      for (const i of C) {
        const [u, v] = pos(i), g = Math.floor(u / 1.0 + 0.5 + 0.6 * Math.sin(v / 5 + seed % 6));
        if (((g % (u > 1.4 ? 4 : 3)) + 4 * 3) % (u > 1.4 ? 4 : 3) === 0 && hash2(g, Math.floor((v + hash2(g, 1, seed) * 7) / 7), seed) < 0.72) b[i] = -0.34;
      }
      break;
    }
    case "cracks": {
      const own = new Set(C), n = Math.max(1, Math.round(C.length / (58 * u)));
      for (const [sx, sy] of sites(n)) {
        let x = sx, y = sy, a = R() * Math.PI * 2;
        for (let k = 0, L = (5 + R() * 5) * u; k < L; k++) {
          const i = y * w + x; if (!own.has(i)) break;
          b[i] = -0.7; const j = (y - Math.sign(ly)) * w + x - Math.sign(lx); if (own.has(j) && b[j] === 0) b[j] = 0.16;
          a += (R() - 0.5) * 1.5; x += Math.round(Math.cos(a)); y += Math.round(Math.sin(a));
        }
      }
      break;
    }
    case "rough": {
      const own = new Set(C);
      sites(Math.max(2, Math.round(C.length / (16 * u)))).forEach(([x, y], k) => { const s = k % 3 ? -0.36 : 0.22; for (const [dx, dy] of [[0, 0], [1, 0], [k & 1, 1]]) { const i = (y + dy) * w + x + dx; if (x + dx < w && own.has(i)) b[i] = s; } });
    }
  }
  return b;
}

/** Connected regions of one offset inside one part smaller than `min` take the most common
 *  neighboring offset of the same part. */
export function mergeSmallBands(off: Int8Array, part: Int16Array, W: number, H: number, min: number, skip?: (part: number) => boolean) {
  const N = W * H, comp = new Int32Array(N).fill(-1);
  const stack: number[] = [];
  let c = 0;
  for (let s = 0; s < N; s++) {
    if (part[s] < 0 || comp[s] >= 0) continue;
    const cells: number[] = [];
    stack.push(s); comp[s] = c;
    while (stack.length) {
      const i = stack.pop()!; cells.push(i);
      const x = i % W, y = (i / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const qx = x + dx, qy = y + dy;
        if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
        const q = qy * W + qx;
        if (comp[q] < 0 && part[q] === part[s] && off[q] === off[s]) { comp[q] = c; stack.push(q); }
      }
    }
    if (cells.length < min && !skip?.(part[s])) {
      const cnt = new Map<number, number>();
      for (const i of cells) {
        const x = i % W, y = (i / W) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const qx = x + dx, qy = y + dy;
          if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
          const q = qy * W + qx;
          if (part[q] === part[s] && off[q] !== off[s]) cnt.set(off[q], (cnt.get(off[q]) ?? 0) + 1);
        }
      }
      let best = off[s], bc = 0;
      for (const [v, k] of cnt) if (k > bc) { bc = k; best = v; }
      for (const i of cells) off[i] = best;
    }
    c++;
  }
}
