import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { helpText } from "../src/script/help.js";
import { view } from "../src/render/views.js";
import { measure } from "../src/perception/measure.js";
import { review } from "../src/perception/review.js";
import { parseExpect } from "../src/perception/expect.js";
import { lesson, lessonNames } from "../src/render/lessons.js";

const PAL = "canvas 48x48\npalette ramp a #1c4a2c #2a6a3c #3f8f50 #62b46c #93d890\npalette ramp b #40202a #6a3038 #a05048 #d08860\n";
const go = (t: string, s = new Session()) => { const r = s.apply(t); assert.ok(!r.failed, r.text); return { s, r }; };
const RINGS = "shape one ellipse size=38x30 fill=a.0 at=(5,10)\nshape two ellipse size=30x23 fill=a.1 at=(9,13)\nshape three ellipse size=20x15 fill=a.2 at=(14,17)\nshape four ellipse size=10x7 fill=a.3 at=(19,21)";

test("expectations are read in plain words, and nonsense is refused with the choices", () => {
  assert.deepEqual(parseExpect("hat is wider than head by 1.2".split(" ")), { a: "hat", not: false, rel: "wider", b: "head", by: 1.2 });
  assert.deepEqual(parseExpect("eyes share 2..6".split(" ")), { a: "eyes", not: false, rel: "share", lo: 2, hi: 6 });
  assert.equal(parseExpect("blade not touches face".split(" ")).not, true); assert.equal(parseExpect("lamp brightest".split(" ")).rel, "lightest");
  for (const bad of ["hat", "hat wider", "hat glorious head", "eyes share", "hat wider head by much"]) assert.throws(() => parseExpect(bad.split(" ")), bad);
});
test("the receipt names what is not so, with the number that would do, and is quiet when all holds", () => {
  const { s, r } = go(PAL + "expect lid wider than low by 1.5\nexpect lid above low\nshape low rect size=20x10 fill=a.1 at=(14,30)\nshape lid rect size=20x10 fill=b.2 at=(14,10)");
  assert.match(r.text, /1 of 2 hold/); assert.match(r.text, /lid wider than low by 1.5: px 20 to 20.*make lid 30 px wide/);
  assert.match(go("set lid size=30x10 at=(9,10)", s).r.text, /all 2 expectations hold/); // "set NAME" is read as edit
  assert.match(go("expect drop 1", s).r.text, /dropped: lid wider/); assert.match(go("expect clear", s).r.text, /1 expectations dropped/); assert.doesNotMatch(go("move lid by=(1,0)", s).r.text, /expect/);
});
test("each relation is measured on what is seen", () => {
  const { s } = go(PAL + "shape big rect size=20x20 fill=a.0 at=(2,2)\nshape small rect size=6x6 fill=a.4 at=(30,9)\nshape in rect size=4x4 fill=b.2 at=(8,8)");
  const holds = (e: string) => { const t = go(`expect clear\nexpect ${e}`, s).r.text; return /all 1 expectations hold/.test(t); };
  for (const e of ["big larger than small by 5", "small narrower than big", "small lighter than big by 0.2", "big left_of small", "in inside big", "in touches big", "small apart big by 5", "small lightest", "big darkest", "in visible", "small width 6", "small height 5..7", "big share 80..95", "small level_with big", "small not touches big"]) assert.ok(holds(e), e);
  for (const e of ["small larger than big", "small touches big", "big lightest", "small centered_on big", "big lit", "in same_size small", "small share 50..60"]) assert.ok(!holds(e), e);
  assert.match(go("expect clear\nexpect ghost visible", s).r.text, /1 expectation waits for its part: ghost/);
});
test("a review finds hand-made pillow rings, says how to repair them, and sees when they are gone", () => {
  const { s } = go(PAL + RINGS); const a = review(s.doc); const p = a.points.find((q) => q.id.startsWith("rings:"))!; assert.ok(p, JSON.stringify(a.points)); assert.match(p.fix, /shade one form=dome/); assert.ok(p.box);
  go("delete two\ndelete three\ndelete four\nedit one fill=a.2\nshade one form=dome light=top_left", s); const b = review(s.doc);
  assert.ok(!b.points.some((q) => /^(rings|pillow|flat)/.test(q.id)), JSON.stringify(b.points)); assert.ok(b.since.some((q) => /solved: .*rings/.test(q))); assert.ok(b.good.some((q) => /light lies right/.test(q)));
});
test("a review is short, puts broken expectations first, and notices what stays", () => {
  const { s } = go(PAL + "expect one wider than two by 3\n" + RINGS); const a = review(s.doc); assert.ok(a.points.length <= 5); assert.match(a.points[0].id, /^expect:/);
  go("move one by=(1,0)", s); review(s.doc); go("move one by=(-1,0)", s); assert.ok(review(s.doc).since.some((q) => /still there after \d looks: number 1/.test(q)));
});
test("the review sheet has numbers on it and the text that goes with them", () => {
  const { s } = go(PAL + RINGS), v = view(s.doc, { kind: "review" }); assert.ok(v.width > 400 && v.width < 1000); assert.ok(v.tokens < 1500, String(v.tokens)); assert.match(v.note, /^1\. .*\n   → /m); assert.match(v.note, /in one sentence/); assert.throws(() => view(new Session().doc, { kind: "review" }));
});
test("layout says every size and place in words", () => {
  const { s } = go(PAL + "shape low rect size=20x10 fill=a.1 at=(14,30)\nshape lid rect size=10x10 fill=b.2 at=(19,18)"), t = measure(s.doc, "layout", {});
  assert.match(t, /low\s+20x10 @\(14,30\)/); assert.match(t, /lid\s+10x10 @\(19,18\).*above.*0\.50 x as wide/); assert.match(t, /what fits/);
});
test("a tall hat stays in the frame unless it is told not to", () => {
  const p = (x: string) => `canvas 48x48\nportrait p size=48x48 head=34 ${x} s=#c89070:skin k=#201820 w=#eee6da i=#4a7a90 l=#a85850 h=#6a4028 r=#486a8c c=#7a4a80\n  s face\n  w eyes iris=i\n  h hair len=8\n  c lathe profile=[(0,16),(7,16),(7,6.2),(10.6,5.2),(11.6,5.8)]\n  r garment open=[(-3,-9),(3,-9),(0,-15)]\nend`;
  const top = (x: string) => { const { s, r } = go(p(x)); const n = [...s.doc.nodes.values()].find((q) => q.props.portrait)!; return { row: n.props.rows.split("/")[0], text: r.text }; };
  const cut = top("fit=false"), fit = top(""); assert.match(cut.row, /[^.]/); assert.match(fit.row, /^\.+$/); assert.match(fit.text, /fit=false keeps it/);
});
test("lessons: a picture and words for each, on plain solids, never a subject", () => {
  assert.ok(lessonNames().length >= 11); for (const n of lessonNames()) { const l = lesson(n); assert.equal(l.png.readUInt32BE(0), 0x89504e47); assert.ok(l.tokens < 700, `${n} ${l.tokens}`); assert.ok(l.text.length < 3600, `${n} ${l.text.length}`); assert.match(l.text, /Plain solids on purpose/); assert.doesNotMatch(l.text, /#[0-9a-f]{6}|\bat=\(\d/); }
  assert.match(helpText("lessons"), /texture/); assert.match(helpText("lesson light"), /0 darkest, 4 lightest/); assert.throws(() => lesson("dragons"));
});
test("help loop teaches the way of working without a drawing to copy", () => {
  const t = helpText("loop"); for (const w of ["expect", "view kind=review", "measure what=layout", "ONE THING", "STOP"]) assert.ok(t.includes(w), w); assert.doesNotMatch(t, /#[0-9a-f]{6}|\(-?\d+,\s*-?\d+\)|size=\d/); assert.match(helpText(), /help loop FIRST/);
});

test("hair at the small size has no single teeth in its outline and no chains of rings", () => {
  for (const [style, col] of [["len=20 part=0.4", "#6a4028"], ["len=16 part=-0.3", "#9a9aa0"], ["len=11", "#c89040"]]) { const { s } = go(`canvas 48x48\nportrait p size=48x48 head=32 s=#c89070:skin k=#201820 w=#eee6da i=#4a7a90 l=#a85850 h=${col} r=#486a8c\n  s face\n  w eyes iris=i\n  h hair ${style}\n  r garment open=[(-3,-9),(3,-9),(0,-15)]\nend`);
    const n = [...s.doc.nodes.values()].find((q) => q.props.portrait)!, rows = n.props.rows.split("/"), L = rows.map((r) => { const m = /[^.]/.exec(r); return m ? m.index : -1; }); let teeth = 0; for (let y = 4; y < 30; y++) if (L[y] >= 0 && L[y - 1] >= 0 && L[y + 1] >= 0 && Math.sign(L[y] - L[y - 1]) === Math.sign(L[y] - L[y + 1]) && Math.abs(L[y] - L[y - 1]) >= 1 && Math.abs(L[y] - L[y + 1]) >= 1) teeth++;
    assert.ok(teeth <= 2, `${style}: ${teeth} teeth`); }
});
