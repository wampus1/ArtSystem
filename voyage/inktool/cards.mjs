// inktool/cards.mjs: the card pictures of From The Forest, in the same inked hand as the screen.
// Each picture is an SVG string with colour tokens ({{k}} {{v0}}..{{v4}} {{acc}}), so a card takes the
// colours of the scene it is played in, as the panels do. Value plan, as for the wood: the field dark (v1),
// a soft light behind the subject (v3), far shapes flat (v2), the subject pale (v4) with heavy ink, and one
// touch of the accent: the thing that matters on the card.
//   vignettes(): { kindle, lunge, unseen, others, wound, forager, playdead, courage }, 240 by 150 each
//   marks():     { fang, leaf, ember, root, scar, boon, cost }, 48 by 48 icons for the card corners
//   back():      the back of every card, 168 by 252
//   vines():     the frame of every card face, 168 by 252: two vines that braid round the edge (drawn with the
//                wood's limbs), curled tendrils and ivy leaves; the card's colour runs under it to the edge
import { Ink, rng, spline, normals, outline, noise1, growLimb, drawLimb, joinFade, graft, lengths } from './ink.mjs';
import { kit, rgrad, mushrooms } from './art.mjs';

const W = 240, H = 150;
const PALE = '{{v4}}', MID = '{{v3}}', FAR = '{{v2}}', DARK = '{{v1}}', INK = '{{k}}', ACC = '{{acc}}';

// the stage every vignette shares: a dark field, a glow behind the subject, far trunks, and a ground line
function stage(seed, glow = [120, 78, 90], o = {}) {
  const ink = new Ink(W, H, 1), r = rng(seed);
  ink.raw("<rect width='" + W + "' height='" + H + "' fill='" + DARK + "'/>");
  const gid = ink.id('g');
  rgrad(ink, gid, glow[0], glow[1], glow[2], [[0, o.glowCol || MID, 0.55], [0.55, o.glowCol || MID, 0.16], [1, MID, 0]]);
  ink.raw("<rect width='" + W + "' height='" + H + "' fill='url(#" + gid + ")'/>");
  // far trunks: flat, light-less, leaning a little; none in the middle third, where the subject stands
  for (let i = 0; i < 5; i++) {
    const left = i % 2 === 0, x = left ? r.range(8, 70) : r.range(170, 232), w = r.range(5, 12), lean = r.range(-6, 6);
    ink.poly([[x - w / 2, H], [x + w / 2, H], [x + w * 0.3 + lean, -4], [x - w * 0.3 + lean, -4]], FAR, " fill-opacity='" + r.range(0.45, 0.8).toFixed(2) + "'");
    if (r() < 0.6) { const y = r.range(30, 80), s = left ? 1 : -1; ink.stroke([[x + lean * (1 - y / H), y], [x + s * r.range(14, 26), y - r.range(10, 20)]], FAR, { w: w * 0.45, taperIn: 0, taperOut: 0.9, press: 0, op: 0.7 }); }
  }
  // the ground: a low lumpy band of ink, with a few blades of grass against the glow
  const gy = o.ground ?? 124, pts = [];
  for (let x = -10; x <= W + 10; x += 10) pts.push([x, gy + Math.sin(x * 0.045 + seed) * 3 + r.range(-1.5, 1.5)]);
  ink.poly(pts.concat([[W + 10, H + 10], [-10, H + 10]]), INK);
  for (let i = 0; i < 16; i++) {
    const x = r.range(0, W), y = gy + 2, h = r.range(6, 15), lean = r.range(-0.5, 0.5);
    ink.stroke([[x, y], [x + lean * h * 0.4, y - h * 0.6], [x + lean * h, y - h]], INK, { w: r.range(1.6, 2.6), taperIn: 0, taperOut: 0.9, press: 0.2, seed: i });
  }
  return { ink, r, gy };
}
// a closed spline outline, scaled about a point
const S = (pts, k = 1, cx = 0, cy = 0) => pts.map(([x, y]) => [cx + x * k, cy + y * k]);
// a crescent slash: a curve with width swelling in the middle (claw marks, the gash)
function slash(ctrl, w) {
  const c = spline(ctrl, 1), N = normals(c), n = c.length;
  const ws = c.map((_, i) => w * Math.sin(Math.PI * Math.min(1, (i + 1) / n)) ** 0.8);
  return c.map((p, i) => [p[0] + N[i][0] * ws[i] / 2, p[1] + N[i][1] * ws[i] / 2]).concat(c.map((p, i) => [p[0] - N[i][0] * ws[i] / 2, p[1] - N[i][1] * ws[i] / 2]).reverse());
}
// an acorn: nut and cap, at (x, y) the nut's middle, size s
function acorn(ink, r, K, x, y, s, tilt = 0) {
  const { body, carve, glint, closed } = K;
  const R = (pts) => pts.map(([px, py]) => { const dx = px * s, dy = py * s; return [x + dx * Math.cos(tilt) - dy * Math.sin(tilt), y + dx * Math.sin(tilt) + dy * Math.cos(tilt)]; });
  body(ink, r, closed(R([[-12, -4], [12, -4], [13, 6], [7, 17], [0, 22], [-7, 17], [-13, 6]])), PALE, { contour: true, seed: x, center: R([[-5, 2]])[0], w: 3 });
  glint(ink, R([[-8, 1], [-7, 9]]), 2.4);
  body(ink, r, closed(R([[-16, -3], [-12, -12], [0, -16], [12, -12], [16, -3], [0, 0]])), MID, { seed: x + 1, k: 0.3, w: 3, hatch: true, angle: 0.5 });
  for (let i = 0; i < 4; i++) carve(ink, R([[-10 + i * 6.5, -12 + Math.abs(i - 1.5) * 1.5], [-7 + i * 6.5, -3]]), 1.6, { tin: 0.1, tout: 0.2 });
  ink.stroke(R([[0, -15], [1, -20], [5, -23]]), INK, { w: 3.6, taperIn: 0, taperOut: 0.5, press: 0 });
}

