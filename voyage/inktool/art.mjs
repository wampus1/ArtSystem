// inktool/art.mjs: the pictures of From The Forest, drawn with ink.mjs.
// Each function returns an SVG string with colour tokens ({{k}}, {{v0}}..{{v4}}, {{acc}}).
// Value plan (from the study of the style): far things light and flat, near things dark with heavy
// lines and light grooves; fog between layers; the light comes from behind, high in the middle.
import { Ink, rng, noise1, spline, graft, graftStart, exitIndex, joinFade, spiralPts, normals, lengths, brush, mark, growLimb, drawLimb, tree, bramble, lerp , ribbon, shadeHatch, shadeContour, stipple, outline, gouge, handLine, centroid, radius, toneAt, runs, extent, priority, pathOf } from './ink.mjs';

const STYLE = {
  far: { fill: '{{v3}}', line: '{{v2}}', groove: '{{v4}}', grooveOp: 0.35, outline: 1.6, grooves: 3, twist: 0.010, hatchOn: false, knots: 0 },
  mid: { fill: '{{v2}}', line: '{{k}}', groove: '{{v3}}', grooveOp: 0.7, outline: 2.6, grooves: 4, twist: 0.012, hatch: '{{v1}}', knots: 1 },
  near: { fill: '{{v0}}', line: '{{k}}', groove: '{{v3}}', grooveOp: 0.85, outline: 6, grooves: 7, twist: 0.009, hatch: '{{k}}', knots: 2 },
};

export function grad(ink, id, stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) {
  ink.def("<linearGradient id='" + id + "' x1='" + x1 + "' y1='" + y1 + "' x2='" + x2 + "' y2='" + y2 + "'>" +
    stops.map(([o, c, a]) => "<stop offset='" + o + "' stop-color='" + c + "' stop-opacity='" + a + "'/>").join('') + '</linearGradient>');
}
export function rgrad(ink, id, cx, cy, r, stops) {
  ink.def("<radialGradient id='" + id + "' gradientUnits='userSpaceOnUse' cx='" + cx + "' cy='" + cy + "' r='" + r + "'>" +
    stops.map(([o, c, a]) => "<stop offset='" + o + "' stop-color='" + c + "' stop-opacity='" + a + "'/>").join('') + '</radialGradient>');
}

