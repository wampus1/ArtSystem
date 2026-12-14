// inktool/art.mjs: the pictures of From The Forest, drawn with ink.mjs.
// Each function returns an SVG string with colour tokens ({{k}}, {{v0}}..{{v4}}, {{acc}}).
// Value plan (from the study of the style): far things light and flat, near things dark with heavy
// lines and light grooves; fog between layers; the light comes from behind, high in the middle.
import { Ink, rng, noise1, spline, spiralPts, brush, mark, growLimb, drawLimb, tree, bramble, lerp , ribbon, shadeHatch, shadeContour, stipple, outline, gouge, handLine, centroid, radius, toneAt, runs, extent, priority, pathOf } from './ink.mjs';

const STYLE = {
  far: { fill: '{{v3}}', line: '{{v2}}', groove: '{{v4}}', grooveOp: 0.35, outline: 1.6, grooves: 3, twist: 0.010, hatchOn: false, knots: 0 },
  mid: { fill: '{{v2}}', line: '{{k}}', groove: '{{v3}}', grooveOp: 0.7, outline: 2.6, grooves: 4, twist: 0.012, hatch: '{{v1}}', knots: 1 },
  near: { fill: '{{v0}}', line: '{{k}}', groove: '{{v3}}', grooveOp: 0.85, outline: 6, grooves: 7, twist: 0.009, hatch: '{{k}}', knots: 2 },
};

function grad(ink, id, stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) {
  ink.def("<linearGradient id='" + id + "' x1='" + x1 + "' y1='" + y1 + "' x2='" + x2 + "' y2='" + y2 + "'>" +
    stops.map(([o, c, a]) => "<stop offset='" + o + "' stop-color='" + c + "' stop-opacity='" + a + "'/>").join('') + '</linearGradient>');
}
function rgrad(ink, id, cx, cy, r, stops) {
  ink.def("<radialGradient id='" + id + "' gradientUnits='userSpaceOnUse' cx='" + cx + "' cy='" + cy + "' r='" + r + "'>" +
    stops.map(([o, c, a]) => "<stop offset='" + o + "' stop-color='" + c + "' stop-opacity='" + a + "'/>").join('') + '</radialGradient>');
}

