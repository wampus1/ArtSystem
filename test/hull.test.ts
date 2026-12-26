import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { formsIn, inner3, readSculpt, Sculpt, solidField, SPose, stillPose } from "../src/core/sculpt.js";
import { cellInfo } from "../src/core/sculptnode.js";
import { mesh } from "../src/mesh/model.js";
import { measure } from "../src/perception/measure.js";
import { helpText } from "../src/script/help.js";

function make(body: string, head = "size=96x96 yaw=30 s=#8a6248"): { s: Session; m: Sculpt; text: string } {
  const s = new Session(), r = s.apply(`canvas 96x96\nsculpt it ${head}\n${body}\nend`); assert.ok(!/FAILED/.test(r.text), r.text); return { s, m: readSculpt(s.doc.get(s.doc.find("it")).props)!, text: r.text };
}
/** From a place inside to the skin. */
const reach = (f: (p: [number, number, number]) => number, p: number[], d: number[]) => { let t = 0; while (t < 60 && f([0, 1, 2].map((k) => p[k] + d[k] * t) as [number, number, number]) < 0) t += 0.05; return t; };

test("a hull is as high, as low and as wide as its sections say", () => {
  for (const edge of [0, 0.5, 1]) { const f = solidField(make(`  joint r (0,40,0)\n  part p\n    s hull (r,-20,0,0,5,4,3) (r,0,0,0,12,6,8) (r,20,0,0,4,3,2) edge=${edge}`).m)!, near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.4, `edge ${edge}: ${a} for ${b}`);
    near(reach(f, [0, 40, 0], [0, 1, 0]), 12); near(reach(f, [0, 40, 0], [0, -1, 0]), 6); near(reach(f, [0, 40, 0], [0, 0, 1]), 8); near(reach(f, [0, 40, 0], [0, 0, -1]), 8); near(reach(f, [-20, 40, 0], [0, 1, 0]), 5); }
});
test("on a form that stands, up is the back", () => {
  const f = solidField(make("  joint r (0,40,0)\n  part p\n    s hull (r,0,-20,0,6,6,6) (r,9,4,6) (r,0,20,0,6,6,6)").m)!; assert.ok(reach(f, [0, 40, 0], [-1, 0, 0]) > 8.4); assert.ok(reach(f, [0, 40, 0], [1, 0, 0]) < 4.8);
  const down = solidField(make("  joint r (0,40,0)\n  part p\n    s hull (r,0,20,0,6,6,6) (r,9,4,6) (r,0,-20,0,6,6,6)").m)!; assert.ok(reach(down, [0, 40, 0], [-1, 0, 0]) > 8.4, "the same from top to bottom");
});
test("the skin runs through a bent joint", () => {
  const { s, m } = make("  joint a (0,60,0)\n  joint b (0,38,0) parent=a\n  joint c (0,14,0) parent=b\n  part p\n    s hull (a,7) (b,5) (c,4)"), info = cellInfo(s.doc, s.doc.get(s.doc.find("it")).props);
  for (const swing of [0, 45, 90, 120]) { const pose: SPose = { ...stillPose(), rot: { b: [swing, 0, 0] } }, B = inner3.build(m, pose, info), at = (j: string) => B.cam(B.sk.at.get(j)!.p), [a, b, c] = ["a", "b", "c"].map(at); for (const [p, q] of [[a, b], [b, c]]) for (let t = 0; t <= 1; t += 0.05) assert.ok(inner3.field(B.solids, p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t) < -1.4, `${swing} deg, ${t}`); }
});
test("both sides of a mirrored hull are the same, and its mesh is closed", () => {
  const { s, m } = make("  joint r (0,40,0)\n  joint h (4,46,6) parent=r mirror\n  part p\n    s hull (r,-12,0,0,8) (r,12,0,0,9,7,8)\n    s hull (h,0,0,0,3,3,2) (h,-6,12,5,1,1,0.6) edge=0.7"), f = solidField(m)!; let off = 0; for (let y = 30; y < 62; y += 2) for (let x = -10; x < 14; x += 3) for (const z of [4, 7, 10]) off = Math.max(off, Math.abs(f([x, y, z]) - f([x, y, -z]))); assert.ok(off < 0.05, String(off));
  const M = mesh(s.doc, s.doc.get(s.doc.find("it"))), id = (v: number[]) => v.map((q) => Math.round(q * 50)).join(), E = new Map<string, number>(); for (const p of M.parts) for (const t of p.tris) for (let k = 0; k < 3; k++) { const e = [id(p.pos[t[k]]), id(p.pos[t[(k + 1) % 3]])].sort().join("|"); E.set(e, (E.get(e) ?? 0) + 1); } const open = [...E.values()].filter((n) => n % 2).length; assert.ok(open <= 0.01 * E.size, `${open} of ${E.size} edges open`);
});
test("a hull needs two sections", () => assert.match(new Session().apply("canvas 32x32\nsculpt it s=#888888\n  joint r (0,9,0)\n  s hull (r,5)\nend").text, /at least 2 points/));
test("a row of spikes bends with the joints it stands on", () => {
  const { s, m } = make("  joint a (-20,40,0)\n  joint b (0,40,0) parent=a\n  joint c (20,40,0) parent=b\n  joint d (40,40,0) parent=c\n  part p\n    s hull (a,5) (b,5) (c,5) (d,3)\n    s spikes (a,0,5,0,4) (b,0,5,0,4) (c,0,5,0,4) (d,0,3,0,4) dir=(0,1,0) step=5"), info = cellInfo(s.doc, s.doc.get(s.doc.find("it")).props), spikes = inner3.build(m, stillPose(), info).solids.find((o) => o.s.kind === "spikes")!;
  assert.deepEqual([...new Set(spikes.prims.map((q) => q.own))], ["a", "b", "c", "d"]);
});
test("profile gives both outlines in numbers, and names bare grooves", () => {
  const p = (t: string, b?: string) => { const { s } = make(t); return measure(s.doc, "profile", { a: "it", b }); }, J = "  joint r (0,40,0)\n  part p\n", balls = p(J + "    s ball (r,-10,0,0,10) blend=0\n    s ball (r,8,0,0,10) blend=0\n"), one = p(J + "    s hull (r,-10,0,0,10,8,5) (r,8,0,0,9,6,7)");
  assert.match(balls, /bare groove: blend=\d/); assert.match(one, /No bare grooves/); assert.match(one, /SIDE.*FRONT/); const mid = one.split("\n").find((l) => /^ +4[01] /.test(l))!; assert.match(mid, /-7\.\.7/, mid);
  assert.match(p(J + "    s ball (r,10)\n  part horn\n    s hull (r,0,9,0,3) (r,0,24,0,1)", "horn"), /it · horn: .*\b(1[5-9]|2\d)(\.\d)? high/);
});
test("creatures of stuck-on balls are told of the hull", () => {
  const J = "  joint hip (-14,46,0)\n  joint chest (10,48,0) parent=hip\n  joint head (30,60,0) parent=chest\n  part p\n", t = make(J + "    s ball (hip,14) blend=0\n    s ball (chest,15) blend=0\n    s ball (head,10) blend=0\n    s limb (chest,8) (head,7) blend=0", "size=96x96 s=#8a6248").text; assert.match(t, /bare groove.*LETTER hull/s);
  assert.doesNotMatch(make(J + "    s hull (hip,13,14,10) (chest,14,16,11) (head,-8,-4,0,7) (head,8,9,7) (head,12,-2,0,3)", "size=96x96 s=#8a6248").text, /bare groove/);
});
test("trunk and limbs are one skin each", () => {
  const { s, m } = make("  joint hip (-18,46,0)\n  joint chest (14,48,0) parent=hip\n  joint th (-18,42,8) parent=hip mirror\n  joint kn (-10,26,9) parent=th\n  joint ft (-16,5,9) parent=kn\n  part p\n    s body (hip,12) (chest,14)\n    s flesh (th,9) (kn,5) (ft,3)\n    s paw (ft,4) form=toes n=3"), F = formsIn(m, stillPose(), cellInfo(s.doc, s.doc.get(s.doc.find("it")).props)); assert.equal(F.filter((f) => f.kind === "hull" && f.line === 9).length, 1); assert.equal(F.filter((f) => f.kind === "hull" && f.line === 10).length, 2); assert.match(measure(s.doc, "profile", { a: "it" }), /No bare grooves/);
});
test("help space", () => { for (const k of ["space", "hull", "profile", "blobs"]) assert.match(helpText(k), /SHAPES IN SPACE/); assert.doesNotMatch(helpText("space"), /=#[0-9a-f]{3}|\((-?\d+,){3}/); });
