import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { render } from "../src/core/render.js";
import { lint } from "../src/perception/lint.js";
import { critique } from "../src/perception/critique.js";
import { TEXTURE_KINDS } from "../src/core/texture.js";

const pal = "palette ramp a base=#7a7484 steps=5 dl=0.09\npalette ramp g base=#3e7a45 steps=5 dl=0.09\npalette ramp w base=#2f6a8a steps=6 dl=0.06\npalette ramp m base=#e8d9a8 steps=4\npalette color o #141026\n";

function pixels(s: Session) { return render(s.doc).canvas.data.slice(); }

test("every texture kind renders deterministically and only uses the node's ramp tones", () => {
  for (const kind of TEXTURE_KINDS) {
    const src = `canvas pixel 64x48\n${pal}shape t blob size=50x36 at=(6,8) fill=${kind === "foliage" ? "g" : "a"}\ntexture t kind=${kind}${kind === "stars" ? " color=m.3" : ""}`;
    const s1 = new Session(), s2 = new Session();
    const r1 = s1.apply(src), r2 = s2.apply(src);
    assert.ok(r1.ok && r2.ok, `${kind}: ${r1.text}`);
    const a = pixels(s1), b = pixels(s2);
    assert.deepEqual(a, b, `${kind} is deterministic`);
    const allowed = new Set<number>([0]);
    for (const r of ["a", "g", "m"]) for (const i of s1.doc.palette.toJSON().ramps.find((x) => x.name === r)!.colors.keys()) allowed.add(s1.doc.palette.resolve(`${r}.${i}`));
    for (const c of a) assert.ok(allowed.has(c), `${kind}: unexpected color ${c}`);
    const plain = new Session();
    plain.apply(src.split("\ntexture")[0]);
    const p = pixels(plain);
    let diff = 0;
    for (let i = 0; i < p.length; i++) if (p[i] !== a[i]) diff++;
    assert.ok(diff > (kind === "stars" ? 0 : 10), `${kind} changes the surface (${diff} px)`);
  }
});

test("textures never modify hand-edited pixels", () => {
  const s = new Session();
  s.apply(`canvas pixel 48x40\n${pal}shape r rect size=40x30 at=(4,4) fill=a\nset (10,10)=o (20,15)=a.4 (30,20)=o`);
  for (const kind of ["rock", "bricks", "planks", "shingles", "grain", "craters", "waves"]) {
    s.apply(`texture r kind=${kind}`);
    const d = render(s.doc).canvas.data;
    assert.equal(d[10 * 48 + 10], s.doc.palette.resolve("o"), kind);
    assert.equal(d[15 * 48 + 20], s.doc.palette.resolve("a.4"), kind);
    s.apply(`texture r off`);
  }
});

test("foliage rebuilds the canopy from lit clumps: several tones, light side brighter, no orphan warnings", () => {
  const s = new Session();
  s.apply(`canvas pixel 64x56\nspec light=top_right\n${pal}shape tree blob size=44x40 at=(10,8) fill=g\ntexture tree kind=foliage scale=5`);
  const r = render(s.doc), d = r.canvas.data, W = 64;
  const L = s.doc.palette.lightnessTable();
  const tones = new Set<number>();
  let left = 0, nl = 0, right = 0, nr = 0;
  for (let y = 0; y < 56; y++) for (let x = 0; x < W; x++) {
    const c = d[y * W + x];
    if (!c) continue;
    tones.add(c);
    if (x < 26) { left += L[c]; nl++; } else if (x > 38) { right += L[c]; nr++; }
  }
  assert.ok(tones.size >= 4, `clumps use ${tones.size} tones`);
  assert.ok(right / nr > left / nl, "the side facing the light is brighter");
  assert.equal(lint(s.doc).filter((f) => f.rule === "orphan_pixel" && f.severity === "warn").length, 0);
});

test("cylinder shading: bands run along the axis (every row has the same tone sequence)", () => {
  const s = new Session();
  s.apply(`canvas pixel 32x40\n${pal}shape col rect size=14x30 at=(9,5) fill=a\nshade col form=cylinder light=top_right`);
  const d = render(s.doc).canvas.data;
  const row = (y: number) => Array.from(d.subarray(y * 32 + 9, y * 32 + 23));
  for (let y = 6; y < 34; y++) assert.deepEqual(row(y), row(5));
  const L = s.doc.palette.lightnessTable();
  const r = row(5);
  assert.ok(L[r[r.length - 3]] > L[r[2]], "lit side (right) is lighter than the shadow side");
  assert.ok(new Set(r).size >= 3);
});

test("shade form=flat opts a part out of its group's dome shading", () => {
  const s = new Session();
  s.apply(`canvas pixel 48x32\n${pal}group g\n  shape a1 rect size=16x16 at=(2,2) fill=a\n  shape a2 rect size=16x16 at=(24,2) fill=a\nend\nshade g light=top_left\nshade g.a2 form=flat`);
  const d = render(s.doc).canvas.data;
  const second = new Set<number>();
  for (let y = 2; y < 18; y++) for (let x = 24; x < 40; x++) second.add(d[y * 48 + x]);
  assert.deepEqual([...second], [s.doc.palette.resolve("a")]);
  const first = new Set<number>();
  for (let y = 2; y < 18; y++) for (let x = 2; x < 18; x++) first.add(d[y * 48 + x]);
  assert.ok(first.size > 1);
});

