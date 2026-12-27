import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { describe } from "../src/perception/describe.js";
import { measure } from "../src/perception/measure.js";
import { formsIn, readSculpt, Sculpt, sculptAt, solveJoints, stillPose } from "../src/core/sculpt.js";
import { easeOf, FAMILIES, tweenAt, Tween } from "../src/core/tween.js";
import { frames } from "../src/render/frames.js";
import { helpText } from "../src/script/help.js";

const INK = "a=#8a6a4a b=#b0a890 m=#c8a040 r=#4a5f86";
const make = (lines: string, more = "", head = "yaw=45 pitch=30") => { const s = new Session(), r = s.apply(`canvas 128x112\nsculpt den size=128x112 ${head} join=false outline=none ${INK}\n${lines}\nend\n${more}`); return { s, text: r.text, m: (n = "den") => readSculpt(s.doc.get(s.doc.find(n)).props)! }; };
const ok = (q: { text: string }) => assert.doesNotMatch(q.text, /FAILED/, q.text);
const box = (m: Sculpt, name: string) => { const l = formsIn(m, stillPose(), () => ({}) as never).filter((f) => m.parts[f.part].name === name), k = [0, 1, 2]; return { lo: k.map((q) => Math.min(...l.map((f) => f.lo[q]))), hi: k.map((q) => Math.max(...l.map((f) => f.hi[q]))) }; };
const mid = (m: Sculpt, n: string) => { const b = box(m, n); return b.lo.map((v, k) => (v + b.hi[k]) / 2); };
const near = (a: number[], b: number[], tol = 0.6) => assert.ok(a.every((v, k) => Math.abs(v - b[k]) <= tol), `${a.map((v) => v.toFixed(1))} is not ${b}`);
const ROOM = "  part room\n    b box (0,-1,0,40,1,40) name=floor\n    b wall (-41,20,0,1,20,40) name=backwall\n";
const DESK = "  group desk against=backwall\n  part top\n    a box (0,14,0,8,1,16)\n  part legs\n    a box (0,6.5,0,6,6.5,1)\n  group lamp in=desk on=top spot=(0,100%)\n  joint neck (0,8,0)\n  part foot\n    m box (0,1,0,3,1,3)\n  part shade\n    m ball (neck,3)\n";

test("a group carries what is in it, and what is in that", () => {
  const q = make(ROOM + DESK); ok(q); const m = q.m(), top = mid(m, "top"), foot = mid(m, "foot"), shade = mid(m, "shade");
  near([box(m, "top").lo[0]], [-39.6]); near(foot, [top[0], 16, top[2] + 13]); near(shade, [foot[0], 23, foot[2]]);
  // turned and moved: the lamp stands on the same corner of the desk
  const t = make(ROOM + DESK, "sculpt den add=true\n  group desk at=(10,0,-5) turn=90\nend"); ok(t); const n = t.m(); near(mid(n, "top"), [10, 14, -5]); near(mid(n, "foot"), [10 - 13, 16, -5]); near(mid(n, "shade"), [-3, 23, -5]);
  // the joint of the group moves everything
  const p = solveJoints(n, { ...stillPose(), rot: { desk: [0, 0, 90] } }).at; assert.ok(Math.hypot(...[0, 2].map((k) => p.get("neck")!.p[k] - p.get("desk")!.p[k])) > 12.5); assert.ok(Math.abs(p.get("neck")!.p[0] + 3) > 5, "it swings around the desk");
});

test("copies have names of their own, paths find them, drop and hide take them away", () => {
  const q = make(ROOM + DESK + "  group desk2 like=desk at=(15,0,0)\n  part cup on=desk2.top\n    r box (0,1,0,1,1,1)\n  part pen on=desk.lamp.foot\n    r box (0,1,0,1,1,1)"); ok(q); const m = q.m();
  assert.ok(m.parts.some((p) => p.name === "desk2_shade")); near(mid(m, "desk2_foot"), [15, 16, 13]); near(mid(m, "cup"), [15, 16, 0]); near(mid(m, "pen"), [...mid(m, "foot").slice(0, 1), 18, mid(m, "foot")[2]]);
  const d = make(ROOM + DESK, "sculpt den hide=[lamp]"); ok(d); assert.equal(formsIn(d.m(), stillPose(), () => ({}) as never).some((f) => d.m().parts[f.part].name === "shade"), false); ok({ text: d.s.apply("sculpt den hide=none").text }); assert.equal(d.m().hidden, undefined);
  ok({ text: d.s.apply("sculpt den add=true\n  drop desk.lamp\nend").text }); assert.deepEqual(d.m().parts.map((p) => p.name), ["room", "desk", "top", "legs"]); assert.equal(d.m().joints.some((j) => j.name === "neck"), false);
});

