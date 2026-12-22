// Drawing a sprite's letter map with strokes instead of typing every row. At 32x32 a map is 900
// letters; at 64x64 it is 4,000, and a language model loses count long before that. It is good at
// naming the points a contour passes through, though. So a sprite block may hold drawing lines:
//
//   a path (10,20) (14,12) (22,10)! ...     smooth closed outline; ! after a point = sharp corner
//   a poly (…) …                             straight-edged outline
//   a limb (12,20,5) (9,30,4) (10,40,6)      tapered tube through the points; third number = half width
//   a oval (cx,cy,rx,ry[,degrees])
//   k line (…) (…) … [w=2]                   smooth stroke, 1 px by default
//   e dot (x,y) …
//   f spikes (x,y,len) (x,y,len) ...         a row of points along a stroke: fur tufts, spines, teeth, feathers
//   -1 path (…) …   +1 line (…) …   =0 …     light and shadow placed by hand: steps relative to the
//                                            engine's tone, or (=N) an exact step of the ramp
//   join (x,y,r) ...                         inside these circles parts of one ramp flow into each other
//   stamp (x,y) + rows                       exact letters; "_" keeps what is there, "." empties
//   . path …                                 the letter "." cuts away
//
// flags: mirror (also draw the mirror image), on=ab (only over those letters: markings, folds),
//        under (only where nothing is drawn yet: far limbs)
//
// The result is an ordinary letter map, so lighting, editing by rows and inspection are the same.

import { ArtError } from "./errors.js";

