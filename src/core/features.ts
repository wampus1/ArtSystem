// Features: the small, decisive parts of a picture (eyes, noses, beaks, mouths, brows, claws,
// sparkles, flowers, rivets) as pixel decisions, not rasterized geometry.
//
// Below ~8 px a shape is a handful of pixel choices. A pixel artist makes each of them on purpose
// from a small vocabulary (a 2x2 bead eye with one glint toward the light, a pupil that touches
// the lid, a beak lit on one side), and that vocabulary is what this module encodes. A feature is
// generated as a grid of ROLES, never colors; the renderer resolves roles against the palette and
// against the pixels already under the feature (relative roles), so features follow recolors,
// lighting and the creature's own skin.
//
// Roles:
//   o outline        p pupil (default: outline)        g glint (default: palette "shine"/lightest)
//   q dim glint (between pupil and glint: a nose shine, a second catchlight)
//   i iris  j iris -1 (lid shadow)  k iris +1          w sclera / tooth (default: lightest)
//   b feature color  c color -1  d color +1             y flower center (default: glint)
//   s pixel under -1 (lid, socket)   h pixel under +1  m pixel under mixed toward the color (blush)
//   . nothing

import { ellipseMask } from "./raster.js";
import { ArtError } from "./errors.js";

export const FEATURE_STYLES = {
  eye: ["bead", "round", "slit", "sclera", "closed", "sleepy", "angry"],
  nose: ["pad", "nostrils", "button"],
  beak: ["hooked", "cone", "flat"],
  mouth: ["line", "smile", "frown", "open", "fang", "cat"],
  brow: ["flat", "angry", "sad"],
  cheek: ["blush"],
  claws: ["short", "long"],
  sparkle: ["plus", "star"],
  flower: ["simple"],
  rivet: ["round"],
} as const;
export type FeatureKind = keyof typeof FEATURE_STYLES;
export const FEATURE_KINDS = Object.keys(FEATURE_STYLES) as FeatureKind[];

export const LOOKS: Record<string, [number, number]> = {
  center: [0, 0], left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1],
  up_left: [-1, -1], up_right: [1, -1], down_left: [-1, 1], down_right: [1, 1],
};

export interface FeatureOpts {
  kind: FeatureKind;
  style: string;
  size: number;
  /** where the pupil looks */
  look: [number, number];
  /** which way the head faces: side features (beaks, noses) point this way */
  facing: "left" | "right" | "front";
  /** direction the light comes FROM (unit-ish vector, y down) */
  light: [number, number];
  /** the far eye of a pair in a three-quarter view: one pixel narrower */
  far: boolean;
  /** the side toward the nose (angry eyes and brows slope down toward it) */
  inner: "left" | "right";
}

type G = string[][];
const blank = (w: number, h: number): G => Array.from({ length: h }, () => new Array(w).fill("."));
const out = (g: G): string[] => g.map((r) => r.join(""));
const inside = (g: G, x: number, y: number) => y >= 0 && y < g.length && x >= 0 && x < g[0].length;
const set = (g: G, x: number, y: number, r: string) => { if (inside(g, x, y)) g[y][x] = r; };
const mirrorX = (g: G): G => g.map((r) => [...r].reverse());

function ellipseGrid(w: number, h: number, role: string): G {
  const m = ellipseMask(w, h), g = blank(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) g[y][x] = role;
  return g;
}
/** Pixels of the shape with a 4-neighbor outside it. */
function ring(g: G): [number, number][] {
  const r: [number, number][] = [];
  for (let y = 0; y < g.length; y++) for (let x = 0; x < g[0].length; x++) {
    if (g[y][x] === ".") continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !inside(g, x + dx, y + dy) || g[y + dy][x + dx] === ".")) r.push([x, y]);
  }
  return r;
}
/** The filled pixel nearest to (fx, fy) (fractions of the box), optionally limited to some roles. */
function nearest(g: G, fx: number, fy: number, roles?: string): [number, number] | null {
  const w = g[0].length, h = g.length, tx = fx * (w - 1), ty = fy * (h - 1);
  let best: [number, number] | null = null, bd = Infinity;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = g[y][x];
    if (v === "." || (roles && !roles.includes(v))) continue;
    const d = (x - tx) ** 2 + (y - ty) ** 2;
    if (d < bd - 1e-9) { bd = d; best = [x, y]; }
  }
  return best;
}
const side = (light: [number, number]) => (light[0] > 0.05 ? 1 : -1); // -1: light from the left

