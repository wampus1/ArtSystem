// Small art (v0.8): sprite maps, forgiving input, copies, tiles, the small critique, sheets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Session } from "../src/session.js";
import { render } from "../src/core/render.js";
import { critique } from "../src/perception/critique.js";
import { describe } from "../src/perception/describe.js";
import { lint } from "../src/perception/lint.js";
import { helpText } from "../src/script/help.js";
import { decodePNG } from "../src/render/png.js";

const go = (src: string) => { const s = new Session(); const r = s.apply(src); assert.ok(r.ok, r.text); return s; };
const px = (s: Session, x: number, y: number) => s.doc.palette.entry(render(s.doc).canvas.data[y * s.doc.canvas.w + x])?.name ?? "none";
const BLOCK = "sprite thing a=#b06040 e=#101018!\n  aaaaaaaa\n  aaaaaaaa\n  aaeaaeaa\n  aaaaaaaa\n  aaaaaaaa\n  aaaaaaaa\n  aaaaaaaa\n  aaaaaaaa\nend";

test("sprite: centered, outlined, lit from the light side, fixed cells exact", () => {
  const s = go(`canvas 16\nspec light=top_left\n${BLOCK}`);
  assert.equal(px(s, 3, 6), "outline");
  assert.equal(px(s, 4, 3), "outline");
  const L = s.doc.palette.lightnessTable(), d = render(s.doc).canvas.data;
  assert.ok(L[d[4 * 16 + 4]] > L[d[11 * 16 + 11]], "top left is lighter than bottom right");
  assert.equal(d[6 * 16 + 6], d[6 * 16 + 9], "both eyes have the one exact color");
  assert.ok(d[6 * 16 + 6] !== d[5 * 16 + 6]);
});

test("sprite: sending it again replaces it and keeps materials that are not mentioned", () => {
  const s = go(`canvas 16\n${BLOCK}`);
  const n = s.doc.nodes.size, r = s.apply("sprite thing\n  aaaa\n  aeea\n  aaaa\nend");
  assert.ok(r.ok, r.text);
  assert.equal(s.doc.nodes.size, n);
  assert.match(describe(s.doc, { node: "thing" }), /aeea/);
});

test("sprite: mirror=odd shares the middle column, mirror=even doubles it", () => {
  const w = (m: string) => { const s = go(`canvas 16\nsprite t a=#b06040 outline=none mirror=${m}\n  aaa\n  aaa\nend`); return render(s.doc).canvas.data.filter((v) => v).length / 2; };
  assert.equal(w("odd"), 5);
  assert.equal(w("even"), 6);
});

test("near misses with one meaning run and are reported; a failed line leaves nothing behind", () => {
  const s = new Session();
  const r = s.apply("canvas 16x16\npalette colour red #c03030\nrectangle r size=4 at=2,2 color=red");
  assert.ok(r.ok, r.text);
  assert.match(r.text, /read as/);
  const before = s.doc.palette.describe();
  assert.ok(!s.apply("rect q size=4 at=(0,0) fill=steel nonsense=1").ok);
  assert.equal(s.doc.palette.describe(), before, "no half-added preset ramp");
});

test("copy with recolor gives a variant; the original is untouched", () => {
  const s = go(`canvas 32x16\npalette ramp a1 #301010 #803030 #c06050 #f0b090\npalette ramp b1 #101030 #303080 #5060c0 #90b0f0\nsprite one cell=(0,0) k=a1\n  kkkkkk\n  kkkkkk\n  kkkkkk\n  kkkkkk\nend\ncopy two one cell=(1,0) recolor=[a1=b1]`);
  const d = render(s.doc).canvas.data;
  let same = 0;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const a = s.doc.palette.entry(d[y * 32 + x])?.name, b = s.doc.palette.entry(d[y * 32 + x + 16])?.name;
    assert.equal(b, a?.replace("a1", "b1")); if (a) same++;
  }
  assert.ok(same > 24);
});

