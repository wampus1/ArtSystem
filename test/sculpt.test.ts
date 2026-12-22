// Sculpts (v0.14): creatures built in space, rendered as sprites, posed and animated.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { render } from "../src/core/render.js";
import { readSculpt, solveJoints, sculptAt, SAnim, SPose, stillPose, V3 } from "../src/core/sculpt.js";
import { swapSides } from "../src/script/sculptcmd.js";
import { frames } from "../src/render/frames.js";
import { view } from "../src/render/views.js";
import { describe } from "../src/perception/describe.js";
import { measure } from "../src/perception/measure.js";
import { creatureStats } from "../src/perception/creature.js";
import { helpText } from "../src/script/help.js";

const go = (src: string) => { const s = new Session(), r = s.apply(src); assert.ok(r.ok, r.text); return s; };
const node = (s: Session, n = "t") => s.doc.nodes.get(s.doc.find(n)!)!;
const rows = (s: Session) => node(s).props.rows.split("/");
const count = (s: Session, c: string) => rows(s).join("").split(c).length - 1;
const box = (s: Session, c: string) => { let x0 = 99, y0 = 99, x1 = -1, y1 = -1; rows(s).forEach((r, y) => [...r].forEach((q, x) => { if (q === c) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } })); return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, cx: (x0 + x1) / 2 }; };
const near = (a: V3, b: V3, e = 0.05) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < e, `${a} is not ${b}`);
// a table on four legs with one marked end: enough to see turning, covering and feet
const T = (opt = "", more = "", tail = "") => `canvas 48
sculpt t size=48x48 a=#8a6040 b=#406a90 c=#50a060 x=#101018! ${opt}
  joint top (0,16,0)
  joint leg (8,14,6) parent=top mirror
  joint toe (8,2,6) parent=leg
  part slab
    a box (0,16,0,11,3,8)
    b ball (13,18,0,4)
  part legs
    c limb (leg,2) (toe,1.8)
    c limb (-8,14,6,2) (-8,2,6,1.8) mirror
${more}
end
${tail}`;

test("a level side view stands on one line; turned and seen from above the feet spread", () => {
  const flat = go(T("yaw=0 pitch=0")), deep = go(T("yaw=35 pitch=25"));
  const foot = (s: Session) => { const r = rows(s), b = Array.from({ length: 48 }, (_, x) => { for (let y = 47; y >= 0; y--) if (r[y][x] === "c") return y; return -1; }).filter((v) => v > 0); return Math.max(...b) - Math.min(...b); };
  assert.ok(foot(flat) <= 1, `flat ${foot(flat)}`); assert.ok(foot(deep) >= 6, `deep ${foot(deep)}`);
});

test("one unit is one pixel, the nose points left, face=right and yaw=180 turn it around", () => {
  const s = go(T("yaw=0 pitch=0")), a = box(s, "a");
  assert.ok(Math.abs(a.w - 22) <= 1 && Math.abs(a.h - 6) <= 1, `${a.w}x${a.h}`);
  assert.ok(box(s, "b").cx < a.cx);
  for (const q of ["face=right yaw=0", "yaw=180"]) { const r = go(T(`pitch=0 ${q}`)); assert.ok(box(r, "b").cx > box(r, "a").cx, q); }
  assert.ok(Math.abs(box(go(T("yaw=90 pitch=0")), "a").w - 16) <= 1); // from the front: its width
});

test("near things cover far ones, and a decal on the far side is not drawn", () => {
  const eye = "  part eyes\n    x dot (0,16,8) size=2x2\n    x dot (0,16,-8) size=3x3";
  assert.equal(count(go(T("yaw=0 pitch=0", eye)), "x"), 4); assert.equal(count(go(T("yaw=180 pitch=0", eye)), "x"), 9);
  const sunk = "  part eyes\n    x dot (0,16,6) size=2x2"; // two pixels under the skin: moves onto it
  assert.equal(count(go(T("yaw=0 pitch=0", sunk)), "x"), 4);
  const s = new Session(), r = s.apply(T("yaw=0 pitch=0", "  part eyes\n    x dot (0,16,-8)")); assert.match(r.text, /not visible from here/);
});