// ------------------------------------------------------------------------------------------ eyes

function eye(o: FeatureOpts): G {
  const N = o.size, L = side(o.light);
  const w = Math.max(1, N - (o.far ? 1 : 0));
  const lx = L < 0 ? 0 : 1, top = o.light[1] <= 0.05; // glint corner
  switch (o.style) {
    case "bead": {
      const h = N >= 4 ? N + 1 : N; // a bead reads better slightly tall
      const g = w <= 2 || h <= 2 ? (() => { const b = blank(w, h); for (const r of b) r.fill("p"); return b; })() : ellipseGrid(w, h, "p");
      if (w * h >= 4) {
        const p = nearest(g, lx === 0 ? 0.2 : 0.8, top ? 0.2 : 0.8)!;
        set(g, p[0], p[1], "g");
        if (N >= 6) { set(g, p[0] + (lx === 0 ? 1 : -1), p[1], "g"); set(g, p[0], p[1] + (top ? 1 : -1), "g"); }
        if (N >= 5) { const q = nearest(g, lx === 0 ? 0.75 : 0.25, top ? 0.85 : 0.15, "p"); if (q) set(g, q[0], q[1], "q"); }
      }
      return g;
    }
    case "closed": {
      const h = Math.max(2, Math.round(N / 2));
      const g = blank(w, h), m = ellipseMask(w, 2 * h);
      for (let x = 0; x < w; x++) { let yb = -1; for (let y = h; y < 2 * h; y++) if (m[y * w + x]) yb = y - h; if (yb >= 0) set(g, x, yb, "o"); }
      // make the arc 8-connected without doubles: keep the lowest pixel per column, fill gaps up
      for (let x = 1; x < w; x++) {
        const a = g.findIndex((r) => r[x - 1] === "o"), b = g.findIndex((r) => r[x] === "o");
        if (a >= 0 && b >= 0 && Math.abs(a - b) > 1) for (let y = Math.min(a, b) + 1; y < Math.max(a, b); y++) set(g, a < b ? x - 1 : x, y, "o");
      }
      return g;
    }
    case "slit": case "round": case "sleepy": case "angry": case "sclera": {
      if (N <= 3) return eye({ ...o, style: "bead" });
      const scl = o.style === "sclera";
      const h = scl && N >= 4 ? N + 1 : N;
      const g = ellipseGrid(w, h, scl ? "w" : "i");
      const outlined = scl ? N >= 4 : N >= 6;
      if (outlined) for (const [x, y] of ring(g)) g[y][x] = "o";
      // interior box
      let ix0 = w, iy0 = h, ix1 = -1, iy1 = -1;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (g[y][x] === (scl ? "w" : "i")) { ix0 = Math.min(ix0, x); ix1 = Math.max(ix1, x); iy0 = Math.min(iy0, y); iy1 = Math.max(iy1, y); }
      const iw = ix1 - ix0 + 1, ih = iy1 - iy0 + 1;
      if (scl) {
        // an iris disc resting on the lower lid, as wide as the eye allows, shifted toward the look
        const is = iw <= 3 ? iw : Math.max(2, Math.round(iw * 0.75));
        const ish = Math.min(ih, is + (is >= 3 ? 1 : 0));
        const ox = ix0 + Math.round((iw - is) / 2 + o.look[0] * Math.ceil((iw - is) / 2));
        const oy = iy1 - ish + 1 + Math.min(0, o.look[1]);
        const disc = is >= 3 ? ellipseGrid(is, ish, "i") : (() => { const d = blank(is, ish); for (const r of d) r.fill("i"); return d; })();
        const cells: [number, number][] = [];
        for (let y = 0; y < ish; y++) for (let x = 0; x < is; x++) if (disc[y][x] !== "." && inside(g, ox + x, oy + y) && g[oy + y][ox + x] === "w") { g[oy + y][ox + x] = "i"; cells.push([ox + x, oy + y]); }
        // pupil: the middle of the iris (a 1 px iris is all pupil)
        // same parity as the iris, so a centered pupil is really centered
        const par = (n: number) => { let v = Math.round(n * 0.55); while (v > 0 && v % 2 !== n % 2) v--; return v || (n >= 4 ? 2 : 1); };
        const ps = par(is), pph = Math.max(1, Math.min(ish, par(ish)));
        const px = ox + Math.floor((is - ps) / 2), py = oy + Math.ceil((ish - pph) / 2);
        for (let y = 0; y < pph; y++) for (let x = 0; x < ps; x++) if (inside(g, px + x, py + y) && g[py + y][px + x] === "i") g[py + y][px + x] = "p";
        // glint: the pupil's corner toward the light when the pupil is big enough to keep its dark,
        // else the iris pixel beside the pupil on the light side
        const big = ps * pph >= 4;
        const gx = big ? px + (lx === 0 ? 0 : ps - 1) : px + (lx === 0 ? -1 : ps), gy = big ? py + (top ? 0 : pph - 1) : py + (top ? -1 : pph);
        if (inside(g, gx, gy) && "ip".includes(g[gy][gx])) g[gy][gx] = "g";
        else {
          // the iris pixel nearest that spot, preferring the light side
          const cand = cells.filter(([x, y]) => g[y][x] === "i").sort((a, b) => ((a[0] - gx) ** 2 + (a[1] - gy) ** 2 + 0.1 * (lx === 0 ? a[0] : -a[0])) - ((b[0] - gx) ** 2 + (b[1] - gy) ** 2 + 0.1 * (lx === 0 ? b[0] : -b[0])));
          if (cand.length && cells.length >= 4) g[cand[0][1]][cand[0][0]] = "g";
        }
        return g;
      }
      if (ih >= 4) for (let x = ix0; x <= ix1; x++) if (g[iy0][x] === "i") g[iy0][x] = "j"; // lid shadow
      const room = (n: number) => Math.max(0, Math.floor(n));
      if (o.style === "slit") {
        // the slit never touches the ring: it would cut the iris in two
        const sw = iw >= 7 ? 2 : 1, sh = Math.max(1, ih - (outlined || ih >= 5 ? 2 : 0));
        const sx = ix0 + Math.floor((iw - sw) / 2) + o.look[0] * Math.min(1, room((iw - sw) / 2 - 1));
        const sy = iy0 + Math.floor((ih - sh) / 2);
        for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) set(g, sx + x, sy + y, "p");
        const gp = nearest(g, lx === 0 ? 0.25 : 0.75, top ? 0.25 : 0.75, "ij");
        if (gp) set(g, gp[0], gp[1], "g");
      } else {
        // a looking pupil keeps one iris pixel between itself and the ring, or the two merge into
        // one dark shape (a "C"); it gets smaller rather than touch
        let ps = Math.max(1, Math.round(Math.min(iw, ih) * 0.5));
        // positions with an iris margin: [1, iw-ps-1] inside a ring; a look needs two of them
        while (outlined && ps > 1 && (iw - ps - 1 < 1 || (o.look[0] && iw - ps - 1 < 2 && ps > 2))) ps--;
        const want = Math.floor((iw - ps) / 2) + o.look[0] * Math.min(Math.ceil((iw - ps) / 2), 1 + (iw >= 8 ? 1 : 0));
        const lo = outlined ? 1 : 0, hi = outlined ? Math.max(1, iw - ps - 1) : iw - ps;
        const px = ix0 + Math.max(lo, Math.min(hi, want));
        const py = iy0 + Math.floor((ih - ps) / 2) + o.look[1] * Math.min(Math.ceil((ih - ps) / 2), 1);
        const disc = ps <= 2 ? null : ellipseGrid(ps, ps, "p");
        for (let y = 0; y < ps; y++) for (let x = 0; x < ps; x++) if ((!disc || disc[y][x] === "p") && inside(g, px + x, py + y) && "ij".includes(g[py + y][px + x])) g[py + y][px + x] = "p";
        // glint: the pupil's corner toward the light; a 1 px pupil keeps its dark and the glint sits beside it
        if (ps >= 2) {
          const cx = px + (lx === 0 ? 0 : ps - 1), cy = py + (top ? 0 : ps - 1);
          const gp = disc ? nearest(disc, lx === 0 ? 0.15 : 0.85, top ? 0.15 : 0.85) : [cx - px, cy - py] as [number, number];
          if (gp) {
            set(g, px + gp[0], py + gp[1], "g");
            if (ps >= 5) set(g, px + gp[0] + (lx === 0 ? 1 : -1), py + gp[1], "g");
          }
        } else set(g, px + (lx === 0 ? -1 : 1), py + (top ? -1 : 1), g[py + (top ? -1 : 1)]?.[px + (lx === 0 ? -1 : 1)] === "o" ? "o" : "g");
      }
      if (o.style === "sleepy") {
        // upper lid down to just above the middle: skin (a step darker), then the lid line
        const cut = iy0 + Math.floor(ih * 0.45);
        for (let y = iy0; y <= cut; y++) for (let x = 0; x < w; x++) if ("ijpg".includes(g[y][x])) g[y][x] = y === cut ? "o" : "s";
      }
      if (o.style === "angry") {
        // a lid line from the outer top down to the inner middle; above it the eye is skin
        const inR = o.inner === "right";
        for (let x = 0; x < w; x++) {
          const t = w > 1 ? (inR ? x : w - 1 - x) / (w - 1) : 1;
          const yl = Math.round(t * Math.floor(h * 0.5));
          for (let y = 0; y < yl; y++) if (g[y][x] !== ".") g[y][x] = ".";
          if (g[yl]?.[x] && g[yl][x] !== ".") g[yl][x] = "o";
        }
      }
      return g;
    }
  }
  throw new ArtError(`unknown eye style "${o.style}"`);
}