// ground: a lumpy silhouette with grass and brambles, from x0 to x1
export function ground(ink, r, o) {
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
export function mushrooms(ink, r, x, y, n, scale = 1) {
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
// moss hanging from a limb; with a bone (the limb's), each clump gets its own, swinging from where it hangs
function hangMoss(ink, r, limb, n, fill = '{{v2}}', bone = null) {
  // Moss draped along its limb: each clump takes a stretch where the limb runs near level, and hangs a curtain
  // of strands from the limb's real lower edge, longest in the middle of the stretch and shorter to its ends.
  // The strands start a little inside the limb, which is drawn over them, so they come out from under its edge.
  const { pts, widths } = limb, N = normals(pts), L = lengths(pts), total = L[L.length - 1];
  const under = (i) => {                        // the lower edge at point i, and how level the limb is there
    const a = [pts[i][0] + N[i][0] * widths[i] / 2, pts[i][1] + N[i][1] * widths[i] / 2];
    const b = [pts[i][0] - N[i][0] * widths[i] / 2, pts[i][1] - N[i][1] * widths[i] / 2];
    const j = Math.min(pts.length - 1, i + 1), k = Math.max(0, i - 1);
    const tx = pts[j][0] - pts[k][0], ty = pts[j][1] - pts[k][1], tl = Math.hypot(tx, ty) || 1;
    return { e: a[1] > b[1] ? a : b, level: Math.abs(tx / tl) };
  };
  for (let c = 0; c < Math.ceil(n / 4); c++) {
    // a stretch of the limb, 30 to 110 long, where it is fairly level and not too thin
    let i0 = -1;
    for (let tries = 0; tries < 12 && i0 < 0; tries++) {
      const i = Math.floor(r.range(0.12, 0.85) * pts.length);
      if (under(i).level > 0.6 && widths[i] > 5) i0 = i;
    }
    if (i0 < 0) continue;
    const span = r.range(30, 110), i1 = Math.max(i0 + 2, L.findIndex((v) => v >= Math.min(total, L[i0] + span)));
    const mid = pts[Math.floor((i0 + i1) / 2)], len0 = r.range(50, 130) + widths[i0] * 0.4, sway = r.range(-10, 10);
    const k = 5 + Math.floor(r() * 6);
    const draw = () => {
      for (let s2 = 0; s2 < k; s2++) {
        const u = (s2 + r.range(0.1, 0.9)) / k, i = Math.min(pts.length - 1, Math.round(i0 + (i1 - i0) * u)), { e, level } = under(i);
        if (level < 0.45) continue;
        const env = 0.35 + 0.65 * Math.sin(Math.PI * u), len = len0 * env * r.range(0.75, 1.1), thick = r() < 0.35;
        const sx = e[0], sy = e[1] - Math.min(4, widths[i] * 0.25);           // tucked just under the edge
        const curl = r.range(-6, 6);
        const strand = [[sx, sy], [sx + sway * 0.2, sy + len * 0.35], [sx + sway * 0.6 + curl * 0.4, sy + len * 0.72], [sx + sway + curl, sy + len]];
        ink.stroke(strand, thick ? '{{k}}' : fill, { w: thick ? r.range(2.6, 4) : r.range(1.2, 2.2), taperIn: 0, taperOut: 0.9, press: 0.5, rough: 0.3, seed: c * 17 + s2 });
        if (!thick && r() < 0.4) {                                             // a short fork partway down
          const t = r.range(0.35, 0.6), fx = sx + sway * t * 0.6, fy = sy + len * t;
          ink.stroke([[fx, fy], [fx + r.range(-6, 6), fy + len * 0.18], [fx + r.range(-8, 8), fy + len * 0.32]], fill, { w: 1.1, taperIn: 0.1, taperOut: 0.9, press: 0.4, seed: c * 31 + s2 });
        }
      }
    };
    if (bone === null) draw();
    else ink.on(ink.bone({ pivot: [mid[0], mid[1]], parent: bone, amp: r.range(0.02, 0.035), freq: r.range(0.18, 0.3), phase: r() * 6.28, gust: 1.4 }), draw);
  }
}

// ------------------------------------------------------------------ the scene behind Voyage
// Every seed is a different stretch of the same wood: how many far trees and where, which side the
// great trunks lean, how the arches curl, where the mushrooms grow. The middle third stays calm for the story.
// The trees are rigged (see Ink.bone): forest(seed).rig() gives layers an animator can sway.
export function forest(seed = 3, W = 1920, H = 1080) {
  const r = rng(seed), ink = new Ink(W, H, 0);
  rgrad(ink, 'glow', W / 2 + r.range(-200, 200), H * r.range(0.22, 0.34), W * 0.62, [[0, '{{v4}}', 0.75], [0.45, '{{v3}}', 0.35], [1, '{{v1}}', 0]]);
  grad(ink, 'fogA', [[0, '{{v3}}', 0], [1, '{{v3}}', 0.7]]);
  grad(ink, 'fogB', [[0, '{{v2}}', 0], [1, '{{v2}}', 0.6]]);
  rgrad(ink, 'calm', W / 2, H * 0.58, W * 0.34, [[0, '{{v0}}', 0.55], [1, '{{v0}}', 0]]);
  rgrad(ink, 'vig', W / 2, H / 2, W * 0.75, [[0.55, '#000', 0], [1, '#000', 0.75]]);
  ink.raw("<rect width='" + W + "' height='" + H + "' fill='{{v1}}'/><rect width='" + W + "' height='" + H + "' fill='url(#glow)'/>");
  // Three depths, each hung from a still bone: the pointer slides them by different amounts (par), so the
  // wood has depth. A depth's trees and its ground move together, so no tree ever lifts off its ground.
  const FAR = ink.bone({ pivot: [W / 2, H], parent: null, amp: 0, par: 0.22 });
  const MID = ink.bone({ pivot: [W / 2, H], parent: null, amp: 0, par: 0.5 });
  const NEAR = ink.bone({ pivot: [W / 2, H], parent: null, amp: 0, par: 1 });
  // far: thin pale trees in the glow, each one bone, rooted well under the far ground's lowest dip
  const nFar = 8 + Math.floor(r() * 6);
  ink.on(FAR, () => {
    for (let i = 0; i < nFar; i++) {
      const x = lerp(120, W - 120, i / (nFar - 1)) + r.range(-60, 60);
      tree(ink, r, { x, base: H * 0.8 + 26, height: r.range(H * 0.52, H * 0.82), w: r.range(12, 26), lean: r.range(-0.1, 0.1), depth: 3, roots: 2, style: STYLE.far, branchiness: 1, bend: r.range(0.1, 0.4), twigScale: 0.8,
        rig: { amp: 0.004, levels: 0, parent: FAR } });
    }
  });
  ink.raw("<rect y='" + H * 0.35 + "' width='" + W + "' height='" + H * 0.5 + "' fill='url(#fogA)'/>");
  ink.on(FAR, () => ground(ink, r, { y: H * 0.8, amp: 14, fill: '{{v2}}', tufts: 30, brambles: 0 }));
  // middle: darker trees, kept out of the middle third so the story has calm behind it
  const nMid = 2 + Math.floor(r() * 2);
  const midX = [];
  for (let i = 0; i < nMid; i++) { midX.push(lerp(150, 560, (i + r.range(0.1, 0.9)) / nMid)); midX.push(W - lerp(150, 560, (i + r.range(0.1, 0.9)) / nMid)); }
  // their feet go below the near ground (its highest bump is about 0.965H - 22), which hides them
  ink.on(MID, () => midX.forEach((x0) => tree(ink, r, { x: x0, base: H + 10, height: r.range(H * 0.8, H * 1.1), w: r.range(36, 70), lean: r.range(-0.15, 0.15), depth: 3, roots: 3, style: STYLE.mid, bend: r.range(0.15, 0.5),
    rig: { amp: 0.0025, levels: 1, parent: MID } })));
  ink.raw("<rect y='" + H * 0.5 + "' width='" + W + "' height='" + H * 0.5 + "' fill='url(#fogB)'/>");
  ink.raw("<rect width='" + W + "' height='" + H + "' fill='url(#calm)'/>");
  // near: two great twisted trunks framing the screen, branches arching in over the top
  const near = { depth: 2, roots: 4, style: STYLE.near, branchiness: 1, twigScale: 1.6, rig: { amp: 0.0012, levels: 1, reach: 3, parent: NEAR } };
  ink.on(NEAR, () => {
  const L = tree(ink, r, { ...near, x: r.range(40, 130), base: H + 30, height: H * r.range(1.15, 1.3), w: r.range(170, 230), lean: r.range(0.02, 0.1), bend: r.range(0.2, 0.5) });
  const R = tree(ink, r, { ...near, x: W - r.range(40, 130), base: H + 30, height: H * r.range(1.15, 1.3), w: r.range(160, 220), lean: -r.range(0.02, 0.1), bend: r.range(0.2, 0.5) });
  // arching limbs from each trunk toward the middle, coiling at the ends; each arch a bone, its moss clumps too
  for (const [T, side] of [[L, 1], [R, -1]]) {
    const nArch = 1 + Math.floor(r() * 2.4);
    for (let k = 0; k < nArch; k++) {
      const p = T.trunk.pts[Math.floor(T.trunk.pts.length * (0.5 + k * 0.15 + r.range(0, 0.06)))];
      const limb = growLimb(r, { x: p[0], y: p[1], ang: side > 0 ? -0.3 - k * 0.25 : Math.PI + 0.3 + k * 0.25, len: W * r.range(0.24, 0.36), w: 62 - k * 16,
        curl: r.range(0.5, 1.1), curlDir: side, wander: 0.6, step: 7, tipW: 0.03, taperPow: 1.3 });
      const bone = ink.bone({ pivot: p, parent: T.trunk.bone, amp: r.range(0.004, 0.006), freq: r.range(0.1, 0.16), phase: r() * 6.28 });
      hangMoss(ink, r, limb, 12 + Math.floor(r() * 8), '{{v3}}', bone);
      ink.on(bone, () => {
        // the arch lies over its trunk: no outline inside the trunk, and a graft where it leaves it
        const fade = joinFade(ink, limb, T.trunk);
        drawLimb(ink, r, limb, { ...STYLE.near, outline: 4.5, grooves: 4, from: exitIndex(limb, T.trunk), fade });
        graft(ink, r, limb, T.trunk, { ...STYLE.near, outline: 4.5, fade });
        for (let j = 0; j < 5; j++) {               // twigs off the arch
          const q = limb.pts[Math.floor(limb.pts.length * r.range(0.35, 0.95))];
          const t = growLimb(r, { x: q[0], y: q[1], ang: r.range(-2.6, -0.5), len: r.range(30, 90), w: r.range(4, 9), curl: r.range(0.4, 1.4), wander: 1.2, step: 4, tipW: 0.08, taperPow: 1.3 });
          ink.line(t.pts, '{{k}}', { w: t.widths[0], taperIn: 0, taperOut: 0.9, press: 0.3, seed: j });
        }
      });
    }
  }
  const yAt = ground(ink, r, { y: H * 0.965, amp: 22, fill: '{{k}}', tufts: 70, brambles: 16, bias: 80 });
  const mx = [r.range(220, 360), W - r.range(240, 380), r.range(480, 620)];
  mushrooms(ink, r, mx[0], yAt(mx[0]) + 6, 3 + Math.floor(r() * 2), r.range(1.9, 2.4));
  mushrooms(ink, r, mx[1], yAt(mx[1]) + 6, 2 + Math.floor(r() * 2), r.range(1.7, 2.1));
  if (r() < 0.7) mushrooms(ink, r, mx[2], yAt(mx[2]) + 8, 2, 1.2);
  });
  ink.raw("<rect width='" + W + "' height='" + H + "' fill='url(#vig)'/>");
  return ink;
}
// ------------------------------------------------------------------ wounds: blood at the screen's edges
// Drawn like everything else: inked blots with broken outlines, drips that run and bead, flecks, and claw
// scratches. One strip a side (480 by 1080, the screen edge at x 0), in four levels that appear in turn as
// the creature is hurt more. Colours are fixed (blood is blood in every scene).
export function wounds(seed = 13) {
  // Soft, not rigid: round blots built of feathered layers (a faint halo, the body, a darker heart), a thin rim
  // inked only in places, drips that curve as they run and end in a bead, and a few flecks. Small, and kept
  // close to the edge; the module shows it faintly.
  const Wd = 480, Hd = 1080, BLOOD = '#6e0b12', DEEP = '#3d0308', WET = '#a51e27', K = '#1a0205';
  const blob = (r, cx, cy, R, squash = 0.85) => {
    const ctrl = [], n = 9, ph = r() * 6;
    for (let j = 0; j < n; j++) {
      const a = j / n * Math.PI * 2, wob = 1 + 0.16 * Math.sin(a * 2 + ph) + 0.07 * Math.sin(a * 3 + ph * 1.7) + r.range(-0.05, 0.05);
      ctrl.push([cx + Math.cos(a) * R * wob * squash, cy + Math.sin(a) * R * wob]);
    }
    const sm = spline(ctrl.concat([ctrl[0], ctrl[1]]), 2); return sm.slice(0, sm.length - 6);
  };
  const scale = (pts, cx, cy, k, dx = 0, dy = 0) => pts.map(([x, y]) => [cx + (x - cx) * k + dx, cy + (y - cy) * k + dy]);
  const side = (sd) => {
    const r = rng(seed * 10 + sd), levels = [];
    for (let lv = 0; lv < 4; lv++) {
      const ink = new Ink(Wd, Hd, 1), reach = 34 + lv * 16;
      const nb = 1 + Math.floor(lv * 0.5);                                               // 1,1,2,2: six a side at worst
      for (let i = 0; i < nb; i++) {
        const cy = lerp(90, Hd - 170, ((i + r.range(0.15, 0.85)) / nb + lv * 0.27) % 1), cx = r.range(-22, reach * 0.45), R = r.range(14, 30) * (1 + lv * 0.1);
        const body = blob(r, cx, cy, R);
        ink.poly(scale(body, cx, cy, 1.35), BLOOD, " fill-opacity='0.22'");                 // the feathered edge
        ink.poly(scale(body, cx, cy, 1.15), BLOOD, " fill-opacity='0.4'");
        ink.poly(body, BLOOD, " fill-opacity='0.85'");
        ink.poly(scale(body, cx, cy, 0.55, R * 0.06, R * 0.1), DEEP, " fill-opacity='0.6'");
        const from = Math.floor(body.length * r.range(0.05, 0.4)), arc = body.slice(from, from + Math.floor(body.length * 0.35));
        if (arc.length > 3) ink.line(arc, K, { w: r.range(1.1, 1.8), taperIn: 0.5, taperOut: 0.5, press: 0.3, rough: 0.15, seed: i, op: 0.55 });
        ink.stroke([[cx - R * 0.35, cy - R * 0.4], [cx - R * 0.18, cy - R * 0.55]], WET, { w: 2.2, taperIn: 0.5, taperOut: 0.7, press: 0.2, op: 0.5 });
        for (let d = 0; d < (r() < 0.6 ? 1 : 2); d++) {                                   // a drip that wanders as it runs
          const x = cx + r.range(-R * 0.4, R * 0.3), y0 = cy + R * 0.55, len = r.range(30, 90) * (1 + lv * 0.2), wd = r.range(2.6, 4.2);
          const run = [[x, y0], [x + r.range(-3, 3), y0 + len * 0.35], [x + r.range(-5, 5), y0 + len * 0.7], [x + r.range(-4, 4), y0 + len]];
          ink.stroke(run, BLOOD, { w: wd, taperIn: 0.1, taperOut: 0.15, press: 0.3, seed: d + i * 3, op: 0.85 });
          ink.poly(blob(r, run[3][0], run[3][1] + wd * 0.5, wd * 1.05, 0.9), BLOOD, " fill-opacity='0.85'");
        }
      }
      for (let i = 0; i < Math.round((5 + lv * 4) * 0.6); i++) {                                              // a few flecks
        const x = r.range(0, reach * 1.1), y = r.range(0, Hd), R = r.range(1.2, 3.2) * (1 - x / (reach * 1.5));
        if (R < 1) continue;
        ink.poly(blob(r, x, y, R, 1), i % 3 ? BLOOD : DEEP, " fill-opacity='0.7'");
      }
      levels.push(ink.svg());                                                                // the right strip is mirrored when drawn
    }
    return levels;
  };
  return { w: Wd, h: Hd, left: side(0), right: side(1) };
}

export const backdrop = (seed = 3, W = 1920, H = 1080) => forest(seed, W, H).svg(" preserveAspectRatio='xMidYMax slice'");
export const forestRig = (seed = 3, W = 1920, H = 1080) => forest(seed, W, H).rig();
// the rig made visible, to tune it: the still picture dimmed, each bone a ring at its pivot (sized by
// how far it sways) joined to its parent's; rings go pale to accent from trunks to moss
export function rigOverlay(seed = 3, W = 1920, H = 1080) {
  const ink = forest(seed, W, H), B = ink.bones, depth = (b) => (b.parent == null ? 0 : 1 + depth(B[b.parent]));
  const marks = B.map((b) => {
    const d = depth(b), col = ['{{v4}}', '#ffd166', '#ff6b6b', '{{acc}}'][Math.min(3, d)], [x, y] = b.pivot;
    const up = b.parent == null ? '' : "<line x1='" + B[b.parent].pivot[0] + "' y1='" + B[b.parent].pivot[1] + "' x2='" + x + "' y2='" + y + "' stroke='" + col + "' stroke-width='2' stroke-dasharray='6 4'/>";
    return up + "<circle cx='" + x + "' cy='" + y + "' r='" + (6 + b.amp * 600).toFixed(1) + "' fill='none' stroke='" + col + "' stroke-width='3'/><circle cx='" + x + "' cy='" + y + "' r='3' fill='" + col + "'/>";
  }).join('');
  ink.raw("<rect width='" + W + "' height='" + H + "' fill='#000' fill-opacity='.45'/>" + marks +
    "<text x='24' y='48' fill='#fff' font-family='Georgia' font-size='34'>seed " + seed + ': ' + B.length + ' bones, ' + ink.rig().layers.length + " layers</text>");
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
// Rules (from a study of game-icons.net and small-icon guidance, checked by icontest.mjs):
//   * SILHOUETTE FIRST: each concept has its own outline shape (round, tall, wide, scattered, comb),
//     so no two icons overlap much even in solid black at 24 px;
//   * one bold mass fitted to a keyline for its shape, so the set has one visual weight;
//   * detail is CARVED: thick negative cuts (carve) rather than thin added lines; nothing thinner
//     than the size it must survive at;
//   * two levels of detail: 'detail' (48 px and up: hatching, catch lights) and 'small' (chips,
//     18-24 px: no hatching, heavier ink, wider cuts);
//   * light values on the dark story ground, a pale knock-out halo, and one identifying colour
//     per family, so the set scans by hue too. Colour supports the shape; it never carries it.
export const IDENT = {
  drop: '#de3a3a', skull: '#8fd14f', flake: '#d3f0fb', flame: '#ff9d3e', knot: '#d6ab6c', spiral: '#ffd84a',
  shake: '#d9cbf6', eye: '#eadcc2', down: '#c4b08f', leaf: '#77b552', star: '#c4935a', crack: '#b3aca2', mark: '#efe6d3',
};
// the glyph hand: shaded bodies, carved cuts, glints. Shared by the icons and the cards.
export function kit(lod = 'detail') {
  const K = '#050505', LIGHT = [-0.55, -0.85], small = lod === 'small';
  const HALO = '#efe6d2';
  const closed = (ctrl, step = 1.2) => { const s = spline(ctrl.concat([ctrl[0]]), step); s.pop(); return s; };
  const OW = small ? 1.15 : 1;                         // ink weight
  const MINCUT = small ? 3.2 : 2.2;                    // narrowest cut that survives the size
  // keylines for optical size: a round shape sits smaller than a tall or wide one
  const KEY = { round: [5, 5, 38, 38], tall: [7, 3, 34, 42], wide: [3, 7, 42, 34], square: [6, 6, 36, 36] };
  const g = (shape, fn) => {
    const ink = new Ink(48, 48, 1); fn(ink, rng(7)); ink.fit(...KEY[shape]);
    ink.halo(small ? 1.1 : 0.9, K, 0.85);              // a thin dark knock-out, so it sits on any ground
    return ink.svg();
  };
  const crescent = (ink, poly, fill, k = 0.38, op = 0.5) => {
    const id = ink.id('c'), c = centroid(poly), [ex, ey] = extent(poly, c);
    ink.def("<clipPath id='" + id + "'><path d='" + pathOf(poly, 1, 0.4) + "'/></clipPath>");
    const dx = LIGHT[0] * ex * k, dy = LIGHT[1] * ey * k;
    ink.group(() => {
      ink.path(pathOf(poly, 1, 0.4), K, " fill-opacity='" + op + "'");
      ink.path(pathOf(poly.map(([x, y]) => [c[0] + (x - c[0]) * 1.02 + dx, c[1] + (y - c[1]) * 1.02 + dy]), 1, 0.4), fill);
    }, "clip-path='url(#" + id + ")'");
  };
  // a shaded body: fill, shadow crescent, (detail) tone strokes, broken outline
  const body = (ink, r, poly, fill, o = {}) => {
    ink.poly(poly, fill);
    if (o.crescent !== false) crescent(ink, poly, fill, o.k ?? 0.38, o.op ?? 0.5);
    if (!small && o.contour) shadeContour(ink, r, poly, { light: LIGHT, rings: o.rings || 3, w: 0.9, fill: K, op: 0.8, center: o.center, seed: o.seed || 1 });
    if (!small && o.hatch) shadeHatch(ink, r, poly, { light: LIGHT, angle: o.angle ?? 0.8, gap: 2.4, w: 0.85, fill: K, bias: o.bias ?? 0, cross: 0.92, seed: o.seed || 1 });
    outline(ink, r, poly, { light: LIGHT, w: (o.w || 2.8) * OW, fill: K, lost: small ? 0.06 : (o.lost ?? 0.12), second: !small, seed: o.seed || 1, min: small ? 0.55 : 0.35 });
  };
  // a carved cut: negative space, never thinner than survives
  const carve = (ink, ctrl, w, o = {}) => ink.stroke(ctrl, K, { w: Math.max(w, MINCUT), taperIn: o.tin ?? 0.15, taperOut: o.tout ?? 0.4, press: 0.15, rough: 0.12, seed: o.seed || 3 });
  const glint = (ink, ctrl, w = 2) => { if (!small || w >= 2) ink.stroke(ctrl, '#fff', { w: small ? w * 1.2 : w, taperIn: 0.3, taperOut: 0.6, press: 0.2, op: 0.9 }); };
  const disc = (cx, cy, rx, ry = rx, n = 20, rot = 0) => { const p = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; const x = Math.cos(a) * rx, y = Math.sin(a) * ry; p.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]); } return p; };
  const star5 = (cx, cy, R, rot = 0, inner = 0.45) => { const p = []; for (let i = 0; i < 10; i++) { const a = rot - Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? R * inner : R; p.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); } return p; };
  return { K, LIGHT, small, HALO, closed, OW, MINCUT, KEY, g, crescent, body, carve, glint, disc, star5 };
}

