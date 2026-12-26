// Modeling of small portraits. Fixed light thresholds leave a hat that faces away from the lamp half
// black and one that faces it without any light plane. Someone who draws at this size decides per form:
// one light plane, one shade, a broad middle; then what casts a shadow on what; then an edge, a fold,
// and a few marks that say what it is made of.

export interface Cells {
  w: number; h: number; U: number; N: number;
  letter: string[]; who: Int16Array; lock: Int16Array; dep: Float32Array; vv: Float32Array; step: Int8Array;
  /** -1: the lamp stands on the left */
  side: number; skin: number;
  kind: (who: number) => { kind: string; cloth: boolean; hood: boolean; hat: boolean; trim: boolean };
  mat: (letter: string) => { finish: string; surface?: string; fixed: boolean };
}
const hash = (a: number, b: number, c = 0) => { let h = Math.imul(a * 374761393 + b * 668265263 + c * 1274126177, 1103515245); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const near = (c: Cells, i: number) => [i % c.w ? i - 1 : -1, i % c.w < c.w - 1 ? i + 1 : -1, i - c.w, i + c.w].filter((j) => j >= 0 && j < c.N);
const isHair = (k: string) => k === "hair" || k === "beard" || k === "lock";

/** Cuts the light of each form into tones by how much of it should be light and shade, not by fixed values. */
export function relight(c: Cells): void {
  const { w, N, vv, step, who, letter } = c, groups = new Map<string, number[]>();
  for (let i = 0; i < N; i++) { if (who[i] < 0) continue; const m = c.mat(letter[i]), k = c.kind(who[i]); if (m.fixed || m.finish === "metal" || m.finish === "gem" || k.kind === "beard") continue; const key = isHair(k.kind) ? `hair${letter[i]}` : `${who[i]}${letter[i]}`; if (!groups.has(key)) groups.set(key, []); groups.get(key)!.push(i); }
  for (const [key, cells] of groups) {
    if (cells.length < 9 * c.U * c.U) continue; const hair = key.startsWith("hair"), face = who[cells[0]] === c.skin; let x0 = w, x1 = 0, y0 = c.h, y1 = 0;
    for (const i of cells) { const x = i % w, y = (i / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const v = new Map<number, number>(); for (const i of cells) v.set(i, vv[i] + (hair || face ? 0 : 0.16 * c.side * (((i % w) - (x0 + x1) / 2) / Math.max(1, (x1 - x0) / 2)) - 0.1 * ((((i / w) | 0) - (y0 + y1) / 2) / Math.max(1, (y1 - y0) / 2))));
    for (let p = 0; p < (hair ? 0 : face ? 1 : 2); p++) { const o = new Map(v); for (const i of cells) { let a = 2 * o.get(i)!, n = 2; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) { const x = (i % w) + dx, j = i + dy * w + dx; if ((!dx && !dy) || x < 0 || x >= w) continue; const q = o.get(j); if (q !== undefined) { a += q; n++; } } v.set(i, a / n); } }
    const s = [...v.values()].sort((a, b) => a - b), q = (t: number) => s[Math.min(s.length - 1, Math.max(0, Math.floor(t * s.length)))], below = (t: number) => { let n = 0; while (n < s.length && s[n] <= t) n++; return n / s.length; };
    if (q(0.94) - q(0.06) < 0.07) continue; // truly flat: no plane to find
    let [deep, lo, hi, top] = hair ? [0.1, 0.42, 0.8, 1.3] : face ? [0.05, 0.5, 0.9, 1.3] : [0.12, 0.4, 0.9, 1.3]; const [lMin, lMax, dMin, dMax] = hair ? [0.09, 0.2, 0.16, 0.56] : face ? [0.1, 0.3, 0.14, 0.34] : [0.13, 0.26, 0.2, 0.36];
    const lit = 1 - below(hi), dim = below(lo); if (lit < lMin) hi = q(1 - lMin); else if (lit > lMax) hi = q(1 - lMax); if (dim > dMax) lo = q(dMax); else if (dim < dMin) lo = q(dMin);
    deep = Math.min(deep, q(hair ? 0.08 : 0.05), lo); top = Math.max(top, hi + 0.25);
    for (const i of cells) { const t = v.get(i)!; step[i] = t > top && (hair || face) ? 2 : t > hi ? 1 : t <= deep ? -2 : t <= lo ? -1 : 0; }
  }
}

/** The outline of hair runs in long lines: a pixel or two that stick out of it, or are missing from it, are noise. */
export function trimHair(c: Cells): void {
  const { w, h, letter, who, dep, step, lock } = c, hair = (i: number) => who[i] >= 0 && isHair(c.kind(who[i]).kind) && c.kind(who[i]).kind !== "lock", set = (i: number, from: number) => { if (from < 0) { who[i] = -1; letter[i] = "."; dep[i] = -1e6; lock[i] = -1; } else { who[i] = who[from]; letter[i] = letter[from]; dep[i] = dep[from]; step[i] = step[from]; lock[i] = lock[from]; } };
  for (let pass = 0; pass < 2; pass++) for (const s of [1, -1]) {
    const edge = Array.from({ length: h }, (_, y) => { for (let k = 0; k < w; k++) { const x = s > 0 ? k : w - 1 - k; if (who[y * w + x] >= 0) return hair(y * w + x) ? k : -1; } return -1; });
    for (let y = 2; y < h - 1; y++) for (const len of [1, 2, 3]) { const a = edge[y - 1], b = edge[y + len] ?? -1, run = edge.slice(y, y + len); if (a < 1 || b < 1 || run.some((v) => v < 0) || Math.abs(a - b) > 1) continue; const lo = Math.min(a, b), hi = Math.max(a, b), at = (yy: number, k: number) => yy * w + (s > 0 ? k : w - 1 - k);
      if (run.every((v) => v < lo && lo - v < 4)) run.forEach((v, q) => { for (let k = v; k < lo; k++) if (hair(at(y + q, k))) set(at(y + q, k), -1); edge[y + q] = lo; });
      else if (run.every((v) => v > hi && v - hi < 4)) run.forEach((v, q) => { for (let k = v - 1; k >= hi; k--) set(at(y + q, k), at(y + q, v)); edge[y + q] = hi; }); }
  }
}
/** Two lines that run side by side close little rings between them: a chain, where a strand was meant. The rings go, one shaded stroke stays. */
function unchain(c: Cells): void {
  const { w, N, step, who } = c, seen = new Uint8Array(N), dark = (i: number) => step[i] <= -4, soft = new Set<number>();
  const hair = (i: number) => who[i] >= 0 && isHair(c.kind(who[i]).kind);
  for (let i = 0; i < N; i++) { if (seen[i] || !hair(i) || dark(i)) continue; const set = [i]; let open = false; seen[i] = 1; for (let q = 0; q < set.length; q++) for (const j of near(c, set[q])) { if (!hair(j)) { open = open || who[j] < 0; continue; } if (!dark(j) && !seen[j]) { seen[j] = 1; set.push(j); } }
    if (set.length > 1.6 * c.U + 1) continue; for (const q of set) { step[q] = open ? step[q] : -1; for (const j of near(c, q)) if (hair(j) && dark(j) && !near(c, j).some((k) => who[k] < 0 || !hair(k))) soft.add(j); } }
  for (const j of soft) step[j] = -2;
  { const lit = step.slice(), seen2 = new Uint8Array(N), line = (i: number) => lit[i] <= -2; // the same on lit hair, where a line is only a shade darker
    for (let i = 0; i < N; i++) { if (seen2[i] || !hair(i) || line(i)) continue; const set = [i]; let edge = false; seen2[i] = 1; for (let q = 0; q < set.length; q++) for (const j of near(c, set[q])) { if (!hair(j)) { edge = true; continue; } if (!line(j) && !seen2[j]) { seen2[j] = 1; set.push(j); } } if (edge || set.length > 1.6 * c.U + 1) continue; for (const q of set) { step[q] = -1; for (const j of near(c, q)) if (hair(j) && lit[j] === -2) step[j] = -1; } } }
  // what is left of a line after that, or a line that turns back on itself every pixel
  const done = new Uint8Array(N); for (let i = 0; i < N; i++) { if (done[i] || !hair(i) || !dark(i)) continue; const set = [i]; done[i] = 1; for (let q = 0; q < set.length; q++) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const j = set[q] + a * w + b; if (j >= 0 && j < N && !done[j] && hair(j) && dark(j)) { done[j] = 1; set.push(j); } } if (set.length < 1.8 * c.U && !set.some((q) => near(c, q).some((j) => !hair(j)))) for (const q of set) step[q] = -1; }
}

/** Shadows thrown, edges, folds and the marks of a material. Runs after the contours are drawn. */
export function dress(c: Cells): void {
  const { w, h, N, step, who, letter, dep, U } = c, line = (i: number) => step[i] <= -4, was = step.slice(), K = (i: number) => c.kind(who[i]);
  const dim = (i: number, to: number) => { if (step[i] > -3) step[i] = Math.max(-2, Math.min(step[i], was[i] + to)); };
  const reach = (from: (i: number) => boolean, over: (i: number) => boolean, max: number): Int16Array => { const d = new Int16Array(N).fill(-1); let ring: number[] = []; for (let i = 0; i < N; i++) if (over(i) && near(c, i).some((j) => from(j))) { d[i] = 1; ring.push(i); } for (let k = 2; k <= max && ring.length; k++) { const next: number[] = []; for (const i of ring) for (const j of near(c, i)) if (d[j] < 0 && over(j)) { d[j] = k; next.push(j); } ring = next; } return d; };
  // a hat, a hood or a fringe throws a shadow on what lies behind and below it
  for (let i = 0; i < N - w; i++) { if (who[i] < 0) continue; const a = K(i), hat = a.hat || a.hood; if (!hat && !isHair(a.kind)) continue;
    let j = i + w; if (who[j] === who[i] || who[j] < 0) continue; while (j < N && line(j) && j < i + 3 * w) j += w; for (let k = 0; k < (hat ? Math.max(2, Math.round(U)) : 1) && j < N; k++, j += w) { if (who[j] < 0 || who[j] === who[i] || dep[j] > dep[i] + 0.3) break; const b = K(j); if (who[j] === c.skin || (hat && isHair(b.kind) && k < 2)) dim(j, -1); else break; } }
  const cloth = new Set<number>(), hoods = new Set<number>(); for (let i = 0; i < N; i++) if (who[i] >= 0 && who[i] !== c.skin && c.mat(letter[i]).finish !== "metal") { const k = K(i); if (k.hood) hoods.add(who[i]); else if (k.kind === "garment") cloth.add(who[i]); }
  // a neckline is an edge with a thickness: light on the turn, a line of shade behind it
  for (const g of cloth) {
    const own = (i: number) => who[i] === g, count = who.reduce((n, q) => n + (q === g ? 1 : 0), 0); if (count < 14 * U * U) continue;
    if (!c.kind(g).trim) { const d = reach((j) => who[j] === c.skin, own, 5); for (let i = 0; i < N; i++) if (d[i] > 0 && step[i] > -3) { const k = d[i] - (near(c, i).some((j) => own(j) && line(j)) || d[i] > 1 ? 1 : 0); if (k <= 1) step[i] = Math.min(1, was[i] + 1); else if (k === 2 && ((i % w) - w / 2) * c.side < 0) dim(i, -1); } }
    // folds run from the shoulder toward the breastbone, single lines of unequal length
    const top = new Int16Array(w).fill(-1); for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) if (own(y * w + x)) { top[x] = y; break; } const xs = [...top.keys()].filter((x) => top[x] >= 0); if (!xs.length) continue; const mid = w / 2;
    for (const s of [-1, 1]) { const part = xs.filter((x) => (x - mid) * s > 3 * U); if (part.length < 3 * U) continue; const inn = s > 0 ? part[0] : part[part.length - 1], out = s > 0 ? part[part.length - 1] : part[0];
      for (const [f, a, len] of s === c.side ? [[0.5, 1.6, 3]] : [[0.34, 1.4, 3], [0.74, 2, 2]]) { let x = Math.round(inn + (out - inn) * f), y = top[x] + Math.max(2, Math.round(a * U)); for (let k = 0; k < Math.round(len * U) && y < h; k++, y++) { if (k % 2) x -= s; const i = y * w + x; if (x < 0 || x >= w || !own(i) || line(i)) break; dim(i, -1); const l = i + c.side; if (k > 1 && own(l) && !line(l) && s === c.side) step[l] = Math.min(1, Math.max(step[l], was[l] + (was[l] < 1 ? 1 : 0))); } } }
  }
  // a hood falls around the face: an edge that catches light, then folds that follow the opening
  for (const g of hoods) {
    const own = (i: number) => who[i] === g, inner = reach((j) => who[j] >= 0 && who[j] !== g && c.kind(who[j]).kind !== "garment", own, 40), outer = reach((j) => who[j] < 0 || c.kind(who[j]).kind === "garment", own, 40);
    let y0 = h, y1 = 0; for (let i = 0; i < N; i++) if (own(i)) { y0 = Math.min(y0, (i / w) | 0); y1 = Math.max(y1, (i / w) | 0); }
    for (let i = 0; i < N; i++) { if (!own(i) || line(i) || inner[i] < 0) continue; const x = i % w, v = (((i / w) | 0) - y0) / Math.max(1, y1 - y0), wide = inner[i] + Math.max(0, outer[i]), f = inner[i] / wide;
      if (!c.kind(g).trim && inner[i] === 2 && v > 0.12) step[i] = Math.min(1, was[i] + 1);
      if (wide < 3 * U) continue; const lit = (x - w / 2) * c.side > 0, at = (t: number) => near(c, i).some((j) => own(j) && inner[j] > 0 && inner[j] / (inner[j] + Math.max(0, outer[j])) < t) && f >= t;
      if ((v > (lit ? 0.3 : 0.2) && v < 0.86 && at(0.5)) || (wide > 4.5 * U && v > 0.52 && at(0.74))) dim(i, -1); }
  }
  unchain(c);
  // what it is made of: a few marks where light turns to shade, never all over
  for (let i = 0; i < N; i++) {
    if (who[i] < 0 || step[i] <= -3) continue; const m = c.mat(letter[i]), s = m.surface; if (!s || m.fixed || s === "scales") continue; const x = i % w, y = (i / w) | 0, own = (j: number) => j >= 0 && j < N && who[j] === who[i] && letter[j] === letter[i] && step[j] > -3; if (![i - 1, i + 1, i - w, i + w].every(own)) continue;
    const turn = [i - 2, i + 2, i - 2 * w, i + 2 * w].some((j) => own(j) && was[j] !== was[i]);
    if (s === "straw") { if (y % 3 === 1 && (x + y * 2) % 7 < 4) step[i] = Math.max(-2, was[i] - 1); }
    else if (s === "knit" || s === "rib") { if (x % 3 === 0 && (y + ((x / 3) | 0)) % 4 !== 0) step[i] = Math.max(-2, was[i] - 1); }
    else if (s === "quilt") { if ((x + y) % 6 === 0 || (((x - y) % 6) + 6) % 6 === 0) step[i] = Math.max(-2, was[i] - 1); }
    else if (s === "weave") { const u = (((x - y) % 4) + 4) % 4, v = ((x + y) >> 2) % 3; if (u < 2 && (y & 1) === 0 && (turn ? v !== 0 : v === 1)) step[i] = Math.max(-2, was[i] - 1); } // thread over thread: short dashes in slanted rows
    else if (s === "leather") { // stiff: it breaks into creases with a sharp light edge above, and is worn bright where it bends
      const a = ((x + 2 * y) % 11 + 11) % 11, b = hash(((x + 2 * y) / 11) | 0, ((2 * x - y + 200) / 9) | 0, 5), m = ((2 * x - y + 200) % 9); if (b > 0.42 && a < 2 && m < 7 && was[i] > -2) step[i] = a === 0 ? Math.min(1, was[i] + 1) : Math.max(-2, was[i] - 1); else if (was[i] === 0 && turn && hash(x >> 1, y, 3) > 0.7) step[i] = 1; }
    else if (s === "rough" || s === "fur") { const q = hash((x - y) >> 1, (x + y) >> 2, 9); if (q > (turn ? 0.6 : 0.86)) step[i] = Math.max(-2, Math.min(1, was[i] + (was[i] > 0 || (was[i] === 0 && q > 0.8) ? -1 : 1))); }
  }
}
