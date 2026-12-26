import test from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { readSculpt } from "../src/core/sculpt.js";
import { texel, textured } from "../src/core/surface.js";
import { SURFACES } from "../src/core/materials.js";
import { view } from "../src/render/views.js";
import { render } from "../src/core/render.js";
import { review } from "../src/perception/review.js";
import { clayOf } from "../src/perception/forms.js";

const make = (lines: string, head = "size=48x48 yaw=0 pitch=0") => { const s = new Session(), r = s.apply(`canvas 48x48\nsculpt t ${head} outline=none a=#a87050 b=#5080a0\n${lines}\nend`); return { s, r, m: () => readSculpt([...s.doc.nodes.values()].find((n) => n.name === "t")!.props)! }; };
const textOf = (m: ReturnType<ReturnType<typeof make>["m"]>, k: number) => m.parts.flatMap((p) => p.lines)[k].text;
const nums = (t: string, k = 0) => [...t.matchAll(/\(([^()]*)\)/g)][k][1].split(",").slice(1).map(Number);

test("a place on the skin is found by direction", () => {
  const { m, r } = make("joint r (0,24,0)\npart one\na ball (r,10)\nb ball (r@front,2)\nb ball (r@front+up30+lift2,2)\nb dot (r@left)"), M = m();
  const f = nums(textOf(M, 1)); assert.ok(Math.abs(f[0] - 10) < 0.2 && Math.abs(f[1]) < 0.1 && f[3] === 2, String(f));
  const u = nums(textOf(M, 2)), d = Math.hypot(u[0], u[1]); assert.ok(Math.abs(d - 12) < 0.25, String(u)); assert.ok(Math.abs((Math.atan2(u[1], u[0]) * 180) / Math.PI - 30) < 1);
  assert.ok(Math.abs(nums(textOf(M, 3))[2] - 10) < 0.2); assert.match(r.text, /placed r@front = \(r,/);
});
test("a place between joints, with and without an offset, and on mirrored joints", () => {
  const { m } = make("joint r (0,10,0)\njoint c (0,30,0) parent=r\njoint arm parent=c out=8 mirror\npart one\na limb (r,8) (c,8)\nb ball (r:c:0.25,3)\nb ball (r:c:0.5,1,2,3,2)\nb dot (r:c:0.5@front)\nb ball (arm@out,2) mirror"), M = m();
  assert.equal(textOf(M, 1), "b ball (r,0,5,0,3)"); assert.equal(textOf(M, 2), "b ball (r,1,12,3,2)"); assert.ok(Math.abs(nums(textOf(M, 3))[0] - 8) < 0.2);
  assert.equal(M.joints.find((j) => j.name === "arm_r")!.p[2], -8);
});
test("joints are said from their parent or between two", () => {
  const { m } = make("joint hip (0,20,0)\njoint knee parent=hip down=8 forward=2 out=3 mirror\njoint foot parent=knee down=8\njoint mid parent=hip between=hip,knee at=0.5\npart one\na ball (hip,6)"), J = (n: string) => m().joints.find((j) => j.name === n)!.p;
  assert.deepEqual(J("knee_l"), [2, 12, 3]); assert.deepEqual(J("knee_r"), [2, 12, -3]); assert.deepEqual(J("foot_r"), [2, 4, -3]); assert.deepEqual(J("mid"), [1, 16, 1.5]);
});
test("wrong places are refused with a reason", () => {
  const bad = (l: string, want: RegExp) => { const t = make(l).r.text; assert.match(t, /FAILED/); assert.match(t, want); };
  bad("joint r (0,24,0)\npart one\na ball (r,9)\nb ball (r@forwards,2)", /no direction/); bad("joint r (0,24,0)\npart one\nb ball (r@front,2)\na ball (r,9)", /no skin on the front side/);
  bad("joint r (0,24,0)\npart one\na ball (r,9)\nb ball (q@front,2)", /no joint "q"/); bad("joint r (0,24,0)\njoint k parent=r\npart one\na ball (r,9)", /a joint is/); bad("joint r (0,24,0)\njoint k (1,2,3) parent=r down=2\npart one\na ball (r,9)", /not both/);
  bad("joint r (0,24,0)\npart one\na ball (r,9)\na muscle (r@front)", /muscle needs at least 2/);
});
test("a muscle hugs a bent body and shows; it is settled once", () => {
  const { s, m } = make("joint h (0,40,0)\njoint k (9,24,0) parent=h\njoint f (0,8,0) parent=k\npart one\na limb (h,6) (k,5) (f,4)\na muscle (h@left) (f@left) r=3"), t = textOf(m(), 1), mid = nums(t, 1);
  assert.equal([...t.matchAll(/\(/g)].length, 3); assert.ok(mid[2] > 0.5, t); s.apply("sculpt t add=true\npart two\nb ball (k@front,2)\nend"); assert.equal(textOf(m(), 1), t);
});
test("a groove darkens and its far lip is lighter; a ridge the other way", () => {
  const tone = (extra: string) => { const { s } = make(`joint r (0,24,0)\npart one\na ball (r,16)${extra}`); return render(s.doc).canvas.data.slice(); }, plain = tone(""), g = tone("\na groove (r@left+front50) (r@left) (r@left+back50)"), k = tone("\na ridge (r@left+front50) (r@left) (r@left+back50)");
  const diff = (a: typeof plain) => { let up = 0, dn = 0; a.forEach((c, i) => { if (c > plain[i]) up++; else if (c < plain[i]) dn++; }); return [up, dn]; }; const [gu, gd] = diff(g), [ku] = diff(k); assert.ok(gu > 3 && gd > 10, `${gu} ${gd}`); assert.ok(ku > 8);
});
test("every surface has its own pattern, calm in deep shade", () => {
  const seen = new Set<string>(); for (const q of SURFACES) { if (q === "folds") continue; let t = "", marks = 0; for (let v = 0; v < 24; v++) for (let u = 0; u < 24; u++) { const e = texel(q, u + 0.5, v + 0.5, 3); if (e.m) marks++; t += e.m; } assert.ok(marks > 4 && marks < 400, `${q} ${marks}`); assert.ok(!seen.has(t), q); seen.add(t);
    for (let u = 0; u < 40; u++) assert.equal(textured(q, 0.1, 3, u, u * 0.7, 3, 1, 12).m, 0); }
});
test("light comes back at the far edge, and gathers there in glass", () => {
  const L = (mat: string) => { const s = new Session(); s.apply(`canvas 48x48\nsculpt t size=48x48 yaw=0 pitch=0 outline=none a=#7080a0${mat}\njoint r (0,24,0)\npart one\na ball (r,18)\nend`); const c = render(s.doc).canvas, l = s.doc.palette.lut(), row: number[] = []; let x = 24, y = 24; while (c.data[y * 48 + x]) { const q = c.data[y * 48 + x]; row.push(l[q * 4] + l[q * 4 + 1] + l[q * 4 + 2]); x++; y++; if (x > 47 || y > 47) break; } return row; };
  const solid = L(""), low = Math.min(...solid); assert.ok(solid[solid.length - 1] > low, String(solid)); const glass = L(":glass"); assert.ok(glass[glass.length - 1] > 2 * glass[4], String(glass));
});
test("view kind=form shows clay and names pipes and beads; the review passes it on", () => {
  const { s } = make("joint r (0,10,0)\npart one\na limb (r,5) (r,0,24,0,5)"), v = view(s.doc, { kind: "form" }); assert.match(v.note!, /in clay: \d+% light/); assert.match(v.note!, /equally thick/); assert.ok(review(s.doc).points.some((p) => /equally thick/.test(p.what)));
  const b = make("joint r (0,10,0)\npart one\n" + [0, 6, 12, 18, 24, 30].map((y) => `a ball (r,0,${y},0,5)`).join("\n")); assert.ok(clayOf(b.s.doc).advice.some((t) => /are balls/.test(t)));
});
