// The skin laid flat. Every patch keeps one texel per pixel of the sculpt, stands upright where it can and starts on a
// whole texel, so that pixels have one size everywhere and run along the edges of things.

import { V3 } from "../core/sculpt.js";
import { add, cross, dot, len, mul, Piece, sub, Tri, unit } from "./forms.js";

/** `uv` in texels from its own corner; `tris` are triangles of the piece. */
export interface Chart { piece: number; tris: number[]; /** flat map: vertex of the piece → u, v */ uv: Map<number, [number, number]>; w: number; h: number; x: number; y: number; t: V3; b: V3; n: V3; /** a place in the world of the piece → texels of this patch */ to: (p: V3) => [number, number] }
export const faceNormal = (p: V3[], t: Tri): V3 => cross(sub(p[t[1]], p[t[0]]), sub(p[t[2]], p[t[0]]));

export function charts(P: Piece[], scale: number): Chart[] {
  const out: Chart[] = [];
  P.forEach((q, k) => {
    const raw = q.tris.map((t) => faceNormal(q.pos, t)), area = raw.map(len), N = raw.map(unit), by = new Map<number, number[]>(), n = q.pos.length, key = (a: number, b: number) => Math.min(a, b) * n + Math.max(a, b); q.tris.forEach((t, i) => { for (let e = 0; e < 3; e++) { const h = key(t[e], t[(e + 1) % 3]); const l = by.get(h); if (l) l.push(i); else by.set(h, [i]); } });
    const took = new Int32Array(q.tris.length).fill(-1), order = area.map((_, i) => i).sort((a, b) => area[b] - area[a]), wide = Math.cos((q.look === "thin" ? 75 : 50) * (Math.PI / 180));
    for (const s of order) { if (took[s] >= 0) continue; const id = out.length, set = [s]; let sum = mul(N[s], area[s] + 1e-6); took[s] = id;
      for (let grew = true; grew;) { grew = false; for (let i = 0; i < set.length; i++) { const t = q.tris[set[i]], m = unit(sum); for (let e = 0; e < 3; e++) for (const j of by.get(key(t[e], t[(e + 1) % 3]))!) if (took[j] < 0 && dot(N[j], m) > wide) { took[j] = id; set.push(j); sum = add(sum, mul(N[j], area[j] + 1e-6)); grew = true; } } if (set.length > 400) break; }
      out.push(lay(q, k, set, unit(sum), scale)); }
  });
  return out;
}
function lay(q: Piece, piece: number, tris: number[], n: V3, scale: number): Chart {
  let t = Math.abs(n[1]) < 0.9 ? unit(cross([0, 1, 0], n)) : unit(sub([1, 0, 0], mul(n, n[0]))), b = cross(n, t); const vs = [...new Set(tris.flatMap((i) => q.tris[i]))], box = (T: V3, B: V3) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const v of vs) { const x = dot(q.pos[v], T), y = dot(q.pos[v], B); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return [x0, y0, x1 - x0, y1 - y0]; };
  // a board that leans is laid along its own edge
  let g = box(t, b); if (g[2] * g[3] > 30) for (const i of tris.slice(0, 40)) for (let e = 0; e < 3; e++) { const d = sub(q.pos[q.tris[i][(e + 1) % 3]], q.pos[q.tris[i][e]]), f = sub(d, mul(n, dot(d, n))); if (len(f) < 4) continue; let T = unit(f), B = cross(n, T); if (Math.abs(dot(B, b)) < Math.abs(dot(T, b))) { const o = T; T = B; B = cross(n, T); void o; } if (dot(B, b) < 0) { T = mul(T, -1); B = mul(B, -1); } const h = box(T, B); if (h[2] * h[3] < g[2] * g[3] * 0.86) { g = h; t = T; b = B; } }
  // a patch ends where a texel ends, or its rim would show half a pixel of something else
  const w = Math.max(1, Math.round(g[2] * scale)), h = Math.max(1, Math.round(g[3] * scale)), uv = new Map<number, [number, number]>(), T = t, B = b, to = (p: V3): [number, number] => [((dot(p, T) - g[0]) * w) / (g[2] || 1), ((g[1] + g[3] - dot(p, B)) * h) / (g[3] || 1)]; for (const v of vs) uv.set(v, to(q.pos[v]));
  return { piece, tris, uv, w, h, x: 0, y: 0, t, b, n, to };
}
/** Puts all patches on one sheet, `gap` texels apart. null: it does not fit. */
export function pack(l: Chart[], max: number, gap = 2): { w: number; h: number } | null {
  const order = l.slice().sort((a, b) => b.h - a.h || b.w - a.w), need = l.reduce((s, c) => s + (c.w + gap) * (c.h + gap), 0), sizes: [number, number][] = []; for (let w = 16; w <= max; w *= 2) for (const h of [w / 2, w, w * 2]) if (h >= 16 && h <= max && w * h >= need) sizes.push([w, h]); sizes.sort((a, b) => a[0] * a[1] - b[0] * b[1] || a[0] - b[0]);
  for (const [w, h] of sizes) { if (order.some((c) => c.w + gap > w || c.h + gap > h)) continue; if (place(order, w, h, gap)) return { w, h }; } return null;
}
function place(l: Chart[], W: number, H: number, gap: number): boolean {
  let sky: { x: number; y: number; w: number }[] = [{ x: 0, y: 0, w: W }];
  for (const c of l) { const w = c.w + gap, h = c.h + gap; let bx = -1, by = 1e9, waste = 1e9;
    for (let i = 0; i < sky.length; i++) { const x = sky[i].x; if (x + w > W) break; let y = 0, left = w, lost = 0; for (let j = i; j < sky.length && left > 0; j++) { if (sky[j].y > y) y = sky[j].y; left -= sky[j].w; } if (y + h > H) continue; left = w; for (let j = i; j < sky.length && left > 0; j++) { lost += (y - sky[j].y) * Math.min(left, sky[j].w); left -= sky[j].w; } if (y < by || (y === by && lost < waste)) { by = y; bx = x; waste = lost; } }
    if (bx < 0) return false; c.x = bx + 1; c.y = by + 1; const next: typeof sky = []; for (const s of sky) { const a = s.x, b = s.x + s.w; if (b <= bx || a >= bx + w) { next.push(s); continue; } if (a < bx) next.push({ x: a, y: s.y, w: bx - a }); if (b > bx + w) next.push({ x: bx + w, y: s.y, w: b - bx - w }); } next.push({ x: bx, y: by + h, w }); next.sort((a, b) => a.x - b.x); sky = []; for (const s of next) { const p = sky[sky.length - 1]; if (p && p.y === s.y && p.x + p.w === s.x) p.w += s.w; else sky.push({ ...s }); } }
  return true;
}
/** Which triangle every texel of a patch shows, and where in it; texels beyond the edge take the nearest place on it. */
export function cover(c: Chart, tris: Tri[], each: (x: number, y: number, tri: number, a: number, b: number, c: number) => void): void {
  const W = c.w, H = c.h, best = new Float32Array(W * H).fill(1e9), tri = new Int32Array(W * H).fill(-1), bar = new Float32Array(W * H * 3);
  for (const i of c.tris) { const [A, B, C] = tris[i].map((v) => c.uv.get(v)!), det = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]); if (Math.abs(det) < 1e-9) continue;
    const m = 1.2, x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]) - m)), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0]) + m)), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]) - m)), y1 = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1]) + m));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = y * W + x; if (best[k] === 0) continue; const X = x + 0.5, Y = y + 0.5; let v = ((X - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (Y - A[1])) / det, w = ((B[0] - A[0]) * (Y - A[1]) - (X - A[0]) * (B[1] - A[1])) / det, u = 1 - v - w, d = 0;
      if (u < 0 || v < 0 || w < 0) { d = 1e9; const P = [A, B, C]; let U = [0, 0, 0]; for (let e = 0; e < 3; e++) { const p = P[e], q = P[(e + 1) % 3], ex = q[0] - p[0], ey = q[1] - p[1], t = Math.max(0, Math.min(1, ((X - p[0]) * ex + (Y - p[1]) * ey) / (ex * ex + ey * ey || 1))), g = Math.hypot(X - p[0] - ex * t, Y - p[1] - ey * t); if (g < d) { d = g; U = [0, 0, 0]; U[e] = 1 - t; U[(e + 1) % 3] = t; } } [u, v, w] = U; }
      if (d < best[k]) { best[k] = d; tri[k] = i; bar[k * 3] = u; bar[k * 3 + 1] = v; bar[k * 3 + 2] = w; } } }
  for (let k = 0; k < W * H; k++) if (tri[k] >= 0) each(k % W, (k / W) | 0, tri[k], bar[k * 3], bar[k * 3 + 1], bar[k * 3 + 2]);
}