export function vignettes() {
  const K = kit('detail'), { body, carve, glint, disc, closed } = K, out = {};

  // KINDLE: a small flame on a pile of twigs, and the fireflies it wakes
  {
    const { ink, r, gy } = stage(11, [120, 92, 100], { glowCol: ACC });
    for (const [a, b, w] of [[[72, gy + 2], [150, gy - 20]], [[170, gy + 2], [92, gy - 18]], [[96, gy + 1], [146, gy - 6]]].map((p) => [...p, 9])) {
      ink.stroke([a, b], INK, { w: w + 4, taperIn: 0.05, taperOut: 0.1, press: 0, seed: a[0] });
      ink.stroke([a, b], MID, { w, taperIn: 0.05, taperOut: 0.1, press: 0.2, seed: a[0] + 1 });
      carve(ink, [[a[0] + (b[0] - a[0]) * 0.3, a[1] + (b[1] - a[1]) * 0.3], [a[0] + (b[0] - a[0]) * 0.6, a[1] + (b[1] - a[1]) * 0.6]], 1.4, { tin: 0.2, tout: 0.3 });
    }
    const f = closed([[121, 30], [128, 52], [134, 60], [139, 48], [145, 68], [143, 86], [134, 98], [121, 102], [107, 97], [99, 86], [99, 68], [105, 52], [110, 62], [114, 46]]);
    body(ink, r, f, ACC, { contour: true, rings: 3, seed: 5, center: [121, 86], w: 3.4 });
    body(ink, r, closed([[121, 62], [129, 78], [129, 90], [121, 96], [113, 90], [113, 78]]), PALE, { seed: 6, w: 2.4, crescent: false });
    for (const [x, y, s] of [[48, 36, 3], [72, 22, 2.4], [178, 30, 3.2], [198, 58, 2.2], [160, 16, 2], [36, 70, 2]]) {
      ink.poly(disc(x, y, s * 2.4), ACC, " fill-opacity='0.18'"); ink.poly(disc(x, y, s), ACC); ink.poly(disc(x - s * 0.3, y - s * 0.3, s * 0.4), PALE);
    }
    out.kindle = ink.svg();
  }
  // RECKLESS LUNGE: three claw slashes torn across a thorn
  {
    const { ink, r, gy } = stage(12, [120, 70, 96]);
    const thorn = closed([[96, gy + 2], [150, gy + 2], [140, 96], [128, 60], [122, 26], [112, 64], [102, 96]]);
    body(ink, r, thorn, FAR, { hatch: true, angle: 1.4, seed: 3, w: 3.4 });
    for (const k of [-1, 0, 1]) {
      const x0 = 92 + k * 26, wd = 16 - Math.abs(k) * 3;
      const s = slash([[x0 - 20, 18 + Math.abs(k) * 8], [x0, 50], [x0 + 18, 86], [x0 + 30, 120 - Math.abs(k) * 8]], wd);
      body(ink, r, s, k === 0 ? ACC : PALE, { seed: k + 20, w: 3, k: 0.45 });
    }
    for (const [x, y, a] of [[60, 40, -2.4], [188, 104, 0.6], [196, 70, 0.2], [52, 96, 2.8]]) ink.stroke([[x, y], [x + Math.cos(a) * 12, y + Math.sin(a) * 12]], PALE, { w: 2.6, taperIn: 0, taperOut: 0.9, press: 0, op: 0.7 });
    out.lunge = ink.svg();
  }
  // SMALL & UNSEEN: a bush, and two eyes in the gap of its leaves
  {
    const { ink, r, gy } = stage(13, [120, 84, 100]);
    const bush = []; const lumps = [[52, 112, 22], [66, 76, 28], [100, 52, 30], [142, 50, 30], [176, 74, 28], [190, 110, 22]];
    for (const [cx, cy, R] of lumps) for (let i = 0; i <= 10; i++) { const a = Math.PI * (1 + i / 10) - 0.7 + (cx - 120) * 0.004; bush.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]); }
    bush.push([196, gy + 4], [44, gy + 4]);
    body(ink, r, closed(bush.filter((_, i) => i % 2 === 0), 1), FAR, { hatch: true, angle: 2.4, seed: 12, bias: 0.05, w: 3.6 });
    for (const [x, y, a] of [[70, 70, -0.8], [104, 40, -0.2], [146, 38, 0.4], [178, 70, 1.0], [56, 104, -1.4], [190, 100, 1.5]]) {
      const leaf = closed([[x, y], [x + Math.cos(a - 0.5) * 9, y + Math.sin(a - 0.5) * 9], [x + Math.cos(a) * 16, y + Math.sin(a) * 16], [x + Math.cos(a + 0.5) * 9, y + Math.sin(a + 0.5) * 9]], 0.8);
      body(ink, r, leaf, MID, { seed: x, w: 2, crescent: false });
    }
    ink.poly(closed([[76, 92], [120, 80], [164, 92], [120, 106]], 1), INK);
    for (const x of [104, 136]) { ink.poly(closed([[x - 11, 93], [x, 86], [x + 11, 93], [x, 99]], 0.6), ACC); ink.poly(closed([[x - 2, 88], [x + 2, 88], [x + 2, 98], [x - 2, 98]], 0.5), INK); ink.poly(disc(x - 4, 90.5, 1.4), PALE); }
    out.unseen = ink.svg();
  }
  // FOR THE OTHERS: two acorns sheltered under an arch of root
  {
    const { ink, r, gy } = stage(14, [120, 96, 90]);
    const arch = spline([[22, gy + 6], [38, 60], [90, 24], [150, 24], [204, 58], [220, gy + 6]], 1);
    ink.line(arch, INK, { w: 26, taperIn: 0.05, taperOut: 0.05, press: 0, rough: 0.12 });
    ink.line(arch, MID, { w: 18, taperIn: 0.05, taperOut: 0.05, press: 0.2, seed: 2 });
    const N = normals(arch);
    for (let i = 6; i < arch.length - 6; i += 9) carve(ink, [[arch[i][0] + N[i][0] * 6, arch[i][1] + N[i][1] * 6], [arch[i + 4][0] + N[i + 4][0] * 1, arch[i + 4][1] + N[i + 4][1] * 1]], 1.6, { tin: 0.1, tout: 0.4 });
    for (const [x, len, a] of [[64, 16, 0.6], [178, 18, 2.5]]) { const i = arch.findIndex((p) => p[0] >= x); ink.stroke([arch[i], [arch[i][0] + Math.cos(a) * len, arch[i][1] + Math.sin(a) * len + 8], [arch[i][0] + Math.cos(a) * len * 1.3, arch[i][1] + Math.sin(a) * len * 1.3 + 18]], INK, { w: 4, taperIn: 0, taperOut: 0.9, press: 0 }); }
    acorn(ink, r, K, 100, 98, 1.25, -0.18);
    acorn(ink, r, K, 140, 102, 1.05, 0.22);
    ink.poly(disc(120, 62, 4), ACC); ink.poly(disc(120, 62, 10), ACC, " fill-opacity='0.2'");
    out.others = ink.svg();
  }
  // OLD WOUND: a stitched gash across a slab of bark, and a single drop
  {
    const { ink, r, gy } = stage(15, [120, 70, 100]);
    const slab = closed([[44, 34], [196, 26], [206, 92], [190, 118], [52, 120], [34, 90]]);
    body(ink, r, slab, PALE, { hatch: true, angle: 0.3, seed: 8, w: 3.6, k: 0.3, op: 0.45 });
    for (const y of [48, 104]) carve(ink, [[58, y], [110, y - 3], [182, y + 2]], 1.4, { tin: 0.3, tout: 0.3 });
    const gash = slash([[60, 94], [100, 68], [146, 60], [184, 50]], 15);
    ink.poly(gash, INK);
    const c = spline([[60, 94], [100, 68], [146, 60], [184, 50]], 1);
    for (let i = 8; i < c.length - 6; i += 12) {
      const [x, y] = c[i]; ink.stroke([[x - 6, y - 12], [x + 6, y + 12]], MID, { w: 3, taperIn: 0, taperOut: 0, press: 0 });
      ink.stroke([[x - 6, y - 12], [x + 6, y + 12]], INK, { w: 1.2, taperIn: 0, taperOut: 0, press: 0, op: 0.6 });
    }
    const drop = closed([[118, 84], [124, 96], [124, 104], [118, 108], [112, 104], [112, 96]]);
    body(ink, r, drop, ACC, { seed: 9, w: 2.4, k: 0.35 });
    glint(ink, [[115, 98], [115.5, 102]], 1.8);
    out.wound = ink.svg();
  }
  // FORAGER'S EYE: a cluster of mushrooms, and an acorn found beside them
  {
    const { ink, r, gy } = stage(16, [110, 84, 96]);
    mushrooms(ink, r, 98, gy + 2, 4, 1.7);
    acorn(ink, r, K, 172, gy - 14, 1.1, 0.5);
    ink.poly(disc(160, 46, 3), ACC); ink.poly(disc(160, 46, 9), ACC, " fill-opacity='0.2'");
    for (const [x, y] of [[148, 40], [168, 36], [174, 52]]) ink.stroke([[160, 46], [x + (x - 160) * 0.4, y + (y - 46) * 0.4]], ACC, { w: 1.6, taperIn: 0.6, taperOut: 0.8, press: 0, op: 0.8 });
    out.forager = ink.svg();
  }
  // PLAY DEAD: a beetle on its back, legs curled up
  {
    const { ink, r, gy } = stage(17, [120, 84, 96]);
    const shell = closed([[66, gy - 4], [80, 76], [120, 64], [162, 72], [180, gy - 6], [150, gy + 2], [96, gy + 2]]);
    for (const [x, d] of [[86, -1], [104, -0.4], [124, 0.3], [140, 0.8], [154, 1.2], [72, -1.6]]) {
      const y = 76 - Math.abs(x - 120) * 0.1;
      const leg = [[x, y + 4], [x + d * 8, y - 16], [x + d * 14 + 4, y - 24], [x + d * 14 + 11, y - 19]];
      ink.stroke(leg, INK, { w: 8, taperIn: 0, taperOut: 0.55, press: 0.1, seed: x });
      ink.stroke(leg.slice(0, 3), FAR, { w: 3.4, taperIn: 0, taperOut: 0.6, press: 0.1, seed: x + 1 });
    }
    body(ink, r, shell, MID, { hatch: true, angle: 1.57, seed: 21, w: 3.6, k: 0.35 });
    for (const x of [100, 120, 140]) carve(ink, [[x, 70], [x + (x - 120) * 0.1, gy - 4]], 1.8, { tin: 0.1, tout: 0.2 });
    body(ink, r, disc(184, gy - 12, 13, 11, 18), FAR, { seed: 22, w: 3 });
    for (const s of [-1, 1]) ink.stroke([[190, gy - 20], [198 + s * 2, gy - 36 - s * 4], [206 + s * 6, gy - 38 - s * 6]], INK, { w: 2.2, taperIn: 0, taperOut: 0.8, press: 0 });
    ink.stroke([[180, gy - 14], [186, gy - 10]], ACC, { w: 2.4, taperIn: 0.2, taperOut: 0.2, press: 0 });
    ink.stroke([[180, gy - 10], [186, gy - 14]], ACC, { w: 2.4, taperIn: 0.2, taperOut: 0.2, press: 0 });
    out.playdead = ink.svg();
  }
  // BORROWED COURAGE: a lantern on a hook, its light pushing the dark back
  {
    const { ink, r } = stage(18, [120, 84, 110], { glowCol: ACC });
    ink.stroke([[20, 10], [120, 14], [226, 8]], INK, { w: 9, taperIn: 0, taperOut: 0, press: 0.1 });
    ink.stroke([[20, 10], [120, 14], [226, 8]], FAR, { w: 5, taperIn: 0, taperOut: 0, press: 0.1 });
    const loop = disc(120, 24, 9, 10, 30); loop.push(loop[0]); ink.line(loop, INK, { w: 4, taperIn: 0, taperOut: 0, press: 0 });
    const cap = closed([[96, 46], [120, 32], [144, 46], [140, 52], [100, 52]]);
    body(ink, r, cap, MID, { seed: 3, w: 3, k: 0.3 });
    const glass = closed([[100, 52], [140, 52], [146, 76], [140, 104], [100, 104], [94, 76]]);
    body(ink, r, glass, PALE, { seed: 4, w: 3, crescent: false, op: 0.3 });
    const f = closed([[120, 60], [127, 74], [129, 86], [120, 96], [111, 86], [113, 74]]);
    body(ink, r, f, ACC, { contour: true, rings: 2, seed: 5, center: [120, 88], w: 2.6 });
    for (const x of [100, 120, 140]) ink.stroke([[x, 52], [x + (x - 120) * 0.15, 78], [x, 104]], INK, { w: 4, taperIn: 0, taperOut: 0, press: 0 });
    body(ink, r, closed([[96, 104], [144, 104], [140, 114], [100, 114]]), MID, { seed: 6, w: 3, crescent: false });
    glint(ink, [[104, 62], [102, 80]], 2.4);
    out.courage = ink.svg();
  }
  return out;
}