type Pt = { x: number; y: number; r?: number; ry?: number; a?: number; corner: boolean };
export interface MapLine { text: string; line: number }
const KINDS = ["path", "poly", "limb", "oval", "line", "dot", "spikes"] as const;
const OP = new RegExp(`^(\\S|[+-]\\d|=\\d)\\s+(${KINDS.join("|")})\\b\\s*(.*)$`, "i");
const JOIN = /^join\s+(\(.*)$/i;
const STAMP = /^stamp\s*(\(.*)$/i;

export const isDrawing = (rows: MapLine[]) => rows.some((r) => OP.test(r.text) || STAMP.test(r.text) || JOIN.test(r.text));

function points(src: string, line: number): { pts: Pt[]; rest: string[] } {
  const pts: Pt[] = [], rest: string[] = [];
  const re = /\(([^)]*)\)(!?)|(\S+)/g;
  for (let m; (m = re.exec(src)); ) {
    if (m[3] !== undefined) { rest.push(m[3]); continue; }
    const n = m[1].split(",").map((s) => (s.trim() === "" ? NaN : Number(s)));
    if (n.length < 2 || n.some((v) => !Number.isFinite(v))) throw new ArtError(`line ${line}: "(${m[1]})" is not a point`, { hint: "points look like (12,20); limb points (x,y,half_width); ovals (cx,cy,rx,ry,degrees)" });
    pts.push({ x: n[0], y: n[1], r: n[2], ry: n[3], a: n[4], corner: m[2] === "!" });
  }
  return { pts, rest };
}

/** A smooth curve through the points (Hermite, tangents along the neighbors, no overshoot). */
function spline(p: Pt[], closed: boolean): Pt[] {
  const n = p.length, out: Pt[] = [];
  if (n < 2) return p.slice();
  const seg = closed ? n : n - 1;
  const dir = (a: Pt, b: Pt) => { const d = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [(b.x - a.x) / d, (b.y - a.y) / d]; };
  const tan = (i: number, out_: boolean) => {
    const c = p[i], prev = closed ? p[(i + n - 1) % n] : p[i - 1], next = closed ? p[(i + 1) % n] : p[i + 1];
    if (!prev) return dir(c, next); if (!next) return dir(prev, c);
    if (c.corner) return out_ ? dir(c, next) : dir(prev, c);
    // weight the nearer neighbor more, so a short edge beside a long one does not swing out
    const a = dir(prev, c), b = dir(c, next), la = Math.hypot(c.x - prev.x, c.y - prev.y), lb = Math.hypot(next.x - c.x, next.y - c.y);
    const tx = a[0] * lb + b[0] * la, ty = a[1] * lb + b[1] * la, l = Math.hypot(tx, ty) || 1; return [tx / l, ty / l];
  };
  for (let i = 0; i < seg; i++) {
    const a = p[i], b = p[(i + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y), ta = tan(i, true), tb = tan((i + 1) % n, false), k = Math.max(2, Math.ceil(L * 4));
    for (let q = 0; q < k; q++) {
      const t = q / k, t2 = t * t, t3 = t2 * t, h1 = 2 * t3 - 3 * t2 + 1, h2 = 0.8 * (t3 - 2 * t2 + t), h3 = -2 * t3 + 3 * t2, h4 = 0.8 * (t3 - t2), s = t2 * (3 - 2 * t);
      out.push({ x: h1 * a.x + h2 * L * ta[0] + h3 * b.x + h4 * L * tb[0], y: h1 * a.y + h2 * L * ta[1] + h3 * b.y + h4 * L * tb[1], r: (a.r ?? 0) + ((b.r ?? 0) - (a.r ?? 0)) * s, corner: false });
    }
  }
  if (!closed) out.push(p[n - 1]);
  return out;
}

/** Tones placed by hand, one character per cell: "." none, a digit = that ramp step, i-q = shift by -4..4. */
export const shiftChar = (n: number) => String.fromCharCode(109 + n);
export const toneOf = (c: string): { shift?: number; step?: number } | null => (c === "." ? null : c >= "0" && c <= "9" ? { step: +c } : { shift: c.charCodeAt(0) - 109 });

/** Pointed locks along a stroke, on its left-hand side as you travel (left to right = upward). */
function spikes(pts: Pt[], m: Uint8Array, w: number, h: number, step: number, lean: number, flip: boolean, uneven: boolean) {
  const c = spline(pts, false), sg = flip ? -1 : 1; let run = 0, next = step / 2, k = 0;
  for (let i = 1; i < c.length; i++) {
    const a = c[i - 1], b = c[i], L = Math.hypot(b.x - a.x, b.y - a.y); run += L;
    if (run < next || !L) continue; next += step;
    const tx = (b.x - a.x) / L, ty = (b.y - a.y) / L, nx = ty * sg, ny = -tx * sg, len = (b.r || 3) * (uneven ? [1, 0.6, 0.85, 0.5][k % 4] : 1), hw = step / 2 + 0.3; k++;
    const X = b.x + nx * len + tx * lean * len, Y = b.y + ny * len + ty * lean * len;
    const tri = [{ x: b.x - tx * hw - nx, y: b.y - ty * hw - ny }, { x: b.x + tx * hw - nx, y: b.y + ty * hw - ny }, { x: X, y: Y }];
    const n = Math.ceil(len * 3), p0 = b;
    fill(tri.map((q) => ({ ...q, corner: true })), w, h).forEach((v, j) => { if (v) m[j] = 1; });
    for (let q = 0; q <= n; q++) { const x = Math.round(p0.x + ((X - p0.x) * q) / n), y = Math.round(p0.y + ((Y - p0.y) * q) / n); if (x >= 0 && y >= 0 && x < w && y < h) m[y * w + x] = 1; }
  }
}

function fill(poly: Pt[], w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const xs: [number, number][] = [];
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; if ((a.y <= y) !== (b.y <= y)) xs.push([a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y), b.y > a.y ? 1 : -1]); }
    xs.sort((a, b) => a[0] - b[0]);
    let wind = 0;
    for (let k = 0; k + 1 < xs.length; k++) { wind += xs[k][1]; if (wind) for (let x = Math.max(0, Math.ceil(xs[k][0] - 0.3)); x <= Math.min(w - 1, xs[k + 1][0] + 0.3); x++) m[y * w + x] = 1; }
  }
  // the points name pixels ON the outline: flat tops and tips keep theirs
  for (const q of poly) { const x = Math.round(q.x), y = Math.round(q.y); if (Math.hypot(q.x - x, q.y - y) < 0.3 && x >= 0 && y >= 0 && x < w && y < h) m[y * w + x] = 1; }
  return m;
}