// ground: a lumpy silhouette with grass and brambles, from x0 to x1
function ground(ink, r, o) {
  const { y, amp = 24, fill = '{{k}}', W = ink.w, H = ink.h, tufts = 40, brambles = 8, bias = 0 } = o;
  const nz = noise1(Math.floor(r() * 1e6)), pts = [];
  for (let x = -20; x <= W + 20; x += 12) {
    const edge = bias ? Math.abs(x - W / 2) / (W / 2) : 0;                 // rises toward the sides
    pts.push([x, y + nz(x / 140) * amp - edge * edge * bias]);
  }
  ink.poly(pts.concat([[W + 20, H + 20], [-20, H + 20]]), fill);
  const yAt = (x) => { const i = Math.max(0, Math.min(pts.length - 1, Math.round((x + 20) / 12))); return pts[i][1]; };
  for (let i = 0; i < tufts; i++) {                                           // grass: tapered blades in fans
    const x = r() * W, by = yAt(x) + 3, n = 3 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const h = r.range(14, 46) * (1 + (bias ? Math.abs(x - W / 2) / W : 0)), lean = r.range(-0.6, 0.6);
      ink.stroke([[x + k * 2, by], [x + k * 2 + lean * h * 0.4, by - h * 0.55], [x + k * 2 + lean * h, by - h]], fill, { w: r.range(2, 4), taperIn: 0, taperOut: 0.9, press: 0.2, seed: i * 9 + k });
    }
  }
  for (let i = 0; i < brambles; i++) {
    const side = i % 2 ? 1 : -1, x = side > 0 ? W - r() * W * 0.3 : r() * W * 0.3;
    bramble(ink, r, { x, y: yAt(x) + 4, ang: -Math.PI / 2 + side * r.range(-0.9, 0.3), len: r.range(60, 160), w: r.range(2.5, 5), fill });
  }
  return yAt;
}
// pale mushrooms: the "bone" in the moss. Drawn as an illustrator would:
//   a gaunt stem that bends, a cap with a real profile (bell, dome or shelf), the dark gill
//   fringe under the rim, contour hatching on the shadow side of the cap, cross-hatching down
//   the stem's shadow side, a few pale spots, a heavy broken outline, and a cast shadow.
const LIGHT = [-0.55, -0.85];                    // the light: high, a little left
const closed = (ctrl, step = 1.5) => { const s = spline(ctrl.concat([ctrl[0]]), step); s.pop(); return s; };
function mushroom(ink, r, o) {
  const { x, y, h, cw, kind = 'bell', lean = 0, sc = 1, seed = 1 } = o;
  const rr = rng(seed);
  // the stem: a curve with an S in it; thick bulb at the foot, thin under the cap
  const top = [x + lean * h, y - h];
  const stemC = [[x, y], [x + lean * h * 0.15 + rr.range(-2, 2) * sc, y - h * 0.35], [x + lean * h * 0.7, y - h * 0.75], top];
  const stem = spline(stemC, 1.5), n = stem.length;
  const sw = cw * (kind === 'shelf' ? 0.34 : 0.24);
  const widths = stem.map((_, i) => { const t = i / (n - 1); return sw * (1.35 - t * 0.55 + Math.exp(-t * 9) * 0.6); });
  const N = stem.map((p, i) => { const a = stem[Math.max(0, i - 1)], b = stem[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; });
  const L = stem.map((p, i) => [p[0] + N[i][0] * widths[i] / 2, p[1] + N[i][1] * widths[i] / 2]);
  const R = stem.map((p, i) => [p[0] - N[i][0] * widths[i] / 2, p[1] - N[i][1] * widths[i] / 2]);
  const stemPoly = L.concat(R.slice().reverse());
  // the cast shadow, then the moss it stands in
  ink.raw("<ellipse cx='" + (x + 3 * sc).toFixed(1) + "' cy='" + (y + 1).toFixed(1) + "' rx='" + (cw * 0.9).toFixed(1) + "' ry='" + (2.6 * sc).toFixed(1) + "' fill='{{k}}' fill-opacity='.45'/>");
  ink.poly(stemPoly, '{{v4}}');
  shadeHatch(ink, rr, stemPoly, { light: LIGHT, angle: 0.2, gap: 1.9 * sc, w: 0.6 * sc, bias: 0.22, cross: 0.95, seed });
  outline(ink, rr, stemPoly, { light: LIGHT, w: 1.5 * sc, seed: seed + 2, lost: 0.12 });
  // the cap, in the stem's frame (tilted with the stem's last heading)
  const ang = Math.atan2(stem[n - 1][1] - stem[n - 4][1], stem[n - 1][0] - stem[n - 4][0]) + Math.PI / 2;
  const ca = Math.cos(ang), sa = Math.sin(ang), at = ([u, v]) => [top[0] + u * ca - v * sa, top[1] + u * sa + v * ca];
  // profile: u across (-1..1)*cw, v up (negative); rim droops on bells, lifts on shelves
  const prof = {
    bell:  (u) => -cw * 1.05 * Math.pow(Math.max(0, 1 - u * u), 0.55) * (1 - 0.18 * u * u) ,
    dome:  (u) => -cw * 0.62 * Math.pow(Math.max(0, 1 - u * u), 0.6),
    shelf: (u) => -cw * 0.32 * Math.pow(Math.max(0, 1 - u * u), 0.9) - cw * 0.06,
  }[kind];
  const rim = { bell: cw * 0.18, dome: cw * 0.08, shelf: -cw * 0.05 }[kind];
  const topEdge = [], under = [];
  for (let i = 0; i <= 16; i++) { const u = -1 + i / 8; topEdge.push(at([u * cw, prof(u) + rim * (Math.abs(u) ** 3) + rr.range(-0.4, 0.4) * sc])); }
  for (let i = 15; i >= 1; i--) { const u = -1 + i / 8; under.push(at([u * cw * 0.98, rim * (Math.abs(u) ** 3) - cw * 0.06 * (1 - u * u)])); }
  const cap = topEdge.concat(under);
  // gill fringe: a dark crescent under the rim, ribbed with pale gill lines
  const gill = []; for (let i = 0; i <= 12; i++) { const u = -0.95 + i / 12 * 1.9; gill.push(at([u * cw, rim * (Math.abs(u) ** 3) - cw * 0.04])); }
  for (let i = 12; i >= 0; i--) { const u = -0.95 + i / 12 * 1.9; gill.push(at([u * cw * 0.7, cw * (kind === 'shelf' ? 0.1 : 0.14) * (1 - u * u * 0.5)])); }
  ink.poly(gill, '{{k}}');
  for (let i = 1; i < 9; i++) { const u = -0.85 + i / 9 * 1.7; ink.stroke([at([u * cw * 0.75, cw * 0.1 * (1 - u * u * 0.5)]), at([u * cw * 0.95, rim * (Math.abs(u) ** 3) - cw * 0.02])], '{{v2}}', { w: 0.7 * sc, taperIn: 0.2, taperOut: 0.6, press: 0, seed: i, op: 0.8 }); }
  ink.poly(cap, '{{v4}}');
  // a soft value under the hatching so the cap has a body even at small sizes
  const capC = centroid(cap), capR = extent(cap, capC);
  ink.poly(cap.filter((p) => toneAt(p, capC, capR, LIGHT) > 0.55), '{{v3}}', " fill-opacity='.5'");
  // hatching that runs from the rim up toward the crown, longer and closer where the cap turns away
  for (let i = 0; i <= 26; i++) {
    const u = -0.96 + i / 26 * 1.92 + rr.range(-0.02, 0.02);
    const base = at([u * cw * 0.97, prof(u) * 0.08 + rim * (Math.abs(u) ** 3) - cw * 0.03]);
    const t = toneAt(base, capC, capR, LIGHT, 0.08);
    const reach = (t - priority(i)) * 1.6;                     // how far up the line climbs
    if (reach <= 0.05) continue;
    const pts = []; for (let k = 0; k <= 8; k++) { const f = k / 8 * Math.min(0.85, reach); pts.push(at([u * cw * (1 - f * 0.55), prof(u * (1 - f * 0.55)) * f + rim * (Math.abs(u) ** 3) * (1 - f) - cw * 0.03 * (1 - f)])); }
    ink.line(spline(pts, 1.2), '{{k}}', { w: 0.95 * sc * rr.range(0.85, 1.15), taperIn: 0.04, taperOut: 0.8, press: 0.25, seed: seed + i, op: 0.9 });
  }
  // spots: soft, irregular, a shade off the cap, no outline (outlined dots read as eyes)
  if (kind !== 'shelf') for (let i = 0; i < 5; i++) {
    const u = rr.range(-0.75, 0.6), v = prof(u) * rr.range(0.3, 0.75), s = cw * rr.range(0.05, 0.1) * (1 - Math.abs(u) * 0.4), [px, py] = at([u * cw, v]);
    const blot = []; for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, q = s * rr.range(0.7, 1.2); blot.push([px + Math.cos(a) * q, py + Math.sin(a) * q * 0.7]); }
    ink.poly(spline(blot.concat([blot[0]]), 1), toneAt([px, py], capC, extent(cap, capC), LIGHT) > 0.5 ? '{{v2}}' : '{{v3}}', " fill-opacity='.8'");
  }
  outline(ink, rr, cap, { light: LIGHT, w: 2 * sc, seed: seed + 6, lost: 0.2 });
  // a lit catch along the top of the cap, where the light lands
  const lit = runs(spline(topEdge, 1.5).map((p) => [p[0] + (capC[0] - p[0]) * 0.12, p[1] + (capC[1] - p[1]) * 0.12]), (p) => toneAt(p, capC, capR, LIGHT) < 0.3, 4);
  for (const run of lit) ink.line(run, '#fff', { w: 1.2 * sc, taperIn: 0.4, taperOut: 0.4, seed, op: 0.35 });
}
function mushrooms(ink, r, x, y, n, scale = 1) {
  // a cluster: one tall, the rest smaller and leaning away; drawn back to front, small first
  const kinds = ['bell', 'dome', 'bell', 'shelf', 'dome'];
  const list = [];
  for (let i = 0; i < n; i++) {
    const big = i === 0, h = (big ? r.range(34, 46) : r.range(12, 28)) * scale;
    list.push({ x: x + (big ? 0 : r.sign() * r.range(8, 30)) * scale, y: y + r.range(-2, 3) * scale, h, cw: (big ? r.range(12, 15) : r.range(6, 11)) * scale, kind: r.pick(kinds), lean: (big ? r.range(-0.15, 0.15) : r.range(-0.35, 0.35)), sc: scale, seed: Math.floor(r() * 1e5) });
  }
  list.sort((a, b) => a.h - b.h || a.y - b.y);
  // moss under the cluster: low cushions of curved hairs, dark with a few pale tips
  for (let c = 0; c < 5; c++) {
    const cx = x + r.range(-34, 34) * scale, cy = y + r.range(0, 3) * scale;
    for (let i = 0; i < 9; i++) {
      const mx = cx + r.range(-7, 7) * scale, hh = r.range(2.5, 6.5) * scale, bend = r.range(-3, 3) * scale;
      ink.stroke([[mx, cy], [mx + bend * 0.4, cy - hh * 0.6], [mx + bend, cy - hh]], i % 4 ? '{{k}}' : '{{v3}}', { w: r.range(0.8, 1.5) * scale, taperIn: 0, taperOut: 0.85, press: 0.2, seed: c * 9 + i });
    }
  }
  for (const m of list) mushroom(ink, r, m);
}
// moss hanging from a limb
function hangMoss(ink, r, limb, n, fill = '{{v2}}') {
  // clumps of strands: a few thick ones and hairlines, swaying together, darker where they bunch
  for (let c = 0; c < Math.ceil(n / 4); c++) {
    const p = limb.pts[Math.floor(r.range(0.15, 0.9) * limb.pts.length)], sway = r.range(-14, 14), len0 = r.range(40, 120);
    const k = 3 + Math.floor(r() * 4);
    for (let i = 0; i < k; i++) {
      const dx = r.range(-7, 7), len = len0 * r.range(0.5, 1.05), thick = i < 2;
      const pts = [[p[0] + dx, p[1] - 2], [p[0] + dx + sway * 0.25, p[1] + len * 0.35], [p[0] + dx + sway * 0.7 + r.range(-4, 4), p[1] + len * 0.7], [p[0] + dx + sway, p[1] + len]];
      ink.stroke(pts, thick ? '{{k}}' : fill, { w: thick ? r.range(3, 5) : r.range(1.2, 2.2), taperIn: 0.05, taperOut: 0.85, press: 0.5, rough: 0.3, seed: c * 10 + i });
    }
  }
}