// the marks in the card's corners: what suit it is, and the boon and the cost
export function marks() {
  const { g, body, carve, glint, disc, closed, star5 } = kit('small'), out = {};
  out.fang = g('tall', (ink, r) => {                                       // force: one hooked claw
    const c = spline([[14, 4], [26, 14], [32, 30], [26, 46]], 1), N = normals(c), n = c.length;
    const ws = c.map((_, i) => 14 * (1 - i / n) ** 0.7 + 1);
    body(ink, r, c.map((p, i) => [p[0] + N[i][0] * ws[i] / 2, p[1] + N[i][1] * ws[i] / 2]).concat(c.map((p, i) => [p[0] - N[i][0] * ws[i] / 2, p[1] - N[i][1] * ws[i] / 2]).reverse()), PALE, { seed: 1, k: 0.4 });
  });
  out.leaf = g('tall', (ink, r) => {                                       // stealth: a leaf with its vein carved
    body(ink, r, closed([[24, 2], [36, 14], [38, 28], [28, 42], [24, 46], [20, 42], [10, 28], [12, 14]]), PALE, { seed: 2, k: 0.35 });
    carve(ink, [[24, 44], [24, 26], [24, 8]], 2.6, { tin: 0, tout: 0.9 });
  });
  out.ember = g('tall', (ink, r) => {                                      // light and courage: a flame
    body(ink, r, closed([[24, 2], [32, 16], [38, 26], [36, 38], [24, 46], [12, 38], [10, 26], [18, 18], [20, 26]]), ACC, { seed: 3, k: 0.35 });
    body(ink, r, closed([[24, 24], [30, 34], [24, 42], [18, 34]]), PALE, { seed: 4, w: 2, crescent: false });
  });
  out.root = g('wide', (ink, r) => {                                       // kin: two roots knotted together
    for (const s of [-1, 1]) {
      const pts = spline([[24 - s * 20, 6], [24 - s * 4, 18], [24 + s * 6, 30], [24 + s * 18, 44]], 1);
      ink.line(pts, INK, { w: 12, taperIn: 0.1, taperOut: 0.6, press: 0 });
      ink.line(pts, MID, { w: 7, taperIn: 0.1, taperOut: 0.6, press: 0.1, seed: s + 3 });
    }
    body(ink, r, disc(24, 24, 7, 6), PALE, { seed: 5, w: 2.4 });
  });
  out.scar = g('square', (ink, r) => {                                     // trauma: a stitched slash
    const s = slash([[4, 40], [20, 26], [44, 8]], 11);
    ink.poly(s, INK);
    for (const [x, y] of [[13, 33], [24, 23], [35, 14]]) ink.stroke([[x - 6, y - 6], [x + 6, y + 6]], PALE, { w: 3.4, taperIn: 0, taperOut: 0, press: 0 });
  });
  out.boon = g('round', (ink, r) => {                                      // what the card gives: a sprout
    ink.stroke([[24, 46], [24, 30], [26, 20]], INK, { w: 6, taperIn: 0, taperOut: 0.3, press: 0 });
    for (const sx of [-1, 1]) body(ink, r, closed([[25, 22], [25 + sx * 8, 10], [25 + sx * 20, 6], [25 + sx * 16, 18]], 1), PALE, { seed: 6 + sx, k: 0.35 });
  });
  out.cost = g('round', (ink, r) => {                                      // what it costs: a thorn
    body(ink, r, closed([[6, 44], [42, 44], [30, 34], [22, 4], [18, 34]], 1), ACC, { seed: 8, k: 0.4 });
    glint(ink, [[20, 30], [21.5, 16]], 2);
  });
  return out;
}