// ------------------------------------------------------------------------------------- noses etc

function nose(o: FeatureOpts): G {
  const N = Math.max(1, o.size), L = side(o.light);
  if (o.style === "nostrils") {
    if (o.facing !== "front" || N < 3) return [["o"]];
    const g = blank(N, 1); g[0][0] = "o"; g[0][N - 1] = "o"; return g;
  }
  if (o.style === "button") {
    const g = N <= 2 ? (() => { const b = blank(N, N); for (const r of b) r.fill("o"); return b; })() : ellipseGrid(N, Math.max(2, N - 1), "o");
    if (N >= 3) { const p = nearest(g, L < 0 ? 0.25 : 0.75, 0.1)!; set(g, p[0], p[1], "q"); }
    return g;
  }
  // pad: an inverted triangle, widest on top, a dim shine on the lit upper corner
  const rows: number[] = [];
  for (let wy = N; wy >= 1; wy -= 2) rows.push(wy);
  if (N >= 2 && rows[rows.length - 1] === 1 && N % 2 === 0) rows[rows.length - 1] = 2;
  const g = blank(N, rows.length);
  rows.forEach((wy, y) => { const x0 = Math.floor((N - wy) / 2); for (let x = x0; x < x0 + wy; x++) g[y][x] = "o"; });
  if (N >= 3) set(g, L < 0 ? (N >= 4 ? 1 : 0) : N - (N >= 4 ? 2 : 1), 0, "q");
  return g;
}