test("tile textures: every kind wraps without a seam, in a small canvas and in a sheet cell", () => {
  for (const kind of ["bricks", "planks", "shingles", "cobble", "rock", "grass", "grain", "foliage", "waves", "craters", "stars"]) {
    const s = go(`canvas 16\nspec subject=t tileable=true\npalette ramp m #302838 #605068 #9088a0 #d0c8d8\nrect t size=16 at=(0,0) fill=m\ntexture t kind=${kind}`);
    const c = critique(s.doc);
    assert.doesNotMatch(c, /seam:|transparent pixels/, `${kind}: ${c}`);
    assert.ok(new Set(render(s.doc).canvas.data).size > 1, `${kind} draws something`);
    const sheet = go(`canvas 32x16\nspec subject=t cell=16x16\npalette ramp m #302838 #605068 #9088a0 #d0c8d8\nrect t size=16 at=(16,0) fill=m\ntexture t kind=${kind}`);
    const a = render(s.doc).canvas.data, b = render(sheet.doc).canvas.data;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) assert.equal(b[y * 32 + 16 + x], a[y * 16 + x], `${kind} (${x},${y})`);
  }
});

test("lint leaves the single pixels of a sprite map alone", () => {
  const s = go(`canvas 16\n${BLOCK}`);
  assert.deepEqual(lint(s.doc).filter((f) => (f.rule === "orphan_pixel" || f.rule === "doubles") && f.severity === "warn"), []);
  const d = render(s.doc).canvas.data.slice();
  s.applyFixes("all");
  assert.deepEqual(render(s.doc).canvas.data, d);
});

test("small critique: materials that merge, holes in tiles, sheets judged per cell", () => {
  const m = go("canvas 16\nspec subject=t\npalette color a #806050\npalette color b #8a6856\nrect p size=10x5 at=(3,3) fill=a\nrect q size=10x5 at=(3,8) fill=b");
  assert.match(critique(m.doc), /merge where they touch/);
  const t = go("canvas 16\nspec subject=t tileable=true\npalette color c #608040\nrect a size=15x16 at=(0,0) fill=c");
  assert.match(critique(t.doc), /16 transparent pixels/);
  const g = go("canvas 16\nspec subject=t tileable=true\npalette ramp m #302838 #605068 #9088a0 #d0c8d8\nrect a size=16 at=(0,0) fill=m\ngradient a from=top");
  assert.match(critique(g.doc), /top\/bottom seam/);
  const sh = go(`canvas 32x16\nspec subject=t\n${BLOCK.replace("thing", "thing cell=(0,0)")}\ncopy other thing cell=(1,0)`);
  assert.equal(sh.doc.spec.cell, "16x16");
  assert.doesNotMatch(critique(sh.doc), /islands|tangent/);
});

test("undo really restores hand-painted pixels", () => {
  const s = go("canvas 8x8\npalette color a #ff0000\npalette color b #00ff00\nshape r rect size=8x8 at=(0,0) fill=a");
  s.apply("set (1,1)=b"); s.apply("set (2,2)=b"); s.undo();
  assert.equal(px(s, 1, 1), "b");
  assert.equal(px(s, 2, 2), "a");
});

test("an effect that changes nothing says so", () => {
  const s = go("canvas 16\npalette color c #608040\nrect a size=8 at=(4,4) fill=c");
  assert.match(s.apply("aa a").text, /aa on a changes no pixel/);
});

test("export: one node alone, and a sheet cut into cells", () => {
  const dir = mkdtempSync(join(tmpdir(), "art-"));
  try {
    const s = go(`canvas 48x16\n${BLOCK.replace("thing", "thing cell=(0,0)")}\ncopy other thing cell=(2,0)`);
    s.exportFiles(join(dir, "n.png"), { node: "other" });
    const n = decodePNG(readFileSync(join(dir, "n.png")));
    assert.deepEqual([n.w, n.h], [10, 10]);
    s.exportFiles(join(dir, "c.png"), { cells: "16x16", scale: 2 });
    assert.deepEqual(readdirSync(dir).sort(), ["c-0.png", "c-2.png", "n.png"]);
    assert.equal(decodePNG(readFileSync(join(dir, "c-2.png"))).w, 32);
    assert.throws(() => s.exportFiles(join(dir, "x.png"), { cells: "10x10" }), /can't be cut/);
  } finally { rmSync(dir, { recursive: true }); }
});

test("help teaches small art without any ready-made picture", () => {
  const t = helpText("small") + helpText("materials") + helpText("sprite");
  assert.match(t, /Nothing here is a house style/);
  assert.doesNotMatch(t, /starter|template sprite/i);
});