// the back of every card: a ring of thorned twig round an acorn, on a dark field
export function back(seed = 9) {
  const Wb = 168, Hb = 252, ink = new Ink(Wb, Hb, 1), r = rng(seed), K = kit('detail');
  ink.raw("<rect width='" + Wb + "' height='" + Hb + "' fill='" + DARK + "'/>");
  const gid = ink.id('g');
  rgrad(ink, gid, 84, 126, 110, [[0, MID, 0.45], [0.6, FAR, 0.2], [1, FAR, 0]]);
  ink.raw("<rect width='" + Wb + "' height='" + Hb + "' fill='url(#" + gid + ")'/>");
  // a faint field of leaves, in rows, so the back reads as a pattern at a distance
  for (let y = 18; y < Hb; y += 26) for (let x = (y / 26) % 2 ? 14 : 28; x < Wb; x += 28) {
    const a = r.range(-0.6, 0.6) - Math.PI / 2;
    ink.poly(K.closed([[x, y], [x + Math.cos(a - 0.6) * 5, y + Math.sin(a - 0.6) * 5], [x + Math.cos(a) * 10, y + Math.sin(a) * 10], [x + Math.cos(a + 0.6) * 5, y + Math.sin(a + 0.6) * 5]], 0.8), FAR, " fill-opacity='0.55'");
  }
  // the ring: a twig bent round, with thorns pointing out
  const ring = K.disc(84, 126, 54, 64, 64, 0.1); ring.push(ring[0], ring[1]);
  ink.line(ring, INK, { w: 13, taperIn: 0, taperOut: 0, press: 0, rough: 0.1 });
  ink.line(ring, MID, { w: 7, taperIn: 0, taperOut: 0, press: 0.2, seed: 3 });
  for (let i = 0; i < 64; i += 4) {
    const [x, y] = ring[i], a = Math.atan2((y - 126) / 64, (x - 84) / 54), b = a + 0.5;
    ink.poly([[x + Math.cos(a - 0.4) * 4, y + Math.sin(a - 0.4) * 4], [x + Math.cos(b) * 15, y + Math.sin(b) * 15], [x + Math.cos(a + 0.4) * 5, y + Math.sin(a + 0.4) * 5]], INK);
  }
  acorn(ink, r, K, 84, 132, 1.7);
  ink.poly(K.disc(84, 52, 3), ACC); ink.poly(K.disc(84, 200, 3), ACC);
  return ink.svg();
}