// ------------------------------------------------------------------ the scene behind Voyage
export function backdrop(seed = 3, W = 1920, H = 1080) {
  const r = rng(seed), ink = new Ink(W, H, 0);
  rgrad(ink, 'glow', W / 2, H * 0.28, W * 0.62, [[0, '{{v4}}', 0.75], [0.45, '{{v3}}', 0.35], [1, '{{v1}}', 0]]);
  grad(ink, 'fogA', [[0, '{{v3}}', 0], [1, '{{v3}}', 0.7]]);
  grad(ink, 'fogB', [[0, '{{v2}}', 0], [1, '{{v2}}', 0.6]]);
  rgrad(ink, 'calm', W / 2, H * 0.58, W * 0.34, [[0, '{{v0}}', 0.55], [1, '{{v0}}', 0]]);
  rgrad(ink, 'vig', W / 2, H / 2, W * 0.75, [[0.55, '#000', 0], [1, '#000', 0.75]]);
  ink.raw("<rect width='" + W + "' height='" + H + "' fill='{{v1}}'/><rect width='" + W + "' height='" + H + "' fill='url(#glow)'/>");
  // far: thin pale trees in the glow
  for (let i = 0; i < 11; i++) {
    const x = lerp(120, W - 120, i / 10) + r.range(-60, 60);
    tree(ink, r, { x, base: H * 0.78, height: r.range(H * 0.5, H * 0.8), w: r.range(12, 26), lean: r.range(-0.1, 0.1), depth: 3, roots: 2, style: STYLE.far, branchiness: 1, bend: r.range(0.1, 0.4), twigScale: 0.8 });
  }
  ink.raw("<rect y='" + H * 0.35 + "' width='" + W + "' height='" + H * 0.5 + "' fill='url(#fogA)'/>");
  ground(ink, r, { y: H * 0.8, amp: 14, fill: '{{v2}}', tufts: 30, brambles: 0 });
  // middle: darker trees, kept out of the middle third so the story has calm behind it
  const midX = [180, 330, 520, 1400, 1590, 1760];
  midX.forEach((x0) => tree(ink, r, { x: x0 + r.range(-40, 40), base: H * 0.88, height: r.range(H * 0.7, H * 1.0), w: r.range(36, 70), lean: r.range(-0.15, 0.15), depth: 3, roots: 3, style: STYLE.mid, bend: r.range(0.15, 0.5) }));
  ink.raw("<rect y='" + H * 0.5 + "' width='" + W + "' height='" + H * 0.5 + "' fill='url(#fogB)'/>");
  ink.raw("<rect width='" + W + "' height='" + H + "' fill='url(#calm)'/>");
  // near: two great twisted trunks framing the screen, branches arching in over the top
  const L = tree(ink, r, { x: 90, base: H + 30, height: H * 1.25, w: 210, lean: 0.06, depth: 2, roots: 4, style: STYLE.near, bend: 0.35, branchiness: 1, twigScale: 1.6 });
  const R = tree(ink, r, { x: W - 80, base: H + 30, height: H * 1.25, w: 190, lean: -0.07, depth: 2, roots: 4, style: STYLE.near, bend: 0.35, branchiness: 1, twigScale: 1.6 });
  // arching limbs from each trunk toward the middle, coiling at the ends
  for (const [T, side] of [[L, 1], [R, -1]]) {
    for (let k = 0; k < 2; k++) {
      const p = T.trunk.pts[Math.floor(T.trunk.pts.length * (0.55 + k * 0.17))];
      const limb = growLimb(r, { x: p[0], y: p[1], ang: side > 0 ? -0.3 - k * 0.25 : Math.PI + 0.3 + k * 0.25, len: W * r.range(0.26, 0.36), w: 62 - k * 18,
        curl: r.range(0.5, 1.1), curlDir: side, wander: 0.6, step: 7, tipW: 0.03, taperPow: 1.3 });
      drawLimb(ink, r, limb, { ...STYLE.near, outline: 4.5, grooves: 4 });
      for (let j = 0; j < 5; j++) {               // twigs off the arch
        const q = limb.pts[Math.floor(limb.pts.length * r.range(0.35, 0.95))];
        const t = growLimb(r, { x: q[0], y: q[1], ang: r.range(-2.6, -0.5), len: r.range(30, 90), w: r.range(4, 9), curl: r.range(0.4, 1.4), wander: 1.2, step: 4, tipW: 0.08, taperPow: 1.3 });
        ink.line(t.pts, '{{k}}', { w: t.widths[0], taperIn: 0, taperOut: 0.9, press: 0.3, seed: j });
      }
      hangMoss(ink, r, limb, 16, '{{v3}}');
    }
  }
  const yAt = ground(ink, r, { y: H * 0.965, amp: 22, fill: '{{k}}', tufts: 70, brambles: 16, bias: 80 });
  mushrooms(ink, r, 300, yAt(300) + 6, 4, 2.3);
  mushrooms(ink, r, W - 330, yAt(W - 330) + 6, 3, 2);
  mushrooms(ink, r, 560, yAt(560) + 8, 2, 1.2);
  ink.raw("<rect width='" + W + "' height='" + H + "' fill='url(#vig)'/>");
  return ink.svg(" preserveAspectRatio='xMidYMax slice'");
}

