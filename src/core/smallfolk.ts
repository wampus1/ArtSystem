// People whose head is under 13 px: the model says WHAT is at each pixel, this says how it is toned.
// Light sampled from a form gives blotches at this size. Someone who draws such a figure tones each
// piece as a piece: a lit side, a shaded side, one dark line where two pieces of a color meet, a shade
// under whatever hangs over something, a band of light on the hair, a cuff, a toe cap.

export type Role = "hair" | "face" | "trunk" | "arm" | "hand" | "leg" | "shoe" | "thing";
export interface SmallCells {
  w: number; h: number; letter: string[]; who: Int16Array; depth: Float32Array; step: Int8Array;
  /** null = drawn as it is (eyes, fixed colors) */
  ramp: (letter: string) => { group: string; base: number; n: number; metal: boolean; skin: boolean; lit: boolean } | null;
  role: (who: number) => { role: Role; limb?: string };
  /** which side the light comes from: -1 left, 1 right */
  side: number;
  /** limbs on the far side in a side view */
  far: (who: number) => boolean;
}

export function toneSmall(c: SmallCells): void {
  const { w, h, letter, who, depth, step } = c, N = w * h, part = new Int32Array(N).fill(-1), role = (i: number) => c.role(who[i]), group = (i: number) => c.ramp(letter[i])?.group ?? letter[i];
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x), full = (i: number) => i >= 0 && letter[i] !== ".";
  const near4 = (i: number) => { const x = i % w, y = (i / w) | 0; return [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)]; };
  interface Piece { cells: number[]; role: Role; limb?: string; x0: number; x1: number; y0: number; y1: number; d: number }
  const pieces: Piece[] = [];
  for (let i = 0; i < N; i++) {
    if (!full(i) || part[i] >= 0 || who[i] < 0) continue; const r = role(i), g = group(i), p: Piece = { cells: [i], role: r.role, limb: r.limb, x0: w, x1: 0, y0: h, y1: 0, d: 0 }, id = pieces.length; part[i] = id;
    for (let k = 0; k < p.cells.length; k++) { const a = p.cells[k], x = a % w, y = (a / w) | 0; p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x); p.y0 = Math.min(p.y0, y); p.y1 = Math.max(p.y1, y); p.d += depth[a];
      for (const j of near4(a)) { if (!full(j) || part[j] >= 0 || who[j] < 0) continue; const q = role(j); if (group(j) === g && q.role === r.role && q.limb === r.limb) { part[j] = id; p.cells.push(j); } } }
    p.d /= p.cells.length; pieces.push(p);
  }
  const of = (i: number) => (i >= 0 && part[i] >= 0 ? pieces[part[i]] : undefined);
  const out = new Int8Array(N), walks = (p: Piece) => p.role === "leg" || p.role === "shoe";
  for (const p of pieces) {
    const R = c.ramp(letter[p.cells[0]]); if (!R) continue; const W = p.x1 - p.x0 + 1, H = p.y1 - p.y0 + 1, mine = new Set(p.cells), strands = p.x0 + 1;
    // how wide the piece is in each row, so that a widening (a brim, a hem, a cuff) is found
    const run = new Map<number, [number, number]>(); for (const i of p.cells) { const y = (i / w) | 0, x = i % w, r = run.get(y); if (!r) run.set(y, [x, x]); else { r[0] = Math.min(r[0], x); r[1] = Math.max(r[1], x); } }
    const wide = (y: number) => { const r = run.get(y); return r ? r[1] - r[0] + 1 : 0; };
    for (const i of p.cells) {
      const x = i % w, y = (i / w) | 0, [a, b] = run.get(y)!, n = b - a + 1, u0 = n > 1 ? (x - a) / (n - 1) : 0.5, u = c.side < 0 ? u0 : 1 - u0, v = H > 1 ? (y - p.y0) / (H - 1) : 0.5, up = i - w, down = i + w, last = !mine.has(down), first = !mine.has(up); let t = 0;
      // Shapes of tone follow the outline and taper to one pixel. Columns and bands cut by thresholds make
      // rectangles, and a rectangle of 2x2 reads as one large pixel beside a line one pixel wide (a mixel).
      const fromLit = c.side < 0 ? x - a : b - x, fromDark = n - 1 - fromLit, swell = Math.sin(Math.PI * Math.min(1, Math.max(0, (v + 0.12) / 0.86))), taper = (k: number) => Math.round(n * k * swell);
      switch (p.role) {
        case "hair": {
          const mid = 2 * u0 - 1, lit = H * 0.27 + 1.5 * mid * mid, k = y - p.y0 - lit; // a band of light that bends with the skull, thick toward the lamp, frayed below
          t = n < 3 ? 0 : fromDark < Math.max(1, Math.round(n * 0.15 * (0.5 + v))) ? -1 : 0;
          if (W >= 6 && n >= 5 && t === 0 && fromLit > 0 && u < 0.78) { const thick = u < 0.46 ? 1.6 : 0.8, fray = [0.9, 0, 1.4, 0.3, 0][((x * 7 + 3) % 5 + 5) % 5]; if (k >= -0.5 && k < thick * Math.min(1, H / 11) + (H > 9 ? fray : 0) - 0.5) t = 1; }
          if (H > 5 && n > 4) for (let q = 0; q * 3.4 + 2.2 < W; q++) { const top = [0.5, 0.68, 0.42, 0.78, 0.58][q % 5], root = p.x0 + 2.2 + q * 3.4 + ((q * 5) % 3) * 0.4, lean = (root - (p.x0 + p.x1) / 2) / W; if (v >= top && x === Math.round(root + lean * 2.4 * (v - top)) && fromLit > 0 && fromDark > 0) t = -1; }
          for (const j of near4(i)) if (of(j)?.role === "face" && j !== up && (c.side < 0 ? j === i - 1 || j === down : j === i + 1 || j === down)) t = -1; break;
        }
        case "face": { t = u > 0.88 && n > 3 ? -1 : 0; const o = of(up); if (o && o !== p && (o.role === "hair" || o.role === "thing")) t = -1; if (last && n < W) t = -1; break; }
        case "hand": t = last && H > 1 && fromLit > 0 ? -1 : 0; break;
        case "trunk": {
          if (R.skin) { t = -1; break; }
          if (n < 4 && W > 5) { t = v < 0.5 && fromLit === 0 ? 1 : 0; break; } // the sliver beside an arm
          if (H <= 2) { t = fromDark < Math.max(1, Math.round(n * 0.2)) ? -1 : first && fromLit < n * 0.4 ? 1 : 0; break; }
          const dark = n < 3 ? 0 : Math.max(1, Math.round(n * (0.1 + 0.13 * v))); t = fromDark < dark ? -1 : fromLit < taper(0.27) ? 1 : 0;
          if (H > 5 && n >= 6) { // cloth hangs from the belt in folds: single lines of unequal length that lean outward
            const F: [number, number][] = n >= 9 ? [[0.26, 0.5], [0.5, 0.72], [0.7, 0.38]] : [[0.34, 0.45], [0.64, 0.66]], X = u * n;
            for (const [f, top] of F) { const at = f * n + (f - 0.5) * 2.6 * (v - top); if (v >= top && X >= at && X < at + 1) t = -1; }
          } else if (last && n > 3 && fromLit > n * 0.55) t = -1; break;
        }
        case "arm": { const inside = (j: number) => { const q = of(j); return !!q && q.role === "trunk"; }, front = inside(y * w + a - 1) && inside(y * w + b + 1); t = n >= 3 && fromDark === 0 && !front ? -1 : fromLit === 0 && v < 0.55 && (n > 1 || v < 0.3) ? 1 : 0; if (last && H > 3 && fromLit > 0) t = -1; break; }
        case "leg": { t = n >= 2 && fromDark === 0 ? -1 : n >= 3 && fromLit === 0 && v > 0.08 && v < 0.6 ? 1 : 0; if (n > 4 && fromDark === 1 && v > 0.55) t = -1; break; }
        case "shoe": { t = H <= 2 ? (first ? 0 : fromDark < n * 0.4 ? -1 : 0) : n >= 3 && fromDark === 0 ? -1 : first && fromLit < Math.max(1, n * 0.5) ? 1 : 0; break; }
        default: { // hats, bags, plates: light and shade are crescents along the rim; a brim is a light edge over a dark one
          const over = wide(y - 1), brim = over > 0 && n >= over + 4; if (H <= 1 || W <= 2) { t = u < 0.5 ? 0 : -1; break; }
          const reach = (dx: number, dy: number) => { let k = 0; for (let X = x + dx, Y = y + dy; k < 5 && X >= 0 && Y >= 0 && X < w && Y < h && mine.has(Y * w + X); X += dx, Y += dy) k++; return k; }, big = Math.min(W, H) >= 5, lit = reach(c.side, -1), dim = reach(-c.side, 1);
          t = dim < (big && u > 0.5 ? 2 : 1) && lit > 0 ? -1 : lit < (big ? 2 : 1) && u < 0.62 && v < 0.62 && !(big && lit === 0 && fromLit === 0) ? 1 : 0;
          if (H > 3) { if (brim) t = fromLit > 0 && u < 0.6 ? 1 : 0; else if (wide(y + 1) >= n + 4 && v > 0.3) t = -1; }
          if (R.metal && big && lit === 1 && u > 0.12 && u < 0.45 && v < 0.5) t = 2;
        }
      }
      // what hangs over it throws a shade one pixel deep; a neighbor of the same color needs a line
      const o = of(up); if (o && o !== p && p.role !== "hair" && p.role !== "face" && depth[up] > depth[i] + 0.35 && !(o.role === "trunk" && p.role === "trunk")) t = Math.min(t, -1);
      if (p.role === "leg" && o && o !== p && o.role === "trunk") t = -1;
      for (const j of near4(i)) { const q = of(j); if (!q || q === p || j === down) continue; if (group(j) === R.group && depth[j] > depth[i] + (j === up ? 0.2 : -0.6) && !(q.role === "trunk" && p.role === "arm") && !(walks(q) && walks(p) && q.limb !== p.limb) && !(R.skin && q.role === "hand") && !(p.role === "trunk" && q.role === "arm" && n < 4 && (c.side < 0 ? j === i + 1 : j === i - 1)) && !(p.role === "thing" && p.cells.length < 14)) t = Math.min(t, -2); }
      if (p.role === "trunk" && n > 3) { const arm = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1].filter((j) => { const q = of(j); return q?.role === "arm" && group(j) === R.group; }); if (arm.length) t = -1; else if (fromLit === 1 && v > 0.1 && v < 0.5 && of(i + c.side)?.role === "trunk" && [i + 2 * c.side].some((j) => of(j)?.role === "arm" && group(j) === R.group)) t = 1; } // one line between sleeve and coat
      if (c.far(who[i])) t = Math.min(t - 1, -1); if (R.metal && t < 0 && p.cells.length > 24 && u > 0.8) t -= 1;
      out[i] = Math.max(0, Math.min(R.n - 1, R.base + t));
    }
  }
  // the gap between two legs is a line of shade on the one further from the light
  for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) { const i = y * w + x, a = of(i - 1), b = of(i); if (a && b && a !== b && (a.role === "leg" || a.role === "shoe") && (b.role === "leg" || b.role === "shoe") && a.limb !== b.limb) { const j = c.side < 0 ? i : i - 1, R = c.ramp(letter[j]); if (R) out[j] = Math.max(0, R.base - 2); } }
  // a tone that stands alone is a speck, not a detail
  const specks = () => { for (let i = 0; i < N; i++) { if (!full(i) || part[i] < 0 || !c.ramp(letter[i])) continue; const q = near4(i).filter((j) => j >= 0 && part[j] === part[i]); if (q.length < 2 || q.some((j) => out[j] === out[i])) continue; out[i] = q.map((j) => out[j]).sort((a, b) => q.filter((j) => out[j] === b).length - q.filter((j) => out[j] === a).length)[0]; } };
  specks(); unblock(out, part, w, h, (i) => full(i) && part[i] >= 0 && !!c.ramp(letter[i]));
  for (const p of pieces) if (p.role === "hand" && p.cells.length > 3 && new Set(p.cells.map((i) => out[i])).size === 1) { const i = p.cells.reduce((m, j) => (((j / w) | 0) - c.side * (j % w) > ((m / w) | 0) - c.side * (m % w) ? j : m)); out[i] = Math.max(0, out[i] - 1); } // the thumb side in shade
  for (let i = 0; i < N; i++) if (full(i) && c.ramp(letter[i]) && part[i] >= 0) step[i] = out[i];
}

