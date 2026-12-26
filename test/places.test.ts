import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { render } from "../src/core/render.js";
import { measure } from "../src/perception/measure.js";
import { describe } from "../src/perception/describe.js";
import { view } from "../src/render/views.js";
import { formsIn, formsOf, readSculpt, stillPose } from "../src/core/sculpt.js";
import { helpText } from "../src/script/help.js";

const INKS = "w=#8a8090 f=#7a5238 g=#203050 y=#c8a040 r=#a04030 d=#46608a";
const make = (lines: string, head = "yaw=45 pitch=30", w = 96, h = 96, lights = "") => { const s = new Session(), r = s.apply(`canvas ${w}x${h}\nstyle preset=rendered\nsculpt a size=${w}x${h} ${head} shadow=none outline=none ${INKS}\n  joint o (0,0,0)\n${lights}  part p\n${lines}\nend`); return { s, text: r.text }; };
const props = (s: Session) => s.doc.get(s.doc.find("a")).props, rows = (s: Session) => props(s).rows.split("/");
const count = (s: Session, c: string) => [...rows(s).join("")].filter((q) => q === c).length;
const tone = (s: Session, x0: number, y0: number, x1: number, y1: number, c: string) => { const L = rows(s), T = props(s).tones, w = L[0].length; let a = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (L[y][x] === c) { a += Number(T.replace(/\//g, "")[y * w + x]); n++; } return n ? a / n : NaN; };

test("a wall is made of blocks, and an opening in it is a hole one looks through", () => {
  const plain = make("    w wall (0,24,0,40,24,4) build=plain", "yaw=0 pitch=0"), stone = make("    w wall (0,24,0,40,24,4) build=stone", "yaw=0 pitch=0"), hole = make("    w wall (0,24,0,40,24,4) build=stone holes=[(0,14,8,20,arch)]", "yaw=0 pitch=0");
  for (const q of [plain, stone, hole]) assert.doesNotMatch(q.text, /FAILED/, q.text);
  const tones = (s: Session) => new Set(props(s).tones.replace(/[^0-9]/g, "")).size; assert.ok(tones(stone.s) > tones(plain.s), "joints and stones have tones of their own");
  const lost = count(stone.s, "w") - count(hole.s, "w"); assert.ok(lost > 200 && lost < 340, `${lost} px are open`);
  const pane = make("    w wall (0,24,0,40,24,4) build=brick holes=[(0,14,8,20,square),(-24,0,7,30,arch)] ring=3 frame=y glass=g leaf=r", "yaw=0 pitch=0"); assert.ok(count(pane.s, "g") > 100, "glass"); assert.ok(count(pane.s, "r") > 150, "a door where the opening reaches the floor"); assert.ok(count(pane.s, "y") > 60, "stones around it");
  assert.match(make("    w wall (0,24,0,40,24,4) build=mud").text, /stone, brick, boards/); assert.match(make("    w wall (0,24,0,40,24,4) holes=[(0,4)]").text, /ALONG,BOTTOM,HALF_WIDTH,HEIGHT/); assert.match(make("    w wall (0,24,0,40,24,4) foo=3").text, /wall has no foo=/);
});

test("stairs rise the way they are told, a column stands on its point, cloth hangs from its upper edge", () => {
  const up = make("    w stairs (0,0,0,20,24,10) n=4 to=x", "yaw=0 pitch=0 face=right"), R = rows(up.s), top = (x: number) => R.findIndex((r) => r[x] !== "."), xs = R[R.length - 3].search(/[^.]/), wide = R[R.length - 3].replace(/\./g, "").length; assert.ok(top(xs + wide - 3) < top(xs + 3) - 14, "the right side is higher");
  const box = (s: Session) => { const L = rows(s), y = L.findIndex((r) => /[^.]/.test(r)), last = L.length - 1 - [...L].reverse().findIndex((r) => /[^.]/.test(r)); return last - y + 1; };
  const c = make("    w column (0,0,0,6,50) flutes=8", "yaw=0 pitch=0"); assert.doesNotMatch(c.text, /FAILED/, c.text); assert.ok(Math.abs(box(c.s) - 50) <= 2, `${box(c.s)} high`);
  const k = make("    d curtain (0,50,0,14,40,3) folds=5 trim=y", "yaw=0 pitch=0"); assert.ok(count(k.s, "y") > 15 && count(k.s, "d") > 500, k.text); assert.ok(new Set(props(k.s).tones.replace(/[^0-9]/g, "")).size >= 3, "folds");
  assert.doesNotMatch(make("    r cushion (0,5,0,12,4,10) tilt=10").text, /FAILED/);
});

test("a roof has thickness: its gable is a wall of its own under the eaves", () => {
  const solid = make("    r roof (0,0,0,24,18,20) form=gable ridge=x", "yaw=60 pitch=15"), real = make("    r roof (0,0,0,24,18,20) form=gable ridge=x thick=2 rows=4 gable=w cap=y gutter=g", "yaw=60 pitch=15");
  assert.equal(count(solid.s, "w"), 0); for (const [c, n] of [["w", 60], ["y", 8], ["g", 8], ["r", 300]] as const) assert.ok(count(real.s, c) >= n, `${c}: ${count(real.s, c)}`);
});

test("a piece is modeled once: placed, turned, and stood somewhere else again", () => {
  const seat = "    f box (0,8,0,6,1,3)\n    r box (0,14,-3,6,5,0.8)", one = make(`${seat.replace(/^/, "    w box (0,-1,0,2,1,2)\n")}`), two = make(`    w box (0,-1,0,40,1,40)\n  part seat at=(-16,0,0)\n${seat}\n  part other at=(16,0,0) turn=90 like=seat`);
  assert.doesNotMatch(two.text, /FAILED/, two.text); assert.ok(count(two.s, "r") > count(one.s, "r") * 1.5, "both are there"); assert.match(measure(two.s.doc, "place", { a: "a" }), /other at \(16,0,0\): 6\.8 x [\d.]+ x 12/, "turned by a quarter: its long side runs along z");
  assert.match(make("    w box (0,-1,0,40,1,40)\n  part other at=(16,0,0) like=nothing").text, /no part "nothing"/); assert.match(make("    w box (0,-1,0,40,1,40)\n  part other turn=20").text, /needs at=/);
});

test("in a place a lamp throws shadows, and the sun comes in by the window only", () => {
  const floor = "    f box (0,-1,0,40,1,40)", wall = "\n    w box (0,10,0,1,10,30)", lamp = "  light key color=#8088b0 power=0.4\n  light lamp color=#ffb050 at=(-20,8,0) reach=70 power=1.5\n";
  const lit = (place: string) => { const q = make(floor + wall, `yaw=0 pitch=60 place=${place}`, 96, 96, lamp); assert.doesNotMatch(q.text, /FAILED/, q.text); return q.s; };
  const a = render(lit("true").doc).canvas.data, b = render(lit("false").doc).canvas.data; assert.notDeepEqual(a, b, "the wall keeps the light from what lies behind it");
  const sun = "  light key color=#8088b0 power=0.7\n  light sun color=#ffe0a0 from=(-1,0.9,0) power=1.4 beam=0.4\n", room = (h: string) => make(`${floor}\n    w wall (-40,24,0,3,24,40) build=plain ${h}`, "yaw=45 pitch=35", 96, 96, sun).s, open = room("holes=[(0,14,8,20,square)]"), shut = room("holes=[(0,14,1,1,square)]");
  assert.notEqual(props(open).tones, props(shut).tones); assert.ok(tone(open, 0, 40, 96, 96, "f") !== tone(shut, 0, 40, 96, 96, "f"));
});

test("measure what=place draws the plan and compares with life", () => {
  const room = (table: string, at = "(10,0,8)") => make(`    w wall (0,24,-30,36,24,3) build=brick holes=[(-14,0,8,40,arch)] leaf=r\n    f wall (0,-2,0,36,2,30) build=boards\n  part table at=${at}\n${table}`), good = measure(room("    f box (0,14,0,10,1,6)\n    f box (0,7,0,2,7,2)").s.doc, "place", { a: "a" });
  assert.match(good, /from the door/); assert.match(good, /#/); assert.match(good, /A? ?table at \(10,0,8\)/); assert.match(good, /nothing stands in anything else/);
  assert.match(measure(room("    f box (0,34,0,10,1,6)\n    f box (0,17,0,2,17,2)").s.doc, "place", { a: "a" }), /table is 1\.\d+ m high.*in life 0\.6 to 1 m/); assert.match(measure(room("    f box (0,14,0,10,1,6)\n    f box (0,7,0,2,7,2)", "(-14,0,-18)").s.doc, "place", { a: "a" }), /table blocks a doorway/);
});

test("wet ground reflects whole colors of the thing above, a swapped profile is noticed", () => {
  const s = new Session(), t = s.apply("canvas 64x48\npalette ramp sea colors=[#102030,#183048]\npalette ramp red colors=[#401010,#802020,#c04030,#f08060]\nshape pool rect 64x20 at=(0,28) color=sea.1\nshape post rect 12x18 at=(26,10) color=red.3\nreflect pool source=post style=wet line=28 gaps=0 wobble=0").text; assert.doesNotMatch(t, /FAILED/, t);
  const r = render(s.doc).canvas, p = s.doc.palette, below = p.entry(r.data[34 * 64 + 32])!; assert.equal(below.group, "red", below.name); assert.ok(below.step < 3, "darker than the thing itself");
  assert.match(make("    y lathe (0,0,0) profile=[(0,3),(6,3),(9,1.5),(20,3)]").text, /RADIUS,HEIGHT.*swapped/); assert.doesNotMatch(make("    y lathe (0,0,0) profile=[(3,0),(3,6),(1.5,9),(3,20)]").text, /swapped/);
});

test("help teaches how a place is built and gives no numbers to copy", () => {
  const h = helpText("places"); for (const q of ["build=stone|brick", "holes=", "part NAME at=", "like=", "light sun", "measure what=place", "thick=", "curtain"]) assert.ok(h.includes(q), q); assert.doesNotMatch(h, /=#[0-9a-f]{3}/i); assert.doesNotMatch(h, /\((-?\d+,){3}/); assert.match(helpText("sculpt"), /sun/);
});

const ROOM = (hole: string, more: string, lights = "") => `sculpt a size=128x128 yaw=45 pitch=30 shadow=none outline=none ${INKS}\n${lights}  part shell\n    w wall (-42,28,0,3,32,45) name=west build=stone holes=[(${hole},24,8,22,square,sill)] glass=g\n    w wall (0,28,-42,45,32,3) name=north build=stone\n    f wall (0,-2,0,42,2,42) name=floor build=boards\n${more}\nend`;
const where = (s: Session, n: string) => readSculpt(props(s))!.joints.find((j) => j.name === n)!;
const place = (body: string) => { const s = new Session(), r = s.apply(`canvas 128x128\nstyle preset=rendered\n${body}`); assert.doesNotMatch(r.text, /FAILED/, r.text); return { s, text: r.text }; };

test("things are placed by what they belong to, and follow it when it moves", () => {
  const { s } = place(ROOM("-12", "  part bed below=sill\n    r box (0,5,0,14,5,8)\n  part chest against=west,north\n    r box (0,4,0,4,4,7)\n  part lamp on=chest\n    w box (0,2,0,1,2,1)\n  part cloth\n    r curtain on=sill rod=w")), bed = where(s, "bed"), chest = where(s, "chest"), lamp = where(s, "lamp");
  assert.ok(Math.abs(bed.p[2] + 12) < 0.1 && Math.abs(bed.p[0] + 24.6) < 0.2 && Math.abs(bed.p[1]) < 0.3, `under its window, its head at the wall: ${bed.p}`);
  assert.ok(Math.abs(chest.p[0] + 34.6) < 0.2 && Math.abs(chest.p[2] + 31.6) < 0.2, `in the corner, in no wall: ${chest.p}`); assert.ok(Math.abs(lamp.p[1] - 8) < 0.5 && Math.hypot(lamp.p[0] - chest.p[0], lamp.p[2] - chest.p[2]) < 0.1, `on the chest: ${lamp.p}`);
  const cloth = () => formsIn(readSculpt(props(s))!, stillPose(), () => ({ finish: "matte" }) as never).filter((f) => /curtain/.test(f.text) && f.kind !== "limb"), mid = () => { const c = cloth(); assert.equal(c.length, 2); return (Math.min(...c.map((f) => f.lo[2])) + Math.max(...c.map((f) => f.hi[2]))) / 2; }; assert.ok(Math.abs(mid() + 12) < 0.3, "the pair hangs around its window");
  // only the wall is written again: bed and curtains go with the window
  const t = s.apply("sculpt a add=true\n  part shell\n    w wall (-42,28,0,3,32,45) name=west build=stone holes=[(10,24,8,22,square,sill)] glass=g\n    w wall (0,28,-42,45,32,3) name=north build=stone\n    f wall (0,-2,0,42,2,42) name=floor build=boards\nend").text; assert.doesNotMatch(t, /FAILED/, t);
  assert.ok(Math.abs(where(s, "bed").p[2] - 10) < 0.1); assert.ok(Math.abs(mid() - 10) < 0.3); assert.match(describe(s.doc, { node: "a" }), /part bed below=sill.*now at=/); assert.match(describe(s.doc, { node: "a" }), /curtain on=sill rod=w/);
});

test("beams end at the corners and make way for windows, a fence keeps to the ground", () => {
  const { s, text } = place(`sculpt a size=128x128 yaw=45 pitch=30 shadow=none outline=none ${INKS}\n  part land\n    f disc (0,-1,0,50,2) name=meadow axis=y\n  part house\n    w wall (0,14,0,18,14,18) name=body build=plain\n    g window on=body.front spot=(50%,50%) (4,5) frame=r\n    r beams on=body.front,left posts=4 rails=[0,100%] brace=up w=2\n  part rails\n    r fence on=meadow from=0 to=360 inset=2\nend`);
  assert.match(text, /beams on body\.front,left: \d+ posts/); const F = formsIn(readSculpt(props(s))!, stillPose(), () => ({ finish: "matte" }) as never), beams = formsOf(readSculpt(props(s))!).filter((o) => o.letter === "r" && o.kind === "box" && !o.set).flatMap((o) => o.pts.map((p) => ({ tilted: o.tilt.some((v) => v), lo: [0, 1, 2].map((k) => p.v[k] - p.v[k + 3]), hi: [0, 1, 2].map((k) => p.v[k] + p.v[k + 3]) }))), rails = F.filter((f) => f.letter === "r" && f.kind === "limb"); assert.ok(beams.length >= 10 && rails.length > 40, `${beams.length} beams, ${rails.length} rails`);
  for (const f of beams) { if (f.tilted) continue; for (const k of [0, 2]) assert.ok(f.lo[k] > -19.2 && f.hi[k] < 19.2, `past the corner: ${f.lo} ${f.hi}`); assert.ok(f.lo[1] > -0.8 && f.hi[1] < 28.8); if (f.lo[0] > 16.5) assert.ok(!(f.lo[2] < 11 && f.hi[2] > 3 && f.lo[1] < 19 && f.hi[1] > 9), "none across the window"); }
  for (const f of rails) { const x = (f.lo[0] + f.hi[0]) / 2, z = (f.lo[2] + f.hi[2]) / 2; assert.ok(Math.hypot(x, z) < 49 && Math.hypot(x, z) > 40, `on the rim: ${x} ${z}`); } assert.match(measure(s.doc, "place", { a: "a" }), /nothing stands in anything else/);
});

test("what misses its place is named, with the line that puts it right", () => {
  const { s } = place(ROOM("-20", "  part cloth\n    r curtain (-36,40,6,5,24,2) turn=90\n    r curtain (-36,40,26,5,24,2) turn=90\n  part fence\n    r limb (20,0,30,1) (20,10,30,1) row=4 by=(12,0,0)")), t = measure(s.doc, "place", { a: "a" });
  assert.match(t, /curtains hang around z 16, the window is at z -20.*curtain on=sill/); assert.match(t, /2 of 4 posts stand on nothing, at \(44,-1,30\) \(56,-1,30\)/);
  const b = place(`sculpt a size=96x96 yaw=45 pitch=30 shadow=none outline=none ${INKS}\n  part house\n    w wall (0,14,0,18,14,18) build=plain\n    r box (18.4,14,-7,0.8,1,16)\nend`); assert.match(measure(b.s.doc, "place", { a: "a" }), /this beam runs 5 units past the low end of the wall/);
  const v = view(s.doc, { kind: "plan", node: "a", budget: 900 }); assert.match(v.note, /from above.*the wall at x -39, from inside/); assert.match(v.note, /curtains hang around/); assert.equal(v.png.readUInt32BE(16), v.width);
  const say = (more: string) => { const q = new Session(); return q.apply(`canvas 128x128\nstyle preset=rendered\n${ROOM("0", more)}`).text; };
  assert.match(say("  part bed below=sil\n    r box (0,5,0,9,5,5)"), /nothing here is called "sil".*sill/s); assert.match(say("  part one beside=two\n    r box (0,5,0,5,5,5)\n  part two beside=one\n    r box (0,5,0,5,5,5)"), /waits for the other/);
});

test("light through a window lands where it is told to, and takes the color of what it falls on", () => {
  const { s, text } = place(ROOM("0", "  part bed on=floor spot=(-20%,0)\n    r box (0,3,0,12,3,9)", "  light key color=#8890b0 from=(0.3,0.8,0.5) power=0.6\n  light sun color=#a0c0ff through=sill to=bed.top power=1.4\n")); assert.match(text, /the sun comes through sill/);
  const L = readSculpt(props(s))!.lights!.find((l) => l.kind === "sun")!, bed = where(s, "bed"); assert.ok(L.dir![0] < 0 && L.dir![1] > 0.2 && Math.abs(L.dir![2]) < 0.02); const k = (-42 - bed.p[0]) / L.dir![0]; assert.ok(Math.abs(6 + L.dir![1] * k - 31) < 1.5, `the line from the bed meets the window: ${6 + L.dir![1] * k}`);
});