// ------------------------------------------------------------------ the strip: a band of the same woods
export function band(seed = 5, W = 1600, H = 72) {
  const r = rng(seed), ink = new Ink(W, H, 1);
  for (let i = 0; i < 16; i++) {
    const x = i * 100 + r.range(-30, 30);
    const l = growLimb(r, { x, y: H + 6, ang: -Math.PI / 2 + r.range(-0.1, 0.1), len: H + 20, w: r.range(5, 12), curl: 0.2, wander: 0.6, step: 4, tipW: 0.6 });
    drawLimb(ink, r, l, { ...STYLE.far, outline: 0.9, grooves: 1 });
  }
  for (let i = 0; i < 7; i++) {
    const x = i * 240 + r.range(0, 120);
    const l = growLimb(r, { x, y: H + 6, ang: -Math.PI / 2 + r.range(-0.12, 0.12), len: H + 30, w: r.range(14, 30), curl: 0.3, wander: 0.7, step: 4, tipW: 0.7 });
    drawLimb(ink, r, l, { ...STYLE.near, outline: 2.2, grooves: 3, twist: 0.03 });
  }
  ground(ink, r, { y: H - 8, amp: 4, fill: '{{k}}', tufts: 120, brambles: 0, W, H });
  return ink.svg(" preserveAspectRatio='none'");
}