export function glyphs(lod = 'detail') {
  const out = {};
  const { K, small, closed, OW, g, body, carve, glint, disc, star5 } = kit(lod);
  const C = IDENT;

  // BLEEDING: a fat drop and two following it: a clustered, falling silhouette
  out.drop = g('square', (ink, r) => {
    const d = closed([[22, 1], [27, 10], [32, 18], [33, 25], [29.5, 31], [22, 33], [14.5, 31], [11, 25], [12, 18], [17, 10]]);
    body(ink, r, d, C.drop, { contour: true, seed: 2, center: [19, 23] });
    glint(ink, [[16, 17], [15, 23], [17, 27]], 2.6);
    // the splash it lands in: a wide crown, low and flat
    const sp = closed([[3, 44], [6, 40], [10, 41], [9, 36], [14, 39], [22, 38], [30, 39], [35, 35], [36, 40], [41, 39], [45, 43], [40, 46.5], [24, 47.5], [8, 46.5]], 1);
    body(ink, r, sp, C.drop, { seed: 3, w: 2.4, k: 0.25 });
    for (const [x, y, s] of [[40, 30, 2.6], [5, 31, 2]]) body(ink, r, disc(x, y, s, s, 12), C.drop, { seed: x, w: 1.8, crescent: false });
  });
  // POISONED: a flask, liquid glowing, bubbles leaving the neck: tall with a round foot
  out.skull = g('tall', (ink, r) => {
    const flask = closed([[19, 15], [19, 21], [10, 28], [8, 35], [12, 43], [24, 46], [36, 43], [40, 35], [38, 28], [29, 21], [29, 15]]);
    ink.poly(flask, '#2a3a2e');
    const liquid = closed([[9.5, 31], [16, 29.5], [24, 31.5], [32, 29.5], [38.5, 31], [39.5, 36], [36, 43], [24, 46], [12, 43], [8.5, 36]]);
    body(ink, r, liquid, C.skull, { seed: 4, w: 1.2, crescent: true, k: 0.3 });
    glint(ink, [[13, 28], [16, 24]], 2.2);
    // a skull mark on the glass, big enough to read, carved as three holes
    if (!small) { for (const [x, y] of [[21, 37], [27, 37]]) ink.poly(disc(x, y, 2.1), K); ink.poly(closed([[23, 41], [25, 41], [24, 43]]), K); }
    outline(ink, r, flask, { light: LIGHT, w: 3 * OW, fill: K, lost: 0.04, second: !small, seed: 5, min: 0.6 });
    const cork = closed([[17, 8], [31, 8], [30, 15], [18, 15]]);
    body(ink, r, cork, '#b08a5a', { seed: 6, w: 2.2, hatch: true, angle: 0.4 });
    for (const [x, y, s] of [[33, 6, 3.4], [38, 1.5, 2.4], [27, 1, 1.8]]) body(ink, r, disc(x, y, s, s, 14), C.skull, { seed: x, w: 1.6, crescent: false });
  });
  // COLD: icicles under a snowy ledge: a comb
  out.flake = g('wide', (ink, r) => {
    const ledge = closed([[3, 8], [45, 7], [45, 14], [3, 14]]);
    body(ink, r, ledge, '#6b8a96', { hatch: true, angle: 0.3, w: 2.4, seed: 4, crescent: false });
    for (const [x, len, w] of [[11, 26, 9], [24, 36, 11], [37, 22, 8]]) {
      const ice = closed([[x - w / 2, 13], [x + w / 2, 13], [x + w * 0.22, 13 + len * 0.6], [x + 0.6, 13 + len], [x - w * 0.25, 13 + len * 0.55]], 1);
      body(ink, r, ice, C.flake, { hatch: true, angle: 1.5, bias: 0.1, w: 2.3, seed: x, k: 0.45 });
      glint(ink, [[x - w * 0.22, 16], [x - w * 0.1, 13 + len * 0.42]], 1.8);
    }
    const snow = closed([[2, 9], [8, 3.5], [15, 5.5], [21, 2.5], [30, 5], [37, 3], [46, 6.5], [45, 10], [3, 11]]);
    body(ink, r, snow, '#ffffff', { w: 2, seed: 41, k: 0.5, op: 0.3 });
  });
  // BURNING: a crown of three tongues around a hot core: wide at the base, ragged on top
  out.flame = g('square', (ink, r) => {
    const f = closed([[24, 2], [30, 12], [33, 20], [37, 10], [43, 22], [43, 33], [37, 42], [24, 46], [11, 42], [5, 33], [5, 22], [11, 12], [15, 21], [18, 12]]);
    body(ink, r, f, C.flame, { contour: true, rings: 3, seed: 5, center: [24, 34] });
    const core = closed([[24, 20], [30, 30], [30, 38], [24, 42], [18, 38], [18, 30]]);
    body(ink, r, core, '#ffe9a6', { seed: 6, w: 1.8, crescent: false });
    carve(ink, [[24, 41], [23.5, 34], [25, 28]], 2.4, { tin: 0, tout: 0.9 });
  });
  // BOUND: a noose of rope: a tall line ending in a loop
  out.knot = g('tall', (ink, r) => {
    const ropeLine = (pts, w) => {
      ink.line(pts, K, { w: w + 3.4 * OW, taperIn: 0, taperOut: 0, press: 0, rough: 0.08, seed: 1 });
      ink.line(pts, C.knot, { w, taperIn: 0, taperOut: 0, press: 0.1, seed: 2 });
      // the twist: short diagonal carved cuts along the rope
      const L = lengths(pts), step = small ? 7 : 5;
      for (let d = step / 2; d < L[L.length - 1] - 2; d += step) {
        const i = L.findIndex((v) => v >= d), p = pts[i], q = pts[Math.min(pts.length - 1, i + 1)];
        const tx = q[0] - p[0], ty = q[1] - p[1], tl = Math.hypot(tx, ty) || 1, nx = -ty / tl, ny = tx / tl;
        ink.stroke([[p[0] + nx * w * 0.45 - tx / tl * 1.5, p[1] + ny * w * 0.45 - ty / tl * 1.5], [p[0] - nx * w * 0.45 + tx / tl * 1.5, p[1] - ny * w * 0.45 + ty / tl * 1.5]], K, { w: small ? 1.8 : 1.3, taperIn: 0.2, taperOut: 0.2, press: 0 });
      }
    };
    ropeLine(spline([[24, 1], [24.5, 10], [24, 18]], 1), 7);
    const loop = disc(24, 34.5, 12.5, 11.5, 48, 0); const k0 = 36; ropeLine(loop.slice(k0).concat(loop.slice(0, k0 + 1)), 7.5);   // the loop, open in the middle
    const wraps = closed([[17, 15], [31, 15], [31.5, 25], [16.5, 25]]);
    body(ink, r, wraps, C.knot, { seed: 9, w: 2.6, crescent: true });
    for (const y of [18.3, 21.6]) carve(ink, [[17.5, y], [30.5, y + 0.4]], 1.8, { tin: 0.1, tout: 0.1 });
  });
  // STUNNED: stars on an orbit: wide and flat
  out.spiral = g('wide', (ink, r) => {
    const orbit = disc(24, 25, 20, 8.5, 48, -0.18); orbit.push(orbit[0]);
    ink.line(orbit, K, { w: 6 * OW, taperIn: 0, taperOut: 0, press: 0, rough: 0.1 });
    ink.line(orbit, C.spiral, { w: 2.6, taperIn: 0, taperOut: 0, press: 0.2, seed: 3 });
    for (const [x, y, R] of [[24, 33, 9.5], [6, 25, 6], [41, 18, 6.5]]) body(ink, r, star5(x, y, R, (x - 24) * 0.02), C.spiral, { seed: x, w: 2.4, k: 0.3 });
  });
  // AFRAID: a long pale face, screaming: a tall egg with three holes, and shivers either side
  out.shake = g('wide', (ink, r) => {
    const face = closed([[24, 4], [33, 8], [36, 20], [34, 35], [29, 44], [24, 46], [19, 44], [14, 35], [12, 20], [15, 8]]);
    body(ink, r, face, C.shake, { contour: true, seed: 7, center: [20, 16] });
    for (const x of [19, 29]) ink.poly(closed([[x - 3, 15], [x + 3, 15.5], [x + 2.6, 22], [x, 24], [x - 2.6, 22]], 0.8), K);
    ink.poly(closed([[24, 27], [28, 31], [27.5, 40], [24, 42], [20.5, 40], [20, 31]], 0.8), K);
    for (const sx of [-1, 1]) for (const k of [0, 1]) {
      const x = 24 + sx * (17 + k * 5);
      ink.stroke([[x, 16 + k * 3], [x + sx * 2.2, 24], [x, 32 - k * 3]], K, { w: (small ? 3 : 2.4), taperIn: 0.2, taperOut: 0.2, press: 0 });
    }
  });
  // BLIND: an almond eye under a tied rag: wide, with tails
  out.eye = g('wide', (ink, r) => {
    const e = closed([[3, 24], [13, 13], [24, 10], [35, 13], [45, 24], [35, 35], [24, 38], [13, 35]]);
    body(ink, r, e, C.eye, { seed: 9, crescent: true, k: 0.25 });
    ink.poly(disc(24, 24, 8.5), '#6e8fa6'); ink.poly(disc(24, 24, 4), K);
    glint(ink, [[20, 20.5], [22, 19.5]], 1.8);
    // struck through: a carved slash with a pale lip on its lit side
    ink.stroke([[7, 42], [41, 6]], '#f4efe4', { w: small ? 9.5 : 8.5, taperIn: 0.08, taperOut: 0.08, press: 0 });
    ink.stroke([[7.5, 41.5], [40.5, 6.5]], K, { w: small ? 5.5 : 5, taperIn: 0.1, taperOut: 0.1, press: 0.1 });
  });
  // KNOCKED DOWN: a heavy arrow slamming onto a slab, dust kicked out: an anvil-like T upside down
  out.down = g('square', (ink, r) => {
    // a heavy arrow arcing over and down: the path of a fall, a diagonal shape no other icon has
    const arc = spline([[4, 34], [7, 17], [18, 6], [30, 8], [34, 18]], 1);
    const N = normals(arc), n = arc.length, ws = arc.map((_, i) => 3 + 6 * (i / (n - 1)));
    const L = arc.map((p, i) => [p[0] + N[i][0] * ws[i] / 2, p[1] + N[i][1] * ws[i] / 2]);
    const R = arc.map((p, i) => [p[0] - N[i][0] * ws[i] / 2, p[1] - N[i][1] * ws[i] / 2]);
    const tip = arc[n - 1], dir = [tip[0] - arc[n - 4][0], tip[1] - arc[n - 4][1]], dl = Math.hypot(...dir), ux = dir[0] / dl, uy = dir[1] / dl;
    const head = [[tip[0] - uy * 13, tip[1] + ux * 13], [tip[0] + ux * 17, tip[1] + uy * 17], [tip[0] + uy * 13, tip[1] - ux * 13]];
    const shape = L.concat(head[0] && [head[2], head[1], head[0]], R.slice().reverse());
    body(ink, r, shape, C.down, { hatch: true, angle: 0.8, seed: 11, w: 2.8, k: 0.3 });
    const slab = closed([[18, 41], [46, 40], [46, 46.5], [18, 46.5]]);
    body(ink, r, slab, '#7d6c55', { seed: 12, w: 2.4, crescent: false });
    for (const [a, b] of [[[29, 38], [24, 33]], [[45, 36], [47, 30]]]) ink.stroke([a, b], K, { w: 2.6 * OW, taperIn: 0, taperOut: 0.8, press: 0 });
  });
  // HIDDEN: two eyes peering out of a bush: lumpy, wide, eyes as the only light
  out.leaf = g('wide', (ink, r) => {
    const bush = []; const lumps = [[6, 34, 6], [10, 22, 8], [20, 14, 9], [31, 14, 9], [40, 22, 8], [43, 34, 6]];
    for (const [cx, cy, R] of lumps) for (let i = 0; i <= 8; i++) { const a = Math.PI * (1 + i / 8) - 0.6 + (cx - 24) * 0.02; bush.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]); }
    bush.push([44, 42], [4, 42]);
    const B = closed(bush.filter((_, i) => i % 2 === 0), 1);
    body(ink, r, B, C.leaf, { hatch: true, angle: 2.4, seed: 12, bias: 0.05 });
    // leaf cuts round the edge
    if (!small) for (const [x, y, a] of [[12, 20, -0.8], [33, 14, 0.4], [40, 28, 1.2], [8, 33, -1.4]]) carve(ink, [[x, y], [x + Math.cos(a) * 4, y + Math.sin(a) * 4]], 1.4, { tin: 0, tout: 0.9 });
    // the gap the eyes look out of
    const gap = closed([[11, 28], [24, 24], [37, 28], [24, 34]], 1);
    ink.poly(gap, K);
    for (const x of [18.5, 29.5]) { ink.poly(closed([[x - 4, 29], [x, 26.6], [x + 4, 29], [x, 31.2]], 0.6), '#ffe266'); ink.poly(closed([[x - 0.9, 27.3], [x + 0.9, 27.3], [x + 0.9, 30.6], [x - 0.9, 30.6]], 0.5), K); }
  });
  // GUARDED: a heater shield: flat top, point below, iron rim, boss: tall, pointed
  out.star = g('tall', (ink, r) => {
    const s = closed([[5, 5], [24, 2], [43, 5], [42, 22], [35, 36], [24, 46], [13, 36], [6, 22]]);
    body(ink, r, s, C.star, { hatch: true, angle: 1.57, seed: 13, k: 0.35 });
    for (const x of [17, 31]) carve(ink, [[x, 5.5], [x + 0.4, 22], [x - 0.6 * Math.sign(x - 24), 36]], 1.5, { tin: 0.05, tout: 0.3 });
    const rim = closed([[5, 5], [24, 2], [43, 5], [42, 22], [35, 36], [24, 46], [13, 36], [6, 22]]).map(([x, y]) => [x, y]);
    rim.push(rim[0]);
    ink.line(rim, '#d5dadb', { w: small ? 2.6 : 2.2, taperIn: 0, taperOut: 0, press: 0.1, op: 0.95 });
    body(ink, r, disc(24, 20, 6.5, 6.5, 18), '#e6c25c', { seed: 14, w: 2.2, k: 0.4 });
    glint(ink, [[21, 17.5], [23.5, 16]], 1.8);
  });
  // COLLAPSE: rocks falling, a big one landing: scattered
  out.crack = g('square', (ink, r) => {
    const big = closed([[4, 34], [10, 26], [21, 24], [28, 31], [27, 43], [15, 46], [5, 43]]);
    const mid = closed([[27, 12], [36, 9], [42, 15], [40, 23], [31, 24], [26, 19]]);
    const sm = closed([[33, 32], [40, 30], [44, 35], [41, 41], [34, 40]]);
    for (const [p, s] of [[big, 15], [mid, 16], [sm, 17]]) body(ink, r, p, C.crack, { hatch: true, angle: 0.7, seed: s, k: 0.4 });
    carve(ink, [[14, 26], [16, 34], [13, 40]], 1.6, { tin: 0.1, tout: 0.6 });
    glint(ink, [[8, 31], [12, 27.5], [19, 26]], 1.8);
    // fall lines behind the rocks
    for (const [x, y, l] of [[24, 3, 7], [30, 1, 5], [43, 25, 4]]) ink.stroke([[x - l * 0.5, y], [x, y + l]], K, { w: 2.4 * OW, taperIn: 0, taperOut: 0.85, press: 0 });
  });
  // ANYTHING ELSE: three claw slashes, each a filled crescent
  out.mark = g('square', (ink, r) => {
    for (const k of [-1, 0, 1]) {
      const x0 = 12 + k * 11, w = 6.5 - Math.abs(k) * 1.2;
      const outer = spline([[x0, 3 + Math.abs(k) * 3], [x0 + 6, 18], [x0 + 9, 30], [x0 + 6, 45 - Math.abs(k) * 3]], 1);
      const N = normals(outer), n = outer.length;
      const ws = outer.map((_, i) => w * Math.sin(Math.PI * Math.min(1, (i + 1) / n)) ** 0.8);
      const left = outer.map((p, i) => [p[0] + N[i][0] * ws[i] / 2, p[1] + N[i][1] * ws[i] / 2]);
      const right = outer.map((p, i) => [p[0] - N[i][0] * ws[i] / 2, p[1] - N[i][1] * ws[i] / 2]);
      body(ink, r, left.concat(right.reverse()), C.mark, { seed: k + 20, w: 2.4, k: 0.45 });
    }
  });
  // ---- two pieces of the screen, drawn with the same hand (not conditions)
  // a paw print: marks what your creature did
  out.paw = g('round', (ink, r) => {
    const pad = closed([[24, 24], [32, 28], [35, 36], [31, 43], [24, 41], [17, 43], [13, 36], [16, 28]]);
    body(ink, r, pad, '#e9dfc8', { seed: 51, k: 0.3 });
    for (const [x, y, rx, ry, a] of [[10, 22, 4.2, 5.6, -0.5], [18, 12, 4.4, 6, -0.2], [30, 12, 4.4, 6, 0.2], [38, 22, 4.2, 5.6, 0.5]])
      body(ink, r, disc(x, y, rx, ry, 16, a), '#e9dfc8', { seed: x + 52, w: 2.2, k: 0.3 });
  });
  // an acorn: the send button
  out.acorn = g('tall', (ink, r) => {
    const nut = closed([[12, 20], [36, 20], [37, 30], [31, 41], [24, 46], [17, 41], [11, 30]]);
    body(ink, r, nut, '#cf9a55', { contour: true, seed: 61, center: [19, 28] });
    glint(ink, [[15, 25], [16, 33]], 2.2);
    const cap = closed([[8, 21], [12, 12], [24, 8], [36, 12], [40, 21], [24, 24]]);
    body(ink, r, cap, '#6e4a2a', { seed: 62, k: 0.3 });
    if (!small) for (let i = 0; i < 5; i++) carve(ink, [[11 + i * 6, 12 + Math.abs(i - 2) * 1.5], [15 + i * 6, 21]], 1.2, { tin: 0.1, tout: 0.2 });
    else for (let i = 0; i < 3; i++) carve(ink, [[13 + i * 9, 13 + Math.abs(i - 1) * 1.5], [17 + i * 9, 21]], 1.6, { tin: 0.1, tout: 0.2 });
    ink.stroke([[24, 9], [25, 4], [29, 1.5]], K, { w: 3.6 * OW, taperIn: 0, taperOut: 0.5, press: 0 });
  });
  return out;
}

export function all() {
  // the backdrop is not shipped as a picture: the module draws a new one (forestRig) each turn, from the bundled generator
  return { frame: frame(), twig: twig(), divider: divider(), glyphs: glyphs(), glyphsSmall: glyphs('small') };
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
