import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Session } from "../src/session.js";
import { solidForms } from "../src/core/joins.js";
import { readSculpt } from "../src/core/sculpt.js";
import { measure } from "../src/perception/measure.js";
import { planJSON, planParts, shellLines, solvePlan } from "../src/plan/plan.js";
import { bundle } from "../src/render/targets.js";
import { view } from "../src/render/views.js";
import { helpText } from "../src/script/help.js";
import { toCommand, tokenize } from "../src/script/parse.js";

const HEAD = "metre=30 wall=6 high=80 player=16x50x10", ROOMS = "  room a size=200x160\n  room b size=100x100 beside=a side=left\n  door out in=a side=front wide=26\n  door way in=a side=left wide=26\n  thing t size=40x30x24\n  thing s size=12x12x14\n  thing tall size=40x14x60\n";
const make = (puts = "", more = "", s = new Session()) => { const r = s.apply(`canvas 64x64\nplan p ${HEAD}\n${ROOMS}${more}${puts}\nend`); return { s, text: r.text, ok: !r.failed, P: () => solvePlan(s.doc, "p") }; };
const at = (q: ReturnType<typeof make>, n: string) => { const p = q.P().puts.find((v) => v.name === n)!; assert.ok(p, n); return { x: planParts.middle(p)[0], z: planParts.middle(p)[1], y: p.y, deg: p.deg }; };
const near = (a: number, b: number, what = "") => assert.ok(Math.abs(a - b) < 0.1, `${what} ${a} is not ${b}`);

