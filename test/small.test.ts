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

const disc = (n: number, c = "a") => Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => (Math.hypot(x - (n - 1) / 2, y - (n - 1) / 2) < n / 2 ? c : ".")).join(""));

test("32x32: a ball is lit as a sphere: ordered tones, highlight toward the light, symmetric about it", () => {
  const s = go(`canvas 32\nsprite b a=#a06050 outline=none light=top_left\n${disc(26).join("\n")}\nend`);
  const d = render(s.doc).canvas.data, st = (x: number, y: number) => s.doc.palette.entry(d[y * 32 + x])!.step;
  const line = [7, 9, 12, 16, 19, 21, 23].map((k) => st(k, k));
  assert.ok(new Set(d).size - 1 >= 5, "five or more tones");
  const top = line.indexOf(Math.max(...line));
  assert.ok(top <= 2, `highlight sits toward the light: ${line}`);
  for (let k = top + 1; k < line.length; k++) assert.ok(line[k] <= line[k - 1], `darker away from the light: ${line}`);
  let off = 0;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (d[y * 32 + x] !== d[x * 32 + y]) off++;
  assert.ok(off <= 12, `mirror-symmetric about the light axis (${off} px differ)`);
});

test("32x32: depth decides who casts the shadow; surfaces draw only inside the form", () => {
  const rows = Array.from({ length: 26 }, (_, y) => ".".repeat(2) + (y >= 6 && y < 14 ? "a".repeat(4) + "b".repeat(8) + "a".repeat(12) : "a".repeat(24)));
  const mk = (b: string) => go(`canvas 32\nsprite s a=#6070a0 b=#c09050${b} outline=none light=top_left\n${rows.join("\n")}\nend`);
  const under = (s: Session) => { const d = render(s.doc).canvas.data; let t = 0; for (let x = 9; x < 15; x++) t += s.doc.palette.entry(d[17 * 32 + x])!.step; return t; };
  assert.ok(under(mk("+1")) < under(mk("-1")), "darker under a nearer form");
  const plain = go(`canvas 32\nsprite s a=#a06050 outline=none\n${disc(26).join("\n")}\nend`), p = render(plain.doc).canvas.data;
  for (const k of ["folds", "fur", "feathers", "scales", "stone", "cracks", "bricks", "wood", "leaves", "rough"]) {
    const s = go(`canvas 32\nsprite s a=#a06050:${k} outline=none\n${disc(26).join("\n")}\nend`), d = render(s.doc).canvas.data;
    let diff = 0; for (let i = 0; i < d.length; i++) { assert.equal(!d[i], !p[i]); if (d[i] !== p[i]) diff++; }
    assert.ok(diff > 15 && diff < 330, `${k}: visible but not noise (${diff} px)`);
  }
});

test("sprite refinement in place: edit one letter, replace some rows", () => {
  const s = go(`canvas 32\nsprite b a=#a06050 outline=none\n${disc(26).join("\n")}\nend`);
  assert.ok(s.apply("edit b a=#4060a0:wet:scales+1").ok);
  assert.match(describe(s.doc), /wet:scales\+1/);
  assert.ok(s.apply(`sprite b row=12\n${"a".repeat(26)}\nend`).ok);
  const m = describe(s.doc, { node: "b" }).split("\n").filter((l) => /^  [a.]{26}$/.test(l));
  assert.equal(m.length, 26); assert.equal(m[12].trim(), "a".repeat(26)); assert.match(m[0], /^  \.\./);
  assert.match(s.apply("sprite b row=25\naaaaaaaaaaaaaaaaaaaaaaaaaa\naaaaaaaaaaaaaaaaaaaaaaaaaa\nend").text, /past the last row/);
});

test("critique recognizes 16x16 art enlarged to 32x32", () => {
  const small = ["..aaaaaaaa..", ".aaaaaaaaaa.", "aaaaaaaaaaaa", "aabbaaaabbaa", "aabbaaaabbaa", "aaaaaaaaaaaa", "aaaaaaaaaaaa", ".aaaaaaaaaa.", "..aa....aa.."];
  const big = small.flatMap((r) => { const q = [...r].map((c) => c + c).join(""); return [q, q]; });
  const s = go(`canvas 32\nspec subject=t\npalette color b #101020\npalette color a #c08060\nsprite big a=a! b=b! outline=none\n${big.join("\n")}\nend`);
  assert.match(critique(s.doc), /16x16 art enlarged/);
});

const mapOf = (s: Session, n: string) => s.doc.nodes.get(s.doc.find(n)!)!.props.rows.split("/");

test("drawn sprites: contours, limbs, mirror, on=, under, stamp and cutting", () => {
  const s = go(`canvas 64
sprite q outline=none
  a=#a06050 b=#4060a0+1
  c=#202020!
  a oval (32,32,10,14)
  b limb (10,10,3) (10,30,1) mirror
  c line (0,32) (63,32) on=a
  b oval (32,32,20,3) under
  . poly (30,40) (33,40) (33,43) (30,43)
  stamp (1,1)
  c_c
  _c_
end`);
  const m = mapOf(s, "q");
  assert.equal(m.length, 64); assert.equal(m[0].length, 64);
  assert.equal(m[18].match(/a+/)![0].length % 2, 1, "an oval on a pixel center is symmetric");
  for (const r of m.slice(5, 34)) assert.equal(r[10] === "b", r[53] === "b", "mirrored");
  assert.equal(m[32][32], "c"); assert.equal(m[32][15], "b"); // the line stays on a; the far oval fills only what is empty
  assert.equal(m[41][31], "."); assert.equal(m[1].slice(1, 4), "c.c"); assert.equal(m[2][2], "c");
  assert.ok(m[10].slice(0, 20).match(/b+/)![0].length > m[29].slice(0, 20).match(/b+/)![0].length, "the limb tapers");
});