// ------------------------------------------------------------------ a frame of lashed branches (9-slice, 32 a side)
// Four barked sticks, one a side, crossing at the corners and bound there with cord, their cut ends
// showing growth rings. The middle 32 of each side repeats, so every mark along a stick is drawn
// from a pattern that repeats every 32 pixels (the same seed each period), and the seams vanish.
export function frame(seed = 2) {
  const S = 96, P = 32, ink = new Ink(S, S, 1);
  const LIGHT = [-0.55, -0.85];
  const TAU = Math.PI * 2;
  const cy = (x) => 13 + Math.sin(x / P * TAU) * 0.9 + Math.sin(x / P * TAU * 2 + 1) * 0.35;   // centre line
  const wd = (x) => 12 + Math.sin(x / P * TAU + 2) * 1.3;                                       // thickness
  // one stick along the top, x from x0 to x1, in local space; `shadeDown` says which side faces away from light
  const stick = (x0, x1, shadeDown) => {
    const top = [], bot = [];
    for (let x = x0; x <= x1; x += 1) { top.push([x, cy(x) - wd(x) / 2]); bot.push([x, cy(x) + wd(x) / 2]); }
    ink.poly(top.concat(bot.slice().reverse()), '{{v2}}');
    // bark grain: continuous lines down the whole stick, broken where a periodic gap function says,
    // so the repeating tiles share them and no bead pattern shows. Brush noise is off (it is not periodic).
    const per = (x, n, ph) => Math.sin(x / P * TAU * n + ph);
    for (let g = 0; g < 4; g++) {
      const v = [-0.3, -0.08, 0.12, 0.32][g], ph = g * 1.7;
      let run = [];
      const flush = () => { if (run.length > 4) ink.line(run, '{{k}}', { w: g === 1 || g === 2 ? 1.1 : 0.8, taperIn: 0.35, taperOut: 0.35, press: 0, rough: 0, seed: g, op: 0.85 }); run = []; };
      for (let x = x0 + 4; x <= x1 - 4; x += 1) {
        if (per(x, 1, ph) + 0.5 * per(x, 3, ph * 2) > 0.55) { flush(); continue; }
        run.push([x, cy(x) + v * wd(x) + 0.5 * per(x, 2, ph)]);
      }
      flush();
    }
    // lit cuts on the light side, and shadow hatching on the dark side, both periodic
    for (let k = Math.floor(x0 / P) - 1; k <= Math.ceil(x1 / P); k++) {
      const r = rng(seed * 100 + 7), ox = k * P;                 // identical every period
      const inRange = (x) => x > x0 + 3 && x < x1 - 3;
      for (let g = 0; g < 2; g++) {
        const a = ox + r.range(0, P), v = shadeDown ? -0.3 : 0.3;
        if (inRange(a) && inRange(a + 7)) gouge(ink, [a, cy(a) + v * wd(a)], [a + r.range(5, 8), cy(a) + v * wd(a) + r.range(-0.6, 0.6)], 1.4, '{{v4}}', 0.45, g + 11);
      }
      for (let h = 0; h < 10; h++) {
        const a = ox + h * (P / 10) + r.range(-0.6, 0.6);
        if (!inRange(a)) continue;
        const e = cy(a) + (shadeDown ? 1 : -1) * wd(a) / 2, l = r.range(2.2, 4.6) * (shadeDown ? -1 : 1);
        ink.stroke([[a, e], [a + 1.2, e + l]], '{{k}}', { w: 0.85, taperIn: 0, taperOut: 0.8, press: 0, seed: h });
      }
    }
    // knots only near the ends, inside the corner tiles, which do not repeat
    for (const kx of [x0 + 22, x1 - 20]) {
      ink.raw("<ellipse cx='" + kx + "' cy='" + (cy(kx) + 0.5).toFixed(1) + "' rx='3' ry='1.9' fill='{{v1}}' stroke='{{k}}' stroke-width='1.1'/>");
      ink.line(spiralPts(kx, cy(kx) + 0.5, 2, 1.2, 0, 0.6, 1), '{{k}}', { w: 0.8, taperIn: 0, taperOut: 0.6, seed: 5 });
    }
    // the outline: periodic widths, heavy on the shadow side, thin on the lit side
    const edge = (pts, heavy) => {
      const ws = pts.map(([x]) => (heavy ? 2.6 : 1.1) * (1 + 0.25 * Math.sin(x / P * TAU * 3 + (heavy ? 1 : 2))));
      const { left, right } = ribbon(pts, ws);
      ink.poly(left.concat(right.reverse()), '{{k}}');
    };
    edge(top, !shadeDown); edge(bot, shadeDown);
    // cut ends: a pale disc with growth rings, at both ends
    for (const ex of [x0, x1]) {
      const ey = cy(ex), rx = 2.4, ry = wd(ex) / 2 - 0.5;
      ink.raw("<ellipse cx='" + ex + "' cy='" + ey.toFixed(1) + "' rx='" + rx + "' ry='" + ry.toFixed(1) + "' fill='{{v2}}' stroke='{{k}}' stroke-width='1.5'/>");
      ink.raw("<ellipse cx='" + ex + "' cy='" + ey.toFixed(1) + "' rx='" + (rx * 0.55).toFixed(1) + "' ry='" + (ry * 0.55).toFixed(1) + "' fill='none' stroke='{{k}}' stroke-width='.6' stroke-opacity='.6'/>");
    }
  };
  // the four sides, each in its own turned space; the shadow side follows the one light
  const sides = [[0, 0], [90, 1], [180, 2], [270, 3]];
  const order = [0, 2, 1, 3];                         // across the top and bottom first, then the uprights over them
  for (const i of order) {
    const [deg] = sides[i], a = deg * Math.PI / 180;
    const down = [-Math.sin(a), Math.cos(a)];          // local +y in page space
    const shadeDown = down[0] * -LIGHT[0] + down[1] * -LIGHT[1] > 0;
    ink.group(() => stick(3, S - 3, shadeDown), "transform='rotate(" + deg + " 48 48)'");
  }
  // lashing at each corner: cord wound across the joint both ways, bowed as it wraps the wood
  for (const [cx, cyy] of [[13, 13], [S - 13, 13], [S - 13, S - 13], [13, S - 13]]) {
    const r = rng(cx * 3 + cyy);
    const wrap = (a, b, k) => {
      const pts = handLine(a, b, r, 0.12, 0.8);
      ink.line(pts, '{{k}}', { w: 3.4, taperIn: 0.08, taperOut: 0.08, press: 0, rough: 0.1, seed: k });
      ink.line(pts, '{{v3}}', { w: 1.8, taperIn: 0.15, taperOut: 0.15, press: 0.2, seed: k + 5 });
      ink.line(pts.slice(2, -3).map(([x, y]) => [x - 0.4, y - 0.5]), '{{v4}}', { w: 0.6, taperIn: 0.3, taperOut: 0.3, seed: k + 9, op: 0.8 });
    };
    for (let k = -1; k <= 1; k++) wrap([cx - 7.5 + k * 2.6, cyy - 7.5 - k * 2.6 * 0], [cx + 7.5 + k * 2.6 * 0, cyy + 7.5 - k * 2.6], k + 20);
    for (let k = -1; k <= 1; k += 2) wrap([cx + 7.5 + k * 2.2, cyy - 7.5 + k * 2.2], [cx - 7.5 + k * 2.2, cyy + 7.5 + k * 2.2], k + 40);
  }
  return ink.svg();
}

// ------------------------------------------------------------------ a thorned twig for the top of a panel
export function twig(seed = 4) {
  const W = 240, H = 46, ink = new Ink(W, H, 1), r = rng(seed);
  const main = spline([[4, 32], [60, 22], [120, 30], [180, 20], [214, 22]], 2);
  ink.line(main, '#050505', { w: 6, taperIn: 0.05, taperOut: 0.25, press: 0.3, seed: 1 });
  ink.line(main.slice(0, -10), '{{v3}}', { w: 1.2, taperIn: 0.2, taperOut: 0.3, press: 0.4, seed: 2, op: 0.6 });
  // the coil starts where the stem ends, so they are one line
  const end = main[main.length - 1], cx = 224, cy = 15, a0 = Math.atan2(end[1] - cy, end[0] - cx), r0 = Math.hypot(end[0] - cx, end[1] - cy);
  ink.line(spiralPts(cx, cy, r0, 1.6, a0, 1, 1), '#050505', { w: 4, taperIn: 0, taperOut: 0.75, press: 0.2, seed: 3 });
  for (const [x, up] of [[40, 1], [78, -1], [110, 1], [150, -1], [176, 1]]) {
    const i = Math.round(x / W * main.length), p = main[Math.min(main.length - 1, i)];
    ink.poly([[p[0] - 4, p[1]], [p[0] + 4, p[1]], [p[0] + up * 2 + 5, p[1] - up * r.range(8, 12)]], '#050505');
  }
  for (let k = 0; k < 3; k++) {                                  // moss
    const x = 70 + k * 45, p = main[Math.round(x / W * main.length)];
    ink.stroke([p, [p[0] + 2, p[1] + 8], [p[0] - 1, p[1] + 14]], '{{v2}}', { w: 2, taperIn: 0, taperOut: 0.9, seed: k + 5 });
  }
  return ink.svg();
}