function disc(m: Uint8Array, w: number, h: number, x: number, y: number, r: number) {
  const R = r + 0.25;
  for (let yy = Math.max(0, Math.floor(y - R)); yy <= Math.min(h - 1, Math.ceil(y + R)); yy++) for (let xx = Math.max(0, Math.floor(x - R)); xx <= Math.min(w - 1, Math.ceil(x + R)); xx++) if (Math.hypot(xx - x, yy - y) <= R) m[yy * w + xx] = 1;
}

/** A 1 px stroke without doubled corners. */
function hairline(pts: Pt[], m: Uint8Array, w: number, h: number) {
  const c: [number, number][] = [];
  for (const q of pts) { const x = Math.round(q.x), y = Math.round(q.y), l = c[c.length - 1]; if (!l || l[0] !== x || l[1] !== y) c.push([x, y]); }
  for (let i = 1; i + 1 < c.length; ) { const [a, , b] = [c[i - 1], c[i], c[i + 1]]; if (Math.abs(a[0] - b[0]) === 1 && Math.abs(a[1] - b[1]) === 1) c.splice(i, 1); else i++; }
  for (const [x, y] of c) if (x >= 0 && y >= 0 && x < w && y < h) m[y * w + x] = 1;
}

export function drawMap(lines: MapLine[], w: number, h: number, start?: string[], tones0?: string, size = Math.max(w, h)): { rows: string[]; notes: string[]; tones?: string; joins: number[][] } {
  const map: string[] = start ? start.join("").split("") : new Array(w * h).fill(".");
  const tone: string[] = tones0 ? [...tones0] : new Array(w * h).fill("."), joins: number[][] = [];
  const notes: string[] = [], shapes = new Map<string, Uint8Array[]>();
  for (let li = 0; li < lines.length; li++) {
    const { text, line } = lines[li];
    const jn = JOIN.exec(text);
    if (jn) {
      const { pts, rest } = points(jn[1], line);
      if (!pts.length || pts.some((p) => p.r === undefined)) throw new ArtError(`line ${line}: join takes circles (x,y,r)`);
      for (const p of pts) { joins.push([p.x, p.y, p.r!]); if (rest.includes("mirror")) joins.push([w - 1 - p.x, p.y, p.r!]); }
      continue;
    }
    const st = STAMP.exec(text);
    if (st) {
      const { pts, rest } = points(st[1], line);
      if (!pts.length) throw new ArtError(`line ${line}: stamp needs a corner, e.g. stamp (12,8)`);
      const mir = rest.includes("mirror"); let y = Math.round(pts[0].y), out = 0;
      while (li + 1 < lines.length && !OP.test(lines[li + 1].text) && !STAMP.test(lines[li + 1].text) && !JOIN.test(lines[li + 1].text)) {
        li++;
        [...lines[li].text.replace(/\s+/g, "")].forEach((c, k) => {
          if (c === "_") return;
          const x = Math.round(pts[0].x) + k;
          for (const X of mir ? [x, w - 1 - x] : [x]) if (X >= 0 && y >= 0 && X < w && y < h) { map[y * w + X] = c; tone[y * w + X] = "."; } else out++;
        });
        y++;
      }
      if (out) notes.push(`line ${line}: ${out} cells of the stamp fall outside the ${w}x${h} map`);
      continue;
    }
    const m = OP.exec(text);
    if (!m) throw new ArtError(`line ${line}: "${text.slice(0, 40)}" is neither a drawing line nor part of a stamp`, { hint: `drawing lines: LETTER (or a tone: -1 +1 =0) ${KINDS.join("|")} (x,y) ... [mirror] [on=LETTERS] [under]; or stamp (x,y) followed by rows` });
    const L = m[1], kind = m[2].toLowerCase(), { pts, rest } = points(m[3], line);
    let mirror = false, under = false, on: string | null = null, width = 1, step = 4, lean = 0, flip = false, uneven = false, loose = false;
    for (const f of rest) {
      const wq = /^w(?:idth)?=(\d+(?:\.\d+)?)$/.exec(f);
      if (f === "mirror" || f === "mirror=true") mirror = true; else if (f === "under") under = true;
      else if (/^on=\S+$/.test(f)) on = f.slice(3).replace(/,/g, ""); else if (wq) width = +wq[1];
      else if (/^step=\d+(\.\d+)?$/.test(f)) step = Math.max(2, +f.slice(5)); else if (/^lean=-?\d*\.?\d+$/.test(f)) lean = +f.slice(5);
      else if (f === "flip") flip = true; else if (f === "uneven") uneven = true; else if (f === "loose") loose = true;
      else throw new ArtError(`line ${line}: unknown word "${f}"`, { hint: "flags: mirror, under, on=LETTERS, w=WIDTH (line), step=PX lean=0.5 flip uneven (spikes), loose (limb: no joint where it starts)" });
    }
    const need = { path: 3, poly: 3, limb: 1, oval: 1, line: 2, dot: 1, spikes: 2 }[kind]!;
    if (pts.length < need) throw new ArtError(`line ${line}: ${kind} needs at least ${need} point${need > 1 ? "s" : ""}`);
    let mask: Uint8Array = new Uint8Array(w * h);
    if (kind === "path") mask = fill(spline(pts, true), w, h);
    else if (kind === "poly") mask = fill(pts.map((p, i) => { const q = pts[(i + 1) % pts.length], n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) * 2)); return Array.from({ length: n }, (_, k) => ({ x: p.x + ((q.x - p.x) * k) / n, y: p.y + ((q.y - p.y) * k) / n, corner: false })); }).flat(), w, h);
    else if (kind === "limb") {
      if (pts.some((p) => p.r === undefined)) throw new ArtError(`line ${line}: limb points are (x,y,half_width)`, { hint: "half width 1 = 3 px wide, 2.5 = 6 px wide" });
      // a limb that starts or ends inside the body grows out of it
      if (!loose && L.length === 1 && L !== ".") for (const p of [pts[0], pts[pts.length - 1]]) { const x = Math.round(p.x), y = Math.round(p.y), c = x >= 0 && y >= 0 && x < w && y < h ? map[y * w + x] : "."; if (c !== "." && c !== L) { joins.push([p.x, p.y, p.r! * 0.9 + 1]); if (mirror) joins.push([w - 1 - p.x, p.y, p.r! * 0.9 + 1]); } }
      for (const q of spline(pts, false)) disc(mask, w, h, q.x, q.y, Math.max(0, q.r!));
    } else if (kind === "oval") {
      for (const p of pts) {
        const rx = p.r, ry = p.ry ?? p.r, t = ((p.a ?? 0) * Math.PI) / 180;
        if (!(rx! > 0 && ry! > 0)) throw new ArtError(`line ${line}: oval is (cx,cy,rx,ry) or (cx,cy,rx,ry,degrees)`);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = x - p.x, dy = y - p.y, u = dx * Math.cos(t) + dy * Math.sin(t), v = -dx * Math.sin(t) + dy * Math.cos(t); if ((u / (rx! + 0.25)) ** 2 + (v / (ry! + 0.25)) ** 2 <= 1) mask[y * w + x] = 1; }
      }
    } else if (kind === "line") {
      const c = spline(pts, false);
      if (width <= 1) hairline(c, mask, w, h); else for (const q of c) disc(mask, w, h, q.x, q.y, (width - 1) / 2);
    } else if (kind === "spikes") spikes(pts, mask, w, h, step, lean, flip, uneven);
    else for (const p of pts) { const x = Math.round(p.x), y = Math.round(p.y); if (x >= 0 && y >= 0 && x < w && y < h) mask[y * w + x] = 1; }
    if (mirror) { const c = mask.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (c[y * w + x]) mask[y * w + (w - 1 - x)] = 1; }
    let n = 0, all = 0;
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i]) continue; all++;
      if ((under && map[i] !== ".") || (on && !on.includes(map[i]))) { mask[i] = 0; continue; }
      if (L.length > 1) { if (map[i] !== ".") { tone[i] = L[0] === "=" ? L[1] : shiftChar(Math.max(-4, Math.min(4, +L))); n++; } continue; }
      map[i] = L; tone[i] = "."; n++;
    }
    if (!n) notes.push(`line ${line}: "${text.slice(0, 32)}..." painted nothing${all ? (on ? ` (no ${on} there)` : " (everything there is taken)") : ` (outside the ${w}x${h} map)`}`);
    if (L !== "." && L.length === 1 && !on && (kind === "limb" || kind === "path" || kind === "oval")) { const l = shapes.get(L) ?? []; l.push(mask); shapes.set(L, l); }
  }
  // where two strokes of ONE letter meet, the notch between them is filled: flesh, not two tubes
  for (const [L, ms] of shapes) {
    if (ms.length < 2) continue;
    for (let pass = 0; pass < Math.max(1, Math.round(size / 32)); pass++) {
      const add: number[] = [];
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x; if (map[i] !== ".") continue;
        const s = [i - w, i - w + 1, i + 1, i + w + 1, i + w, i + w - 1, i - 1, i - w - 1].map((j) => map[j] === L);
        if (s.filter(Boolean).length < 5) continue;
        const from = new Set<number>(); [i - w, i + 1, i + w, i - 1].forEach((j) => ms.forEach((q, k) => { if (q[j]) from.add(k); }));
        if (from.size > 1) add.push(i);
      }
      for (const i of add) { map[i] = L; ms.forEach((q) => { q[i] = 1; }); }
    }
  }
  return { rows: Array.from({ length: h }, (_, y) => map.slice(y * w, (y + 1) * w).join("")), notes, joins, tones: tone.some((c) => c !== ".") ? tone.join("") : undefined };
}

