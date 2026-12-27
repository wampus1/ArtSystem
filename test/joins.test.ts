import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { looseIn, solidForms } from "../src/core/joins.js";
import { readSculpt } from "../src/core/sculpt.js";
import { measure } from "../src/perception/measure.js";

const make = (lines: string, head = "place=true", more = "") => { const s = new Session(), r = s.apply(`canvas 128x128\nsculpt it size=128x128 yaw=40 pitch=20 outline=none shadow=none ${head} a=#8a6248 b=#7080a0 c=#a04030\n${lines}\nend\n${more}`); return { s, text: r.text, m: () => readSculpt(s.doc.get(s.doc.find("it")).props)! }; };
const left = (q: ReturnType<typeof make>) => looseIn(q.m()).length;
const BODY = "  joint hip (0,40,0)\n  joint chest (0,62,0) parent=hip\n  joint head (0,78,0) parent=chest\n  joint arm (0,66,12) parent=chest\n  joint hand (0,42,20) parent=arm\n  joint knee (0,20,6) parent=hip\n  joint foot (0,3,6) parent=knee\n  part body\n    a flesh (hip,8) (chest,10) (head,6)\n    a flesh (chest,8) (arm,4) (hand,3)\n    a flesh (hip,7) (knee,5) (foot,4)\n";

test("a post that ends below its roof goes on until it carries it, and not through it", () => {
  const q = make("  part p\n    a limb (0,0,0,2) (0,30,0,2)\n    b box (0,40,0,14,1.5,14)"); assert.match(q.text, /it, joined: .*goes on by/); assert.equal(left(q), 0); const post = solidForms(q.m()).find((f) => f.kind === "limb")!; assert.ok(post.hi[1] > 38 && post.hi[1] < 41.4, `${post.hi[1]}`);
  assert.doesNotMatch(make("  part p\n    a limb (0,0,0,2) (0,30,0,2)\n    b box (0,40,0,14,1.5,14)", "place=true join=false").text, /joined:/);
});
test("join=NAME and reach go as far as it takes; join=true takes everything", () => {
  const far = "  part t\n    a box (0,10,0,10,10,10)\n  part k\n    b box (40,40,0,3,3,3)"; assert.match(make(far).text, /NOT JOINED/); assert.equal(left(make(far, "place=true join=true")), 0); const q = make(far.replace("part k", "part k join=t")); assert.equal(left(q), 0, q.text);
  const r = make("  part t\n    a box (0,10,0,10,10,10)\n    b limb (40,10,0,2) (36,10,0,2) reach=t"); assert.equal(left(r), 0, r.text); assert.match(make("  part t\n    a box (0,10,0,10,10,10)\n    b limb (40,10,0,2) (44,10,0,2) reach=t").text, /neither end|goes on/); assert.match(make(far.replace("part k", "part k join=nobody")).text, /nobody/);
});
test("an arm that hangs past a thing does not carry it", () => { const q = make(BODY + "  part tool\n    c box (0,44,25,1,8,1)", "join=false"); assert.ok(looseIn(q.m()).some((l) => /tool/.test(l.text) || l.part !== undefined), measure(q.s.doc, "contacts", { a: "it" })); });
test("what is meant to hang free stays where it is", () => { const q = make("  part t\n    a box (0,10,0,10,10,10)\n  part k float\n    b box (40,40,0,3,3,3)"); assert.doesNotMatch(q.text, /NOT JOINED|joined:/); });
test("a cape is drawn up at its shoulders, and its hem hangs as it was made", () => {
  const cape = "  joint c1 (-16,68,0) parent=chest\n  joint c2 (-20,50,0) parent=c1\n  joint c3 (-24,30,0) parent=c2\n  part cape\n    c cloth (c1,8) (c2,9) (c3,10)", back = (j: string) => { const q = make(BODY + cape, `join=${j}`), F = solidForms(q.m()).find((f) => f.kind === "cloth")!; return { q, F }; };
  // since v0.55 the seam is laid on the body while the sculpt is built, whatever join= says: nothing is left for the joiner to move
  for (const j of ["false", "true"]) { const { q, F } = back(j); assert.equal(left(q), 0); assert.ok(F.hi[0] > -12, `the top came forward: ${F.hi[0]}`); assert.ok(F.lo[0] < -23, `the hem stayed: ${F.lo[0]}`); }
});