test("the whole ramp is used, the author's color in the middle, creases darker than what covers them", () => {
  const s = go(T("light=top_left")), t = node(s).props.tones, r = rows(s).join(""), a = [...t].filter((v, i) => r[i] === "a").map(Number), n = s.doc.palette.ramps.get(s.doc.palette.entry(s.doc.palette.resolve(/a=(\S+?)(?::| |$)/.exec(node(s).props.legend)![1]))!.group)!;
  assert.equal(Math.min(...a), 0); assert.ok(Math.max(...a) >= n.indices.length - 2);
  const mid = a.sort((x, y) => x - y)[a.length >> 1]; assert.ok(Math.abs(mid - n.baseStep) <= 1, `${mid} ${n.baseStep}`);
});

test("light and materials change without touching the shape", () => {
  const s = go(T()), before = node(s).props.rows, tones = node(s).props.tones;
  assert.ok(s.apply("edit t light=bottom_right").ok); assert.equal(node(s).props.rows, before); assert.notEqual(node(s).props.tones, tones);
  assert.ok(s.apply("edit t a=steel").ok); assert.equal(node(s).props.rows, before);
  assert.ok(s.apply("edit t recolor=[steel=gold]").ok); assert.match(node(s).props.legend, /a=gold/); assert.ok(render(s.doc));
});

test("sculpt NAME alone turns it, add=true replaces one part, the rest and the poses stay", () => {
  const s = go(T("", "", "pose t up leg_l=40\nanim t go frames=4\n  0 rest\n  2 up\nend"));
  assert.ok(s.apply("sculpt t yaw=80").ok); assert.equal(readSculpt(node(s).props)!.yaw, 80); assert.equal(readSculpt(node(s).props)!.parts.length, 2);
  const r = s.apply("sculpt t add=true\n  part slab\n    a ball (0,16,0,6)\nend"); assert.ok(r.ok, r.text);
  const m = readSculpt(node(s).props)!; assert.equal(m.parts.length, 2); assert.equal(m.parts[0].lines.length, 1); assert.equal(m.yaw, 80); assert.equal(count(s, "b"), 0);
  assert.deepEqual(Object.keys(JSON.parse(node(s).props.poses)), ["up"]); assert.deepEqual(Object.keys(JSON.parse(node(s).props.anims)), ["go"]);
  assert.match(s.apply("sculpt t\n  joint top (0,16,0)\n  part slab\n    a ball (0,16,0,6)\nend").text, /up, go used joints that are gone/);
});

test("mirror makes both sides; a pose on the pair moves both outward", () => {
  const m = readSculpt(node(go(T())).props)!; assert.deepEqual(m.joints.map((j) => j.name), ["top", "leg_l", "leg_r", "toe_l", "toe_r"]);
  const at = (p: SPose) => solveJoints(m, p).at, rest = at(stillPose()); near(rest.get("toe_r")!.p, [8, 2, -6]);
  const s = go(T("", "", "pose t wide leg=(0,30,0)\npose t kick leg=(90,0,0)")), P = JSON.parse(node(s).props.poses);
  const w = at(P.wide); assert.ok(w.get("toe_l")!.p[2] > 11); assert.ok(w.get("toe_r")!.p[2] < -11);
  near(at(P.kick).get("toe_l")!.p, [20, 14, 6]); // swing: what hangs goes forward
});