function beak(o: FeatureOpts): G {
  const N = Math.max(2, o.size), L = side(o.light);
  if (o.facing === "front") {
    if (o.style === "flat") {
      const w = N + 1, h = Math.max(2, Math.ceil(N / 2));
      const g = blank(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if ((y === 0 || y === h - 1) && (x === 0 || x === w - 1) && w >= 4) continue; // rounded corners
        g[y][x] = y === 0 ? "d" : y === h - 1 ? "c" : "b";
      }
      return g;
    }
    // hooked / cone seen from the front: a symmetric wedge pointing down, lit on one side
    const h = o.style === "hooked" ? N : Math.max(2, N - 1);
    const g = blank(N, h);
    const minW = N % 2 ? 1 : 2;
    for (let y = 0; y < h; y++) {
      // the nearest width with the base's parity, so every row is centered exactly
      const raw = N * (1 - (y / h) ** 1.5); // full at the base, tapering faster toward the tip
      let wy = Math.round((raw - (N % 2)) / 2) * 2 + (N % 2);
      wy = Math.max(minW, Math.min(N, wy));
      const x0 = (N - wy) / 2;
      const last = y === h - 1;
      for (let x = x0; x < x0 + wy; x++) {
        const rel = wy === 1 ? 0.5 : (x - x0) / (wy - 1); // 0 left .. 1 right
        const lit = L < 0 ? rel < 0.5 : rel > 0.5;
        g[y][x] = wy === 1 ? "c" : y === 0 ? (lit ? "d" : "b") : lit ? "b" : "c";
      }
      // the hook: a dark tip, on the shadow side when the tip is two wide
      if (last && o.style === "hooked" && N >= 4) { if (wy === 1) g[y][x0] = "o"; else g[y][L < 0 ? x0 + 1 : x0] = "o"; }
    }
    return g;
  }
  // side view, built facing right and mirrored for left
  let g: G;
  if (o.style === "flat") {
    const w = Math.round(N * 1.6), h = Math.max(2, Math.ceil(N / 2) + 1);
    g = blank(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (x === w - 1 && (y === 0 || y === h - 1) && h >= 3) continue;
      g[y][x] = y === 0 ? "d" : y === h - 1 ? "c" : y === h - 2 && h >= 3 && x < w - 2 && x > 0 ? "o" : "b";
    }
    if (N >= 4) set(g, Math.round(w * 0.3), 0, "o");
  } else {
    // a wedge: the tip at the right on the tip row; the upper edge slants down to it, the lower
    // mandible is shorter and darker; from 5 px a mouth line splits them; a hook curls the tip down
    const hooked = o.style === "hooked" && N >= 4;
    const w = N + 1, h = N <= 4 ? 2 : Math.round(N * 0.5);
    g = blank(w, h);
    const tip = h <= 2 ? 0 : Math.floor((h - 1) / 2);
    const above = Math.max(1, tip), below = Math.max(1, h - 1 - tip);
    const kUp = Math.max(1, Math.round((w - 1) * 0.45 / above)), kDn = Math.max(1, Math.round((w - 1) * 0.6 / below));
    for (let y = 0; y < h; y++) {
      const d = y - tip;
      const reach = Math.max(1, d < 0 ? w - 1 + d * kUp : d === 0 ? w - 1 : w - 1 - d * kDn - (hooked ? 1 : 0));
      for (let x = 0; x <= reach; x++) g[y][x] = d < 0 ? (y === 0 ? "d" : "b") : d === 0 ? (N >= 5 && x < reach - 1 && x > 0 ? "o" : y === 0 ? "d" : "b") : "c";
    }
    if (hooked && h > tip + 1) set(g, w - 1, tip + 1, "c");
  }
  return o.facing === "left" ? mirrorX(g) : g;
}

