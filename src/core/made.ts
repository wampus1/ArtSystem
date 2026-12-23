// Made things: what a tailor, hatter, smith or potter makes is no lump of flesh. A profile turned around
// an axis (hollow, with a wall, an opening, a rim), and a flat piece cut to an outline (bent, padded, ground).

type P2 = [number, number];
export interface Turned { /** radius and height, from the crown (or the top) to the rim */ line: P2[]; len: number[]; /** half the wall; 0 = solid */ th: number; oval: number; R: number; mid: number; half: number; curl: [number, number, number]; wave: P2; lobes: P2; gaps: { a: number; w: number; y: number; h: number; round: number }[]; bands: { c: string; y0: number; y1: number }[]; up: number; soft: number }
export interface Panel { shape: P2[]; len: number[]; holes: P2[][]; th: number; round: number; bend: P2; puff: number; bevel: number; deep: number; flip: number; /** the spine leans over by so much at its ends */ bow: number; tall: number }
/** Where a point lies on the piece: along it, around it, how far from its edge, along that edge, and whether it is the inside. */
export interface Spot { u: number; v: number; edge: number; along: number; inner: boolean; y: number; a: number }

const hyp = Math.hypot;
/** A smooth line through the points; a point given twice is a corner. */
export function curve(p: P2[], closed: boolean, sharp: boolean, per = 6): P2[] {
  const same = (a: P2, b: P2) => hyp(a[0] - b[0], a[1] - b[1]) < 1e-6, pts: { p: P2; corner: boolean }[] = [];
  for (const q of p) { const l = pts[pts.length - 1]; if (l && same(l.p, q)) l.corner = true; else pts.push({ p: q, corner: sharp }); }
  if (closed && pts.length > 1 && same(pts[0].p, pts[pts.length - 1].p)) { pts.pop(); pts[0].corner = true; }
  const n = pts.length, out: P2[] = [], at = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const b = at(i), c = at(i + 1), a = b.corner ? b : at(i - 1), d = c.corner ? c : at(i + 2), L = hyp(c.p[0] - b.p[0], c.p[1] - b.p[1]);
    if (b.corner && c.corner) { out.push(b.p); continue; }
    const t0 = (k: 0 | 1) => (b.corner ? (c.p[k] - b.p[k]) * 0.8 : ((c.p[k] - a.p[k]) * L) / (L + (hyp(b.p[0] - a.p[0], b.p[1] - a.p[1]) || L))), t1 = (k: 0 | 1) => (c.corner ? (c.p[k] - b.p[k]) * 0.8 : ((d.p[k] - b.p[k]) * L) / (L + (hyp(d.p[0] - c.p[0], d.p[1] - c.p[1]) || L)));
    for (let q = 0; q < per; q++) { const t = q / per, h = (k: 0 | 1) => (2 * t ** 3 - 3 * t * t + 1) * b.p[k] + (t ** 3 - 2 * t * t + t) * t0(k) + (-2 * t ** 3 + 3 * t * t) * c.p[k] + (t ** 3 - t * t) * t1(k); out.push([h(0), h(1)]); }
  }
  if (!closed) out.push(pts[n - 1].p);
  return out;
}
export const lengths = (l: P2[], closed = false) => { const o = [0], n = l.length; for (let i = 1; i < n + (closed ? 1 : 0); i++) o.push(o[i - 1] + hyp(l[i % n][0] - l[i - 1][0], l[i % n][1] - l[i - 1][1])); return o; };
let hitAt = 0, hitSide = 0, hitEnd = false; // along the line, and on which side of it, of the last question
function toLine(l: P2[], len: number[], closed: boolean, x: number, y: number, axis = false): number {
  let d = 1e18, inside = false; const n = l.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) { const a = l[i], b = l[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], wx = x - a[0], wy = y - a[1], t0 = (wx * ex + wy * ey) / (ex * ex + ey * ey || 1), t = Math.max(0, Math.min(1, t0)), q = (wx - ex * t) ** 2 + (wy - ey * t) ** 2;
    if (q < d - 1e-9 && !(axis && i === n - 1)) { d = q; hitEnd = !closed && ((i === 0 && t0 < 0) || (i === n - 2 && t0 > 1)); hitAt = len[i] + t * (len[i + 1] - len[i]); hitSide = ex * wy - ey * wx; }
    if (closed && (a[1] > y) !== (b[1] > y) && x < (ex * (y - a[1])) / ey + a[0]) inside = !inside; }
  d = Math.sqrt(d); return inside ? -d : d;
}
const slot = (g: Turned["gaps"][number], arc: number, y: number) => { const r = Math.min(g.round, g.w, g.h), a = Math.abs(arc) - g.w + r, b = Math.abs(y - g.y) - g.h + r; return hyp(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b)) - r; };
const turnTo = (a: number, b: number) => { let d = (a - b) % 6.28318531; if (d > Math.PI) d -= 6.28318531; if (d < -Math.PI) d += 6.28318531; return d; };
function warp(q: Turned, u: number, v: number, w: number): [number, number, number] {
  const z = w / q.oval, a = Math.atan2(z, u); let r = hyp(u, z), y = v + q.mid;
  if (q.curl[0] || q.curl[1] || q.curl[2] || q.wave[1]) { const k = Math.min(1.3, r / q.R) ** 3, s = Math.sin(a), c = Math.cos(a); y -= k * (q.curl[0] * s * s + (c > 0 ? q.curl[1] : q.curl[2]) * c * c + q.wave[1] * Math.sin(q.wave[0] * a + 0.6 * Math.sin(2 * a + 1))); }
  if (q.lobes[1]) r /= 1 - q.lobes[1] * (1 - Math.abs(Math.cos((q.lobes[0] * a) / 2)) ** 0.7);
  return [r, y, a];
}
export function turnedDist(q: Turned, u: number, v: number, w: number): number {
  const [r, y, a] = warp(q, u, v, w); let d = toLine(q.line, q.len, !q.th, r, y, true);
  let th = q.th; for (const b of q.bands) if (y < b.y0 && y > b.y1) th += q.up;
  d -= th; for (const g of q.gaps) d = Math.max(d, -slot(g, turnTo(a, g.a) * Math.max(q.R * 0.35, r), y));
  return d * q.soft;
}
export function turnedSpot(q: Turned, u: number, v: number, w: number): Spot {
  const [r, y, a] = warp(q, u, v, w); toLine(q.line, q.len, !q.th, r, y); const at = hitAt, all = q.len[q.len.length - 1], inner = q.th > 0 && hitSide < 0 && !(hitEnd && q.line[0][0] >= 0 && (at > 0 || q.line[0][0] > q.R * 0.12)); let edge = q.th ? all - at : 1e9, along = a * q.R;
  if (q.th && q.line[0][0] > q.R * 0.12 && at < edge) edge = at; // open at the top as well
  for (const g of q.gaps) { const arc = turnTo(a, g.a) * Math.max(q.R * 0.35, r), e = slot(g, arc, y); if (e < edge) { edge = e; along = Math.atan2(y - g.y, arc) * (g.w + g.h) / 2; } }
  return { u: at, v: a * q.R, edge, along, inner, y, a };
}
const unbend = (q: Panel, a: number, b: number, n: number): [number, number, number] => { if (q.bend[0]) { const R = q.bend[0], g = Math.sign(R), m = g * n + Math.abs(R); n = g * (hyp(a, m) - Math.abs(R)); a = Math.abs(R) * Math.atan2(a, m); } if (q.bend[1]) { const R = q.bend[1], g = Math.sign(R), m = g * n + Math.abs(R); n = g * (hyp(b, m) - Math.abs(R)); b = Math.abs(R) * Math.atan2(b, m); } a *= q.flip; if (q.bow) a -= q.bow * (b / q.tall) ** 2; return [a, b, n]; };
const outline = (q: Panel, a: number, b: number) => { let d = toLine(q.shape, q.len, true, a, b); for (const h of q.holes) d = Math.max(d, -toLine(h, lengths(h, true), true, a, b)); return d; };
export function panelDist(q: Panel, a0: number, b0: number, n0: number): number {
  const [a, b, n] = unbend(q, a0, b0, n0), e = outline(q, a, b), into = Math.max(0, -e); let t = q.th;
  if (q.puff) { const k = 1 - Math.min(1, into / q.deep); t += q.puff * Math.sqrt(Math.max(0, 1 - k * k)); } if (q.bevel) t = Math.max(0.3, t * Math.min(1, into / q.bevel));
  const x = e + q.round, y = Math.abs(n) - t + q.round; return (hyp(Math.max(x, 0), Math.max(y, 0)) + Math.min(0, Math.max(x, y)) - q.round) * (q.bow ? 0.6 : q.bevel || q.puff || q.bend[0] || q.bend[1] ? 0.75 : 1);
}
export function panelSpot(q: Panel, a0: number, b0: number, n0: number): Spot {
  const [a, b, n] = unbend(q, a0, b0, n0); let e = -toLine(q.shape, q.len, true, a, b), along = hitAt; for (const h of q.holes) { const l = lengths(h, true), d = toLine(h, l, true, a, b); if (d < e) { e = d; along = hitAt; } }
  return { u: -b, v: a, edge: Math.max(0, e), along, inner: n < -q.th * 0.5, y: b, a: 0 };
}
export function turned(line: P2[], o: { thick: number; oval: number; curl: number[]; wave: number[]; lobes: number[]; gaps: number[][]; bands: { c: string; y0: number; y1: number }[]; sharp: boolean; S: number }): { q: Turned; r: [number, number, number] } {
  if (line[0][1] < line[line.length - 1][1]) line = [...line].reverse(); // from the crown to the rim
  const S = o.S, l = curve(line, false, o.sharp).map(([r, h]) => [Math.max(0, r) * S, h * S] as P2), R = Math.max(1, ...l.map((p) => p[0])), solid = o.thick <= 0;
  if (solid) { const a = l[0], b = l[l.length - 1]; if (a[0] > 0.01) l.unshift([0, a[1]]); if (b[0] > 0.01) l.push([0, b[1]]); }
  const th = solid ? 0 : Math.max(0.55, (o.thick * S) / 2), curl = [0, 1, 2].map((k) => (o.curl[k] ?? (k === 2 ? o.curl[1] : 0) ?? 0) * S) as [number, number, number], wave: P2 = [o.wave[0] ?? 0, (o.wave[1] ?? 0) * S], ys = l.map((p) => p[1]), bent = curl.some((v) => v) || !!wave[1], lift = (r: number, a: number) => { const k = Math.min(1.3, r / R) ** 3, s = Math.sin(a), c = Math.cos(a); return k * (curl[0] * s * s + (c > 0 ? curl[1] : curl[2]) * c * c + wave[1] * Math.sin(wave[0] * a + 0.6 * Math.sin(2 * a + 1))); };
  let y0 = Math.min(...ys), y1 = Math.max(...ys); if (bent) { y0 = 1e9; y1 = -1e9; for (const p of l) for (let k = 0; k < 48; k++) { const y = p[1] + lift(p[0], (k * Math.PI) / 24); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } } y0 -= th; y1 += th;
  const q: Turned = { line: l, len: lengths(l, solid), th, oval: o.oval, R, mid: (y0 + y1) / 2, half: (y1 - y0) / 2, curl, wave, lobes: [o.lobes[0] ?? 0, o.lobes[1] ?? 0], gaps: o.gaps.map(([a, w, top, low, round]) => ({ a: (a / 180) * Math.PI, w: ((w / 180) * Math.PI * R) / 2, y: ((top + low) / 2) * S, h: (Math.abs(top - low) / 2) * S, round: (round ?? 3) * S })), bands: o.bands.map((b) => ({ c: b.c, y0: Math.max(b.y0, b.y1) * S, y1: Math.min(b.y0, b.y1) * S })), up: Math.max(0.6, 0.5 * S), soft: Math.min(1, o.oval) * (bent ? 0.72 : 0.92) * (o.lobes[1] ? 0.7 : 1) };
  return { q, r: [R + th, q.half, (R + th) * o.oval] };
}
export function panel(shape: P2[], o: { holes: P2[][]; thick: number; round: number; bend: number[]; puff: number; bevel: number; bow: number; sharp: boolean; flip: boolean; S: number }): { q: Panel; r: [number, number, number]; c: P2 } {
  const S = o.S, f = (l: P2[]) => curve(l, true, o.sharp).map(([a, b]) => [a * S, b * S] as P2), l = f(shape), th = Math.max(0.5, (o.thick * S) / 2), xs = l.map((p) => p[0]), ys = l.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), deep = Math.max(1, Math.min(x1 - x0, y1 - y0) * 0.42), bend: P2 = [(o.bend[0] ?? 0) * S, (o.bend[1] ?? 0) * S];
  const reach = Math.max(Math.abs(x0), Math.abs(x1)), tall = Math.max(Math.abs(y0), Math.abs(y1)), sag = (R: number, w: number) => (R ? Math.min(2 * Math.abs(R), (w * w) / (2 * Math.abs(R))) : 0);
  return { q: { shape: l, len: lengths(l, true), holes: o.holes.map(f), th, round: Math.min(o.round * S, th * 0.9), bend, puff: o.puff * S, bevel: o.bevel * S, deep, flip: o.flip ? -1 : 1, bow: o.bow * S, tall }, r: [reach + Math.abs(o.bow) * S, tall, th + o.puff * S + sag(bend[0], reach) + sag(bend[1], tall)], c: [0, 0] };
}
/** 1 on a stitch of a row that runs `at` from the edge. */
export const stitched = (along: number, off: number, on = 2.2, gap = 1.6) => Math.abs(off) < 0.55 && ((along % (on + gap)) + on + gap) % (on + gap) < on;
export const seamGap = (a: number, n: number, R: number) => { const s = 6.28318531 / n, k = Math.abs((((a % s) + s) % s) - s / 2); return (s / 2 - k) * R; };
/** Points spread over the piece, for fur and plates that grow on it: in its own axes, near its skin. */
export function overTurned(q: Turned, step: number): [number, number, number][] {
  const out: [number, number, number][] = [], all = q.len[q.len.length - 1]; let i = 0;
  for (let g = 0; g * step <= all; g++) { const t = g * step; while (i < q.line.length - 2 && q.len[i + 1] < t) i++; const f = (t - q.len[i]) / (q.len[i + 1] - q.len[i] || 1), a = q.line[i], b = q.line[i + 1], r = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, ex = b[0] - a[0], ey = b[1] - a[1], l = hyp(ex, ey) || 1, R = Math.max(0, r - (ey / l) * q.th), n = Math.max(1, Math.round((6.283 * R) / step)); for (let j = 0; j < n; j++) { const an = (6.283 * (j + (g & 1) * 0.5)) / n; out.push([Math.cos(an) * R, y - q.mid + (ex / l) * q.th, Math.sin(an) * R * q.oval]); } }
  return out;
}
export function overPanel(q: Panel, r: readonly number[], step: number): [number, number, number][] { const out: [number, number, number][] = []; for (let g = 0, b = -r[1]; b <= r[1]; b += step, g++) for (let a = -r[0] + (g & 1 ? step / 2 : 0); a <= r[0]; a += step) for (const n of [-1, 1]) if (panelDist(q, a, b, n * q.th) < r[2] + 1) out.push([a, b, n * r[2]]); return out; }