// The vine frame. Two vines, each from one corner: up the side, across the top (or bottom) and round the next
// corner, where it coils. Turned half round, the second is the first's twin, and where they meet they braid.
// The limbs are the wood's own (drawLimb), the tendrils grafted on with the same seamless joins.
export function vines(seed = 21) {
  const Wc = 168, Hc = 252, C = 6.5, R = 15, ink = new Ink(Wc, Hc, 1);
  // the frame's centre line, clockwise from the bottom of the left side, a point a pixel
  const loop = [];
  const seg = (x0, y0, x1, y1) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)); for (let i = 0; i < n; i++) loop.push([x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]); };
  const arc = (cx, cy, a0) => { const n = Math.ceil(R * Math.PI / 2); for (let i = 0; i < n; i++) { const a = a0 + (Math.PI / 2) * i / n; loop.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]); } };
  seg(C, Hc - C - R, C, C + R); arc(C + R, C + R, Math.PI);
  seg(C + R, C, Wc - C - R, C); arc(Wc - C - R, C + R, -Math.PI / 2);
  seg(Wc - C, C + R, Wc - C, Hc - C - R); arc(Wc - C - R, Hc - C - R, 0);
  seg(Wc - C - R, Hc - C, C + R, Hc - C); arc(C + R, Hc - C - R, Math.PI / 2);
  const P = loop.length, at = (s) => loop[((Math.round(s) % P) + P) % P];
  const half = P / 2, side = Hc - 2 * C - 2 * R, top = Wc - 2 * C - 2 * R, quarter = R * Math.PI / 2;
  const span = 46 + side + quarter + top + quarter + 58;
  const vine = (s0, sd, phase) => {
    const r = rng(sd), nz = noise1(sd * 7 + 3), pts = [], widths = [];
    for (let s = 0; s <= span; s += 2) {
      const a = at(s0 + s), b = at(s0 + s + 2), tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
      const nx = -ty / l, ny = tx / l;                     // toward the outside
      const t = s / span, off = 1.9 * Math.sin(s / 17 + phase) + 0.8 * nz(s * 0.04);
      pts.push([a[0] + nx * off, a[1] + ny * off]);
      widths.push(9.4 * Math.min(1, 0.35 + t * 9) * Math.max(0.3, (1 - t) ** 0.7) * (1 + 0.08 * Math.sin(s / 7 + phase)));
    }
    // the tip coils inward, tighter as it goes
    let [x, y] = pts[pts.length - 1], [px, py] = pts[pts.length - 2], a = Math.atan2(y - py, x - px), w = widths[widths.length - 1];
    for (let i = 0; i < 34; i++) {
      const u = i / 34; a += 0.06 + u * u * 0.62; x += Math.cos(a) * 1.5; y += Math.sin(a) * 1.5;
      pts.push([x, y]); widths.push(Math.max(0.6, w * (1 - u * 0.85)));
    }
    return { pts, widths, len: pts.length * 2, r };
  };
  const ivy = (r, x, y, a, s) => {           // an ivy leaf: three soft lobes, a midrib, a stalk
    const pt = (u, v) => [x + Math.cos(a) * u * s - Math.sin(a) * v * s, y + Math.sin(a) * u * s + Math.cos(a) * v * s];
    const ring = [[0, 0], [0.3, -0.55], [0.55, -0.85], [0.95, -0.6], [1.05, -0.2], [1.55, 0], [1.05, 0.2], [0.95, 0.6], [0.55, 0.85], [0.3, 0.55]].map(([u, v]) => pt(u, v));
    ink.poly(spline(ring.concat([ring[0], ring[1], ring[2]]), 1).slice(2), '{{v3}}');
    ink.line(spline(ring.concat([ring[0], ring[1]]), 1), '{{k}}', { w: 0.9, taperIn: 0, taperOut: 0, press: 0.3, seed: Math.floor(r() * 1e5) });
    ink.line([pt(0.05, 0), pt(0.7, 0.02), pt(1.35, 0)], '{{k}}', { w: 0.7, taperIn: 0.1, taperOut: 0.8, press: 0, seed: 3, op: 0.8 });
    ink.line([pt(0.62, 0), pt(0.9, -0.42)], '{{v1}}', { w: 0.5, taperIn: 0, taperOut: 0.9, op: 0.7 });
    ink.line([pt(0.62, 0), pt(0.9, 0.42)], '{{v1}}', { w: 0.5, taperIn: 0, taperOut: 0.9, op: 0.7 });
  };
  const L = { fill: '{{v2}}', groove: '{{v3}}', grooveOp: 0.7, outline: 1.5, grooves: 3, twist: 0.09, light: 1 };
  const decorate = (v, inward) => {
    const { pts, widths, r } = v, Ls = lengths(pts), N = normals(pts);
    // tendrils: thin, grafted on, curling along the edge
    for (let d = 30 + r.range(0, 12); d < Ls[Ls.length - 1] - 70; d += r.range(48, 66)) {
      const i = Ls.findIndex((q) => q >= d), [x, y] = pts[i], tx = pts[i + 1][0] - x, ty = pts[i + 1][1] - y;
      const head = Math.atan2(ty, tx), dir = r() < 0.5 ? 1 : -1;
      const tl = growLimb(r, { x, y, ang: head + dir * 0.55, len: r.range(20, 28), w: Math.min(2.6, widths[i] * 0.45), curl: 3.2, curlDir: -dir, wander: 0.2, step: 1.4, tipW: 0.3 });
      const fade = joinFade(ink, tl, v);
      drawLimb(ink, r, tl, { ...L, outline: 0.9, grain: false, hatchOn: false, fill: '{{v2}}', fade });
    }
    // leaves on short stalks, lying along the vine, to the inside
    for (let d = 14 + r.range(0, 10); d < Ls[Ls.length - 1] - 40; d += r.range(15, 30)) {
      const i = Ls.findIndex((q) => q >= d); if (i < 1 || i >= pts.length - 1) continue;
      const [x, y] = pts[i], head = Math.atan2(pts[i + 1][1] - y, pts[i + 1][0] - x);
      const sgn = r() < 0.7 ? inward : -inward, a = head + sgn * r.range(0.45, 0.85);
      const off = widths[i] * 0.45, bx = x - N[i][0] * off * sgn, by = y - N[i][1] * off * sgn;
      ivy(r, bx, by, a, r.range(3.8, 6.6) * (sgn === inward ? 1 : 0.7));
    }
  };
  const A = vine(-46, seed, 0), B = vine(half - 46, seed + 5, Math.PI);
  // the braid: each vine's base under the other's tip, so the order is B's body, A, then B's tip over A's base
  const cut = (v, from, to) => ({ pts: v.pts.slice(from, to), widths: v.widths.slice(from, to), r: v.r });
  const tipAt = Math.floor(B.pts.length * 0.8);
  drawLimb(ink, B.r, cut(B, 0, tipAt + 1), L); decorate(cut(B, 0, tipAt + 1), 1);
  drawLimb(ink, A.r, A, L); decorate(A, 1);
  drawLimb(ink, B.r, cut(B, tipAt, B.pts.length), { ...L, from: 0 }); decorate(cut(B, tipAt - 2, B.pts.length), 1);
  return ink.svg();
}