function mouth(o: FeatureOpts): G {
  const N = Math.max(1, o.size);
  switch (o.style) {
    case "line": { const g = blank(N, 1); g[0].fill("o"); return g; }
    case "smile": case "frown": case "fang": {
      if (N <= 2) return mouth({ ...o, style: "line" });
      const g = blank(N, o.style === "fang" ? 3 : 2);
      const hi = o.style === "frown" ? 1 : 0, lo = 1 - hi;
      g[hi][0] = "o"; g[hi][N - 1] = "o";
      for (let x = 1; x < N - 1; x++) g[lo][x] = "o";
      if (o.style === "fang") { set(g, 1, 2, "w"); if (N >= 6) set(g, N - 2, 2, "w"); }
      return g;
    }
    case "open": {
      const h = Math.max(2, Math.round(N * 0.6));
      const g = ellipseGrid(N, h, "p");
      if (N >= 4 && h >= 3) for (const [x, y] of ring(g)) g[y][x] = "o";
      if (N >= 5 && h >= 3) { const yb = h - 2; for (let x = 0; x < N; x++) if (g[yb][x] === "p") g[yb][x] = "b"; }
      return g;
    }
    case "cat": {
      const n = Math.max(3, N % 2 ? N : N + 1);
      const g = blank(n, 2);
      for (let x = 0; x < n; x++) g[x % 2 ? 1 : 0][x] = "o";
      return g;
    }
  }
  throw new ArtError(`unknown mouth style "${o.style}"`);
}

function brow(o: FeatureOpts): G {
  const N = Math.max(2, o.size), thick = N >= 6 ? 2 : 1;
  if (o.style === "flat") { const g = blank(N, thick); for (const r of g) r.fill("o"); return g; }
  const g = blank(N, 1 + thick);
  const inR = o.inner === "right";
  for (let x = 0; x < N; x++) {
    const t = (inR ? x : N - 1 - x) / (N - 1); // 0 at the outer end, 1 at the inner end
    const down = o.style === "angry" ? t >= 0.5 : t < 0.5;
    for (let k = 0; k < thick; k++) g[(down ? 1 : 0) + k][x] = "o";
  }
  return g;
}

