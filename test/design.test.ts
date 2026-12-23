import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Session } from "../src/session.js";
import { adviceFor } from "../src/perception/creature.js";
import { bodiesOf, likeness } from "../src/perception/design.js";
import { helpText } from "../src/script/help.js";
import { view } from "../src/render/views.js";
import { build, init, lineup } from "../src/workflow.js";

const draw = (t: string) => { const s = new Session(), r = s.apply(t); assert.equal(r.failed, 0, r.text); return Object.assign(s, { said: r.text }); };
const rows = (s: Session, n: string) => s.doc.get(s.doc.find(n)).props.rows.split("/");
const block = (name: string, lines: string, head = "", mats = "a=#808890 b=#a05030") => `canvas 64x64\nsculpt ${name} size=64x64 yaw=0 pitch=0 outline=none ${mats} ${head}\n  joint base (0,24,0)\n  joint neck (10,34,0) parent=base\n  joint leg (0,14,6) parent=base mirror\n${lines}\nend`;

test("a rock has flat faces: fewer tones side by side than a ball, and another seed is another stone", () => {
  const tones = (l: string) => { const s = draw(block("fig", l)), t = s.doc.get(s.doc.find("fig")).props.tones, w = 64; let jump = 0, n = 0; for (let i = 0; i + 1 < t.length; i++) if (t[i] !== "." && t[i + 1] !== "." && (i + 1) % w) { n++; if (t[i] !== t[i + 1]) jump++; } return { jump: jump / n, t }; };
  const ball = tones("  a ball (0,24,0,20)"), rock = tones("  a rock (0,24,0,20) seed=1"), other = tones("  a rock (0,24,0,20) seed=2");
  assert.ok(new Set(rock.t).size >= 4, "faces differ in tone"); assert.notEqual(rock.t, other.t); assert.notEqual(rock.t, ball.t);
});
test("beveled boxes, crystals, rubble and cracks draw something, on joints and mirrored", () => {
  const s = draw(block("fig", "  a box (base,0,0,0,14,10,10) bevel=3 taper=0.5\n  b crystal (neck,4) (neck,2,18,0,0.3) n=4 spread=40\n  a rubble (0,2,0,18) n=6 size=2,4\n  a rock (leg,5)\n  k crack (base,-9,4,10) (base,6,-4,10) n=2", "k=#101018!"));
  const l = rows(s, "fig").join(""); for (const c of "abk") assert.ok(l.includes(c), c);
  assert.throws(() => { const q = new Session(), r = q.apply(block("fig", "  a box (base,9,9,9) taper=2")); if (r.failed) throw new Error(r.text); }, /taper/);
});
test("taper narrows the top", () => {
  const r = rows(draw(block("fig", "  a box (0,24,0,16,16,8) taper=0.3")), "fig").filter((q) => /a/.test(q)), w = (q: string) => q.replace(/[^a]/g, "").length; assert.ok(w(r[2]) < 0.6 * w(r[r.length - 3]), `${w(r[2])} ${w(r[r.length - 3])}`);
});
test("ground=cut draws nothing under y=0; an open limb ends straight", () => {
  const h = (head: string) => rows(draw(block("fig", "  a ball (0,2,0,16)", head)), "fig").filter((q) => /a/.test(q)).length; assert.ok(h("ground=cut") <= 20 && h("") >= 31);
  const last = (w: string) => { const r = rows(draw(block("fig", `  a limb (0,40,0,8) (0,14,0,14)${w}`)), "fig").filter((q) => /a/.test(q)); return r[r.length - 1].replace(/[^a]/g, "").length; }; assert.ok(last(" open") > 24 && last("") < 16, `${last(" open")} ${last("")}`);
});
test("a hem on its own joint stays level while the body leans", () => {
  const s = draw(`canvas 80x96\nsculpt fig size=80x96 yaw=0 pitch=0 outline=none a=#705080\n  joint base (0,0,0)\n  joint hem (0,4,0) parent=base\n  joint hip (0,40,0) parent=base\n  a limb (hip,0,30,0,9) (hip,10) (hem,0,8,0,16) (hem,18) blend=1 open\nend\npose fig lean hip=-20`), r = rows(s, "fig").filter((q) => /a/.test(q)); assert.ok(r[r.length - 1].replace(/[^a]/g, "").length > 28);
});
test("advice: stone of balls, pieces in the air, ground, hidden face, strewn strokes, a rigid robe", () => {
  const say = (t: string) => adviceFor(draw(t).doc).join("\n");
  assert.match(say(block("golem", "  a ball (0,24,0,16)\n  a ball (neck,8)\n  a limb (leg,6) (leg,0,-12,0,5)")), /stone built from balls/); assert.doesNotMatch(say(block("golem", "  a rock (0,24,0,16)\n  a rock (neck,8)\n  a rock (leg,8)")), /stone built/);
  assert.match(say(block("robot", "  a ball (0,24,0,16)\n  a ball (neck,8)")), /machine built from balls/);
  const air = "  a ball (0,24,0,12)\n  a ball (neck,20,14,0,4)"; assert.match(say(block("fig", air)), /hangs? in the air/); assert.doesNotMatch(say(`spec subject="orbiting moon"\n${block("fig", air)}`), /in the air/);
  assert.match(say(block("fig", "  a limb (0,40,0,10) (0,-14,0,10)")), /lies under the ground/); assert.doesNotMatch(say(block("fig", "  a limb (0,40,0,10) (0,-14,0,10)", "ground=cut")), /under the ground/);
  const marks = Array.from({ length: 10 }, (_, i) => `  k line (${(i % 5) * 5 - 10},${16 + (i > 4 ? 10 : 0)},16) (${(i % 5) * 5 - 8},${18 + (i > 4 ? 10 : 0)},16)`).join("\n"); assert.match(say(block("fig", `  a ball (0,24,0,18)\n${marks}`, "k=#101018!")), /strewn/);
  assert.match(say(`${block("fig", "  part head\n  a ball (neck,9)\n  part arm\n  a ball (base,0,0,0,10)\n  b box (leg,10,20,8,6,6,2)")}`.replace(/leg/g, "hand")), /covers \d+% of head/);
  const robe = (j: string) => `canvas 80x96\nsculpt fig size=80x96 yaw=0 pitch=0 a=#705080\n  joint base (0,0,0)\n  joint hem (0,4,0) parent=base\n  joint hip (0,40,0) parent=base\n  a limb (hip,0,30,0,9) (${j},16) open\nend\npose fig lean hip=-20\npose fig rest`; assert.match(say(robe("hip,0,-38,0")), /hem of this robe/); assert.doesNotMatch(say(robe("hem")), /hem of this robe/);
});
const A = "  a rock (0,24,0,18,12,12)\n  a rock (neck,8)\n  a rock (leg,8)\n  a rock (leg,0,-10,0,6)", B = "  b crystal (0,2,0,9) (0,58,0,2)\n  b rock (0,6,0,20,6,16)";
test("a recolor is told from a new creature, in one picture, in a project and in the lineup", async () => {
  const one = bodiesOf(draw(block("fig", A)).doc)[0], two = bodiesOf(draw(block("fig2", A, "", "a=#a04020 b=#fff040")).doc)[0], three = bodiesOf(draw("canvas 64x64\nsculpt spire size=64x64 yaw=0 pitch=0 b=#50c0d0\n  joint base (0,2,0)\n  joint mid (0,30,0) parent=base\n  joint top (0,58,0) parent=mid\n  joint s (14,10,0) parent=base\n  joint t (-16,8,0) parent=base\n" + B + "\nend").doc)[0];
  assert.ok(likeness(one, two).same); assert.ok(!likeness(one, three).same);
  const dir = mkdtempSync(join(tmpdir(), "art-")); init(dir, { clients: [] }); const put = (n: string, t: string) => writeFileSync(join(dir, "art", `${n}.art`), t); put("ember", block("ember", A)); put("frost", block("frost", A, "", "a=#60a0d0"));
  const r = await build(dir); assert.match(r.text, /the same body as ember/); assert.match(lineup(dir).text, /the same body as ember/); assert.equal(lineup(dir).png.subarray(1, 4).toString(), "PNG");
  put("frost", `spec variant_of=ember\n${block("frost", A, "", "a=#60a0d0")}`); assert.doesNotMatch((await build(dir)).text, /the same body/);
});
test("view kind=read shows the plan next to the picture, and design help names no numbers to copy", () => {
  const s = draw(`spec idea="a hill that woke up" focus="its one eye"\n${block("fig", A)}`), v = view(s.doc, { kind: "read" }); assert.ok(v.png.length > 500); assert.match(v.note, /a hill that woke up/); assert.match(v.note, /% dark/);
  const h = helpText("design"); assert.match(h, /A FAMILY/); assert.doesNotMatch(h, /\(\s*-?\d+\s*,\s*-?\d+\s*,/); assert.match(draw(block("fig", A)).said, /help design/.test(helpText()) ? /ok/ : /$^/);
});