test("a group becomes a sculpt of its own, and an armor is a group on the joints of its wearer", () => {
  const q = make(ROOM + DESK, "sculpt solo from=den group=desk.lamp size=32x32"); ok(q); const m = q.m("solo"); assert.deepEqual(m.parts.map((p) => p.name), ["lamp", "foot", "shade"]); near(mid(m, "foot"), [0, 1, 0]);
  const c = make("  joint hip (0,20,0)\n  joint chest (0,32,0) parent=hip\n  joint head (0,46,0) parent=chest\n  part body\n    a limb (hip,6) (chest,7)\n    a ball (head,6)\n  group armor\n  part cuirass\n    m ball (chest,9)\n  group helmet in=armor\n  part bowl\n    m ball (head,0,1,0,7,7,7)", "sculpt hat from=den group=helmet size=32x32\npose den nod chest=-30"); ok(c);
  assert.equal(c.m().joints.length, 3, "a group without a place adds no joint"); assert.deepEqual(c.m("hat").parts.map((p) => p.name), ["helmet", "bowl"]);
  const text = describe(c.s.doc, { node: "den" }); assert.match(text, /group armor\n\s+part cuirass in=armor[\s\S]*group helmet in=armor\n\s+part bowl in=helmet/);
});

test("groups say what is wrong with them", () => {
  assert.match(make("  group a at=(0,0,0)\n    m box (0,1,0,1,1,1)").text, /a group holds parts/); assert.match(make("  part a in=nothing\n    m box (0,1,0,1,1,1)").text, /there is no part or group "nothing"/);
  assert.match(make("  group a at=(0,0,0)\n  part p\n    m box (0,1,0,1,1,1)\n  group b at=(9,0,0)\n  part p\n    m box (0,1,0,1,1,1)").text, /b_p/); assert.match(make("  group a at=(0,0,0)\n  part p\n    m box (0,1,0,1,1,1)", "sculpt den add=true\n  group b in=a at=(1,0,0)\n  part q\n    m box (0,1,0,1,1,1)\n  group a in=b\nend").text, /inside itself/);
  const plan = measure(make(ROOM + DESK).s.doc, "place", { a: "den" }); assert.match(plan, /desk/); assert.match(plan, /lamp/); assert.doesNotMatch(plan, /shade/);
});

test("every ease begins at 0 and ends at 1; back goes past, bounce does not", () => {
  for (const f of ["smooth", "linear", "in", "out", "over", "steps:4", "(0.4,0,0.2,1)", ...FAMILIES.flatMap((n) => [n, `${n}_in`, `${n}_out`, `${n}_in_out`])]) { const e = easeOf(f); assert.ok(Math.abs(e(0)) < 1e-6 && Math.abs(e(1) - 1) < 1e-6, f); }
  const peak = (n: string) => Math.max(...Array.from({ length: 101 }, (_, i) => easeOf(n)(i / 100))); assert.ok(peak("back_out") > 1.08); assert.ok(peak("back_out:4") > peak("back_out") + 0.1); assert.ok(peak("bounce_out") <= 1.0001); assert.ok(peak("elastic_out") > 1.2); assert.throws(() => easeOf("bouncy"), /there is no ease/);
  const w: Tween = { k: "tween", joints: ["a", "b"], nth: [0, 1], prop: "move", at: [[0, 0, 0], [5, 5, 0], [10, 0, 0]], start: 2, len: 4, ease: "linear", stagger: 3, repeat: 2, yoyo: true, gap: 0 };
  assert.deepEqual(tweenAt(w, 0, 0), [0, 0, 0]); near(tweenAt(w, 0, 4), [5, 5, 0], 0.01); near(tweenAt(w, 0, 6), [10, 0, 0], 0.01); near(tweenAt(w, 0, 10), [0, 0, 0], 0.01); near(tweenAt(w, 1, 9), [10, 0, 0], 0.01);
});

test("tweens move groups on top of the keys, one after the other, and into another animation", () => {
  const q = make(ROOM + DESK, "anim den go frames=12 mode=once\n  tween lamp move=(0,10,0) for=4 ease=linear\n  tween lamp move=(0,-10,0) start=after for=4 ease=bounce_out\n  tween [desk] turn=(0,0,90) start=with+2 for=4\n  tween camera yaw=30\nend\nanim den back frames=5 mode=once\n  0 go@4\n  4 rest\nend"); ok(q);
  const m = q.m(), all = JSON.parse(q.s.doc.get(q.s.doc.find("den")).props.anims), y = (n: string, f: number) => solveJoints(m, sculptAt(m, all[n], f)).at.get("lamp")!.p[1]; near([y("go", 0), y("go", 2), y("go", 4), y("go", 11)], [15, 20, 25, 15], 0.1); near([y("back", 0), y("back", 4)], [25, 15], 0.1); assert.ok(Math.abs(sculptAt(m, all.go, 11).yaw! - 30 * easeOf("smooth")(11 / 12)) < 0.01); assert.equal(sculptAt(m, all.go, 11).rot.desk[2], 90);
  const loop = q.s.apply("anim den l frames=8\n  tween lamp move=(0,4,0)\nend").text; assert.match(loop, /the loop jumps at its end: lamp move/); assert.doesNotMatch(q.s.apply("anim den l frames=8\n  tween lamp move=(0,4,0) yoyo\nend").text, /jumps at its end/); assert.doesNotMatch(q.s.apply("anim den l frames=8\n  tween desk turn=(0,0,360) ease=linear\nend").text, /jumps at its end/);
  assert.match(q.s.apply("anim den l frames=8\n  tween lamp move=(0,4,0) ease=boing\nend").text, /there is no ease "boing"/); assert.match(q.s.apply("anim den l frames=8\n  tween lamp move=(0,4,0) start=9\nend").text, /starts at frame 9/);
});