function small(o: FeatureOpts): G {
  const N = Math.max(1, o.size), L = side(o.light);
  switch (o.kind) {
    case "cheek": return ellipseGrid(N, Math.max(1, Math.round(N / 2)), "m");
    case "claws": {
      // N toes, each a 1 px claw in the claw color with a gap between (gaps are what make toes
      // read; a solid run is a stripe). Long claws add a darker tip that curls toward the facing
      // side. Never the outline color: a row of outline dots reads as a rake, not a foot.
      const n = Math.max(1, N), long = o.style === "long", g = blank(2 * n - 1 + (long ? 1 : 0), long ? 2 : 1);
      const f = o.facing === "left" ? -1 : o.facing === "right" ? 1 : 0;
      for (let k = 0; k < n; k++) {
        const x = 2 * k + (long && f < 0 ? 1 : 0);
        g[0][x] = "b";
        if (long) g[1][Math.max(0, Math.min(g[0].length - 1, x + f))] = "c";
      }
      return g;
    }
    case "sparkle": {
      const n = N % 2 ? N : N + 1, c = (n - 1) / 2, g = blank(n, n);
      for (let k = 0; k < n; k++) { g[c][k] = "b"; g[k][c] = "b"; }
      g[c][c] = "g";
      if (n >= 5) { g[c][c - 1] = g[c][c + 1] = g[c - 1][c] = g[c + 1][c] = "g"; }
      if (o.style === "star" && n >= 5) for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) g[c + dy][c + dx] = "b";
      return g;
    }
    case "flower": {
      if (N <= 3) return [[".", "b", "."], ["b", "y", "b"], [".", "b", "."]];
      const r = N >= 5 ? 2 : 1, n = 2 * r + 1, g = blank(n, n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const dx = x - r, dy = y - r;
        if (Math.abs(dx) + Math.abs(dy) > r) continue;
        g[y][x] = !dx && !dy ? "y" : (dx * L + dy) < 0 ? "d" : (dx * L + dy) > 0 ? "c" : "b";
      }
      return g;
    }
    case "rivet": {
      if (N === 1) return [["d"]];
      const g = N === 2 ? [["b", "b"], ["b", "b"]] : ellipseGrid(N, N, "b");
      for (let y = 0; y < g.length; y++) for (let x = 0; x < g[0].length; x++) {
        if (g[y][x] === ".") continue;
        const v = (L < 0 ? x : g[0].length - 1 - x) + y, mx = g[0].length + g.length - 2;
        g[y][x] = v < mx * 0.35 ? "d" : v > mx * 0.65 ? "c" : "b";
      }
      return g;
    }
  }
  throw new ArtError(`unknown feature ${o.kind}`);
}

/** Drop empty border rows and columns (an angry lid cut leaves its top row empty). */
function trim(g: G): G {
  const used = (r: string[]) => r.some((v) => v !== ".");
  while (g.length > 1 && !used(g[0])) g.shift();
  while (g.length > 1 && !used(g[g.length - 1])) g.pop();
  const colUsed = (x: number) => g.some((r) => r[x] !== ".");
  let x0 = 0, x1 = g[0].length - 1;
  while (x0 < x1 && !colUsed(x0)) x0++;
  while (x1 > x0 && !colUsed(x1)) x1--;
  return g.map((r) => r.slice(x0, x1 + 1));
}

/** The feature as rows of role characters (all rows the same length). */
export function featureGrid(o: FeatureOpts): string[] {
  const styles = FEATURE_STYLES[o.kind] as readonly string[] | undefined;
  if (!styles) throw new ArtError(`unknown feature "${o.kind}"`, { hint: `features: ${FEATURE_KINDS.join(", ")}` });
  if (!styles.includes(o.style)) throw new ArtError(`unknown ${o.kind} style "${o.style}"`, { hint: `${o.kind} styles: ${styles.join(", ")}` });
  if (!(o.size >= 1 && o.size <= 32)) throw new ArtError("feature size must be 1..32");
  const g = o.kind === "eye" ? eye(o) : o.kind === "nose" ? nose(o) : o.kind === "beak" ? beak(o) : o.kind === "mouth" ? mouth(o) : o.kind === "brow" ? brow(o) : small(o);
  return out(trim(g));
}

/** Default style per kind. */
export const DEFAULT_STYLE: Record<FeatureKind, string> = { eye: "bead", nose: "pad", beak: "cone", mouth: "line", brow: "flat", cheek: "blush", claws: "short", sparkle: "plus", flower: "simple", rivet: "round" };

// ------------------------------------------------------------------------- from node to pixels

import type { ArtNode, ArtDocument } from "./document.js";
import type { Palette } from "./palette.js";
import { mixNearest } from "./texture.js";
import { lightDir } from "./effects.js";

