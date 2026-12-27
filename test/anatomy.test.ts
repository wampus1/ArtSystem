import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { formsIn, formsOf, readSculpt, Sculpt, solidField, stillPose } from "../src/core/sculpt.js";
import { cellInfo } from "../src/core/sculptnode.js";
import { mesh } from "../src/mesh/model.js";
import { measure } from "../src/perception/measure.js";
import { helpText as help } from "../src/script/help.js";

function make(body: string, head = "size=96x96 yaw=30 s=#8a6248", rest = ""): { s: Session; m: Sculpt; text: string } {
  const s = new Session(), r = s.apply(`canvas 96x96\nsculpt it ${head}\n${body}\nend\n${rest}`); assert.ok(!/FAILED/.test(r.text), r.text); return { s, m: readSculpt(s.doc.get(s.doc.find("it")).props)!, text: r.text };
}
const LEG = "  joint r (0,50,0)\n  joint a (0,50,8) parent=r mirror\n  joint b (6,30,9) parent=a\n  joint c (-2,8,9) parent=b\n  part p\n    s ball (r,0,0,0,9,9,9)\n";
const ask = (s: Session, what: "contacts" | "ways", b?: string) => measure(s.doc, what, { a: "it", b });

test("flesh is thicker than its bones in the middle of the upper part and thin at the joints", () => {
  const f = solidField(make(LEG + "    s flesh (a,7) (b,4) (c,3)").m)!, wide = (y: number) => { let n = 0; for (let x = -20; x < 20; x += 0.25) if (f([x, y, 8.5]) < 0) n++; return n * 0.25; };
  assert.ok(wide(41) > wide(29) + 2, `${wide(41)} ${wide(29)}`); assert.ok(wide(24) > wide(11) + 0.5, `${wide(24)} ${wide(11)}`);
});
test("both sides of a mirrored body are the same", () => {
  const f = solidField(make(LEG + "    s flesh (a,7) (b,4) (c,3)\n    s eye (r@front+left40+up10,2.4) lid=s mirror").m)!; let off = 0; for (let y = 5; y < 60; y += 4) for (let x = -12; x < 14; x += 3) for (const z of [3, 6, 9, 12]) off = Math.max(off, Math.abs(f([x, y, z]) - f([x, y, -z]))); assert.ok(off < 0.35, String(off));
});
test("few pixels get few forms", () => {
  const n = (scale: number) => formsOf(make(LEG + "    s flesh (a,7) (b,4) (c,3)\n    s body (r,8) (r,20,0,0,10) ribs=9", `size=250x250 scale=${scale} s=#8a6248`).m).length; assert.ok(n(0.5) < n(1) && n(1) < n(3), `${n(0.5)} ${n(1)} ${n(3)}`);
});
test("an eye is a ball of its own, and turns with its joint", () => {
  const { s, m } = make("  joint r (0,40,0)\n  joint eye (12,42,6) parent=r mirror\n  part p\n    s ball (r,0,0,0,15,15,14)\n    w eye (eye,4.6) iris=i pupil=k lid=s", "size=96x96 yaw=60 s=#8a6248 w=#f0ece0 i=#3a78b0 k=#101018!"), node = s.doc.get(s.doc.find("it")), M = mesh(s.doc, node);
  const own = formsOf(m).filter((o) => o.apart); assert.ok(own.length >= 6); assert.ok(own.every((o) => /^eye/.test(o.pts[0].joint!))); assert.ok(formsOf(m).some((o) => o.cut)); assert.ok(M.bones.some((b) => /eye/.test(b.name)));
  const at = () => { const p = node.props.rows; return [...p].filter((c) => c === "k").length; }; assert.ok(at() > 0); const was = node.props.rows; assert.ok(!/FAILED/.test(s.apply("pose it aside eye=(0,0,35)").text)); assert.notEqual(s.doc.get(node.id).props.rows, was);
});
test("lids close over it", () => {
  const n = (o: number) => { const { s } = make(`  joint r (0,40,0)\n  part p\n    s ball (r,0,0,0,15,15,14)\n    w eye (r@front,5) iris=i pupil=k lid=s open=${o}`, "size=96x96 yaw=90 pitch=0 s=#8a6248 w=#f0ece0 i=#3a78b0 k=#101018!"); return [...s.doc.get(s.doc.find("it")).props.rows].filter((c) => /[wik]/.test(c)).length; }; assert.ok(n(1) > n(0.5) + 8 && n(0.5) > n(0) + 8, `${n(1)} ${n(0.5)} ${n(0)}`);
});
test("mold pushes the skin out and in", () => {
  const top = (by?: number) => { const f = solidField(make(`  joint r (0,40,0)\n  part p\n    s ball (r,0,0,0,15,15,15)${by ? `\n    s mold (r@up,7) by=${by}` : ""}`).m)!; let y = 70; while (f([0, y, 0]) > 0) y -= 0.1; return y; }; assert.ok(Math.abs(top(4) - top() - 4) < 1, String(top(4) - top())); assert.ok(Math.abs(top() - top(-4) - 4) < 1, String(top() - top(-4)));
  assert.match(new Session().apply("canvas 32x32\nsculpt it s=#888888\n  s ball (0,9,0,5)\n  s mold (0,14,0,3)\nend").text, /needs by=/);
});
test("fingers bend one by one, and there can be any number", () => {
  const reach = (t: string) => { const { s, m } = make(`  joint r (0,60,0)\n  part p\n    s hand (r,9) palm=(0,0,1) ${t}`); return Math.min(...formsIn(m, stillPose(), cellInfo(s.doc, s.doc.get(s.doc.find("it")).props)).map((f) => f.lo[1])); };
  assert.ok(reach("grip=0") < reach("grip=1") - 6); assert.ok(reach("curl=(0,1,1,1,1)") < reach("curl=(1,1,1,1,1)") - 6); make("  joint r (0,60,0)\n  part p\n    s hand (r,9) n=6 spread=60 claw=s");
});
test("bones, ribs and fans are drawn", () => { make("  joint r (0,50,0)\n  part p\n    s bone (0,20,0,4) (0,60,0,4)\n    s ribs (20,70,0,10) (20,40,0,11) n=6\n    s ball (r,0,0,0,12)\n    s muscle (r@up) (r@front) r=3 w=9 n=4"); });
test("advice names the better form, and is silent once it is used", () => {
  const J = "  joint hip (0,50,0)\n  joint head (22,62,0) parent=hip\n  joint eye (32,66,5) parent=head mirror\n  joint thigh (0,46,8) parent=hip mirror\n  joint knee (6,28,9) parent=thigh\n  joint foot (-2,6,9) parent=knee\n  part p\n    s ball (hip,0,0,0,18,14,12)\n    s ball (head,0,0,0,12,12,11)\n    s limb (hip,10) (head,8)\n";
  const bad = make(J + "    s limb (thigh,8) (knee,5) (foot,4)\n    k dot (eye) size=2", "size=96x96 s=#8a6248 k=#101010"), good = make(J + "    s flesh (thigh,8) (knee,5) (foot,4)\n    k eye (head@front+left30+up20,2.5) lid=s", "size=96x96 s=#8a6248 k=#101010"), t = (q: { text: string }) => q.text;
  assert.match(t(bad), /tube.*LETTER flesh/s); assert.match(t(bad), /dots painted on the skin/); assert.doesNotMatch(t(good), /LETTER flesh|dots painted/);
});

