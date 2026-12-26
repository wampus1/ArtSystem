import test from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { render } from "../src/core/render.js";
import { view } from "../src/render/views.js";
import { clayOf } from "../src/perception/forms.js";
import { clumps, coverDabs, leafDabs, rag3 } from "../src/core/growth.js";

const make = (lines: string, more = "") => { const s = new Session(), r = s.apply(`canvas 64x64\nsculpt t size=64x64 yaw=0 pitch=0 outline=none a=#8a6a4a ${/\bb=/.test(more) ? "" : /^b /m.test(lines) ? "b=#5f8a3c" : ""} ${/^c |=c\b/m.test(lines) ? "c=#d8d0c0" : ""} ${more}\n${lines}\nend`); return { s, r, rows: () => [...s.doc.nodes.values()].find((n) => n.name === "t")!.props.rows.split("/") }; };
const count = (rows: string[], l: string) => rows.join("").split(l).length - 1;
/** Corners of the outline per pixel of it: smooth things have few. */
const rough = (rows: string[], l: string) => { let turn = 0, edge = 0; const on = (x: number, y: number) => rows[y]?.[x] === l; rows.forEach((r, y) => [...r].forEach((_, x) => { const n = [on(x, y), on(x + 1, y), on(x, y + 1), on(x + 1, y + 1)].filter(Boolean).length; if (n === 1 || n === 3) turn++; if (n && n < 4) edge++; })); return turn / edge; };

test("foliage is a mass of bundles, not an egg", () => {
  const egg = make("joint r (0,30,0)\npart one\nb ball (r,14)").rows(); for (const form of ["leaf", "needle", "drop"]) { const f = make(`joint r (0,30,0)\npart one\nb foliage (r,16) form=${form}`); assert.doesNotMatch(f.r.text, /FAILED/); assert.ok(rough(f.rows(), "b") > rough(egg, "b") * 1.1, `${form} ${rough(f.rows(), "b")} ${rough(egg, "b")}`); assert.ok(count(f.rows(), "b") > 250); }
  assert.ok(count(make("joint r (0,30,0)\npart one\nb foliage (r,16) tip=c").rows(), "c") > 6); assert.ok(clumps(12, 3, "leaf").length > 5);
});
test("a cover lies on the skin, follows its form and leaves the rest", () => {
  const n = (f: string, more = "") => make(`joint r (0,24,0)\npart one\na ball (r,18)\nb cover (r@up+left45,9) form=${f} ${more}`).rows(), moss = n("moss"), hang = n("hang"); assert.ok(count(moss, "b") > 80 && count(moss, "a") > 400, `${count(moss, "b")}`); assert.ok(count(hang, "b") > 15 && count(hang, "b") < count(moss, "b"));
  const g = make("joint r (0,24,0)\npart one\na ball (r,18)\nb cover (r@up,9) form=grass").rows(), top = (r: string[]) => r.findIndex((q) => /[ab]/.test(q)); assert.ok(top(g) < top(make("joint r (0,24,0)\npart one\na ball (r,18)").rows()), "blades leave the outline");
});
test("growth stays where it is when another joint moves", () => {
  const { s, rows } = make("joint r (0,24,0)\njoint k parent=r down=12 forward=20\npart one\na ball (r,12)\na limb (r,4) (k,3)\nb foliage (r,0,18,0,10)\nb cover (r@left+up30,5)"), was = rows().slice(0, 28).join(""); s.apply("pose t p k=(30,0,0)"); assert.equal(rows().slice(0, 28).join(""), was);
});
test("ragged breaks outline and border, and reports nothing straight", () => {
  const box = (q: string) => make(`joint r (0,24,0)\npart one\na box (r,18,14,12) round=1 ${q}`).rows(); assert.ok(rough(box("ragged=2"), "a") > rough(box(""), "a") * 2);
  const two = (q: string) => { const { s } = make(`joint r (0,24,0)\npart one\na box (r,24,12,8)\nb box (r,0,16,0,24,8,9) ${q}`, "b=#7d5f42:bark"); return clayOf(s.doc).advice.some((t) => /runs straight/.test(t)); }; assert.ok(two("")); assert.ok(!two("ragged=3"));
});
test("roots creep over what is under them; paws stand on the ground; ears have a hollow", () => {
  const r = make("joint r (0,14,0)\npart one\na ball (r,24,12,20)\nb roots (r@up+left20,4) n=6 len=14"); assert.doesNotMatch(r.r.text, /FAILED|NaN/); assert.ok(count(r.rows(), "b") > 60);
  for (const f of ["toes", "pad", "hoof"]) { const p = make(`joint k (0,30,0)\njoint r (0,8,0) parent=k\npart one\na limb (k,5) (r,5)\na paw (r,5) form=${f} claw=c`); assert.doesNotMatch(p.r.text, /FAILED/); const q = p.rows(), low = q.map((t, i) => (/[ac]/.test(t) ? i : -1)).filter((i) => i >= 0).pop()!; assert.ok(/[ac]{10,}/.test(q[low - 1]), f); assert.ok(count(q, "c") > 3, f); }
  const e = make("joint r (0,24,0)\npart one\na ball (r,12)\na ear (r@up+left30) len=14 w=4 cup=c").rows(); assert.ok(count(e, "c") > 4);
});
test("the form report names eggs of leaves and swallowed lines", () => {
  const a = make("joint r (0,24,0)\npart one\na limb (r,4) (r,0,14,0,3)\nb ball (r,0,24,0,9)", "b=#5f8a3c:leaves"); assert.match(view(a.s.doc, { kind: "form" }).note!, /smooth egg/);
  assert.match(clayOf(make("joint r (0,24,0)\npart one\na ball (r,16)\nc ball (r,5)").s.doc).text, /does not show|not show/);
});
test("bundles are small clusters, the same each time", () => {
  for (let k = 1; k < 60; k++) { const b = { x: 0, y: 0, dx: Math.sin(k), dy: Math.cos(k), z: 0, tone: 2, rim: k % 2 > 0, key: k, seed: 4 }; for (const l of [leafDabs(b, "leaf", 5), leafDabs(b, "needle", 5), leafDabs(b, "drop", 5), coverDabs(b, "moss", 4), coverDabs(b, "grass", 5), coverDabs(b, "hang", 6)]) { assert.ok(l.length > 1 && l.length < 30); } assert.deepEqual(leafDabs(b, "leaf", 5), leafDabs(b, "leaf", 5)); assert.ok(Math.abs(rag3(k, k / 3, 1, 4.6, 2)) <= 1.2); }
});
test("wrong growth is refused with the forms there are", () => { assert.match(make("joint r (0,24,0)\npart one\nb foliage (r,9) form=palm").r.text, /leaf, needle, drop/); assert.match(make("joint r (0,24,0)\npart one\na ball (r,9)\nb cover (r@up,4) form=snow").r.text, /moss, grass, hang/); });