/** Feature options from a node's props (light defaults to the spec's light, then top_left). */
export function featureOpts(n: ArtNode, specLight?: string): FeatureOpts {
  const kind = n.props.feature as FeatureKind;
  const facing = (n.props.facing ?? "front") as FeatureOpts["facing"];
  const lookName = n.props.look ?? (facing === "front" ? "center" : facing);
  const look = LOOKS[lookName];
  if (!look) throw new ArtError(`unknown look "${lookName}"`, { hint: `looks: ${Object.keys(LOOKS).join(", ")}` });
  return {
    kind, style: n.props.style ?? DEFAULT_STYLE[kind], size: Number(n.props.size ?? 3), look, facing,
    light: lightDir(n.props.light ?? specLight ?? "top_left"), far: n.props.far === "true", inner: (n.props.inner ?? "right") as "left" | "right",
  };
}

export function featureSize(n: ArtNode): [number, number] {
  const g = featureGrid(featureOpts(n));
  return [g[0].length, g.length];
}

/** Default color per kind when the node gives none: the palette color nearest a typical one. */
const TYPICAL: Partial<Record<FeatureKind, [number, number, number]>> = {
  eye: [224, 160, 48], beak: [226, 176, 64], mouth: [196, 72, 84], cheek: [224, 122, 128], flower: [236, 226, 240], sparkle: [255, 255, 255], rivet: [150, 150, 160], nose: [60, 40, 40], claws: [232, 220, 200],
};

const rgb = ([r, g, b]: [number, number, number]) => ({ r, g, b });

/** Resolve a feature's roles to palette indices. `under(x, y)` is the pixel beneath (canvas coords). */
export function paintFeature(doc: ArtDocument, n: ArtNode, x0: number, y0: number, under: (x: number, y: number) => number,
  put: (x: number, y: number, v: number) => void) {
  const pal: Palette = doc.palette;
  const o = featureOpts(n, doc.spec.light);
  const g = featureGrid(o);
  const named = (key: string, fallback: () => number) => { const t = n.props[key]; return t ? pal.resolve(t) : fallback(); };
  const extreme = (dark: boolean) => {
    const L = pal.lightnessTable(); let best = 0, bv = dark ? Infinity : -Infinity;
    for (let i = 1; i < 256; i++) { if (!pal.entry(i)) continue; if (dark ? L[i] < bv : L[i] > bv) { bv = L[i]; best = i; } }
    return best;
  };
  const byName = (name: string) => { try { return pal.resolve(name); } catch { return 0; } };
  const outline = named("outline", () => byName("outline") || extreme(true));
  const pupil = named("pupil", () => outline);
  const glint = named("glint", () => byName("shine") || byName("white") || extreme(false));
  const white = named("white", () => byName("white") || pal.nearest(rgb([236, 230, 218]))?.index || glint);
  const base = named("color", () => (o.kind === "sparkle" ? glint : pal.nearest(rgb(TYPICAL[o.kind] ?? [128, 128, 128]))?.index ?? outline));
  const center = named("center", () => pal.nearest(rgb([240, 208, 64]))?.index ?? glint);
  const dim = mixNearest(pal, pupil, glint, 0.45);
  for (let y = 0; y < g.length; y++) for (let x = 0; x < g[y].length; x++) {
    const r = g[y][x];
    if (r === ".") continue;
    const cx = x0 + x, cy = y0 + y;
    let v = 0;
    switch (r) {
      case "o": v = outline; break;
      case "p": v = pupil; break;
      case "g": v = glint; break;
      case "q": v = dim; break;
      case "w": v = white; break;
      case "i": case "b": v = base; break;
      case "j": case "c": v = pal.shift(base, -1); break;
      case "k": case "d": v = pal.shift(base, 1); break;
      case "y": v = center; break;
      case "s": case "h": case "m": {
        const u = under(cx, cy);
        // nothing under it (the feature is not in the same group as its surface): a blush keeps
        // its own color, a relative lid or highlight has nothing to be relative to
        if (!u) { if (r === "m") put(cx, cy, base); continue; }
        if (r === "m") { const mx = mixNearest(pal, u, base, 0.5); v = mx === u ? mixNearest(pal, u, base, 0.75) : mx; if (v === u) v = base; }
        else v = r === "s" ? pal.shift(u, -1) : pal.shift(u, 1);
        break;
      }
    }
    if (v) put(cx, cy, v);
  }
}
