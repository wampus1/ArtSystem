import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { helpText } from "../src/script/help.js";
import { reviewSculpt } from "../src/perception/creature.js";
import { readSculpt } from "../src/core/sculpt.js";
import { curve, panel, panelDist, turned, turnedDist } from "../src/core/made.js";

const thing = (lines: string, o = "yaw=60 pitch=10", name = "t") => `canvas 64x64\nsculpt ${name} size=64x64 ${o} room=8 s=#dcb253 b=#a5372e l=#403020 g=#8899aa:metal k=#1c2036\n  joint base (0,20,0)\n  part p\n${lines.split("\n").map((q) => "    " + q).join("\n")}\nend`;
const run = (src: string) => { const s = new Session(), r = s.apply(src); assert.ok(r.ok, r.text); const n = [...s.doc.nodes.values()].find((q) => q.props.sculpt)!; return { s, n, text: r.text, rows: n.props.rows.split("/") }; };
const count = (rows: string[], c: string) => rows.join("").split(c).length - 1;
const say = (src: string) => { const { s, n } = run(src); return reviewSculpt(s.doc, n.id, readSculpt(n.props)!, []).join("\n"); };
const HAT = "profile=[(0,16),(12,14),(15,3),(15,3),(24,0)] thick=2";

test("lathe: a wall around a hollow, seen from above and from below", () => {
  const o = { thick: 2, oval: 1, curl: [], wave: [], lobes: [], gaps: [], bands: [], sharp: true, S: 1 }, { q } = turned([[0, 10], [10, 10], [10, -10]], o), d = (x: number, y: number, z = 0) => turnedDist(q, x, y - q.mid, z);
  assert.ok(d(10, 0) < 0 && d(0, 0) > 2 && d(0, 10) < 0 && d(0, -10) > 2, "wall, hollow, top, open below"); assert.ok(d(0, 0, 10) < 0);
  const solid = turned([[0, 10], [10, 10], [10, -10]], { ...o, thick: 0 }).q; assert.ok(turnedDist(solid, 0, -solid.mid, 0) < -5);
  assert.equal(count(run(thing(`s lathe (base) ${HAT} lining=l`, "yaw=60 pitch=10")).rows, "l"), 0, "from above the crown is closed"); assert.ok(count(run(thing(`s lathe (base) ${HAT} lining=l tilt=130`, "yaw=60 pitch=10")).rows, "l") > 80, "turned over one looks inside");
});
test("lathe: the order of the profile does not matter, from rim or from crown", () => {
  const a = run(thing(`s lathe (base) ${HAT} lining=l`)).rows, b = run(thing("s lathe (base) profile=[(24,0),(15,3),(15,3),(12,14),(0,16)] thick=2 lining=l")).rows; assert.deepEqual(a, b);
});
test("lathe: a gap opens the wall on its side only and gets lining and trim", () => {
  const src = (y: number) => run(thing(`s lathe (base) profile=[(0,18),(12,14),(12,-10)] thick=2 lining=l trim=b gap=[(0,80,10,-6)]`, `yaw=${y} pitch=0`)).rows;
  assert.ok(count(src(90), "l") > 60, "front"); assert.ok(count(src(90), "b") > 20); assert.equal(count(src(270), "l"), 0, "back");
});
test("band, seams and stitches draw on it; small scales drop the thread", () => {
  const t = (sc: string) => run(thing("s lathe (base) profile=[(0,16),(14,14),(16,-8)] thick=2 band=[(b,2,-3)] stitch=k", `yaw=60 pitch=10 scale=${sc}`)).rows;
  assert.ok(count(t("1"), "b") > 60 && count(t("1"), "k") > 8); assert.equal(count(t("0.5"), "k"), 0); assert.ok(count(t("0.5"), "b") > 10);
  const seams = (n: number) => run(thing(`s lathe (base) profile=[(0,16),(14,10),(16,-8)] thick=2 seams=${n}`)).n.props.tones; assert.notEqual(seams(6), seams(0));
});
test("panel: outline, hole, flip to the other side", () => {
  const { q } = panel([[-8, 8], [8, 8], [8, -8], [-8, -8]], { holes: [[[-3, 3], [3, 3], [3, -3], [-3, -3]]], thick: 2, round: 0, bend: [], puff: 0, bevel: 0, bow: 0, sharp: true, flip: false, S: 1 });
  assert.ok(panelDist(q, 6, 0, 0) < 0 && panelDist(q, 0, 0, 0) > 2 && panelDist(q, 12, 0, 0) > 3);
  const p = run(thing("g panel (base) shape=[(-10,10),(10,10),(10,-10),(-10,-10)] hole=[(-4,4),(4,4),(4,-4),(-4,-4)] face=side sharp", "yaw=0 pitch=0")).rows.filter((r) => r.includes("g")); assert.ok(p.some((r) => /g\.+g/.test(r)), "one sees through the hole"); assert.ok(Math.abs(p.length - 20) <= 1);
});
test("a doubled point is a corner, others are round", () => {
  const r = curve([[0, 10], [10, 10], [10, 0]], false, false), c = curve([[0, 10], [10, 10], [10, 10], [10, 0]], false, false); const turnAt = (l: [number, number][]) => { const i = l.findIndex((p) => p[0] === 10 && p[1] === 10), a = l[i - 1], b = l[i + 1]; return Math.abs(Math.atan2(b[1] - 10, b[0] - 10) - Math.atan2(10 - a[1], 10 - a[0])); }; assert.ok(turnAt(c) > 1.4 && turnAt(r) < 0.9, `${turnAt(c)} ${turnAt(r)}`);
});
test("strap lies on the form under it and follows a pose", () => {
  const body = (x: string) => `canvas 64x64\nsculpt t size=64x64 yaw=90 pitch=0 room=8 s=#dcb253 b=#a5372e\n  joint base (0,20,0)\n  joint top (0,40,0) parent=base\n  part p\n    s limb (base,10) (top,9)\n    b strap (top,9,0,7) (base,10,0,-7) w=1.5 on=s\nend${x}`, a = run(body("")).rows, b = run(body("\npose t a top=30 base=10")).rows;
  assert.ok(count(a, "b") > 30); assert.ok(count(b, "b") > 20); assert.notDeepEqual(a, b);
});
test("fur grows on made things; ghost hides without being drawn", () => {
  const bare = count(run(thing("s lathe (base) profile=[(12,6),(12,-6)] thick=4")).rows, "."), fur = count(run(thing("s lathe (base) profile=[(12,6),(12,-6)] thick=4\ns coat on=s len=4 w=1 step=3 dir=(0,-1,0) lift=0.6")).rows, "."); assert.ok(fur < bare - 20);
  const ring = "b lathe (base) profile=[(14,3),(14,-3)] thick=2", all = count(run(thing(ring, "yaw=90 pitch=25")).rows, "b"), g = run(thing(ring + "\ns ball (base,0,0,0,12) ghost", "yaw=90 pitch=25")).rows; assert.equal(count(g, "s"), 0); assert.ok(count(g, "b") < all - 10);
});
test("yellow of a made thing darkens to brown, not to green", () => {
  const { s } = run(thing(`s lathe (base) ${HAT}`)), p = s.doc.palette, r = [...p.ramps.values()].find((q) => q.options?.base === "#dcb253")!, c = p.entry(r.indices[1])!.rgb as unknown as { r: number; g: number }; assert.ok(c.r > c.g * 1.25, JSON.stringify(c));
});
test("advice for things speaks of walls, edges and lining, never of haunches", () => {
  const bad = say(thing("s ball (base,0,10,0,14,11,14)\ns disc (base,0,0,0,26,2) axis=y\nb ball (base,0,3,0,14.6,2,14.6)", "yaw=60 pitch=10", "straw_hat")); assert.match(bad, /lathe/); assert.match(bad, /brim made of a disc/); assert.doesNotMatch(bad, /haunch|elbow|arm and body/);
  assert.equal(say(thing(`s lathe (base) ${HAT} wave=5,1 lining=l trim=b stitch=k band=[(b,7,3)]`, "yaw=60 pitch=10", "sun_hat").replace("s=#dcb253", "s=#dcb253:straw")), "");
});
test("mistakes are explained", () => {
  const bad = (l: string) => { const r = new Session().apply(thing(l)); assert.ok(!r.ok); return r.text; };
  assert.match(bad("s lathe (base) thick=2"), /profile=/); assert.match(bad("s panel (base) shape=[(1,2),(3,4)]"), /three or more/); assert.match(bad("s lathe (base) profile=[(0,x),(3,4)]"), /list like/); assert.match(bad("s lathe (base) profile=[(0,3),(3,4)] colour=b"), /no colour=/); assert.match(bad("s strap (base,1,1,1)"), /at least 2/);
});
test("help items explains and shows no ready-made thing", () => { const t = helpText("items"); assert.equal(helpText("hat"), t); assert.match(t, /lining/); assert.doesNotMatch(t, /\(-?\d+(\.\d+)?,-?\d/); });
