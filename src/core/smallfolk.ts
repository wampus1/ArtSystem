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
  const out = new Int8Array(N);
  for (const p of pieces) {
    const R = c.ramp(letter[p.cells[0]]); if (!R) continue; const W = p.x1 - p.x0 + 1, H = p.y1 - p.y0 + 1, mine = new Set(p.cells), strands = p.x0 + 1;
    // how wide the piece is in each row, so that a widening (a brim, a hem, a cuff) is found
    const run = new Map<number, [number, number]>(); for (const i of p.cells) { const y = (i / w) | 0, x = i % w, r = run.get(y); if (!r) run.set(y, [x, x]); else { r[0] = Math.min(r[0], x); r[1] = Math.max(r[1], x); } }
    const wide = (y: number) => { const r = run.get(y); return r ? r[1] - r[0] + 1 : 0; };
    for (const i of p.cells) {
      const x = i % w, y = (i / w) | 0, [a, b] = run.get(y)!, n = b - a + 1, u0 = n > 1 ? (x - a) / (n - 1) : 0.5, u = c.side < 0 ? u0 : 1 - u0, v = H > 1 ? (y - p.y0) / (H - 1) : 0.5, up = i - w, down = i + w, last = !mine.has(down), first = !mine.has(up); let t = 0;
      switch (p.role) {
        case "hair": {
          const band = Math.round(H * 0.24), k = y - p.y0 - Math.round(1.2 * Math.abs(2 * u0 - 1)); // a band of light that follows the skull, broken by strands
          t = n < 3 ? (u > 0.6 ? -1 : 0) : u > 0.86 ? -1 : W >= 6 && k >= band && k < band + Math.max(1, Math.round(H * 0.17)) && u > 0.08 && u < 0.76 ? 1 : 0;
          if (H > 5 && v > 0.42 && (x - strands) % 3 === 2 && n > 3) t -= 1; if (last && v > 0.4) t = -1;
          for (const j of near4(i)) if (of(j)?.role === "face" && j !== up) t = Math.min(t, -1); break;
        }
        case "face": { t = u > 0.88 && n > 3 ? -1 : 0; const o = of(up); if (o && o !== p && (o.role === "hair" || o.role === "thing")) t = -1; if (last && n < W) t = -1; break; }
        case "hand": t = last && H > 1 ? -1 : 0; break;
        case "trunk": {
          if (R.skin) { t = -1; break; }
          if (n < 4 && W > 5) { t = v < 0.5 ? 1 : 0; break; } // the sliver beside an arm
          if (H <= 2) { t = u < 0.4 ? 1 : u > 0.75 ? -1 : 0; break; }
          t = u < 0.3 && v < 0.62 ? 1 : u > 0.76 ? -1 : 0; if (y === p.y0 && u < 0.6) t = 1;
          if (H > 6) { // cloth: it hangs from the belt in folds, and gathers a little above it
            const k = (x - p.x0) / W; if (v > 0.45 && n >= 6) { const f = [0.3, 0.64, 0.9]; if (f.some((q) => Math.abs(k * n - q * n) < 0.5)) t = -1; else if (f.some((q) => Math.abs(k * n - q * n + 1) < 0.5) && u < 0.7) t = Math.max(t, 1); }
          } else if (last && n > 3) t = Math.min(t, u < 0.5 ? 0 : -1); break;
        }
        case "arm": { const inside = (j: number) => { const q = of(j); return !!q && q.role === "trunk"; }, front = inside(y * w + a - 1) && inside(y * w + b + 1); t = n <= 1 ? 0 : u < 0.4 && v < 0.6 ? 1 : u > 0.7 && !front ? -1 : 0; if (last && H > 3) t = -1; break; }
        case "leg": { t = n <= 2 ? (u > 0.6 ? -1 : 0) : u < 0.34 && v < 0.75 ? 1 : u > 0.72 ? -1 : 0; if (n <= 2 && u < 0.4 && v > 0.3 && v < 0.6) t = 1; if (last && H > 4) t = -1; break; }
        case "shoe": { t = first && u < 0.75 ? 1 : last ? -1 : u > 0.8 ? -1 : 0; if (H <= 2) t = first ? (u < 0.7 ? 1 : 0) : -1; break; }
        default: { // hats, bags, plates: lit from above and one side; a brim is a light edge over a dark one
          const over = wide(y - 1), brim = over > 0 && n >= over + 4; if (H <= 1 || W <= 2) { t = u < 0.5 ? 0 : -1; break; }
          const s = 0.62 * (1 - 2 * u) + 0.55 * (1 - 2 * v); t = s > 0.34 ? 1 : s < -0.42 ? -1 : 0;
          if (H > 3) { if (brim) t = u < 0.7 ? 1 : 0; else if (wide(y + 1) >= n + 4 && v > 0.3) t = -1; } if (last && H > 2 && !brim) t = -1;
          if (R.metal && u > 0.12 && u < 0.42 && v < 0.5) t = 2;
        }
      }
      // what hangs over it throws a shade one pixel deep; a neighbor of the same color needs a line
      const o = of(up); if (o && o !== p && p.role !== "hair" && p.role !== "face" && depth[up] > depth[i] + 0.35 && !(o.role === "trunk" && p.role === "trunk")) t = Math.min(t, -1);
      if (p.role === "leg" && o && o !== p && o.role === "trunk") t = -1;
      for (const j of near4(i)) { const q = of(j); if (!q || q === p || j === down) continue; if (group(j) === R.group && depth[j] > depth[i] + (j === up ? 0.2 : -0.6) && !(q.role === "trunk" && p.role === "arm") && !(q.role === "leg" && p.role === "leg" && q.d < p.d) && !(R.skin && q.role === "hand") && !(p.role === "trunk" && q.role === "arm" && n < 4 && (c.side < 0 ? j === i + 1 : j === i - 1)) && !(p.role === "thing" && p.cells.length < 14)) t = Math.min(t, -2); }
      if (c.far(who[i])) t = Math.min(t - 1, -1); if (R.metal && t < 0 && p.cells.length > 24 && u > 0.8) t -= 1;
      out[i] = Math.max(0, Math.min(R.n - 1, R.base + t));
    }
  }
  // the gap between two legs is a line of shade on the one further from the light
  for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) { const i = y * w + x, a = of(i - 1), b = of(i); if (a && b && a !== b && (a.role === "leg" || a.role === "shoe") && (b.role === "leg" || b.role === "shoe") && a.limb !== b.limb) { const j = c.side < 0 ? i : i - 1, R = c.ramp(letter[j]); if (R) out[j] = Math.max(0, R.base - 2); } }
  // a tone that stands alone is a speck, not a detail
  for (let i = 0; i < N; i++) { if (!full(i) || part[i] < 0 || !c.ramp(letter[i])) continue; const q = near4(i).filter((j) => j >= 0 && part[j] === part[i]); if (q.length < 2 || q.some((j) => out[j] === out[i])) continue; out[i] = q.map((j) => out[j]).sort((a, b) => q.filter((j) => out[j] === b).length - q.filter((j) => out[j] === a).length)[0]; }
  for (let i = 0; i < N; i++) if (full(i) && c.ramp(letter[i]) && part[i] >= 0) step[i] = out[i];
}