test("reflect: follows its source live, stays inside the water, column style sits under the source", () => {
  const s = new Session();
  s.apply(`canvas pixel 64x64\n${pal}shape sea rect size=64x32 at=(0,32) fill=w\nshape boat rect size=10x8 at=(10,22) fill=a.4\nreflect sea source=boat mix=0.4 gaps=0`);
  let d = render(s.doc).canvas.data;
  const wcol = new Set(s.doc.palette.toJSON().ramps.find((r) => r.name === "w")!.colors.map((_, i) => s.doc.palette.resolve(`w.${i}`)));
  const hasRefl = (x0: number, x1: number) => { for (let y = 32; y < 40; y++) for (let x = x0; x < x1; x++) if (!wcol.has(d[y * 64 + x])) return true; return false; };
  assert.ok(hasRefl(8, 22), "reflection under the boat");
  for (let y = 0; y < 22; y++) for (let x = 0; x < 64; x++) assert.equal(d[y * 64 + x], 0, "nothing above the boat");
  s.apply("move boat by=(30,0)");
  d = render(s.doc).canvas.data;
  assert.ok(hasRefl(38, 52), "reflection moved with the boat");
  assert.ok(!hasRefl(0, 20), "old reflection gone (cache invalidated)");
  const c = new Session();
  c.apply(`canvas pixel 64x64\n${pal}shape sea rect size=64x40 at=(0,24) fill=w\nshape moon ellipse size=12x12 at=(40,2) fill=m.3\nreflect sea source=moon style=column gaps=0 wobble=0`);
  const e = render(c.doc).canvas.data;
  let inside = 0, outside = 0;
  for (let y = 30; y < 64; y++) for (let x = 0; x < 64; x++) if (!wcol.has(e[y * 64 + x])) { if (x >= 36 && x < 56) inside++; else outside++; }
  assert.ok(inside > 20 && outside === 0, `column under the moon (${inside} in, ${outside} out)`);
});

test("glow: radial brightens around the source and fades out; area mode follows a hidden shape", () => {
  const s = new Session();
  s.apply(`canvas pixel 80x40\n${pal}shape sky rect size=80x40 at=(0,0) fill=w.1\nshape lamp rect size=4x4 at=(10,18) fill=m.3\nglow sky source=lamp radius=14 strength=2`);
  const d = render(s.doc).canvas.data, L = s.doc.palette.lightnessTable();
  assert.ok(L[d[20 * 80 + 16]] > L[d[20 * 80 + 40]], "near the lamp is lighter than far away");
  assert.equal(d[20 * 80 + 60], s.doc.palette.resolve("w.1"));
  s.apply("shape beam polygon points=[(40,10),(79,0),(79,20)] fill=m.0\nhide beam\nglow sky source=beam mode=area strength=1");
  const e = render(s.doc).canvas.data;
  assert.equal(e[10 * 80 + 70], s.doc.palette.resolve("w.2"), "inside the beam: one step up");
  assert.equal(e[35 * 80 + 70], s.doc.palette.resolve("w.1"), "outside the beam: unchanged");
});

test("critique flags one-shader-for-everything and untextured surfaces; a material-aware scene passes", () => {
  const plastic = new Session();
  plastic.apply(`canvas pixel 96x80\nspec subject=test light=top_left\n${pal}group all\n${Array.from({ length: 8 }, (_, i) => `  shape p${i} rect size=20x16 at=(${(i % 4) * 24},${Math.floor(i / 4) * 40}) fill=a`).join("\n")}\nend\nshade all light=top_left`);
  const c1 = critique(plastic.doc);
  assert.match(c1, /same dome shading/);
  assert.match(c1, /no part has a material texture/);
  const good = new Session();
  good.apply(`canvas pixel 96x80\nspec subject=test light=top_left\n${pal}shape sky rect size=96x80 at=(0,0) fill=w\ngradient sky from=bottom dither=graded seam=8 ease=1.6\nshape wall rect size=40x30 at=(4,40) fill=a\ntexture wall kind=bricks\nshape tree blob size=30x30 at=(50,30) fill=g\ntexture tree kind=foliage\nshape tower rect size=10x40 at=(84,30) fill=a.3\nshade tower form=cylinder`);
  const c2 = critique(good.doc);
  assert.doesNotMatch(c2, /same dome shading/);
  assert.doesNotMatch(c2, /large flat single-color areas \(/);
});

test("gradient dither=graded: transitions use 25/50/75% lattices, not a single checker row", () => {
  const s = new Session();
  s.apply(`canvas pixel 32x96\n${pal}shape sky rect size=32x96 at=(0,0) fill=w\ngradient sky from=top dither=graded seam=8`);
  const d = render(s.doc).canvas.data;
  const shares = new Set<number>();
  for (let y = 0; y + 1 < 96; y += 2) { // the 2x2 ordered pattern repeats every two rows
    const rows = Array.from(d.subarray(y * 32, y * 32 + 64));
    const tones = [...new Set(rows)];
    if (tones.length === 2) shares.add(Math.round((rows.filter((c) => c === Math.min(...tones)).length / 64) * 4));
  }
  assert.ok(shares.size >= 2, `several dither densities (${[...shares]})`);
  assert.equal(lint(s.doc).filter((f) => f.rule === "orphan_pixel" && f.severity === "warn").length, 0);
});
