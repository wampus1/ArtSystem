// inktool/ink.mjs: a small ink-illustration engine that writes SVG.
// The rule it is built on: every mark is a FILLED, TAPERED shape made by a brush, never an SVG stroke.
// Colours are tokens ({{k}} outline ink, {{v0}}..{{v4}} dark to light, {{acc}} accent) that the
// module swaps for a scene's palette, so one drawing serves every palette.

// ------------------------------------------------------------------ numbers
export function rng(seed) {                       // mulberry32: the same seed draws the same picture
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.range = (a, b) => a + r() * (b - a);
  r.pick = (arr) => arr[Math.floor(r() * arr.length)];
  r.sign = () => (r() < 0.5 ? -1 : 1);
  return r;
}
const fade = (t) => t * t * (3 - 2 * t);
export function noise1(seed) {                    // smooth value noise, -1..1
  const r = rng(seed), v = Array.from({ length: 512 }, () => r() * 2 - 1);
  return (x) => { const i = Math.floor(x), f = fade(x - i); const a = v[((i % 512) + 512) % 512], b = v[(((i + 1) % 512) + 512) % 512]; return a + (b - a) * f; };
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ paths
// Catmull-Rom through control points, resampled every `step` pixels.
export function spline(ctrl, step = 3) {
  if (ctrl.length < 2) return ctrl.slice();
  const P = [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]], out = [];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = 0; j < n; j++) {
      const t = j / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push(ctrl[ctrl.length - 1]);
  return out;
}
export function normals(pts) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  });
}
export function lengths(pts) {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return L;
}
export function spiralPts(cx, cy, r, turns, start = 0, flat = 1, dir = 1) {
  const out = [], n = Math.round(turns * 28);
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = start + dir * t * turns * Math.PI * 2, rr = r * (1 - t) ** 1.15;
    out.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * flat]);
  }
  return out;
}

// ------------------------------------------------------------------ the brush
// pts: a dense centre line. Returns SVG path data of the filled outline.
// w: width; taperIn / taperOut: share of the length that swells and thins; press: pressure wobble;
// rough: how much the two edges shake on their own (dry ink); min: thinnest share of w.
export function brush(pts, o = {}) {
  const { w = 3, taperIn = 0.15, taperOut = 0.35, press = 0.25, rough = 0.12, min = 0.08, seed = 1, prec = 1 } = o;
  if (pts.length < 2) return '';
  const N = normals(pts), L = lengths(pts), total = L[L.length - 1] || 1;
  const nz = noise1(seed), ez = noise1(seed + 77);
  const left = [], right = [];
  for (let i = 0; i < pts.length; i++) {
    const t = L[i] / total;
    let k = 1;
    if (taperIn > 0 && t < taperIn) k = Math.min(k, fade(t / taperIn));
    if (taperOut > 0 && t > 1 - taperOut) k = Math.min(k, fade((1 - t) / taperOut));
    const width = w * Math.max(min, k) * (1 + press * nz(L[i] / 18));
    const hl = width / 2 * (1 + rough * ez(L[i] / 6)), hr = width / 2 * (1 + rough * ez(L[i] / 6 + 40));
    left.push([pts[i][0] + N[i][0] * hl, pts[i][1] + N[i][1] * hl]);
    right.push([pts[i][0] - N[i][0] * hr, pts[i][1] - N[i][1] * hr]);
  }
  return pathOf(left.concat(right.reverse()), prec, o.minD);
}
// Path data, small: drop points closer than minD, then write each step relative to the last.
export function pathOf(ring, prec = 1, minD) {
  const md = minD ?? (prec ? 0.8 : 1.6), m = Math.pow(10, prec);
  const q = (n) => Math.round(n * m);
  const pts = [];
  for (const p of ring) {
    const last = pts[pts.length - 1];
    if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < md) continue;
    pts.push(p);
  }
  if (pts.length < 3) return '';
  const fmt = (v) => { const s = (v / m).toFixed(prec).replace(/^(-?)0\./, '$1.').replace(/\.?0+$/, (z) => (z.includes('.') ? '' : z)); return s === '' || s === '-' || s === '-0' ? '0' : s; };
  let x = q(pts[0][0]), y = q(pts[0][1]), d = 'M' + fmt(x) + ' ' + fmt(y) + 'l';
  for (let i = 1; i < pts.length; i++) {
    const nx = q(pts[i][0]), ny = q(pts[i][1]), dx = nx - x, dy = ny - y;
    d += fmt(dx) + (dy < 0 ? '' : ' ') + fmt(dy) + ' ';
    x = nx; y = ny;
  }
  return d.trim() + 'z';
}
// a quick brush mark through control points
export function mark(ctrl, o = {}) { return brush(spline(ctrl, o.step || 2.5), o); }

// ------------------------------------------------------------------ an SVG being drawn
export class Ink {
  constructor(w, h, prec = 1) {
    this.w = w; this.h = h; this.prec = prec; this.defs = []; this.ids = 0; this.box = [Infinity, Infinity, -Infinity, -Infinity];
    // a rig: bones the drawing can be bound to. Marks go into layers; each layer belongs to one bone (or none).
    this.bones = []; this.cur = null; this.layers = []; this.parts = null; this.layer(null);
  }
  id(p = 'i') { return p + (this.ids++).toString(36); }
  // the drawing's extent, kept as marks are made, so a picture can be fitted to a keyline afterwards
  track(pts, pad = 0) {
    for (const b of [this.box, this.lay.box]) for (const [x, y] of pts) { b[0] = Math.min(b[0], x - pad); b[1] = Math.min(b[1], y - pad); b[2] = Math.max(b[2], x + pad); b[3] = Math.max(b[3], y + pad); }
    return this;
  }