// ------------------------------------------------------------------ a divider: a thorned vine between turns
export function divider(seed = 6) {
  const W = 600, H = 28, ink = new Ink(W, H, 1), r = rng(seed);
  const pts = []; for (let x = 10; x <= W - 10; x += 6) pts.push([x, H / 2 + Math.sin(x / 47) * 3.5 + Math.sin(x / 13) * 1]);
  ink.line(pts, '#050505', { w: 3.2, taperIn: 0.25, taperOut: 0.25, press: 0.3, seed: 2 });
  ink.line(pts.slice(8, -8), '{{v3}}', { w: 0.9, taperIn: 0.3, taperOut: 0.3, press: 0.3, seed: 3, op: 0.5 });
  for (let x = 40; x < W - 40; x += r.range(26, 44)) {
    const p = pts[Math.round((x - 10) / 6)], up = r.sign();
    ink.poly([[p[0] - 3, p[1]], [p[0] + 3, p[1]], [p[0] + 3, p[1] - up * r.range(5, 8)]], '#050505');
  }
  ink.line(spiralPts(W / 2, H / 2, 8, 1.6, 0, 1, 1), '#050505', { w: 2.6, taperIn: 0, taperOut: 0.6, seed: 9 });
  return ink.svg(" preserveAspectRatio='none'");
}