test("drawn sprites: add=true keeps the drawing, warns about a letter in use, errors name the line", () => {
  const s = go("canvas 48\nsprite q a=#a06050 outline=none\na path (10,10) (30,8) (38,30) (20,40)\nend");
  const n = mapOf(s, "q").join("").replace(/\./g, "").length;
  assert.ok(s.apply("sprite q add=true\nb=#ffffff!\nb dot (20,20)\nend").ok);
  assert.equal(mapOf(s, "q").join("").replace(/\./g, "").length, n);
  assert.match(s.apply("sprite q add=true a=#00ff00\nb line (18,20) (22,20)\na dot (21,21)\nb dot (22,22)\nend").text, /recolors every "a"/);
  assert.match(s.apply("sprite q add=true\nb limb (18,20) (22,20)\nend").text, /line 2: limb points are \(x,y,half_width\)/);
  assert.match(s.apply("sprite nope add=true\nb dot (1,1)\nend").text, /no "nope"/);
});

test("scale=2 smooths contours and keeps fixed letters as blocks; soft forms join without a line", () => {
  const s = go(`canvas 64\nsprite q scale=2 a=#a06050 e=#101010! outline=none\n${disc(26).map((r, y) => (y === 12 ? r.slice(0, 8) + "e" + r.slice(9) : r)).join("\n")}\nend`), m = mapOf(s, "q");
  assert.equal(m.length, 52); assert.equal(m.join("").match(/e/g)!.length, 4);
  assert.ok(m.some((r: string, y: number) => y % 2 === 0 && r !== m[y + 1]), "not just doubled");
  const soft = (rel: string) => { const q = go(`canvas 64\nsprite q outline=none a=#a06050 b=#a06050${rel}\na oval (32,32,24,24)\nb oval (32,32,8,8)\nend`); const d = render(q.doc).canvas.data; let lo = 9; for (let y = 22; y < 43; y++) for (let x = 22; x < 43; x++) lo = Math.min(lo, q.doc.palette.entry(d[y * 64 + x])!.step); return lo; };
  assert.ok(soft(":soft") > soft("+2"), "no contact line around a muscle");
});

const steps = (s: Session, W: number) => { const d = render(s.doc).canvas.data; return (x: number, y: number) => { const v = d[y * W + x]; return v ? s.doc.palette.entry(v)!.step : -1; }; };

test("tones placed by hand: relative, exact, clipped, and replaced by later paint", () => {
  const base = "canvas 48\npalette ramp q #101020 #303050 #505080 #7070b0 #9090d0 #c0c0f0\nsprite s outline=none\na=q.3:flat b=q.2:flat\na poly (4,4)! (40,4)! (40,40)! (4,40)!\n";
  const s = go(`${base}-2 poly (6,6) (12,6) (12,12) (6,12)\n=5 dot (20,20) (46,46)\n+1 line (4,30) (40,30) on=b\n-1 dot (30,30)\nb dot (30,30)\nend`), at = steps(s, 48);
  assert.equal(at(15, 9), 3); assert.equal(at(9, 9), 1); assert.equal(at(20, 20), 5);
  assert.equal(at(46, 46), -1, "tones never paint outside the drawing");
  assert.equal(at(10, 30), 3); assert.equal(at(30, 30), 2, "paint on top drops the tone under it");
  assert.ok(s.apply("sprite s add=true\n+1 dot (20,24)\nend").ok);
  const now = steps(s, 48); assert.equal(now(9, 9), 1); assert.equal(now(20, 24), 4);
});

test("limbs flow out of the body unless loose; planes make flat facets", () => {
  const seam = (flag: string) => { const s = go(`canvas 64\nsprite s outline=none\na=#708050 b=#708050+2\na poly (6,8) (56,8) (56,34) (6,34)\nb limb (30,24,5) (30,58,4) ${flag}\nend`), at = steps(s, 64); let lo = 9; for (let x = 22; x < 40; x++) lo = Math.min(lo, at(x, 23)); return lo; };
  assert.ok(seam("") > seam("loose"), "no dark line around the joint");
  const cnt = (rel: string) => { const s = go(`canvas 64\nsprite s outline=none a=#807060${rel}\na poly (6,6) (56,6) (56,56) (6,56)\nend`), at = steps(s, 64); let same = 0; for (let y = 12; y < 50; y++) for (let x = 12; x < 50; x++) if (at(x, y) !== at(x + 1, y)) same++; return same; };
  assert.ok(cnt(":planes") > cnt(""), "more edges than a smooth cushion");
});

test("spikes stand on the left-hand side; flip turns them", () => {
  const top = (f: string) => { const m = mapOf(go(`canvas 48\nsprite s outline=none a=#707070\na spikes (6,24,6) (40,24,6) ${f}\nend`), "s"); return m.findIndex((r) => r.includes("a")); };
  assert.ok(top("") <= 19); assert.ok(top("flip") >= 22);
});

test("critique names plain ovals and closed figures", () => {
  const s = go(`canvas 64\nspec subject=t\nsprite s\na=#806040 b=#806040+1 c=#806040+2 d=#806040+1 e=#806040+2 f=#806040+3\na oval (32,34,18,18)\nb oval (14,14,9,9)\nc oval (50,14,9,9)\nd oval (12,52,9,9)\ne oval (52,52,9,9)\nf oval (32,12,9,9)\nend`);
  assert.match(critique(s.doc), /plain ovals/);
});
