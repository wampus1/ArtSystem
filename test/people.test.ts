import test from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { formsOf as checkForms, plainRows, readSculpt, SAnim, sculptAt, solveJoints, stillPose } from "../src/core/sculpt.js";
import { measure } from "../src/perception/measure.js";
import { reviewSculpt } from "../src/perception/creature.js";
import { baseMap } from "../src/render/maps.js";
import { frames } from "../src/render/frames.js";
import { helpText } from "../src/script/help.js";

const go = (t: string) => { const s = new Session(), r = s.apply(t); assert.equal(r.failed, 0, r.text); return { s, r, n: s.doc.get(s.doc.find("t")) }; };
const rowsOf = (s: Session) => { const n = s.doc.get(s.doc.find("t")); return plainRows(readSculpt(n.props)!, n.props.rows).split("/"); };
const cells = (rows: string[], c: string) => rows.flatMap((r, y) => [...r].flatMap((q, x) => (q === c ? [[x, y] as [number, number]] : [])));

test("eyes keep their arrangement while a head nods and turns a little", () => {
  const { s } = go(`canvas 64x64
sculpt t size=64x64 yaw=30 pitch=6 a=#a06040 e=#ffffff! k=#101010!
  joint body (0,14,0)
  joint head (6,32,0) parent=body
  part p
    a limb (body,8) (head,6)
    a ball (head,0,2,0,11,10,10)
    e dot (head,9,5,5) size=3x3
    k dot (head,10,5,5) size=1x1
end`);
  const seen = new Set<string>();
  for (const turn of [-12, -7, -3, 0, 4, 8, 12]) {
    s.apply(`pose t p head=(${turn},0,${turn / 2})`); const rows = rowsOf(s), [k] = cells(rows, "k"), e = [...cells(rows, "e"), k]; assert.ok(k, "the pupil is there");
    seen.add(`${k[0] - Math.min(...e.map((q) => q[0]))},${k[1] - Math.min(...e.map((q) => q[1]))}`);
  }
  assert.equal(seen.size, 1, [...seen].join(" "));
});

test("a plate keeps its size while the body in it breathes; soft leather does not", () => {
  const count = (soft: string) => { const { s } = go(`canvas 64x64
sculpt t size=64x64 yaw=10 pitch=4 a=#a06040 b=#8090a0:metal
  joint body (0,30,0)
  joint leg (0,14,0) parent=body
  part p
    a ball (body,0,0,0,14,12,12)
    a limb (leg,5) (leg,0,-13,0,5)
    b shell (body,2,2,0,12,10,13) on=a thick=2${soft}
end
anim t breath frames=6
  0 rest
  pulse [body] amp=0.12
end`);
    const f = frames(s.doc, "breath", "t"), blue = f.frames.map((d) => { let q = 0; const lut = s.doc.palette.lut(); for (const v of d) if (v && lut[v * 4 + 2] > lut[v * 4] + 8) q++; return q; }); return Math.max(...blue) - Math.min(...blue); };
  const hard = count(""), soft = count(" soft"); assert.ok(hard <= 6, `hard ${hard}`); assert.ok(soft > hard * 2, `soft ${soft}`);
});