const ROOM = "  part shell\n    b wall (0,-1,0,40,1,40) name=floor\n    b wall (-41,20,0,1,20,40)\n    b wall (0,20,-41,40,20,1)\n", box = (n: string, x: number, z: number, hx: number, h: number, hz: number, w = "") => `  part ${n} at=(${x},0,${z}) ${w}\n    a box (0,${h / 2},0,${hx},${h / 2},${hz})\n`, P = "player=10x34", H = (more = "", l = "ab") => `size=160x160 yaw=45 pitch=35 outline=none place=true ${[...l].map((c) => `${c}=#8a6248`).join(" ")} ${more}`;
test("a blade that misses its hilt is told, also where nothing floats", () => {
  const sword = (y: number) => `  part sword\n    b blade (0,${y},0) (0,50,0) form=sword\n    a box (0,16,0,5,1,1)\n    a limb (0,8,0,1) (0,17,0,1)`; assert.match(ask(make(sword(20), H("join=false")).s, "contacts"), /line 4 .*not joined|line 4 .*floats/); assert.match(ask(make(sword(16.5), H()).s, "contacts"), /nothing floats/);
  assert.match(ask(make(`  part table\n    a box (0,5,0,30,5,12)\n  part sword\n    b limb (-20,11,0,1) (2,11,0,1)\n    a limb (6,11,0,1) (14,11,0,1)`, H("join=false")).s, "contacts"), /not joined/);
  const own = make(sword(20), H()); assert.match(own.text, /it, joined: /); assert.match(ask(own.s, "contacts"), /nothing floats/);
});
test("a curtain in the bed is told with the move that frees them; the same in one group is not", () => {
  const cloth = "  part curtains\n    c curtain (-30,20,-12,1,18,7)", hit = make(ROOM + box("bed", -26, 0, 14, 10, 10) + cloth, H("", "abc")), t = ask(hit.s, "contacts"); assert.match(t, /bed and curtains run through each other/); assert.match(hit.text, /bed and curtains run through each other/);
  const to = /at=\(([-\d.,]+)\)/.exec(t)![1].split(",").map(Number); assert.match(ask(make(ROOM + box("bed", to[0], to[2], 14, 10, 10) + cloth, H("", "abc")).s, "contacts"), /no two things run/);
  assert.match(ask(make(`${ROOM}  group nook\n${box("bed", -26, 0, 14, 10, 10)}${cloth}`, H("", "abc")).s, "contacts"), /no two things run/); assert.match(ask(make(ROOM + box("bed", -26, 0, 14, 10, 10, "pierce") + cloth, H("", "abc")).s, "contacts"), /no two things run/);
});
test("things in a stack, a drawer in its desk and a chair under a table are in order", () => {
  const t = ask(make(`${ROOM}${box("book1", 0, 0, 4, 2, 3)}  part book2 at=(1,2,0) turn=20\n    a box (0,1,0,4,1,3)\n  part book3 at=(0,3.8,0)\n    a box (0,1,0,4,1,3)\n  group desk at=(20,0,0)\n  part top\n    a box (0,14,0,12,1,8)\n    a box (-11,7,0,1,7,7)\n    a box (11,7,0,1,7,7)\n  group drawer in=desk at=(0,11,0)\n  part tray\n    b box (0,0,0,11,2,7)\n  group none\n${box("chair", 20, 4, 4, 9, 4)}`, H()).s, "contacts"); assert.match(t, /nothing floats/); assert.match(t, /no two things run/);
});
test("what floats on purpose is not told", () => { const f = (w: string) => ask(make(`  part base\n    a box (0,4,0,10,4,10)\n  part gem ${w}\n    b ball (0,30,0,4)`, H()).s, "contacts"); assert.match(f(""), /gem floats/); assert.match(f("float"), /nothing floats/); });
test("two houses too close are told, side by side or far apart they are not", () => {
  const t = (d: number) => ask(make(`  part ground\n    a box (0,-2,0,90,2,90)\n  part house1 at=(${-25 - d / 2},0,0)\n    b wall (0,20,0,25,20,40)\n  part house2 at=(${25 + d / 2},0,0)\n    b wall (0,20,0,25,20,40)`, H(`scale=0.8 ${P}`)).s, "ways"); assert.match(t(6), /between house. and house. .*there are 6(\.\d)? units/); assert.match(t(14), /gets everywhere/); assert.match(t(1.5), /gets everywhere/);
});
test("a bed beside a chest, a pile of books and a chair near a table raise no alarm", () => {
  assert.match(ask(make(ROOM + box("bed", -24, -10, 15, 10, 10) + box("chest", -32, 11, 7, 8, 5), H(P)).s, "ways"), /gets everywhere/); assert.match(ask(make(ROOM + box("desk", 5, 0, 8, 14, 14) + box("chair", 20, 0, 3.5, 9, 3.5) + box("pile", 24, 24, 4, 10, 3), H(P)).s, "ways"), /gets everywhere/);
});
test("a doorway too small for the player, and a way shut by furniture", () => {
  const door = (w: number, h: number) => make(`  part shell\n    b wall (0,-1,0,60,1,40) name=floor\n    b wall (0,20,0,1,20,40) holes=[(0,0,${w},${h},square,gate)]`, H(P, "b")), shut = make(`  part shell\n    b wall (0,-1,0,60,1,40)\n${box("shelf", 0, -22, 5, 30, 18)}${box("crates", 0, 21, 5, 30, 18.5)}`, H(P));
  assert.match(door(4, 30).text, /gate is 8 wide and the player 10/); assert.match(door(4, 30).text, /30 high and the player 34/); assert.match(ask(door(7, 37).s, "ways"), /gets everywhere/); assert.match(ask(shut.s, "ways"), /can't be reached any other way/);
  assert.match(new Session().apply("canvas 32x32\nsculpt it a=#888888 player=big\n  a ball (0,9,0,5)\nend").text, /WIDTHxHEIGHT/);
});
test("help anatomy", () => { for (const k of ["anatomy", "eyes", "hands", "muscle"]) assert.match(help(k), /BODIES: bone, muscle/); assert.doesNotMatch(help("anatomy"), /=#[0-9a-f]{3}|\((-?\d+,){3}/); });