test("things go where they are said to belong, and look the way one uses them", () => {
  const q = make("  put tall in=b against=left\n  put t in=a at=(-20,-40)\n  put s around=t n=4\n  put s as=c in=a corner=back,right\n  put s as=o on=t\n"); assert.ok(q.ok, q.text); assert.match(q.text, /Nothing stands in anything else/);
  const w = at(q, "tall"), b = q.P().rooms[1]; near(w.z, b.z1 - 7.02, "back to the wall"); near(w.deg, -90); near(at(q, "c").x, -80 + 6.02); near(at(q, "c").z, -100 + 6.02); near(at(q, "o").y, 24);
  const t = at(q, "t"); for (const n of ["s", "s2", "s3", "s4"]) { const v = at(q, n), d = Math.hypot(t.x - v.x, t.z - v.z), a = (v.deg * Math.PI) / 180; assert.ok((Math.cos(a) * (t.x - v.x) + Math.sin(a) * (t.z - v.z)) / d > 0.99, `${n} looks at it`); }
});
test("without a number a thing keeps out of the way of doors and windows; with one it is told", () => {
  const q = make("  put tall in=a against=front\n  put s in=a against=front\n"); assert.ok(q.ok, q.text); assert.match(q.text, /tall makes way: at=/); assert.match(q.text, /Nothing stands in/); assert.ok(Math.abs(at(q, "tall").z) > 32.5);
  assert.match(make("  put tall in=a against=front at=0\n").text, /TO REPAIR[^]*in the way of door out/); assert.match(make("  put tall in=a against=back at=0\n", "  window w in=a side=back sill=25\n").text, /before window w/); assert.match(make("  put s in=a against=back at=0\n", "  window w in=a side=back sill=25\n").text, /Nothing stands in/);
});
test("it is walked through: what is cut off is named", () => {
  const wall = "  thing block size=196x10x40\n  put block in=a at=(-20,0)\n  put s in=a at=(-60,0)\n", q = make(wall); assert.match(q.text, /s \(line \d+\) can't be got to/); assert.match(q.text, /of its free floor is cut off/);
  assert.match(make("", "  room c size=60x60 beside=a side=back\n").text, /c can't be reached from door out: it has no door/); assert.match(make("", "  door slit in=b side=back wide=10\n").text, /nobody gets through/);
  assert.match(make("  put t in=a at=(0,0)\n  put s in=a at=(0,8)\n").text, /t and s stand in each other by/); assert.match(make("  put t in=a at=(0,0)\n  put s around=t n=30\n").text, /do not fit around t/);
});
test("a wrong word is answered with the right one", () => {
  assert.match(make("  put sofa in=a against=back\n").text, /no thing of this plan/); assert.match(make("  put t in=attic against=back\n").text, /no room "attic"/); assert.match(make("  put t in=a against=up\n").text, /front \(\+x\), back/); assert.match(make("  put t in=a\n").text, /against=, corner=, at=/); assert.match(make("", "  room c size=50x50 at=(0,0)\n").text, /lie in each other/); assert.match(make("", "  door d in=a side=back at=95\n").text, /past the end of that wall/); assert.match(make("", "  lamp x\n").text, /a plan has no "lamp"/);
});
test("a sculpt of one's own is measured, and things are put on its free surface", () => {
  const s = new Session(); assert.ok(!s.apply("canvas 64x64\nsculpt desk size=64x64 outline=none shadow=none w=#8a6248\n  part top\n    w box (0,20,0,12,1,24)\n  part legs\n    w box (0,10,0,2,10,2)\n  part pile\n    w box (0,25,0,5,4,5)\nend").failed);
  const q = make("  put d in=a against=back at=0\n  put m on=d n=2\n", "  thing d model=desk\n  thing m size=8x8x6\n", s); assert.ok(q.ok, q.text); assert.match(q.text, /Nothing stands in/); near(at(q, "m").y, 21, "on the board, not on the pile"); near(at(q, "m2").y, 21); assert.ok(Math.abs(at(q, "m").z) > 8.5);
  assert.match(make("  put d in=a against=back at=0\n  put m on=d spot=(0,7)\n", "  thing d model=desk\n  thing m size=8x8x6\n", s).text, /something that is on d already.*free: spot=/);
  s.apply("sculpt desk size=64x64 outline=none shadow=none w=#8a6248\n  part top\n    w box (0,30,0,12,1,24)\n  part legs\n    w box (0,15,0,2,15,2)\nend"); near(solvePlan(s.doc, "p").puts[1].y, 31, "the plan follows the model");
});
test("walls and floors come out of the plan, open where a door is", () => {
  const q = make("", "  window w in=b side=left\n"), r = q.s.apply("sculpt shell size=96x96 yaw=45 pitch=40 scale=0.3 place=true outline=none shadow=none w=#a09080 f=#806040\n  plan p wall=w floor=f\nend"); assert.ok(!r.failed, r.text);
  const m = readSculpt(q.s.doc.get(q.s.doc.find("shell")).props)!, F = solidForms(m), names = m.parts.flatMap((p) => p.lines.map((l) => JSON.stringify(l))).join("\n"); assert.match(names, /a_front/); assert.match(names, /,way\)/); assert.match(names, /,out\)/); assert.ok(F.length > 6);
  const P = q.P(), J = planJSON(P) as { walls: { min: number[]; max: number[] }[]; doors: { name: string; at: number[]; closed: number; open: number; hinge: number[]; width: number }[] }; for (const d of J.doors) { assert.ok(!J.walls.some((w) => [0, 1, 2].every((k) => (k === 1 ? 1 : d.at[k]) > w.min[k] && (k === 1 ? 1 : d.at[k]) < w.max[k])), `${d.name} is open`); const x = d.hinge[0] + Math.cos(d.closed) * d.width / 2, z = d.hinge[2] - Math.sin(d.closed) * d.width / 2; assert.ok(Math.hypot(x - d.at[0], z - d.at[2]) < 0.01, "the shut leaf fills the opening"); near(Math.abs(d.open - d.closed), Math.PI / 2); }
  assert.match(q.s.apply(`plan p ${HEAD}\n${ROOMS}  door new in=b side=front\nend`).text, /shell still has the walls of the old plan/); assert.throws(() => shellLines(P, toCommand(tokenize("plan p"), 1, "plan p")), /wall=LETTER floor=LETTER/);
});
test("it is drawn, shown furnished, told again, kept and exported", () => {
  const s = new Session(); s.apply("canvas 64x64\nsculpt desk size=64x64 outline=none shadow=none w=#8a6248\n  part top\n    w box (0,10,0,12,10,24)\nend"); const q = make("  put d in=a against=back\n  put s in=b at=(0,0)\n", "  thing d model=desk\n", s); assert.ok(q.ok, q.text);
  for (const kind of ["plan", "room"] as const) { const v = view(s.doc, { kind, node: "p" }); assert.ok(v.png.length > 1500); if (kind === "room") assert.match(v.note, /from above · a · b.*s: gray blocks/s); } assert.equal(s.doc.nodes.size, new Set([...s.doc.nodes.keys()]).size); assert.ok(![...s.doc.nodes.values()].some((n) => n.name.startsWith("plan__")), "stand-ins do not stay");
  assert.match(measure(s.doc, "plan", {}), /2 rooms, 2 things/); assert.throws(() => measure(new Session().doc, "plan", {}), /no plan/);
  const dir = mkdtempSync(join(tmpdir(), "plan-")), r = bundle(s.doc, { target: "plan", dir, name: "inside" }), j = JSON.parse(readFileSync(join(dir, "inside.json"), "utf8")); assert.ok(readdirSync(dir).includes("desk.glb"), readdirSync(dir).join()); assert.match(r.text, /without a model yet: s/);
  const d = j.things.find((t: { name: string }) => t.name === "d"); near(d.at[2], (-80 + 12.02) / 30); near(d.body.half[0], 24 / 30); assert.equal(j.models.desk, "desk.glb"); assert.ok(d.scale === 1 && d.turn === 0);
  s.apply("plan p\nend"); assert.equal(s.doc.spec.plans, undefined);
});
test("help for interiors and joins gives no recipe", () => { for (const t of ["interiors", "join"]) { const h = helpText(t).split("\n\nplan NAME")[0]; assert.match(h, t === "join" ? /COMES APART/ : /TO REPAIR/); assert.doesNotMatch(h.slice(0, 3000), /=#[0-9a-f]{6}|((-?\d+,){3})/); } });