test("JOINT.to puts a foot on the point and keeps the lengths; out of reach is said", () => {
  const src = `canvas 48\nsculpt t size=48x48 a=#806050\n  joint hip (0,20,0)\n  joint thigh (0,18,0) parent=hip\n  joint knee (2,10,0) parent=thigh\n  joint foot (0,2,0) parent=knee\n  part all\n    a limb (thigh,3) (knee,2) (foot,2)\nend\npose t down hip.move=(0,-4,0) foot.to=(0,2,0)`;
  const s = go(src), m = readSculpt(node(s).props)!, q = solveJoints(m, JSON.parse(node(s).props.poses).down).at, L = (a: string, b: string) => Math.hypot(...[0, 1, 2].map((k) => q.get(a)!.p[k] - q.get(b)!.p[k]));
  near(q.get("foot")!.p, [0, 2, 0]); assert.ok(Math.abs(L("thigh", "knee") - Math.hypot(2, 8)) < 0.01); assert.ok(Math.abs(L("knee", "foot") - Math.hypot(2, 8)) < 0.01); assert.ok(q.get("knee")!.p[0] > 3); // bends the way it was drawn
  assert.match(s.apply("pose t far foot.to=(30,2,0)").text, /can't reach/);
});

test("animation: loops meet, swap mirrors, a planted foot stays, frames differ, spin turns", () => {
  const m = readSculpt(node(go(T())).props)!, p: SPose = { rot: { leg_l: [30, 10, 0], top: [5, 4, 3] }, move: {}, to: {} }, q = swapSides(m, p);
  assert.deepEqual(q.rot, { leg_r: [30, 10, 0], top: [5, -4, -3] }); assert.deepEqual(swapSides(m, q), p);
  const s = go(T("shadow=#202028", "", "pose t step leg_l=30 leg_r=-20\nanim t walk frames=4\n  0 step\n  2 step swap\n  wave [top] move=(0,1,0)\nend\nanim t round frames=4\n  spin 360\nend")), a = JSON.parse(node(s).props.anims).walk as SAnim;
  assert.deepEqual(sculptAt(m, a, 4).rot.leg_l, sculptAt(m, a, 0).rot.leg_l); assert.equal(sculptAt(m, a, 2).rot.leg_r[0], 30);
  const f = frames(s.doc, "walk"); assert.equal(f.frames.length, 4); assert.notDeepEqual(f.frames[0], f.frames[2]);
  assert.equal(sculptAt(m, JSON.parse(node(s).props.anims).round, 1).yaw, 90); assert.notDeepEqual(frames(s.doc, "round").frames[0], frames(s.doc, "round").frames[1]);
});

test("room= leaves space underneath, and an animation that leaves the picture is reported with its frames", () => {
  const s = go(T("yaw=0 pitch=0 room=12")), low = Math.max(...rows(s).map((r, y) => (/[^.]/.test(r) ? y : 0))); assert.ok(low === 35 || low === 36, String(low));
  assert.match(s.apply("anim t drop frames=4\n  0 rest\n  2 rest top.move=(0,-20,0)\nend").text, /leaves the 48x48 map by up to \d+ px at the bottom \(frame 2\)/);
  assert.doesNotMatch(s.apply("anim t hop frames=4\n  0 rest\n  2 rest top.move=(0,3,0)\nend").text, /leaves/);
});

test("a new map size stays centered unless the place was chosen; hanging over the canvas is said", () => {
  const src = T("size=30x34 yaw=0 pitch=0").replace("size=48x48 ", "").replace("canvas 48", "canvas 60x50"), feet = (s: Session) => { const d = render(s.doc).canvas.data; let n = 0; for (const v of d) if (v) n++; return n; };
  const s = go(src), n = feet(s), r = s.apply("sculpt t size=60x50"); assert.doesNotMatch(r.text, /cut off/); assert.equal(feet(s), n); assert.deepEqual(node(s).place, { mode: "at", at: "(0,0)" });
  const k = go(src.replace("sculpt t ", "sculpt t at=(20,10) ")), q = k.apply("sculpt t size=60x50"); assert.deepEqual(node(k).place, { mode: "at", at: "(20,10)" }); assert.match(q.text, /cut off by the 60x50 canvas: .*at the bottom/);
});

test("the ground shadow lies outside the outline and is not outlined", () => {
  const plain = go(T()), s = go(T("shadow=#204060")), v = s.doc.palette.resolve("ground_shadow"), a = render(plain.doc).canvas.data, b = render(s.doc).canvas.data; let n = 0;
  for (let i = 0; i < b.length; i++) if (b[i] === v) { n++; assert.equal(a[i], 0); } else assert.equal(b[i] === 0, a[i] === 0);
  assert.ok(n > 40, String(n));
});

test("digits make toes with claws, pointing where they are told", () => {
  const s = go(T("yaw=0 pitch=0 k=#ffffff!", "  part foot\n    c digits (0,3,16,3) n=3 len=4 claw=k")), k = box(s, "k"); assert.ok(count(s, "k") > 0);
  const b = go(T("yaw=0 pitch=0 k=#ffffff!", "  part foot\n    c digits (0,3,16,3) n=3 len=4 claw=k dir=(-1,0,0)")); assert.ok(box(b, "k").x0 > k.x1, "forward is left at yaw 0");
});

test("a coat leaves the outline, stays on its own letters and is the same every time", () => {
  const base = (more: string) => go(`canvas 48\nsculpt t size=48x48 yaw=0 pitch=0 b=#804020 g=#40a040 m=#8090a0\n  joint hip (0,22,0)\n  part body\n    b ball (0,22,0,12)\n${more}end`), n = (s: Session) => rows(s).join("").replace(/\./g, "").length;
  const bare = base(""), hair = base("    b coat on=b len=6 w=1.5 step=4 lift=0.6\n"), plate = base("    g coat on=b len=5 w=2.5 step=5 form=plate\n");
  assert.ok(n(hair) > n(bare) * 1.08, `${n(hair)} ${n(bare)}`); assert.ok(count(plate, "g") > n(bare) * 0.5); assert.deepEqual(rows(hair), rows(base("    b coat on=b len=6 w=1.5 step=4 lift=0.6\n")));
  // armor over the skin stays clean, an area limits the growth
  const armor = base("    m ball (0,22,0,13.5) blend=0\n    g coat on=b len=5 w=1.5 step=4\n"); assert.equal(count(armor, "g"), 0);
  const top = base("    g coat (0,34,0,7) on=b len=5 w=1.5 step=4\n"); assert.ok(count(top, "g") > 5); assert.ok(box(top, "g").y1 < 30, String(box(top, "g").y1));
});

test("a rough big model is told what is missing, a small one is left alone", () => {
  const src = (n: number) => `canvas 96\nsculpt t yaw=0 pitch=0 scale=${n} b=#804020\n  joint hip (0,12,0)\n  joint foot (6,2,3) parent=hip mirror\n  part body\n    b ball (0,14,0,14,9,6)\n    b limb (hip,4) (foot,2.5)\nend`, big = new Session().apply(src(3)).text;
  for (const w of [/not finished/, /left and right foot/, /one color reads as clay/, /block-out/, /outline/, /strict side view/]) assert.match(big, w); assert.doesNotMatch(new Session().apply(src(0.7)).text, /not finished/);
});

test("chains, also in a ring, are named, tapered, posed and waved as one", () => {
  const src = (more: string) => `canvas 64\nsculpt t size=64x64 yaw=0 pitch=0 a=#806040 b=#40a080\n  joint hip (0,24,0)\n${more}end`;
  const s = go(src("  chain arm (0,24,0) (12,30,0) (24,24,0) n=5 parent=hip\n  part p\n    a ball (hip,5)\n    b limb (arm*,3,1)\n    a ball (arm*5,2)\n")), J = readSculpt(node(s).props)!.joints; assert.deepEqual(J.map((j) => j.name), ["hip", "arm1", "arm2", "arm3", "arm4", "arm5"]); near(J[5].p, [24, 24, 0]);
  const x = box(s, "b"); assert.ok(s.apply("pose t up arm*=15").ok); assert.ok(box(s, "b").y0 < x.y0, "every joint turned");
  const r = s.apply("anim t sway frames=4\n  0 rest\n  wave [arm*] amp=8\nend"); assert.ok(r.ok, r.text);
  const q = go(src("  chain arm (4,24,0) (20,24,0) n=3 parent=hip ring=4\n  part p\n    a ball (hip,5)\n    b limb (arm*,2)\n")), K = readSculpt(node(q).props)!, at = (n: string, p: SPose = stillPose()) => solveJoints(K, p).at.get(n)!.p;
  near(at("arm_a3"), [20, 24, 0]); near(at("arm_b3"), [0, 24, 20]); near(at("arm_c3"), [-20, 24, 0]);
  // the same angle lifts each arm in its own plane
  const p = { ...stillPose(), rot: Object.fromEntries(["a", "b", "c", "d"].map((k) => [`arm_${k}1`, [90, 0, 0] as V3])) }; for (const k of ["a", "b", "c", "d"]) assert.ok(at(`arm_${k}3`, p)[1] > 39, k);
  const z = go(src("  chain tail (0,24,0) (-20,24,0) n=3 parent=hip ring=3 axis=z arc=90\n  part p\n    a limb (tail*,2)\n")), Z = readSculpt(node(z).props)!.joints.filter((j) => j.name.endsWith("3")).map((j) => Math.round(j.p[1])); assert.deepEqual([...Z].sort((a, b) => a - b), [10, 24, 38]);
});

test("stagger sets every second arm behind and darker", () => {
  const src = (w: string) => `canvas 64\nsculpt t size=64x64 yaw=0 pitch=0 a=#c07040\n  joint hip (24,20,0)\n  chain tail (18,20,0) (-14,24,0) n=4 parent=hip ring=5 axis=z arc=110 ${w}\n  part p\n    a limb (tail*,1,4,1)\nend`, s = go(src("stagger=8")), J = readSculpt(node(s).props)!.joints;
  const z = (n: string) => J.find((j) => j.name === n)!.p[2]; assert.ok(z("tail_a4") > 4 && z("tail_b4") < -7 && z("tail_c4") > 4);
  const mean = (s: Session) => { const c = render(s.doc).canvas, p = s.doc.palette.lightnessTable(); let q = 0, n = 0; for (const v of c.data) if (v) { q += p[v]; n++; } return q / n; }; assert.ok(mean(s) < mean(go(src(""))) - 0.01);
});

test("a wing closes its edge however few feathers are asked for, and fur has no glints", () => {
  const wing = (n: number) => count(go(`canvas 90\nsculpt t size=90x90 yaw=0 pitch=0 a=#806040 b=#e0d0b0\n  joint sho (0,20,2)\n  joint elb (-4,34,3) parent=sho\n  joint wri (4,50,4) parent=elb\n  part p\n    a ball (sho,4)\n    b wing (sho) (elb) (wri) len=30 n=${n} w=3\nend`), "b");
  assert.ok(wing(4) > wing(16) * 0.9, `${wing(4)} ${wing(16)}`);
  const top = (coat: string) => { const s = go(`canvas 48\nsculpt t size=48x48 yaw=0 pitch=0 a=#c06030\n  joint hip (0,24,0)\n  part p\n    a ball (hip,16)\n    ${coat}\nend`), c = render(s.doc).canvas, p = s.doc.palette.lightnessTable(); let m = 0; for (const v of c.data) if (v) m = Math.max(m, p[v]); return m; };
  assert.ok(top("a coat on=a len=4 w=2") < top("a ball (hip,2)") - 0.03, `${top("a coat on=a len=4 w=2")} ${top("a ball (hip,2)")}`);
});

test("armor takes the form of the body, stays in its area and gets an edge", () => {
  const s = go("canvas 48\nsculpt t size=48x48 yaw=0 pitch=0 a=#a05030 k=#506080:metal g=#e0b050\n  joint hip (0,24,0)\n  part b\n    a limb (0,6,0,6) (0,42,0,6)\n  part armor\n    k shell (0,24,0,14,7,14) on=a thick=2 trim=g\nend"), k = box(s, "k"), g = box(s, "g"), a = box(s, "a");
  assert.ok(count(s, "k") > 40 && count(s, "g") > 10); assert.ok(g.x1 - g.x0 + 1 <= 18, "not the whole area"); assert.ok(g.x0 < a.x0, "stands off the skin"); assert.ok(g.y0 <= k.y0 && g.y1 >= k.y1);
  const r = new Session().apply("canvas 48\nsculpt t a=#a05030 k=#506080\n  joint hip (0,24,0)\n  part b\n    a ball (0,6,0,5)\n    k shell (0,40,0,4)\nend"); assert.match(r.text, /touches no shape/);
});

test("fans and branches spread out; clear bodies show what they hold", () => {
  const one = (l: string) => go(`canvas 64\nsculpt t size=64x64 yaw=0 pitch=0 a=#806040 b=#e0d0b0\n  joint hip (0,20,0)\n  part p\n    a ball (hip,4)\n    ${l}\nend`);
  const f = box(one("b fan (hip,0,2,0,24) n=7 w=2 dir=(-1,0.2,0) to=(1,0.2,0)"), "b"); assert.ok(f.x1 - f.x0 > 36, JSON.stringify(f));
  const bare = one("b limb (hip,0,0,0,2) (hip,-4,30,0,1)"), tree = one("b branch (hip,0,0,0,2) (hip,-4,30,0,1) n=4 len=14 dir=(1,0,0)"); assert.ok(box(bare, "b").x0 - box(tree, "b").x0 >= 5, "tines reach forward");
  const jar = (w: string) => go(`canvas 48\nsculpt t size=48x48 yaw=0 pitch=0 a=#60c080 b=#e0d0b0\n  joint hip (0,24,0)\n  part p\n    a ball (hip,16) ${w}\n    b ball (hip,6) blend=0\nend`); assert.equal(count(jar(""), "b"), 0); assert.ok(rows(jar("clear")).join("").replace(/[.a]/g, "").length > 60); assert.ok(count(jar("clear"), "a") > 300);
});

test("wings follow their arm, blades and tips are drawn, things in a clear body take its color", () => {
  const one = (l: string, more = "") => go(`canvas 80\nsculpt t size=80x80 yaw=0 pitch=0 a=#806040 b=#e0d0b0 c=#4060a0 ${more}\n  joint hip (0,20,0)\n  joint sho (0,24,2) parent=hip\n  joint wri (-4,48,4) parent=sho\n  part p\n    a ball (hip,5)\n    ${l}\nend`);
  const f = one("b wing (sho) (wri) len=20 tip=c"), up = box(f, "b"); assert.ok(count(f, "b") > 200 && count(f, "c") > 15); f.apply("pose t down sho=(80,0,0)"); assert.ok(box(f, "b").y1 - box(f, "b").y0 !== up.y1 - up.y0);
  const m = one("b wing (sho) (wri) form=membrane len=24 n=4 bone=c"); assert.ok(count(m, "b") > 250 && count(m, "c") > 40);
  for (const k of ["leaf", "spade", "arrow", "fin"]) assert.ok(count(one(`b blade (hip,-4,0,0) (hip,-24,0,0) w=6 form=${k}`), "b") > 50, k);
  const t = one("b limb (hip,0,0,0,3) (hip,-28,0,0,3) tip=c"); assert.ok(box(t, "c").x0 > box(t, "b").x0 + 10 && count(t, "c") > 20);
  const jar = go("canvas 48\nsculpt t size=48x48 yaw=0 pitch=0 a=#30c060 b=#f0e0d0\n  joint hip (0,24,0)\n  part p\n    a ball (hip,16) clear\n    b ball (hip,6) blend=0\nend"), px = render(jar.doc).canvas, mid = jar.doc.palette.entry(px.data[24 * 48 + 24])!.rgb; assert.ok(mid.g > mid.r + 15, JSON.stringify(mid)); assert.equal(count(jar, "b"), 0);
});

test("a pose that pushes a foot into the ground says so", () => {
  const s = go("canvas 48\nsculpt t size=48x48 a=#806040\n  joint hip (0,20,0)\n  joint knee (3,11,0) parent=hip\n  joint foot (0,2,0) parent=knee\n  part p\n    a limb (hip,4) (knee,3) (foot,2)\nend");
  assert.match(s.apply("pose t low hip.move=(0,-6,0)").text, /foot is 6 px under the ground/); assert.doesNotMatch(s.apply("pose t bent hip.move=(0,-4,0) foot.to=(0,2,0)").text, /under the ground/);
});

test("the same script gives the same pixels", () => {
  assert.deepEqual(render(go(T("", "  part fuzz\n    c ball (0,20,0,6)")).doc).canvas.data, render(go(T("", "  part fuzz\n    c ball (0,20,0,6)")).doc).canvas.data);
});

test("errors name the line and the way out", () => {
  const bad = (src: string, re: RegExp) => { const s = new Session(), r = s.apply(src); assert.ok(!r.ok || /FAILED/.test(r.text), r.text); assert.match(r.text, re); };
  bad(T("", "  part q\n    a limb (nose,3) (1,2,3,4)"), /no joint "nose"/); bad(T("", "  part q\n    a limb (1,2,3) (1,2,3,4)"), /limb point is/); bad(T("", "  part q\n    a tube (1,2,3,4)"), /not a sculpt line/);
  bad(T("", "  part q\n    z ball (1,2,3,4)"), /no material given for "z"/); bad("canvas 48\nsculpt t a=red", /model is empty/); bad(T("", "  joint lone (1,2,3)"), /needs parent=/); bad(T("", "", "pose t p nose=4"), /no joint "nose"/);
  bad(T("", "  part q\n    a ball (1,2,3,4) blnd=2"), /unknown setting/);
  const s = new Session(); assert.match(s.apply(T("size=24x24").replace("size=48x48 ", "")).text, /leaves its 24x24 map at the .*scale=0/);
  const p = go(T()); assert.match(p.apply("sprite t add=true z=#40c0ff!\n  z line (4,4) (9,4)\nend").text, /was a sculpt/);
});

test("measure what=creature tells a flat frontal block from a turned figure", () => {
  const block = go("canvas 32\nsprite b a=#806050 mirror=even\n" + Array.from({ length: 28 }, () => "  aaaaaaaaaa").join("\n") + "\nend"), t = measure(block.doc, "creature", { a: "b" });
  for (const w of ["a lump", "mirrored pose", "ruler line"]) assert.ok(t.includes(w), `${w}\n${t}`);
  assert.doesNotMatch(measure(go(T("yaw=35 pitch=25")).doc, "creature", { a: "t" }), /ruler line/);
  // two feet at different heights, by hand
  const W = 20, H = 20, on = new Uint8Array(W * H); for (let y = 0; y < 14; y++) for (let x = 4; x < 16; x++) on[y * W + x] = 1; for (let y = 14; y < 20; y++) for (let x = 5; x < 8; x++) on[y * W + x] = 1; for (let y = 14; y < 17; y++) for (let x = 12; x < 15; x++) on[y * W + x] = 1;
  const q = creatureStats(new Float32Array(W * H).fill(0.5), on, on, W, H)!; assert.ok(Math.abs(q.footspread - 3 / 20) < 1e-9); assert.equal(q.flatbase, 3 / 12); assert.equal(q.same, 1); assert.equal(q.bigflat, 1);
});

test("view, describe, save and help know sculpts, and the help holds no ready-made body", () => {
  const s = go(T()); assert.ok(view(s.doc, { kind: "sculpt" }).png.length > 500); assert.match(describe(s.doc, { node: "t" }), /c limb \(leg,2\) \(toe,1.8\)/);
  const h = helpText("sculpt"); assert.match(h, /POSE FIRST/); assert.ok(!/(limb|ball|box) \([a-z_]*,?-?\d/.test(h.split("syntax:")[0]), "numbers in the guide would be a starter");
});