  // ---- the rig. A bone is a pivot that turns, carrying everything bound to it and its child bones:
  //   const b = ink.bone({ pivot: [x, y], parent, amp, freq });  ink.on(b, () => { ...draw... });
  // amp: how far it sways (radians); freq: how fast (cycles a second); stiff: how much a gust moves it.
  // ink.svg() still gives the still picture; ink.rig() gives the layers and bones for an animator.
  bone(o) {
    const b = { id: this.bones.length, parent: o.parent === undefined ? this.cur : o.parent, pivot: o.pivot.map((v) => +v.toFixed(1)),
      amp: o.amp ?? 0.01, freq: o.freq ?? 0.15, phase: o.phase ?? 0, gust: o.gust ?? 1, par: o.par ?? 0 };
    this.bones.push(b); return b.id;
  }
  on(bone, fn) { const prev = this.cur; this.cur = bone; this.layer(bone); fn(); this.cur = prev; this.layer(prev); return this; }
  layer(bone) {                                   // consecutive marks on the same bone share a layer
    let last = this.layers[this.layers.length - 1];
    if (last && last.bone === bone) return;
    if (last && !last.parts.length) { this.layers.pop(); last = this.layers[this.layers.length - 1]; }
    if (last && last.bone === bone) { this.lay = last; this.parts = last.parts; return; }
    this.lay = { bone, parts: [], box: [Infinity, Infinity, -Infinity, -Infinity] };
    this.layers.push(this.lay); this.parts = this.lay.parts;
  }
  rig(pad = 6) {
    // each layer carries only the definitions it uses (and what those use): a forest has hundreds of joins,
    // each with a mask of its own, and every layer carrying all of them made the pictures huge to decode
    const owner = new Map();                       // id -> the def string that defines it
    this.defs.forEach((d) => { for (const m of d.matchAll(/\bid='([^']+)'/g)) owner.set(m[1], d); });
    const defsFor = (text) => {
      const use = new Set(), todo = [text];
      while (todo.length) for (const m of todo.pop().matchAll(/url\(#([^)]+)\)/g)) { const d = owner.get(m[1]); if (d && !use.has(d)) { use.add(d); todo.push(d); } }
      return use.size ? '<defs>' + this.defs.filter((d) => use.has(d)).join('') + '</defs>' : '';
    };
    const layers = this.layers.filter((l) => l.parts.length).map((l) => {
      const defs = defsFor(l.parts.join(''));
      let [x0, y0, x1, y1] = l.box;
      if (l.bone === null || !isFinite(x0)) { x0 = 0; y0 = 0; x1 = this.w; y1 = this.h; }   // still layers fill the picture
      else { x0 = Math.floor(x0 - pad); y0 = Math.floor(y0 - pad); x1 = Math.ceil(x1 + pad); y1 = Math.ceil(y1 + pad); }
      const w = x1 - x0, h = y1 - y0;
      return { bone: l.bone, box: [x0, y0, w, h], svg: "<svg xmlns='http://www.w3.org/2000/svg' width='" + w + "' height='" + h + "' viewBox='" + x0 + ' ' + y0 + ' ' + w + ' ' + h + "'>" + defs + l.parts.join('') + '</svg>' };
    });
    return { w: this.w, h: this.h, bones: this.bones, layers };
  }
  path(d, fill, extra = '') { if (d) this.parts.push("<path d='" + d + "' fill='" + fill + "'" + extra + '/>'); return this; }
  raw(s) { this.parts.push(s); return this; }
  def(s) { this.defs.push(s); return this; }
  group(fn, attrs = '') { this.parts.push('<g' + (attrs ? ' ' + attrs : '') + '>'); fn(); this.parts.push('</g>'); return this; }
  stroke(ctrl, fill, o = {}) { this.track(ctrl, (o.w || 3) / 2); return this.path(mark(ctrl, { prec: this.prec, ...o }), fill, o.op ? " fill-opacity='" + o.op + "'" : ''); }
  line(pts, fill, o = {}) { this.track(pts, (o.w || 3) / 2); return this.path(brush(pts, { prec: this.prec, ...o }), fill, o.op ? " fill-opacity='" + o.op + "'" : ''); }
  poly(pts, fill, extra = '') { this.track(pts); return this.path(pathOf(pts, this.prec, this.prec ? 0.5 : 1), fill, extra); }
  // wrap everything drawn so far in a transform that fits its extent into the box [x, y, w, h], centred
  fit(x, y, w, h) {
    const [x0, y0, x1, y1] = this.box; if (!isFinite(x0)) return this;
    const k = Math.min(w / (x1 - x0), h / (y1 - y0)), tx = x + w / 2 - k * (x0 + x1) / 2, ty = y + h / 2 - k * (y0 + y1) / 2;
    this.parts.unshift("<g transform='translate(" + tx.toFixed(2) + ' ' + ty.toFixed(2) + ') scale(' + k.toFixed(4) + ")'>"); this.parts.push('</g>');
    this.scale = k; return this;
  }
  // a knock-out halo: the drawing's own shape, grown by r and filled with colour, under it
  halo(r, colour, op = 1) {
    const id = this.id('h');
    this.def("<filter id='" + id + "' x='-20%' y='-20%' width='140%' height='140%'><feMorphology in='SourceAlpha' operator='dilate' radius='" + r + "'/><feComponentTransfer><feFuncA type='linear' slope='" + op + "'/></feComponentTransfer><feComponentTransfer><feFuncR type='discrete' tableValues='" + hexF(colour, 0) + "'/><feFuncG type='discrete' tableValues='" + hexF(colour, 1) + "'/><feFuncB type='discrete' tableValues='" + hexF(colour, 2) + "'/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in='SourceGraphic'/></feMerge></filter>");
    this.parts.unshift("<g filter='url(#" + id + ")'>"); this.parts.push('</g>');
    return this;
  }
  svg(extra = '') {
    return "<svg xmlns='http://www.w3.org/2000/svg' width='" + this.w + "' height='" + this.h + "' viewBox='0 0 " + this.w + ' ' + this.h + "'" + extra + '>' +
      (this.defs.length ? '<defs>' + this.defs.join('') + '</defs>' : '') + this.layers.map((l) => l.parts.join('')).join('') + '</svg>';
  }
}
const hexF = (h, i) => (parseInt(h.slice(1 + i * 2, 3 + i * 2), 16) / 255).toFixed(3);

// ------------------------------------------------------------------ limbs: trunks, branches, roots, vines
// A limb grows from a point along a heading. Curl grows toward the tip, so ends coil like old wood.
// Returns { pts, widths, len } and its children, which the drawer renders back to front.
export function growLimb(r, o) {
  const { x, y, ang, len, w, curl = 0.6, curlDir = r.sign(), wander = 0.35, up = 0, step = 6, tipW = 0.08, taperPow = 1.15 } = o;
  const nz = noise1(Math.floor(r() * 1e6));
  const pts = [[x, y]], widths = [w];
  let a = ang, px = x, py = y;
  const n = Math.max(3, Math.ceil(len / step));
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    // total turn of the curl is about 2 radians at curl 1, whatever the length (spread as 4t^3 over the steps)
    a += nz(i * 0.18) * wander * 0.12 * Math.sqrt(step / 6) + curlDir * curl * 2 * 4 * t ** 3 / n;
    if (up) a += Math.sin(-Math.PI / 2 - a) * up * 0.08 * (1 - t);           // trunks keep reaching up
    px += Math.cos(a) * step; py += Math.sin(a) * step;
    pts.push([px, py]);
    widths.push(w * Math.max(tipW, (1 - t) ** taperPow));
  }
  return { pts, widths, len: n * step, ang: a };
}
// body outline of a limb with varying width (no taper rules: the widths say it all)
export function ribbon(pts, widths, prec = 1) {
  const N = normals(pts), left = [], right = [];
  for (let i = 0; i < pts.length; i++) {
    left.push([pts[i][0] + N[i][0] * widths[i] / 2, pts[i][1] + N[i][1] * widths[i] / 2]);
    right.push([pts[i][0] - N[i][0] * widths[i] / 2, pts[i][1] - N[i][1] * widths[i] / 2]);
  }
  return { left, right, N };
}

// Draw a limb as an inked, carved shape:
//   fill (tone), twisted grooves (light lines that wrap round the wood, like rope),
//   hatching on the shadow side, and a heavy brush outline that is thicker in shadow.
// light: direction the light comes from, -1 = from the left, 1 = from the right.
export function drawLimb(ink, r, limb, o) {
  const { fill, line = '{{k}}', groove = '{{v3}}', grooveOp = 0.75, hatch = '{{k}}', outline = 3, grooves = 4, twist = 0.012, light = 1, hatchOn = true, grain = true, from = 0, bodyFrom = 0, fade = null } = o;
  const { pts, widths } = limb;
  const { left, right, N } = ribbon(pts, widths, ink.prec);
  // the body, with a round tip; a grafted limb's body starts inside its parent, faded in (see joinFade)
  const body = () => ink.poly(left.slice(bodyFrom).concat(right.slice(bodyFrom).reverse()), fill);
  if (fade) faded(ink, fade, body); else body();
  const L = lengths(pts);
  // grooves: each is a line at a phase around the trunk; it shows while it faces us (cos > 0)
  if (grain) {
    for (let g = 0; g < grooves; g++) {
      const ph = r() * Math.PI * 2, tw = twist * r.range(0.7, 1.3);
      let seg = [];
      const flush = () => {
        if (seg.length > 5) ink.line(seg, groove, { w: r.range(0.9, 1.9) * Math.max(1, outline / 3), taperIn: 0.3, taperOut: 0.3, press: 0.5, seed: Math.floor(r() * 1e5), op: grooveOp });
        seg = [];
      };
      for (let i = from; i < pts.length; i++) {
        const a = ph + L[i] * tw, u = Math.sin(a);
        if (Math.cos(a) > 0.15 && widths[i] > 5) {
          seg.push([pts[i][0] + N[i][0] * u * widths[i] * 0.42, pts[i][1] + N[i][1] * u * widths[i] * 0.42]);
        } else flush();
      }
      flush();
    }
  }
  // hatching: short strokes from the shadow edge inward
  if (hatchOn) {
    const edge = light > 0 ? right : left, sgn = light > 0 ? 1 : -1;
    for (let i = Math.max(4, from); i < pts.length - 3; i += 2) {
      if (widths[i] < 6 || r() < 0.35) continue;
      const e = edge[i], n = N[i], ln = widths[i] * r.range(0.18, 0.38);
      const tx = pts[i + 1][0] - pts[i][0], ty = pts[i + 1][1] - pts[i][1];
      const end = [e[0] + n[0] * sgn * ln + tx * 1.5, e[1] + n[1] * sgn * ln + ty * 1.5];
      ink.stroke([e, end], hatch, { w: r.range(0.8, 1.6) * Math.max(1, outline / 3), taperIn: 0, taperOut: 0.9, press: 0.2, seed: i, step: 2, op: 0.85 });
    }
  }
  // the outline: the shadow side heavier, both thinning at the tip
  const wl = light > 0 ? outline * 0.65 : outline * 1.35, wr = light > 0 ? outline * 1.35 : outline * 0.65;
  const tin = from ? 0.12 : 0.02;
  ink.line(left.slice(from), line, { w: wl, taperIn: tin, taperOut: 0.25, press: 0.35, rough: 0.2, seed: Math.floor(r() * 1e5) });
  ink.line(right.slice(from), line, { w: wr, taperIn: tin, taperOut: 0.25, press: 0.35, rough: 0.2, seed: Math.floor(r() * 1e5) });
}

// Where a limb leaves its parent: the first point of the limb outside the parent's body
export function exitIndex(child, parent) {
  const { pts } = child;
  for (let j = 0; j < pts.length; j++) {
    let inside = false;
    for (let i = 0; i < parent.pts.length; i++) {
      const q = parent.pts[i];
      if (Math.hypot(pts[j][0] - q[0], pts[j][1] - q[1]) < parent.widths[i] * 0.5) { inside = true; break; }
    }
    if (!inside) return j;
  }
  return pts.length - 1;
}
// where a graft's collar used to start (kept for callers): a little inside the parent's edge
export function graftStart(child, parent) {
  const L = lengths(child.pts), ex = exitIndex(child, parent), back = L[ex] - child.widths[0] * 0.55;
  let s = 0; while (s < ex && L[s] < back) s++;
  return s;
}
// A join with no seam: a limb grows from its parent's centre line, so its body and collar are drawn from there,
// under a mask that is opaque everywhere except over the parent's body, where it fades from clear (round the
// limb's root) to opaque (at the parent's edge). The parent's grain shows through and fades away under the limb;
// nowhere is there a cut edge, and outside the parent the limb is simply itself.
export function joinFade(ink, child, parent) {
  const L = lengths(child.pts), ex = exitIndex(child, parent), w0 = child.widths[0], [cx, cy] = child.pts[0];
  const d = L[ex], r0 = Math.max(w0 * 0.45, d * 0.25), r1 = Math.max(d * 1.02, r0 + w0 * 0.4);
  const g = ink.id('jg'), m = ink.id('jm'), f = (v) => v.toFixed(1), B = "x='-9999' y='-9999' width='29999' height='29999'";
  const pr = ribbon(parent.pts, parent.widths);
  const body = 'M' + pr.left.concat(pr.right.slice().reverse()).map((q) => f(q[0]) + ' ' + f(q[1])).join('L') + 'Z';
  ink.def("<radialGradient id='" + g + "' gradientUnits='userSpaceOnUse' cx='" + f(cx) + "' cy='" + f(cy) + "' r='" + f(r1) + "'>" +
    "<stop offset='" + (r0 / r1).toFixed(3) + "' stop-color='#000' stop-opacity='1'/><stop offset='" + (r0 / r1 + (1 - r0 / r1) * 0.5).toFixed(3) + "' stop-color='#000' stop-opacity='.3'/>" +
    "<stop offset='1' stop-color='#000' stop-opacity='0'/></radialGradient>" +
    "<mask id='" + m + "' maskUnits='userSpaceOnUse' " + B + "><rect " + B + " fill='#fff'/><path d='" + body + "' fill='url(#" + g + ")'/></mask>");
  return "mask='url(#" + m + ")'";
}
// draw fn under a join's fade
export function faded(ink, fade, fn) { ink.group(fn, fade); }
// A graft: where a limb grows out of its parent, a collar of wood that swells at the parent's edge, with a little
// grain crossing the join, all faded in (joinFade), and the limb's outline flowing out of the parent's edge.
// Drawn after (over) the parent.
export function graft(ink, r, child, parent, o) {
  const { fill, line = '{{k}}', groove = '{{v3}}', grooveOp = 0.75, outline = 3, light = 1 } = o;
  const fade = o.fade || joinFade(ink, child, parent);
  const { pts, widths } = child, L = lengths(pts);
  const ex = exitIndex(child, parent), Le = L[ex], sw = widths[0] * 0.65;
  let m = L.findIndex((v) => v >= Math.min(L[L.length - 1] * 0.45, Le + widths[0] * 1.4)); if (m < 4) m = Math.min(pts.length - 1, 4);
  const cp = pts.slice(0, m + 1), cw = cp.map((_, j) => widths[j] * (1 + 0.6 * Math.exp(-(((L[j] - Le - sw * 0.35) / sw) ** 2))));
  const { left, right } = ribbon(cp, cw);
  faded(ink, fade, () => {
    ink.poly(left.concat(right.slice().reverse()), fill);
    const N = normals(cp);
    for (const v of [-0.22, 0.18]) {                   // grain carried across the join
      const gl = cp.map((p, j) => [p[0] + N[j][0] * v * cw[j], p[1] + N[j][1] * v * cw[j]]);
      if (gl.length > 3) ink.line(gl, groove, { w: Math.max(1, outline * 0.45), taperIn: 0.5, taperOut: 0.25, press: 0.4, seed: Math.floor(r() * 1e5), op: grooveOp });
    }
  });
  // the outline from where it leaves the parent's edge, swelling in from nothing so it joins the parent's line
  const wl = light > 0 ? outline * 0.65 : outline * 1.35, wr = light > 0 ? outline * 1.35 : outline * 0.65;
  const s0 = Math.max(0, ex - 1);
  for (const [edge, w] of [[left, wl], [right, wr]]) {
    const seg = edge.slice(s0);
    if (seg.length > 1) ink.line(seg, line, { w, taperIn: 0.55, taperOut: 0, press: 0.3, rough: 0.2, seed: Math.floor(r() * 1e5) });
  }
}

// A whole tree: trunk, roots, branches that coil; drawn back to front.
export function tree(ink, r, o) {
  const { x, base, height, w, lean = 0, depth = 3, roots = 4, style, branchiness = 1, bend = 0.35 } = o;
  const limbs = [];
  const trunk = growLimb(r, { x, y: base + 4, ang: -Math.PI / 2 + lean, len: height, w, curl: bend, wander: 0.6, step: 7, tipW: 0.05, taperPow: 1.25, up: o.up ?? 0.6 });
  // the rig (o.rig = { amp, levels, parent }): the trunk turns at its foot, the first `levels` ranks of
  // branches at the point they leave their parent, each swaying a little more, and a little faster, than the last.
  // Deeper branches and the twiglets ride on the nearest rigged limb.
  const rig = o.rig, on = (b, fn) => (rig ? ink.on(b, fn) : fn());
  trunk.bone = rig ? ink.bone({ pivot: [x, base], parent: rig.parent ?? null, amp: rig.amp, freq: r.range(0.08, 0.13), phase: r() * 6.28 }) : null;
  const grow = (parent, lvl, pw) => {
    if (lvl <= 0) return;
    const n = Math.round(r.range(1, 3) * branchiness);
    for (let k = 0; k < n; k++) {
      const i = Math.floor(parent.pts.length * r.range(0.35, 0.85));
      const p = parent.pts[i], pa = Math.atan2(parent.pts[i + 1 > parent.pts.length - 1 ? i : i + 1][1] - parent.pts[Math.max(0, i - 1)][1], parent.pts[Math.min(parent.pts.length - 1, i + 1)][0] - parent.pts[Math.max(0, i - 1)][0]);
      const side = r.sign();
      const child = growLimb(r, { x: p[0], y: p[1], ang: pa + side * r.range(0.4, 0.95), len: parent.len * r.range(0.3, 0.55), w: parent.widths[i] * r.range(0.38, 0.55),
        curl: r.range(0.3, 1.1), curlDir: side, wander: 0.9, step: 5, tipW: 0.04, taperPow: 1.4 });
      const rank = depth - lvl + 1;
      child.bone = rig && rank <= (rig.levels ?? 1)
        ? ink.bone({ pivot: p, parent: parent.bone, amp: rig.amp * (rig.reach ?? 2.6) ** rank, freq: r.range(0.12, 0.2) * (1 + rank * 0.25), phase: r() * 6.28 })
        : parent.bone;
      child.parent = parent;
      limbs.push({ limb: child, lvl });
      grow(child, lvl - 1);
    }
  };
  grow(trunk, depth);
  const rootLimbs = [];
  for (let k = 0; k < roots; k++) {
    const side = k % 2 ? 1 : -1;
    const a = side > 0 ? r.range(-0.05, 0.5) : Math.PI - r.range(-0.05, 0.5);
    rootLimbs.push(growLimb(r, { x: x + side * w * 0.2, y: base - w * r.range(0.1, 0.5), ang: a, len: w * r.range(1.1, 2.2), w: w * r.range(0.4, 0.6), curl: r.range(0.3, 0.9), curlDir: side, wander: 0.5, step: 5, tipW: 0.05 }));
  }
  // twiglets: fine forked ink at the end of every thin limb, where ink drawings get their lace
  const twiglets = [];
  for (const { limb } of limbs.concat([{ limb: trunk }])) {
    const n = Math.round(r.range(2, 4) * (o.twigs ?? 1));
    for (let k = 0; k < n; k++) {
      const i = Math.floor(limb.pts.length * r.range(0.6, 0.97)), p = limb.pts[i];
      if (!p || limb.widths[i] > 14) continue;
      const pa = Math.atan2(limb.pts[Math.min(limb.pts.length - 1, i + 1)][1] - p[1], limb.pts[Math.min(limb.pts.length - 1, i + 1)][0] - p[0]);
      const t = growLimb(r, { x: p[0], y: p[1], ang: pa + r.sign() * r.range(0.3, 0.9), len: r.range(14, 46) * (o.twigScale ?? 1), w: Math.max(1.2, limb.widths[i] * 0.6), curl: r.range(0.2, 1.4), wander: 1.5, step: 3, tipW: 0.1 });
      t.bone = limb.bone; twiglets.push(t);
      if (r() < 0.5) { const j = Math.floor(t.pts.length * 0.5), q = t.pts[j]; const u = growLimb(r, { x: q[0], y: q[1], ang: pa + r.sign() * r.range(0.4, 1), len: r.range(8, 20) * (o.twigScale ?? 1), w: Math.max(1, t.widths[j] * 0.7), curl: 0.8, wander: 1.5, step: 3, tipW: 0.1 }); u.bone = limb.bone; twiglets.push(u); }
    }
  }
  twiglets.forEach((t) => on(t.bone, () => ink.line(t.pts, style.line || '{{k}}', { w: Math.max(1.1, t.widths[0]), taperIn: 0, taperOut: 0.9, press: 0.3, seed: Math.floor(r() * 1e5) })));
  // back to front: branches (deepest first, and those on one bone together), roots, trunk
  limbs.sort((a, b) => a.lvl - b.lvl || (a.limb.bone ?? -1) - (b.limb.bone ?? -1))
    .forEach(({ limb }) => on(limb.bone, () => {
      limb.fade = joinFade(ink, limb, limb.parent);
      drawLimb(ink, r, limb, { ...style, grooves: Math.max(1, Math.round(style.grooves / 2)), outline: style.outline * 0.8, from: exitIndex(limb, limb.parent), fade: limb.fade });
    }));
  on(trunk.bone, () => {
  rootLimbs.forEach((l) => drawLimb(ink, r, l, { ...style, grooves: 2 }));
  drawLimb(ink, r, trunk, style);
  // a knot or two: a coil cut into the bark
  for (let k = 0; k < (style.knots ?? 1); k++) {
    const i = Math.floor(trunk.pts.length * r.range(0.25, 0.6)), p = trunk.pts[i], rr = trunk.widths[i] * r.range(0.14, 0.22);
    ink.line(spiralPts(p[0] + r.range(-0.15, 0.15) * trunk.widths[i], p[1], rr, 2.3, r() * 6, 1.6), style.line || '{{k}}', { w: Math.max(1.4, style.outline * 0.7), taperIn: 0.1, taperOut: 0.5, press: 0.3, seed: i });
  }
  });
  // grafts, outermost first: each branch's collar over its parent, on the branch's own bone
  limbs.slice().sort((a, b) => b.lvl - a.lvl).forEach(({ limb }) => {
    const w = limb.parent === trunk ? style.outline : style.outline * 0.8;
    on(limb.bone, () => graft(ink, r, limb, limb.parent, { ...style, outline: w, fade: limb.fade }));
  });
  return { trunk, limbs, rootLimbs };
}

// A thorned vine or bramble: thin, coiling, with thorns along it.
export function bramble(ink, r, o) {
  const { x, y, ang, len, w = 4, fill = '{{k}}', thorns = 0.12 } = o;
  const l = growLimb(r, { x, y, ang, len, w, curl: r.range(1.5, 3), curlDir: r.sign(), wander: 1.2, step: 4, tipW: 0.15 });
  const { N } = ribbon(l.pts, l.widths);
  ink.line(l.pts, fill, { w, taperIn: 0.05, taperOut: 0.6, press: 0.3, seed: Math.floor(r() * 1e5) });
  for (let i = 3; i < l.pts.length - 3; i++) {
    if (r() > thorns) continue;
    const s = r.sign(), p = l.pts[i], n = N[i], tl = l.widths[i] * r.range(1.2, 2.2);
    const t = [l.pts[i + 1][0] - p[0], l.pts[i + 1][1] - p[1]];
    ink.poly([[p[0] - t[0] * 0.9, p[1] - t[1] * 0.9], [p[0] + t[0] * 0.9, p[1] + t[1] * 0.9], [p[0] + n[0] * s * tl + t[0] * 1.6, p[1] + n[1] * s * tl + t[1] * 1.6]], fill);
  }
  return l;
}

// ------------------------------------------------------------------ form: shading a shape like an ink illustrator
// These follow pen-and-ink practice and the Winkenbach & Salesin "prioritized stroke texture" idea:
//   * tone comes from where a point sits against the light, not from flat fills;
//   * strokes are added in priority order, so light areas get none, mid tones a few, shadow many
//     ("indication": texture only where the form turns away, the lit side left bare);
//   * hatching on round things follows the contour; on flat things it runs straight;
//   * the outline is heavy in shadow and breaks where light hits ("lost edges");
//   * lines bow and overshoot a little, like a hand (as rough.js does).
// A shape is a closed list of points. light is a unit-ish vector pointing TOWARD the light.

export function centroid(poly) { let x = 0, y = 0; for (const p of poly) { x += p[0]; y += p[1]; } return [x / poly.length, y / poly.length]; }
export function radius(poly, c = centroid(poly)) { let m = 0; for (const p of poly) m = Math.max(m, Math.hypot(p[0] - c[0], p[1] - c[1])); return m || 1; }
// half-extents of a shape, so a tall thin stem shades side to side, not top to bottom
export function extent(poly, c = centroid(poly)) { let x = 1, y = 1; for (const p of poly) { x = Math.max(x, Math.abs(p[0] - c[0])); y = Math.max(y, Math.abs(p[1] - c[1])); } return [x, y]; }
// shadow amount 0 (lit) .. 1 (deep) for a point inside a shape centred at c with half-extents E
// (E may be one number, a radius). Positions are scaled per axis, like a normal on a rounded form.
export function toneAt(p, c, E, light, bias = 0) {
  const [ex, ey] = Array.isArray(E) ? E : [E, E];
  const l = Math.hypot(light[0], light[1]) || 1, ux = (p[0] - c[0]) / ex, uy = (p[1] - c[1]) / ey, ul = Math.hypot(ux, uy);
  const s = ul > 1e-6 ? -(ux * light[0] + uy * light[1]) / l / Math.max(1, ul) * Math.min(1, ul) : 0;
  return clamp((s + 1) / 2 + bias, 0, 1);
}
// how much an edge faces away from the light: from its outward normal (for outlines)
function edgeTone(n, light) { const l = Math.hypot(light[0], light[1]) || 1; return clamp((1 - (n[0] * light[0] + n[1] * light[1]) / l) / 2, 0, 1); }
// cut a polyline into the runs where keep(point, index) holds
export function runs(pts, keep, minLen = 3) {
  const out = []; let cur = [];
  pts.forEach((p, i) => { if (keep(p, i)) cur.push(p); else { if (cur.length >= minLen) out.push(cur); cur = []; } });
  if (cur.length >= minLen) out.push(cur);
  return out;
}
// a hand line between two points: bowed in the middle, sampled densely
export function handLine(a, b, r, bow = 0.04, step = 2) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, n = Math.max(2, Math.ceil(L / step));
  const off = r.range(-1, 1) * bow * L, nx = -dy / L, ny = dx / L, out = [];
  for (let i = 0; i <= n; i++) { const t = i / n, k = 4 * t * (1 - t) * off; out.push([a[0] + dx * t + nx * k, a[1] + dy * t + ny * k]); }
  return out;
}
// straight hatching clipped to a shape: returns segments inside it, a line every gap at angle
export function hatchSegs(poly, angle, gap, r, jitter = 0.25) {
  const c = Math.cos(-angle), s = Math.sin(-angle);
  const rot = poly.map(([x, y]) => [x * c - y * s, x * s + y * c]);
  let y0 = Infinity, y1 = -Infinity; for (const p of rot) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const segs = [], ci = Math.cos(angle), si = Math.sin(angle), back = ([x, y]) => [x * ci - y * si, x * si + y * ci];
  let k = 0;
  for (let y = y0 + gap * 0.5; y < y1; y += gap * (1 + r.range(-jitter, jitter)), k++) {
    const xs = [];
    for (let i = 0; i < rot.length; i++) {
      const a = rot[i], b = rot[(i + 1) % rot.length];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) { const inset = Math.min(gap * 0.4, (xs[i + 1] - xs[i]) * 0.2); segs.push({ k, a: back([xs[i] + inset, y]), b: back([xs[i + 1] - inset, y]) }); }
  }
  return segs;
}
// priority of the k-th line of a texture: the threshold of shadow it needs before it is drawn.
// lines 0,4,8.. come first; 2,6.. next; odd lines only in deep shadow. So tone builds up evenly.
const PRI = [0.42, 0.78, 0.58, 0.86];
export const priority = (k) => PRI[k % 4];

// straight tonal hatching across a shape
export function shadeHatch(ink, r, poly, o = {}) {
  const { light = [-0.6, -0.8], angle = 0.9, gap = 3, w = 1, fill = '{{k}}', op = 0.9, bias = 0, cross = 0.9, seed = 1 } = o;
  const c = centroid(poly), R = extent(poly, c);
  const pass = (ang, extra) => {
    for (const sg of hatchSegs(poly, ang, gap, r)) {
      const pts = handLine(sg.a, sg.b, r, 0.03, 1.5);
      for (let run of runs(pts, (p) => toneAt(p, c, R, light, bias) > priority(sg.k) + extra, 3)) {
        // start heavy at the dark end and lift off toward the light, as a hand hatches
        if (toneAt(run[0], c, R, light) < toneAt(run[run.length - 1], c, R, light)) run = run.slice().reverse();
        ink.line(run, fill, { w: w * r.range(0.85, 1.2), taperIn: 0.04, taperOut: 0.75, press: 0.25, rough: 0.12, seed: seed + sg.k, op });
      }
    }
  };
  pass(angle, 0);
  if (cross < 1) pass(angle + 1.15, cross - 0.42);   // cross-hatching only in the darkest part
}
// contour hatching: rings that shrink toward a point, kept only on the shadow side
export function shadeContour(ink, r, poly, o = {}) {
  const { light = [-0.6, -0.8], rings = 5, w = 1, fill = '{{k}}', op = 0.9, bias = 0, center, seed = 1, spread = 0.85 } = o;
  const c = centroid(poly), R = extent(poly, c), Rr = radius(poly, c), cc = center || [c[0] - light[0] * Rr * 0.15, c[1] - light[1] * Rr * 0.15];
  for (let k = 1; k <= rings; k++) {
    const t = 1 - (k / (rings + 1)) * spread;
    const ring = poly.map((p) => [cc[0] + (p[0] - cc[0]) * t + r.range(-0.3, 0.3), cc[1] + (p[1] - cc[1]) * t + r.range(-0.3, 0.3)]);
    const dense = spline(ring.concat([ring[0]]), 1.5);
    for (const run of runs(dense, (p) => toneAt(p, c, R, light, bias) > priority(k - 1), 6))
      ink.line(run, fill, { w: w * r.range(0.8, 1.15) * (1 - k / (rings + 2) * 0.4), taperIn: 0.25, taperOut: 0.4, press: 0.3, rough: 0.15, seed: seed + k, op });
  }
}
// stipple: dots, thicker where darker (for soft things: caps, moss, fog edges)
export function stipple(ink, r, poly, o = {}) {
  const { light = [-0.6, -0.8], n = 60, size = 0.8, fill = '{{k}}', op = 0.85, bias = 0 } = o;
  const c = centroid(poly), R = extent(poly, c);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of poly) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  let d = '';
  for (let i = 0, made = 0; i < n * 8 && made < n; i++) {
    const p = [r.range(x0, x1), r.range(y0, y1)];
    if (!inside(p, poly)) continue;
    const t = toneAt(p, c, R, light, bias);
    if (r() > t * t * 1.3) continue;
    const s = size * (0.6 + t * 0.8);
    d += 'M' + (p[0] - s).toFixed(1) + ' ' + p[1].toFixed(1) + 'a' + s.toFixed(1) + ' ' + (s * 0.85).toFixed(1) + ' 0 1 0 ' + (2 * s).toFixed(1) + ' 0a' + s.toFixed(1) + ' ' + (s * 0.85).toFixed(1) + ' 0 1 0 ' + (-2 * s).toFixed(1) + ' 0';
    made++;
  }
  if (d) ink.path(d, fill, op < 1 ? " fill-opacity='" + op + "'" : '');
}
export function inside(p, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) ins = !ins;
  }
  return ins;
}
// the outline of a shape: width follows shadow (heavy) and light (thin, broken: lost edges),
// with a faint second pass a hair off, as a quick hand draws twice.
export function outline(ink, r, poly, o = {}) {
  const { light = [-0.6, -0.8], w = 2.4, fill = '{{k}}', lost = 0.16, second = true, seed = 1, min = 0.35, max = 1.25 } = o;
  const c = centroid(poly);
  const ring = spline(poly.concat([poly[0], poly[1]]), 1.5);
  const Nn = normals(ring);
  // outward normals: flip the set if they point inward on average
  let dot = 0; ring.forEach((p, i) => { dot += (p[0] - c[0]) * Nn[i][0] + (p[1] - c[1]) * Nn[i][1]; });
  const out = dot < 0 ? Nn.map(([x, y]) => [-x, -y]) : Nn;
  const tones = out.map((n) => edgeTone(n, light));
  // start the stroke at the most lit point so the break falls there
  let best = 0; tones.forEach((t, i) => { if (t < tones[best]) best = i; });
  const order = ring.map((_, i) => (i + best) % ring.length);
  const rot = order.map((i) => ring[i]), rt = order.map((i) => tones[i]);
  const L = lengths(rot);
  const widths = rot.map((p, i) => w * clamp(0.3 + rt[i] * rt[i] * 1.1, min, max) * (1 + 0.2 * Math.sin(L[i] / 9 + seed)));
  const cut = Math.max(0, Math.min(rot.length - 1, Math.round(rot.length * lost / 2)));
  const body = rot.slice(cut, rot.length - cut), bw = widths.slice(cut, widths.length - cut);
  if (body.length > 3) {
    // a ribbon with tapered ends where the edge is lost in light
    const n = body.length; const tw = bw.map((v, i) => v * fade(Math.min(1, Math.min(i, n - 1 - i) / Math.max(1, n * 0.06))));
    const { left, right } = ribbon(body, tw);
    ink.poly(left.concat(right.reverse()), fill);
  }
  if (second) {
    const off = rot.map(([x, y], i) => [x + Math.sin(i / 11 + seed) * 0.7, y + Math.cos(i / 13 + seed) * 0.7]);
    const half = off.slice(Math.round(off.length * 0.3), Math.round(off.length * 0.75));
    ink.line(half, fill, { w: w * 0.4, taperIn: 0.3, taperOut: 0.3, press: 0.4, seed: seed + 5, op: 0.55 });
  }
}
// a linocut gouge: a pale wedge cut into a dark surface, wide at the start, sharp at the end
export function gouge(ink, a, b, w, fill = '{{v3}}', op = 0.9, seed = 1) {
  const r = rng(seed);
  ink.line(handLine(a, b, r, 0.06, 1), fill, { w, taperIn: 0.05, taperOut: 0.85, press: 0.15, rough: 0.25, seed, op });
}