const LIT = (light: string) => `canvas 48x48
sculpt t size=48x48 yaw=20 pitch=5 a=#808080
${light}  joint body (0,20,0)
  part p
    a ball (body,0,0,0,15,15,15)
end`;
test("colored lights tint their side, survive a new angle and can be taken away", () => {
  const { s, n } = go(LIT("  light rim color=#30a0ff from=right\n  light lamp color=#ff6010 at=(16,24,14) reach=30\n")), plain = go(LIT(""));
  const used = () => { const m = readSculpt(s.doc.get(n.id).props)!, rows = s.doc.get(n.id).props.rows; return (m.lit ?? []).map((t) => new Set(Object.values(t))).map((l) => [...rows].filter((c) => l.has(c)).length); };
  assert.equal(used().length, 2); assert.ok(used().every((q) => q > 8), used().join());
  assert.deepEqual([...new Set(rowsOf(s).join("").replace(/\./g, ""))], ["a"]);
  s.apply("sculpt t yaw=60"); assert.ok(used().every((q) => q > 4));
  const map = baseMap(s.doc); let color = 0; for (let i = 0; i < map.length; i += 4) if (map[i + 3] && Math.abs(map[i] - map[i + 2]) > 40) color++; assert.equal(color, 0, "no colored light in the base map");
  assert.equal(readSculpt(plain.n.props)!.lit, undefined);
  s.apply("sculpt t add=true\n  light none\n  part p\n    a ball (body,0,0,0,15,15,15)\nend"); assert.equal(readSculpt(s.doc.get(n.id).props)!.lights, undefined);
});