/** Patches of tone that fill a rectangle of 2x2 up to 4x4 look like pixels of another size. Each loses the corner
 *  that reaches furthest into its piece, so that it reads as a curve. */
export function unblock(out: Int8Array, part: Int32Array, w: number, h: number, free: (i: number) => boolean): void {
  const seen = new Uint8Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || !free(s)) continue; const set = [s]; seen[s] = 1; let x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (let k = 0; k < set.length; k++) { const a = set[k], x = a % w, y = (a / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (const j of [x ? a - 1 : -1, x < w - 1 ? a + 1 : -1, a - w, a + w]) if (j >= 0 && j < w * h && !seen[j] && free(j) && part[j] === part[a] && out[j] === out[a]) { seen[j] = 1; set.push(j); } }
    const W = x1 - x0 + 1, H = y1 - y0 + 1; if (W < 2 || H < 2 || W > 4 || H > 4 || set.length < W * H) continue;
    let best = -1, most = 0, to = 0;
    for (const [x, y, dx, dy] of [[x0, y0, -1, -1], [x1, y0, 1, -1], [x0, y1, -1, 1], [x1, y1, 1, 1]]) {
      const i = y * w + x, q = [x + dx >= 0 && x + dx < w ? i + dx : -1, i + dy * w].filter((j) => j >= 0 && j < w * h && free(j) && part[j] === part[i]); if (q.length > most && (q.length > 1 || W * H < 10)) { most = q.length; best = i; to = out[q[0]]; }
    }
    if (best >= 0) out[best] = to;
  }
}