// The deck: each card a boon and a cost. `n` is how many copies the starting deck holds; 0 is a card that is dealt
// in by the story (Old Wound comes with a bleeding wound, and leaves at camp).
export const DECK = [
  { id: 'lunge', name: 'Reckless Lunge', suit: 'fang', cost: 0, n: 2, boon: 'A strong push on a physical action', bane: 'Guard open: the next hit on you lands harder', flav: 'Small does not mean slow.' },
  { id: 'unseen', name: 'Small & Unseen', suit: 'leaf', cost: 0, n: 2, boon: 'Stealth or escape almost always works', bane: 'Slow: you lose the initiative', flav: 'Be the leaf. Be nothing.' },
  { id: 'forager', name: "Forager's Eye", suit: 'leaf', cost: 0, n: 2, boon: 'Find food or material in passing', bane: 'You make noise: danger rises this turn', flav: 'The forest feeds the patient.' },
  { id: 'courage', name: 'Borrowed Courage', suit: 'ember', cost: 1, n: 1, boon: '+2 to this check', bane: '-1 morale after the scene', flav: 'Paid back later, with interest.' },
  { id: 'others', name: 'For the Others', suit: 'root', cost: 1, n: 1, boon: 'An ally gets the benefit of your action', bane: 'You take the risk in their place', flav: 'Roots hold each other up.' },
  { id: 'playdead', name: 'Play Dead', suit: 'leaf', cost: 0, n: 1, boon: 'Predators lose interest', bane: 'You cannot act next turn', flav: 'Hold your breath. Longer.' },
  { id: 'kindle', name: 'Kindle', suit: 'ember', cost: 1, n: 1, boon: 'Light: fireflies, a spark, glowmoss', bane: 'The light carries. Something sees it.', flav: 'Every flame is a beacon.' },
  { id: 'wound', name: 'Old Wound', suit: 'scar', cost: 2, n: 0, boon: 'A memory drives you: +1', bane: 'If you are hit, the bleeding returns', flav: 'Share it at camp to let it heal.' },
];

export function cards() { return { vignettes: vignettes(), marks: marks(), back: back(), vines: vines() }; }