test("many materials under many lights still fit the palette", () => {
  const L = "abcdefghijklm".split(""), { s } = go(`canvas 64x64
sculpt t size=64x64 ${L.map((c, i) => `${c}=#${(0x305070 + i * 0x0b1307).toString(16)}`).join(" ")}
  light fill color=#203080
  light rim color=#60c0ff
  light lamp color=#ff6020 at=(20,20,20) reach=60
  light lamp color=#40ff60 at=(-20,20,20) reach=60
  joint body (0,20,0)
  part p
${L.map((c, i) => `    ${c} ball (body,${(i % 5) * 7 - 14},${Math.floor(i / 5) * 8 - 6},0,5,5,5)`).join("\n")}
end`); assert.ok(s.doc.palette.free >= 0); assert.ok(new Set(rowsOf(s).join("")).size > 10);
});

const ARM = (anim: string) => `canvas 96x64
sculpt t size=96x64 yaw=0 pitch=0 a=#a06040
  joint hip (0,20,0)
  joint chest (0,34,0) parent=hip
  joint arm (2,36,0) parent=chest
  joint fist (16,36,0) parent=arm
  part p
    a limb (hip,6) (chest,7)
    a limb (hip,5) (hip,0,-18,0,4)
    a limb (arm,3) (fist,3)
end
pose t back arm=-50 chest=-15
pose t half arm=20 chest=5
pose t out arm=70 chest=20
${anim}`;
const swing = (anim: string, joint = "arm") => { const { s, r, n } = go(ARM(anim)), m = readSculpt(n.props)!, a = JSON.parse(n.props.anims!).x as SAnim; return { s, r, m, a, at: (f: number) => sculptAt(m, a, f).rot[joint]?.[0] ?? 0 }; };
test("timing: through a key on the way, rest at the ends, holds, eases and delay", () => {
  const { at } = swing("anim t x frames=13 mode=once\n  0 back\n  6 half\n  12 out\nend");
  assert.ok(Math.abs(at(1) - at(0)) < 4, "starts slowly"); assert.ok(at(6) - at(5) > 6 && at(7) - at(6) > 5, `flows through the middle key: ${at(5)} ${at(6)} ${at(7)}`); assert.equal(Math.round(at(6)), 20);
  const h = swing("anim t x frames=12 mode=once\n  0 rest\n  4 back hold=3 ease=in\n  9 out hold=1\n  11 rest\nend"); assert.deepEqual([4, 5, 6, 7].map((f) => Math.round(h.at(f))), [-50, -50, -50, -50]); assert.ok(h.at(8) < 0, "ease=in gathers speed"); assert.equal(Math.round(h.at(9)), 70);
  const o = swing("anim t x frames=9 mode=once\n  0 back ease=over\n  8 out\nend"); assert.ok(Math.max(...[4, 5, 6, 7].map(o.at)) > 71, "shoots past");
  const text = "anim t x frames=12 mode=once\n  0 back\n  10 out\n  delay [chest,arm] by=1\nend", c = swing(text, "chest"), d = swing(text); const share = (v: number, a: number, b: number) => (v - a) / (b - a);
  assert.ok(share(c.at(5), -15, 20) > share(d.at(5), -50, 70) + 0.05, "the arm follows the chest"); assert.equal(Math.round(d.at(10)), 70, "and still arrives");
});

test("the motion review sees a missing wind-up and accepts a good strike", () => {
  const bad = swing("anim t x frames=8 fps=12 mode=once\n  0 rest\n  2 out\n  7 rest\nend"), good = swing("anim t x frames=14 fps=12 mode=once\n  0 rest\n  5 back hold=2 ease=in\n  9 out hold=2\n  13 rest\n  delay [chest,arm] by=0.4\nend");
  assert.match(bad.r.text, /no anticipation/); assert.doesNotMatch(good.r.text, /anticipation|settling/);
  assert.match(measure(good.s.doc, "motion", { a: "t", b: "x" }), /fist .*px in all/);
});

test("space: parts, distances, what is at a pixel, what floats", () => {
  const { s, n } = go(`canvas 64x64
sculpt t size=64x64 yaw=0 pitch=0 a=#a06040 b=#4060a0
  joint hip (0,20,0)
  joint hand (20,30,0) parent=hip
  part body
    a ball (hip,0,0,0,10,20,8)
  part thing
    b ball (hand,0,0,0,4,4,4)
end`), all = measure(s.doc, "space", { a: "t" });
  assert.match(all, /thing floats: [4-7](\.\d)? units of air to body/); assert.match(all, /body +\(-10,0,-8\) to \(10,40,8\)/);
  assert.match(measure(s.doc, "space", { a: "t", b: "hip:hand" }), /22\.4 units away, 20 in front, 10 above/);
  const q = solveJoints(readSculpt(n.props)!, stillPose()).at.get("hand")!.p; assert.deepEqual(q, [20, 30, 0]);
  const [x, y] = cells(rowsOf(s), "b")[20], said = measure(s.doc, "space", { a: "t", x, y }); assert.match(said, /part thing, line "b ball/); assert.match(said, /\(hand,-?[\d.]+,-?[\d.]+,[1-4]/);
});

test("forms for people: flat soles, straight blades, hems; and the review asks for them", () => {
  const body = (feet: string) => `canvas 96x96
sculpt t size=96x96 yaw=10 pitch=3 a=#807060 l=#503020 b=#a0b0c0:metal c=#902030 g=#d0a040
  joint hip (0,36,0)
  joint head (2,66,0) parent=hip
  joint hand (16,46,8) parent=hip
  joint foot (0,6,5) parent=hip mirror
  chain cape (-6,58,0) (-14,40,0) (-20,16,0) n=4 parent=hip
  part p
    a limb (hip,9) (hip,0,18,0,9) blend=2
    a ball (head,7)
    a limb (hip,0,16,8,4) (hand,3)
    a limb (hip,0,-2,5,6) (foot,3.4)
    a limb (hip,0,-2,-5,6) (foot_r,3.4)
${feet}end`;
  const good = go(body(`    l foot (foot,3.4) len=16
    l hand (hand,3.4) dir=(1,0,0) grip=1
    b blade (hand,0,4,0) (hand,0,44,0) w=2.6 form=sword dir=(1,0,0)
    c cloth (cape1,8) (cape2,11) (cape3,13) (cape4,14) folds=3 trim=g
`)), rows = rowsOf(good.s);
  const sole = cells(rows, "l").filter(([, y]) => y > 60), low = Math.max(...sole.map((q) => q[1])); assert.ok(new Set(sole.filter((q) => q[1] >= low - 1).map((q) => q[0])).size >= 15, "two flat soles on the ground");
  const wide = new Map<number, number>(); for (const [, y] of cells(rows, "b")) wide.set(y, (wide.get(y) ?? 0) + 1); const ys = [...wide.keys()].sort((a, b) => a - b), mid = ys.slice(14, -6).map((y) => wide.get(y)!); assert.ok(Math.max(...mid) - Math.min(...mid) <= 1, `an even blade: ${mid}`); assert.ok(wide.get(ys[0])! < mid[0], "with a point");
  assert.ok(cells(rows, "g").length > 15 && cells(rows, "c").length > 40, "cloth with a hem");
  const say = (s: Session) => { const n = s.doc.get(s.doc.find("t")); return reviewSculpt(s.doc, n.id, readSculpt(n.props)!, []).join("\n"); };
  assert.match(say(go(body("")).s), /feet are plain tubes[\s\S]*hands are lumps[\s\S]*nothing on this person hangs/); assert.doesNotMatch(say(good.s), /plain tubes|lumps|hangs or trails/);
  assert.match(helpText("sculpt"), /PEOPLE/); assert.match(helpText("motion"), /LIKE AN ANIMATOR/);
});

test("torso, arm, leg, head and hair: bodies without tubes, eyes at every size, a skirt that hides the thigh", () => {
  const who = (k: number, extra = "", yaw = 20) => `canvas 96x96
sculpt t size=96x96 scale=${k} yaw=${yaw} pitch=5 s=#c08a68:skin h=#5a3422 k=#101018! w=#f8f0e4! r=#8e2f38 b=#3a4a66 l=#5b3b28 g=#d0a040
  joint hip (0,40,0)
  joint chest (3,60,0) parent=hip
  joint neck (6,72,0) parent=chest
  joint head (9,80,0) parent=neck
  joint sho_l (0,66,10) parent=chest
  joint elb_l (-9,54,14) parent=sho_l
  joint hand_l (2,46,16) parent=elb_l
  joint sho_r (4,66,-10) parent=chest
  joint elb_r (12,56,-14) parent=sho_r
  joint hand_r (24,60,-12) parent=elb_r
  joint thigh_l (-1,38,5) parent=hip
  joint knee_l (2,23,7) parent=thigh_l
  joint foot_l (-10,5,8) parent=knee_l
  joint thigh_r (1,38,-5) parent=hip
  joint knee_r (13,25,-6) parent=thigh_r
  joint foot_r (12,5,-7) parent=knee_r
  part p
    r torso (hip,6.4) (chest,7.4) (neck,3) hips=b neck=s ${extra}
    b leg (thigh_l,6) (knee_l,4.2) (foot_l,3) boot=l high=0.6 loose=0.6
    b leg (thigh_r,6) (knee_r,4.2) (foot_r,3) boot=l high=0.6 loose=0.6
    l foot (foot_l,3.4) len=13
    l foot (foot_r,3.4) len=13
    s arm (sho_l,4.2) (elb_l,3.2) (hand_l,2.3) sleeve=r short=0.5
    s hand (hand_l,2.8) dir=(1,-0.5,0) grip=1
    s arm (sho_r,4.2) (elb_r,3.2) (hand_r,2.3) sleeve=r short=0.5
    s hand (hand_r,2.8) dir=(1,0,0) grip=1
    s head (head,${k < 0.5 ? 9.6 : 7.4}) eye=k white=w
    h hair (head,${k < 0.5 ? 9.6 : 7.4}) len=5 fringe=0.4
end`;
  for (const k of [1, 0.6, 0.35]) { const rows = rowsOf(go(who(k)).s); for (const c of ["k", "s", "h", "r", "b", "l"]) assert.ok(cells(rows, c).length >= (c === "k" ? 1 : 4), `${c} shows at scale ${k}`); }
  assert.equal(cells(rowsOf(go(who(1, "", 270)).s), "k").length, 0, "no eyes on the back of the head");
  const bare = cells(rowsOf(go(who(1)).s), "b").length, long = rowsOf(go(who(1, "skirt=14 belt=g")).s); assert.ok(cells(long, "b").length < bare * 0.6 && cells(long, "g").length >= 3, "the skirt covers the thighs, the belt lies on it");
  const { s, n } = go(who(1)), said = reviewSculpt(s.doc, n.id, readSculpt(n.props)!, []).join("\n"); assert.doesNotMatch(said, /is a ball|one tube|like a post|same way|block-out|lumps/);
  const tubes = who(1).replace(/s head .*/, "s ball (head,7)").replace(/r torso .*/, "r limb (hip,6) (chest,7)").replace(/joint (chest|neck|head) \(\d+,/g, "joint $1 (0,"), b = go(tubes); assert.match(reviewSculpt(b.s.doc, b.n.id, readSculpt(b.n.props)!, []).join("\n"), /head is a ball[\s\S]*one tube[\s\S]*like a post/);
  const bad = new Session().apply(who(1, "waist=9")); assert.equal(bad.failed, 1); assert.match(bad.text, /waist is a number from/);
  assert.match(new Session().apply(who(1).replace("(knee_l,4.2) (foot_l,3)", "(foot_l,3)")).text, /leg needs at least 3 points/);
  assert.match(helpText("sculpt"), /LETTER torso[\s\S]*LETTER hair/);
});

test("a shaft held in the fist does not count as floating", () => {
  const { s, n } = go(`canvas 80x80
sculpt t size=80x80 yaw=0 pitch=0 a=#a08060 o=#604020
  joint hip (0,30,0)
  joint hand (14,34,0) parent=hip
  part p
    a limb (hip,8) (hand,4) blend=0
  part spear
    o limb (hand,2,-30,0,1.2) (hand,2,40,0,1.2) blend=0
end`);
  assert.doesNotMatch(reviewSculpt(s.doc, n.id, readSculpt(n.props)!, []).join("\n"), /in the air/);
});

test("joints: an arm parts from the trunk, bends have a fold, ankles are narrower than calves, trousers stay in the boot", () => {
  const build = (arm: string) => go(`canvas 110x110
sculpt t size=110x110 yaw=0 pitch=0 a=#a06040 b=#405070 l=#5b3b28
  joint hip (0,50,0)
  joint chest (0,74,0) parent=hip
  joint sho_l (0,82,10) parent=chest
  joint elb_l (-16,66,14) parent=sho_l
  joint hand_l (2,54,16) parent=elb_l
  joint thigh_l (0,48,5) parent=hip
  joint knee_l (8,28,6) parent=thigh_l
  joint foot_l (-4,7,7) parent=knee_l
  part p
    a torso (hip,8) (chest,9)
    ${arm}
    b leg (thigh_l,8) (knee_l,6) (foot_l,4) loose=1 boot=l high=0.5
    l foot (foot_l,4.4) len=17
end`);
  const { s, n } = build("a arm (sho_l,5) (elb_l,4) (hand_l,3)"), rows = rowsOf(s), forms = checkForms(readSculpt(n.props)!);
  assert.ok(new Set(forms.filter((f) => f.sep).map((f) => f.sep)).size >= 3, "arm, leg and foot are units of their own");
  assert.ok(forms.some((f) => f.crease && f.kind === "line"), "folds are drawn");
  assert.ok(![...rows.join("")].some((c) => !".abl".includes(c)), "a fold brings no color of its own");
  const wide = (y: number) => [...rows[y]].filter((c) => c === "l").length, ys = rows.flatMap((_, y) => (wide(y) ? [y] : [])), top = ys[0], h = ys[ys.length - 1] - top;
  const calf = Math.max(...ys.slice(1, Math.round(h * 0.4)).map(wide)), ankle = Math.min(...ys.slice(Math.round(h * 0.4), Math.round(h * 0.8)).map(wide)); assert.ok(ankle < calf * 0.8, `ankle ${ankle}, calf ${calf}`);
  assert.equal(cells(rows, "b").filter(([, y]) => y > top + 9).length, 0, "no trouser over the boot");
});