// ------------------------------------------------------------------ icons for conditions
// 48 x 48. Each is a small shaded OBJECT, not a flat symbol: fill, tone from the one light
// (contour hatching on round things, straight hatching on flat ones), a lit catch, and a heavy
// outline that breaks on the lit side. Silhouettes stay bold so they read at 18 px.
// {{acc}} where the scene's colour belongs; blood is #b3121c in every palette; ink #050505.
export function glyphs() {
  const out = {}, K = '#050505', LIGHT = [-0.55, -0.85];
  const closed = (ctrl, step = 1.2) => { const s = spline(ctrl.concat([ctrl[0]]), step); s.pop(); return s; };
  const g = (fn) => { const ink = new Ink(48, 48, 1); fn(ink, rng(7)); return ink.svg(); };
  // a shaded body: fill, tone, outline
  // the shadow crescent: the shape darkened, then lit again offset toward the light, both clipped to it
  const crescent = (ink, poly, fill, k = 0.3, op = 0.5) => {
    const id = ink.id('c'), c = centroid(poly), [ex, ey] = extent(poly, c);
    ink.def("<clipPath id='" + id + "'><path d='" + pathOf(poly, 1, 0.4) + "'/></clipPath>");
    const dx = LIGHT[0] * ex * k, dy = LIGHT[1] * ey * k;
    ink.group(() => {
      ink.poly(poly, K, " fill-opacity='" + op + "'");
      ink.poly(poly.map(([x, y]) => [c[0] + (x - c[0]) * 1.02 + dx, c[1] + (y - c[1]) * 1.02 + dy]), fill);
    }, "clip-path='url(#" + id + ")'");
  };
  const body = (ink, r, poly, fill, o = {}) => {
    ink.poly(poly, fill);
    if (o.crescent !== false) crescent(ink, poly, fill, o.k ?? 0.38);
    if (o.contour !== false) shadeContour(ink, r, poly, { light: LIGHT, rings: o.rings || 4, w: o.hw || 1, fill: K, op: 0.85, bias: o.bias ?? 0, center: o.center, seed: o.seed || 1 });
    if (o.hatch) shadeHatch(ink, r, poly, { light: LIGHT, angle: o.angle ?? 0.8, gap: 2.4, w: 0.9, fill: K, bias: o.bias ?? 0, cross: o.cross ?? 0.9, seed: o.seed || 1 });
    outline(ink, r, poly, { light: LIGHT, w: o.w || 2.8, fill: K, lost: o.lost ?? 0.14, seed: o.seed || 1 });
  };
  const catchLight = (ink, ctrl, w = 1.8, op = 0.85) => ink.stroke(ctrl, '#fff', { w, taperIn: 0.3, taperOut: 0.6, press: 0.2, op });
  // a rough line drawn twice, pale glow under it so it reads on dark ground
  const scratch = (ink, r, ctrl, w, o = {}) => {
    const pts = spline(ctrl, 1.5);
    ink.line(pts, '{{v4}}', { w: w + 3, taperIn: 0.12, taperOut: 0.3, press: 0.15, rough: 0.2, seed: 2, op: o.glow ?? 0.9 });
    ink.line(pts, K, { w, taperIn: 0.18, taperOut: 0.45, press: 0.35, rough: 0.25, seed: 3 });
    ink.line(pts.map(([x, y], i) => [x + Math.sin(i / 5) * 0.8, y + Math.cos(i / 6) * 0.8]), K, { w: w * 0.35, taperIn: 0.3, taperOut: 0.3, seed: 4, op: 0.6 });
  };
  // bleeding: a fat drop, shaded round, with two flecks
  out.drop = g((ink, r) => {
    const d = closed([[24, 4], [29, 14], [35, 25], [35.5, 32], [31, 40], [24, 43], [17, 40], [12.5, 32], [13, 25], [19, 14]]);
    body(ink, r, d, '#b3121c', { rings: 4, seed: 2, center: [21, 29] });
    catchLight(ink, [[18, 26], [17, 31], [19, 36]], 2.4);
    for (const [x, y, s] of [[39, 40, 2.6], [8, 42, 1.8]]) { ink.raw("<circle cx='" + x + "' cy='" + y + "' r='" + s + "' fill='#b3121c' stroke='" + K + "' stroke-width='1.2'/>"); }
  });
  // poison: a small creature's skull (long snout, big sockets), cracked
  out.skull = g((ink, r) => {
    const s = closed([[22, 6], [33, 8], [40, 16], [40, 25], [36, 30], [33, 38], [26, 43], [21, 43], [15, 38], [12, 30], [8, 25], [8, 15], [13, 8]]);
    body(ink, r, s, '{{v4}}', { rings: 3, seed: 3, center: [20, 18] });
    for (const [cx, sgn] of [[16.5, -1], [31.5, 1]]) ink.poly(closed([[cx - 4.5, 19], [cx + 4.5 * sgn * 0 + 4.5, 18], [cx + 4, 25], [cx, 27.5], [cx - 4, 25]]), K);
    ink.stroke([[24, 27], [22, 32], [26, 32]], K, { w: 1.8, taperIn: 0, taperOut: 0.3 });
    for (const x of [19.5, 24, 28.5]) ink.stroke([[x, 36], [x + 0.3, 42]], K, { w: 1.5, taperIn: 0, taperOut: 0.6 });
    ink.stroke([[30, 8], [27, 12], [29, 15], [26, 17]], K, { w: 1.3, taperIn: 0, taperOut: 0.7 });                     // a crack
    catchLight(ink, [[13, 12], [18, 9], [24, 8.5]], 1.6);
    // poison dripping from the jaw, in the scene's colour
    const drip = closed([[27.5, 41], [30, 43], [30.5, 46], [28.5, 47.5], [26.5, 46], [26.5, 43]], 0.8);
    ink.poly(drip, '{{acc}}'); outline(ink, r, drip, { light: LIGHT, w: 1.3, fill: K, lost: 0.2, second: false, seed: 31 });
  });
  // cold: three icicles hanging from a frosted ledge
  out.flake = g((ink, r) => {
    const ledge = closed([[4, 7], [44, 6], [44, 13], [4, 13]]);
    body(ink, r, ledge, '{{v2}}', { contour: false, hatch: true, angle: 0.3, w: 2.4, seed: 4, crescent: false });
    for (const [x, len, w] of [[13, 29, 8], [25, 36, 10], [36, 23, 7]]) {
      const ice = closed([[x - w / 2, 12], [x + w / 2, 12], [x + w * 0.2, 12 + len * 0.6], [x + 0.6, 12 + len], [x - w * 0.25, 12 + len * 0.55]], 1);
      body(ink, r, ice, '{{v4}}', { contour: false, hatch: true, angle: 1.5, bias: 0.1, w: 2.2, seed: x, k: 0.45 });
      catchLight(ink, [[x - w * 0.25, 15], [x - w * 0.12, 12 + len * 0.45]], 1.3, 0.95);
    }
    // snow heaped on the ledge
    const snow = closed([[3, 8], [8, 3.5], [15, 5], [21, 2.5], [30, 4.5], [37, 2.8], [45, 6], [44, 9], [4, 10]]);
    body(ink, r, snow, '#f4fbff', { contour: false, w: 2, lost: 0.25, seed: 41, k: 0.5 });
    for (const [x, y] of [[40, 22], [44, 30], [6, 26]]) ink.raw("<path d='M" + x + ' ' + (y - 3) + 'v6M' + (x - 3) + ' ' + y + "h6' stroke='{{acc}}' stroke-width='1.4' stroke-linecap='round'/>");
  });
  // burning: a flame with a tongue that curls, a hot core, hatched shadow
  out.flame = g((ink, r) => {
    const f = closed([[25, 3], [29, 12], [36, 19], [38, 30], [33, 40], [24, 44], [14, 41], [10, 31], [13, 21], [18, 26], [17, 16], [21, 11], [22, 17]]);
    body(ink, r, f, '{{acc}}', { rings: 3, seed: 5, center: [22, 33] });
    const core = closed([[24, 22], [29, 31], [27, 39], [21, 40], [18, 33], [21, 30]]);
    ink.poly(core, '#fff8e0'); outline(ink, r, core, { light: LIGHT, w: 1.6, fill: K, lost: 0.3, second: false, seed: 6 });
    ink.stroke([[38, 8], [36, 12]], K, { w: 1.6, taperOut: 0.8 }); ink.stroke([[9, 12], [10, 16]], K, { w: 1.4, taperOut: 0.8 });
  });
  // pinned / bound: a stick wrapped with cord
  out.knot = g((ink, r) => {
    const st = closed([[9, 41], [36, 6], [41, 10], [14, 45]]);
    body(ink, r, st, '{{v3}}', { contour: false, hatch: true, angle: 2.2, seed: 7, w: 2.6 });
    for (let k = 0; k < 4; k++) {
      const t = 0.3 + k * 0.12, cx = lerp(11.5, 38.5, t), cy = lerp(43, 8, t);
      const pts = handLine([cx - 7, cy - 4], [cx + 7, cy + 5], r, 0.2, 1);
      ink.line(pts, K, { w: 4.6, taperIn: 0.1, taperOut: 0.1, press: 0.1, seed: k });
      ink.line(pts, '{{acc}}', { w: 2.2, taperIn: 0.2, taperOut: 0.2, press: 0.2, seed: k + 5 });
    }
    scratch(ink, r, [[31, 15], [36, 22], [33, 30], [38, 36]], 2, { glow: 0.6 });   // the loose end
  });
  // stunned: a swirl with a spark either side
  out.spiral = g((ink, r) => {
    const sp = spiralPts(24, 25, 17, 2.3, 3.4, 0.85, 1).reverse();
    ink.line(sp, '{{v4}}', { w: 7.5, taperIn: 0.7, taperOut: 0.05, press: 0.2, seed: 1 });
    ink.line(sp, K, { w: 4.4, taperIn: 0.7, taperOut: 0.05, press: 0.35, rough: 0.2, seed: 2 });
    for (const [x, y, s] of [[40, 9, 5], [8, 40, 4]]) {
      const p = []; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? s * 0.35 : s; p.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); }
      ink.poly(p, '{{acc}}', " stroke='" + K + "' stroke-width='1.3' stroke-linejoin='round'");
    }
  });
  // afraid: two wide pale eyes in a dark that shakes
  out.shake = g((ink, r) => {
    const dark = closed([[5, 22], [12, 10], [24, 7], [37, 10], [44, 22], [38, 36], [24, 41], [10, 36]]);
    ink.poly(dark, K); stipple(ink, r, dark, { light: [0.6, 0.8], n: 40, size: 0.7, fill: '{{v2}}', op: 0.6 });
    for (const cx of [16, 32]) {
      ink.raw("<ellipse cx='" + cx + "' cy='24' rx='6.5' ry='7.5' fill='{{v4}}'/><circle cx='" + (cx + 0.6) + "' cy='25' r='1.7' fill='" + K + "'/>");
      ink.stroke([[cx - 6, 15], [cx, 13], [cx + 6, 15.5]], '{{v4}}', { w: 1.4, taperIn: 0.3, taperOut: 0.5 });
    }
    for (const x of [3, 45]) ink.stroke([[x, 16], [x + (x < 24 ? -1.5 : 1.5), 24], [x, 32]], '{{v4}}', { w: 1.6, taperIn: 0.3, taperOut: 0.3, op: 0.8 });
  });
  // blind: an eye bound with a rag
  out.eye = g((ink, r) => {
    const e = closed([[4, 24], [13, 14], [24, 11], [35, 14], [44, 24], [35, 34], [24, 37], [13, 34]]);
    body(ink, r, e, '{{v4}}', { rings: 2, seed: 9 });
    ink.raw("<circle cx='24' cy='24' r='7.5' fill='{{acc}}' stroke='" + K + "' stroke-width='2'/><circle cx='24' cy='24' r='3' fill='" + K + "'/>");
    const rag = closed([[2, 30], [44, 13], [46.5, 19], [4.5, 36.5]]);
    ink.poly(rag, '{{v2}}'); shadeHatch(ink, r, rag, { light: LIGHT, angle: 1.4, gap: 2.4, w: 0.9, fill: K, bias: 0.25, seed: 9 });
    outline(ink, r, rag, { light: LIGHT, w: 2.2, fill: K, lost: 0.1, seed: 10 });
    ink.stroke([[45, 16], [42, 24], [45.5, 31]], K, { w: 2.2, taperIn: 0, taperOut: 0.8 }); ink.stroke([[45, 16], [46, 26], [43, 33]], '{{v2}}', { w: 1.4, taperIn: 0, taperOut: 0.8 });
  });
  // knocked down: a heavy arrow, hatched, pressing down onto a ground line
  out.down = g((ink, r) => {
    const a = closed([[19, 4], [29, 4], [29, 24], [38, 24], [24, 39], [10, 24], [19, 24]], 1);
    body(ink, r, a, '{{v3}}', { contour: false, hatch: true, angle: 0.8, seed: 11, w: 2.6, lost: 0.1 });
    catchLight(ink, [[21, 7], [21, 22]], 1.4);
    scratch(ink, r, [[5, 44], [24, 43], [43, 44.5]], 2.4, { glow: 0.6 });
  });
  // hidden: a big leaf, veined, the near half in shadow
  out.leaf = g((ink, r) => {
    const l = closed([[6, 42], [7, 27], [15, 14], [29, 7], [43, 5], [41, 19], [34, 31], [20, 40]]);
    body(ink, r, l, '{{acc}}', { contour: false, hatch: true, angle: 2.4, seed: 12, bias: 0.05 });
    ink.stroke([[4, 45], [12, 36], [24, 23], [39, 9]], K, { w: 2.2, taperIn: 0, taperOut: 0.85 });
    for (const t of [0.3, 0.5, 0.7]) { const x = lerp(10, 36, t), y = lerp(38, 12, t); ink.stroke([[x, y], [x + 9, y + 3]], K, { w: 1.2, taperOut: 0.9 }); ink.stroke([[x, y], [x - 2, y - 9]], K, { w: 1.2, taperOut: 0.9 }); }
  });
  // guarded / brave: a round wooden shield, rimmed, with a boss
  out.star = g((ink, r) => {
    const s = closed([[24, 4], [38, 9], [43, 22], [39, 36], [24, 44], [9, 36], [5, 22], [10, 9]]);
    body(ink, r, s, '{{v3}}', { rings: 3, seed: 13, center: [20, 18] });
    for (const x of [17, 31]) ink.stroke([[x, 7], [x + 0.5, 24], [x, 41]], K, { w: 1.1, taperIn: 0.2, taperOut: 0.2, op: 0.8 });   // planks
    const boss = closed([[24, 16], [31, 20], [31, 28], [24, 32], [17, 28], [17, 20]]);
    body(ink, r, boss, '{{acc}}', { rings: 2, seed: 14, w: 2.2, lost: 0.2 });
    catchLight(ink, [[20, 19], [23, 17.5]], 1.6);
  });
  // collapse: a split stone, falling grit
  out.crack = g((ink, r) => {
    const a = closed([[6, 20], [14, 10], [24, 9], [22, 20], [26, 28], [20, 40], [8, 37]]);
    const b = closed([[27, 8], [38, 10], [44, 22], [40, 36], [27, 41], [30, 28], [25, 19]]);
    body(ink, r, a, '{{v3}}', { contour: false, hatch: true, angle: 0.7, seed: 15 });
    body(ink, r, b, '{{v3}}', { contour: false, hatch: true, angle: 0.7, seed: 16, bias: 0.15 });
    catchLight(ink, [[9, 19], [14, 12], [21, 11]], 1.4);
    for (const [x, y] of [[24, 43], [27, 46], [21, 46.5]]) ink.raw("<circle cx='" + x + "' cy='" + y + "' r='1.1' fill='{{v4}}' stroke='" + K + "' stroke-width='.6'/>");
  });
  // anything else: three claw scratches
  out.mark = g((ink, r) => {
    for (const k of [-1, 0, 1]) scratch(ink, r, [[14 + k * 9, 6 + Math.abs(k) * 2], [20 + k * 9, 22], [30 + k * 8, 42 - Math.abs(k) * 2]], 3.6 - Math.abs(k) * 0.6);
  });
  return out;
}

export function all() {
  return { backdrop: backdrop(), band: band(), frame: frame(), twig: twig(), divider: divider(), glyphs: glyphs() };
}

// a sheet of specimens to judge the drawing helpers up close (not shipped)
export function specimens() {
  const ink = new Ink(900, 300, 1), r = rng(11);
  ink.raw("<rect width='900' height='300' fill='{{v1}}'/>");
  mushrooms(ink, r, 130, 250, 4, 2.4);
  mushrooms(ink, r, 430, 250, 3, 1.6);
  mushrooms(ink, r, 640, 250, 5, 1.2);
  mushrooms(ink, r, 820, 250, 3, 0.8);
  return ink.svg();
}