/** Enlarge a map k times with smooth contours (block edges become curves). Fixed letters and lone
 *  cells stay solid blocks: an eye must not melt. */
export function enlarge(rows: string[], k: number, solid: (c: string) => boolean): string[] {
  const h = rows.length, w = rows[0].length, at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? "." : rows[y][x]);
  const out: string[] = [];
  for (let Y = 0; Y < h * k; Y++) {
    let r = "";
    for (let X = 0; X < w * k; X++) {
      const fx = (X + 0.5) / k - 0.5, fy = (Y + 0.5) / k - 0.5, cx = Math.round(fx), cy = Math.round(fy), own = at(cx, cy);
      let same = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if ((a || b) && at(cx + a, cy + b) === own) same++;
      if (own !== "." && (solid(own) || same === 0)) { r += own; continue; }
      const wt = new Map<string, number>();
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
        let c = at(cx + a, cy + b); if (c !== "." && solid(c)) c = own;
        const d = (cx + a - fx) ** 2 + (cy + b - fy) ** 2; wt.set(c, (wt.get(c) ?? 0) + Math.exp(-d / 0.75));
      }
      let best = own, bw = (wt.get(own) ?? 0) * 1.04; for (const [c, v] of wt) if (v > bw) { bw = v; best = c; }
      r += best;
    }
    out.push(r);
  }
  return out;
}