test("a picture without joints is tweened as a whole, a drawn rig by its bones", () => {
  const s = new Session(), r = s.apply("canvas 48x24\npalette color sun #f0d060\nshape coin ellipse size=6x6 at=(2,10) fill=sun\nanim coin fly frames=9 mode=once\n  tween whole move=(32,0) for=8 ease=linear\nend"); ok({ text: r.text }); const F = frames(s.doc, "fly"), left = (d: Uint8Array) => Math.min(...[...d.keys()].filter((i) => d[i]).map((i) => i % 48)); assert.deepEqual([0, 4, 8].map((f) => left(F.frames[f])), [2, 18, 34]);
  assert.match(s.apply("anim coin x frames=4\n  0 rest\nend").text, /no joints or bones/);
});

const HOUSE = "  part house\n    a box (0,10,0,20,10,16)\n    r roof (0,20,0,24,16,20) name=roof form=gable ridge=x over=4\n";
test("things stand on a slope: the front on the skin, the rest inside the roof", () => {
  const q = make(HOUSE + "  part dormer on=roof.left spot=(50%,30%)\n    a box (0,3,0,6,3,4)\n  part back on=roof.right spot=(0,50%)\n    m box (0,3,0,2,3,2)\n  part flat\n    m window on=roof.left spot=(-50%,50%) (2,2)"); ok(q); const m = q.m(), d = box(m, "dormer"), b = box(m, "back");
  assert.ok(d.hi[2] < 18 && d.hi[2] > 8, `${d.hi}`); assert.ok(d.lo[1] > 20 && d.lo[1] < 30, `${d.lo}`); assert.ok(b.lo[2] > -14 && b.lo[2] < -4, "it faces the other way"); assert.equal(m.joints.find((j) => j.name === "dormer")!.turned, 90); assert.match(q.text, /deep .* would let it run into the roof/);
  const w = m.parts.find((p) => p.name === "flat")!.lines[0].text, dir = /dir=\(([^)]*)\)/.exec(w)![1].split(",").map(Number); assert.ok(dir[1] > 0.5 && dir[2] > 0.4, w); assert.match(make(HOUSE + "  part x1 on=roof.left spot=(1,2,3)\n    a box (0,3,0,6,3,4)").text, /spot=/);
});

test("a fence has the same rhythm all along in the picture", () => {
  const q = make("  part land\n    a disc (0,-1,0,38,1) name=meadow axis=y\n  part f\n    m fence on=meadow from=0 to=180 every=8 h=8"), m = q.m(); ok(q); const P = m.parts[1].lines.map((l) => /limb \(([^)]*)\) \(([^)]*)\)/.exec(l.text)!.slice(1).map((t) => t.split(",").map(Number))).filter(([a, b]) => a[0] === b[0] && a[2] === b[2]).map(([a]) => a), c = Math.SQRT1_2, at = P.map((p) => [(p[0] - p[2]) * c, (p[0] + p[2]) * c * 0.5]), gaps = at.slice(1).map((v, k) => Math.hypot(v[0] - at[k][0], v[1] - at[k][1]));
  assert.ok(P.length > 6); assert.ok(Math.max(...gaps) < 1.5 * Math.min(...gaps), gaps.map((v) => v.toFixed(1)).join(" "));
});

test("numbers in a place get the relation that says the same", () => {
  const q = make(ROOM + "  part chest at=(-34,0,10)\n    a box (0,4,0,5,4,8)\n  part table at=(10,0,10)\n    a box (0,5,0,8,5,8)"); assert.match(q.text, /part chest against=backwall · part table on=floor at=\(10,10\)/); assert.doesNotMatch(make(ROOM + "  part chest against=backwall\n    a box (0,4,0,5,4,8)\n  part table on=floor\n    a box (0,5,0,8,5,8)").text, /stand at numbers/);
});

test("help explains groups and tweens without a ready-made thing", () => { const g = helpText("groups"), t = helpText("tween"); for (const q of ["group NAME in=GROUP", "like=NAME", "drop NAME", "hide=", "from=X group=NAME"]) assert.ok(g.includes(q), q); for (const q of ["stagger", "yoyo", "bounce", "walk@3", "tween camera", "tween whole"]) assert.ok(t.includes(q), q); for (const h of [g, t]) { assert.doesNotMatch(h, /=#[0-9a-f]{3}/i); assert.doesNotMatch(h, /\((-?\d+,){3}/); } });
