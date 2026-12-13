import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { render } from "../src/core/render.js";
import { measure } from "../src/perception/measure.js";
import { critique } from "../src/perception/critique.js";
import { objectStyles } from "../src/perception/style.js";
import { GENERATORS } from "../src/script/generators.js";

const pal = "palette ramp a base=#7a7484 steps=5 dl=0.09\npalette ramp g base=#3e7a45 steps=5 dl=0.09\npalette ramp w base=#2f6a8a steps=6 dl=0.06\npalette ramp wood base=#6a4a38 steps=4 dl=0.08\npalette ramp leaf base=#2e5640 steps=5 dl=0.08\npalette ramp rock base=#4b4960 steps=5 dl=0.08\npalette ramp cloud base=#8090b0 steps=4 dl=0.07\npalette color o #141026\npalette color f #d8e0e8\n";

function ok(s: Session, src: string) { const r = s.apply(src); assert.ok(r.ok, r.text); return r; }
function mask(s: Session, name: string) {
  const r = render(s.doc), id = s.doc.find(name), W = s.doc.canvas.w;
  const sub = new Set<number>([id]); const st = [id];
  while (st.length) for (const c of s.doc.get(st.pop()!).children) { sub.add(c); st.push(c); }
  const pts: [number, number][] = [];
  for (let i = 0; i < r.owner.length; i++) if (r.canvas.data[i] && sub.has(r.owner[i])) pts.push([i % W, (i / W) | 0]);
  return pts;
}
const rows = (pts: [number, number][]) => { const m = new Map<number, number[]>(); for (const [x, y] of pts) { const a = m.get(y) ?? []; a.push(x); m.set(y, a); } return m; };

test("lathe: symmetric, sized by its profile, widening monotonically along a straight taper", () => {
  const s = new Session();
  ok(s, `canvas pixel 40x50\n${pal}shape t lathe profile=[(0,4),(36,8)] at=(10,4) fill=a`);
  const b = render(s.doc).layout.boxes.get(s.doc.find("t"))!;
  assert.deepEqual([b.w, b.h], [16, 37]);
  let prev = 0;
  for (const [, xs] of [...rows(mask(s, "t"))].sort((p, q) => p[0] - q[0])) {
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    assert.equal(xs.length, x1 - x0 + 1, "one solid span per row (no rogue pixels)");
    assert.equal(x0 - b.x, b.x + b.w - 1 - x1, "symmetric");
    assert.ok(xs.length >= prev, "never narrows going down");
    prev = xs.length;
  }
  const odd = new Session();
  ok(odd, `canvas pixel 40x50\n${pal}shape t lathe profile=[(0,4),(20,6)] odd=true at=(4,4) fill=a`);
  assert.equal(render(odd.doc).layout.boxes.get(odd.doc.find("t"))!.w % 2, 1);
});

test("sweep, sketch and edge styles make clean organic silhouettes; edges only carve inward", () => {
  const s = new Session();
  ok(s, `canvas pixel 80x60\n${pal}shape trunk sweep points=[(10,55),(14,35),(8,10)] width=[6,3,2] fill=wood\nshape crown sketch rows=["..##..",".####.","######",".####."] scale=6 at=(30,4) fill=leaf`);
  assert.ok(mask(s, "trunk").length > 60);
  const crown = mask(s, "crown");
  assert.ok(crown.length > 300);
  // no 1px spurs: every pixel has at least 2 of its 4 neighbors in the shape
  const set = new Set(crown.map(([x, y]) => `${x},${y}`));
  for (const [x, y] of crown) assert.ok([[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => set.has(`${x + dx},${y + dy}`)).length >= 2, `spur at ${x},${y}`);
  for (const edge of ["crag", "scallop", "rough", "smooth"]) {
    const base = new Session(), carved = new Session();
    ok(base, `canvas pixel 60x40\n${pal}shape r ellipse size=50x30 at=(5,5) fill=a`);
    ok(carved, `canvas pixel 60x40\n${pal}shape r ellipse size=50x30 at=(5,5) fill=a edge=${edge} edge_amount=3 seed=4`);
    const bset = new Set(mask(base, "r").map(([x, y]) => `${x},${y}`));
    const c = mask(carved, "r");
    for (const [x, y] of c) assert.ok(bset.has(`${x},${y}`), `${edge} grew outside the shape at ${x},${y}`);
    assert.ok(c.length < bset.size && c.length > bset.size * 0.7, `${edge} carves a little (${c.length}/${bset.size})`);
  }
  assert.ok(!s.apply("shape bad ellipse size=4x4 at=(0,0) fill=a edge=wobbly").ok);
});

test("blob parameters are stored on the node (seed/lumps/flat used to be dropped)", () => {
  const s = new Session();
  ok(s, `canvas pixel 60x30\n${pal}shape b blob size=40x16 at=(4,4) fill=a seed=9 lumps=6 flat=true`);
  const n = s.doc.get(s.doc.find("b"));
  assert.deepEqual([n.props.seed, n.props.lumps, n.props.flat], ["9", "6", "true"]);
  const t = new Session();
  ok(t, `canvas pixel 60x30\n${pal}shape b blob size=40x16 at=(4,4) fill=a seed=2 lumps=6 flat=true`);
  assert.notDeepEqual(mask(s, "b"), mask(t, "b"));
});

test("on= stands an object on the ground's real surface; embedded= sinks it in and hides the buried part", () => {
  const s = new Session();
  ok(s, `canvas pixel 80x60\n${pal}shape hill polygon points=[(0,50),(40,30),(79,50),(79,59),(0,59)] fill=g\nshape post rect size=4x10 on=hill at=0.25 sink=1 fill=wood`);
  const post = mask(s, "post"), hill = new Set(mask(s, "hill").map(([x, y]) => `${x},${y}`));
  const bottom = Math.max(...post.map((p) => p[1]));
  const cols = [...new Set(post.map((p) => p[0]))];
  // the post reaches the ground in its columns: no gap between foot and ground
  for (const x of cols) {
    let y = bottom + 1;
    while (y < 60 && !hill.has(`${x},${y}`) && !post.some((p) => p[0] === x && p[1] === y)) y++;
    assert.ok(y <= bottom + 2, `post floats above the hill at x=${x}`);
  }
  // moving the hill moves the post (live relation)
  const y0 = render(s.doc).layout.boxes.get(s.doc.find("post"))!.y;
  ok(s, "move hill by=(0,5)");
  assert.equal(render(s.doc).layout.boxes.get(s.doc.find("post"))!.y, y0 + 5);

  const e = new Session();
  ok(e, `canvas pixel 80x60\n${pal}shape spit rect size=60x20 at=(10,40) fill=rock\nshape house rect size=20x14 embedded=spit at=0.5 sink=4 lip=1 fill=a`);
  const hb = render(e.doc).layout.boxes.get(e.doc.find("house"))!;
  const vis = mask(e, "house");
  assert.ok(Math.max(...vis.map((p) => p[1])) <= 40, "nothing of the house shows below the rock line + lip");
  assert.ok(hb.y + hb.h - 1 > 40, "but its box extends into the rock");
});

test("layers and behind/in_front_of decide drawing order, not source order", () => {
  const s = new Session();
  ok(s, `canvas pixel 40x30\n${pal}shape front rect size=20x20 at=(5,5) fill=a layer=fore\nshape back rect size=20x20 at=(10,8) fill=g`);
  const d = render(s.doc).canvas.data;
  assert.equal(d[12 * 40 + 15], s.doc.palette.resolve("a"), "fore layer drawn over mid even though declared first");
  ok(s, "edit back in_front_of=front");
  // in_front_of only reorders within the relation; layer rank still applies first, so put them on one layer
  ok(s, "edit front layer=mid");
  assert.equal(render(s.doc).canvas.data[12 * 40 + 15], s.doc.palette.resolve("g"));
  assert.ok(!s.apply("edit front layer=middle").ok);
});

test("wrap bands follow the silhouette exactly and shade with the form", () => {
  const s = new Session();
  ok(s, `canvas pixel 40x50\n${pal}palette ramp red base=#963a3c steps=4 dl=0.08\nshape t lathe profile=[(0,4),(36,8)] at=(10,4) fill=a\nwrap t rows=8..12 color=red.2`);
  const r = render(s.doc), W = 40;
  const red = new Set([0, 1, 2, 3].map((i) => s.doc.palette.resolve(`red.${i}`)));
  const tower = new Set(mask(s, "t").map(([x, y]) => `${x},${y}`));
  let n = 0;
  for (let i = 0; i < r.canvas.data.length; i++) if (red.has(r.canvas.data[i])) {
    const x = i % W, y = (i / W) | 0;
    assert.ok(tower.has(`${x},${y}`), "band pixel outside the tower");
    assert.ok(y >= 12 && y <= 16, `band row ${y} outside rows 8..12`);
    n++;
  }
  assert.ok(n > 40);
});

test("style presets cap the tones of shading and textures; style is saved with the document", () => {
  const tonesOf = (preset: string) => {
    const s = new Session();
    ok(s, `canvas pixel 60x60\n${pal}style preset=${preset}\nshape b ellipse size=50x50 at=(5,5) fill=a\nshade b light=top_left`);
    const used = new Set<number>();
    for (const c of render(s.doc).canvas.data) if (c) used.add(c);
    return { n: used.size, s };
  };
  assert.ok(tonesOf("flat").n <= 2);
  assert.ok(tonesOf("cel").n <= 3);
  const r = tonesOf("rendered");
  assert.ok(r.n >= 3);
  const json = JSON.stringify(r.s.doc.toJSON());
  assert.match(json, /"preset":"rendered"/);
  const s = new Session();
  ok(s, `canvas pixel 8x8\nstyle preset=cel tones=2`);
  assert.equal(s.doc.style.tones, 2);
  assert.equal(s.doc.style.preset, "cel+");
  assert.ok(!s.apply("style preset=painterly").ok);
});

test("scene reflection mirrors every object about its own waterline; exclude= and sky layer are left out", () => {
  const src = `canvas pixel 60x60\n${pal}shape sky rect size=60x30 at=(0,0) fill=w.4 layer=sky\nshape sea rect size=60x30 at=(0,30) fill=w.1 layer=far\nshape rock rect size=10x10 at=(5,21) fill=a.3\nshape buoy rect size=6x6 at=(40,25) fill=a.4\n`;
  const plain = new Session(); ok(plain, src);
  const s = new Session(); ok(s, src + "reflect sea source=scene exclude=[buoy] gaps=0 wobble=0");
  const a = render(plain.doc).canvas.data, b = render(s.doc).canvas.data;
  let under = 0, buoy = 0, elsewhere = 0;
  for (let y = 30; y < 60; y++) for (let x = 0; x < 60; x++) if (a[y * 60 + x] !== b[y * 60 + x]) {
    if (x >= 5 && x < 15 && y <= 41) under++; else if (x >= 40 && x < 46) buoy++; else elsewhere++;
  }
  assert.ok(under >= 50, `rock reflected (${under})`);
  assert.equal(buoy, 0, "excluded object not reflected");
  assert.equal(elsewhere, 0, "sky is not reflected");
});

test("contact foam lies on the water under the object's foot in straight broken runs", () => {
  const s = new Session();
  ok(s, `canvas pixel 80x40\n${pal}shape sea rect size=80x20 at=(0,20) fill=w.1\nshape rock blob size=40x14 at=(20,8) fill=a flat=true\ncontact rock on=sea color=f size=2`);
  const r = render(s.doc), f = s.doc.palette.resolve("f");
  const ys = new Set<number>(), xs: number[] = [];
  for (let i = 0; i < r.canvas.data.length; i++) if (r.canvas.data[i] === f) { ys.add((i / 80) | 0); xs.push(i % 80); }
  assert.ok(xs.length > 15);
  assert.ok([...ys].every((y) => y >= 21 && y <= 22), `foam rows ${[...ys]}`);
  assert.ok(Math.min(...xs) >= 16 && Math.max(...xs) <= 63);
  assert.ok(!s.apply("contact rock on=sea style=foam").ok, "foam needs a color");
});

test("make generators build editable groups; seeds vary the silhouette; on= stands them on the ground", () => {
  for (const kind of GENERATORS) {
    const s = new Session();
    const r = ok(s, `canvas pixel 100x80\n${pal}shape ground rect size=100x20 at=(0,60) fill=g\nmake thing ${kind} size=30x24 ${kind.startsWith("cloud") ? "at=(10,5)" : "on=ground at=0.4"}`);
    assert.match(r.text, new RegExp(`made ${kind}`));
    const g = s.doc.get(s.doc.find("thing"));
    assert.equal(g.kind, "group");
    assert.ok(g.children.length >= 1);
    const m1 = mask(s, "thing");
    assert.ok(m1.length > 100, `${kind} draws something (${m1.length})`);
    const t = new Session();
    ok(t, `canvas pixel 100x80\n${pal}shape ground rect size=100x20 at=(0,60) fill=g\nmake thing ${kind} size=30x24 seed=777 ${kind.startsWith("cloud") ? "at=(10,5)" : "on=ground at=0.4"}`);
    assert.notDeepEqual(m1, mask(t, "thing"), `${kind}: seeds differ`);
    if (!kind.startsWith("cloud")) assert.ok(Math.max(...m1.map((p) => p[1])) >= 59, `${kind} stands on the ground`);
  }
  assert.ok(!new Session().apply(`canvas pixel 20x20\n${pal}make x dragon size=10x10 at=(0,0)`).ok);
});

test("measure silhouette describes shape in words; style consistency flags an over-rendered object", () => {
  const s = new Session();
  ok(s, `canvas pixel 120x60\n${pal}shape a1 rect size=20x20 at=(2,30) fill=a\nshade a1 form=flat\nshape a2 rect size=20x20 at=(26,30) fill=a\nshade a2 form=flat\nshape a3 rect size=20x20 at=(50,30) fill=a\nshade a3 form=flat\nshape busy ellipse size=30x30 at=(80,20) fill=leaf\ntexture busy kind=foliage scale=2`);
  const sil = measure(s.doc, "silhouette", { a: "busy" });
  assert.match(sil, /symmetry/);
  assert.match(sil, /reads as:/);
  assert.match(measure(s.doc, "silhouette", { a: "a1" }), /boxy/);
  const st = objectStyles(s.doc);
  assert.ok(st.find((o) => o.name === "busy")!.detail > st.find((o) => o.name === "a1")!.detail);
  assert.match(measure(s.doc, "style", {}), /busy: .*(tones|detail)/);
  assert.match(critique(s.doc), /outside the scene's style/);
});

test("names are scoped: inside a group, a sibling's name wins over same-named parts elsewhere", () => {
  const s = new Session();
  ok(s, `canvas pixel 100x40\n${pal}group a\n  shape wall rect size=10x10 at=(5,20) fill=a\n  shape roof rect size=10x3 above=wall fill=g\nend\ngroup b\n  shape wall rect size=10x10 at=(60,20) fill=a\n  shape roof rect size=10x3 above=wall fill=g behind=wall\nend`);
  const r = render(s.doc);
  assert.equal(r.errors.length, 0, JSON.stringify(r.errors));
  assert.equal(r.layout.boxes.get(s.doc.find("a.roof"))!.x, 5);
  assert.equal(r.layout.boxes.get(s.doc.find("b.roof"))!.x, 60);
  assert.throws(() => s.doc.find("wall"), /ambiguous/, "from the top level it is still ambiguous");
  ok(s, "edit b.roof in_front_of=wall");
});

test("style cleanup removes stray pixels but never erodes drawn lines", () => {
  const s = new Session();
  ok(s, `canvas pixel 40x40\n${pal}style preset=cel\nshape l line points=[(5,5),(5,30)] color=o\nshape d line points=[(10,5),(30,25)] color=o`);
  assert.equal(mask(s, "l").length, 26);
  assert.ok(mask(s, "d").length >= 20);
});

test("scene light: a low sun rims the lit edge, darkens backlit faces and casts a long shadow away from the sun", () => {
  const base = `canvas pixel 120x60\n${pal}shape ground rect size=120x20 at=(0,40) fill=g.3\nshape post rect size=6x20 at=(80,21) fill=a.2\n`;
  const s = new Session();
  ok(s, base);
  const d0 = render(s.doc).canvas.data;
  ok(s, "light sunset sun dir=right elevation=low color=f ground=[ground] backlit=1 strength=0.8");
  const d1 = render(s.doc).canvas.data, W = 120;
  assert.notEqual(d1[30 * W + 85], d0[30 * W + 85], "right edge of the post is rimmed");
  assert.equal(s.doc.palette.entry(d1[30 * W + 81])!.step, s.doc.palette.entry(d0[30 * W + 81])!.step - 1, "the face toward us is backlit, one step darker");
  const shadowAt = (x: number) => d1[41 * W + x] !== d0[41 * W + x];
  assert.ok(shadowAt(70) && shadowAt(60), "shadow stretches left, away from the sun");
  assert.ok(!shadowAt(100), "nothing on the sun side");
  ok(s, "light sunset off");
  assert.deepEqual(Array.from(render(s.doc).canvas.data), Array.from(d0));
  assert.ok(!new Session().apply(`${base}light x sun dir=sideways`).ok);
});

test("glass: dark empty neck above the level, meniscus, specular highlight; labels untouched", () => {
  const s = new Session();
  ok(s, `canvas pixel 40x50\n${pal}shape b lathe profile=[(0,2),(10,2),(16,9),(40,9)] at=(10,4) fill=g.2\nshade b form=dome light=left\nglass b level=0.5 color=rock.0 shine=f light=left`);
  const r = render(s.doc), d = r.canvas.data, W = 40, P = s.doc.palette;
  assert.equal(d[8 * W + 19], P.resolve("rock.0"), "neck is empty dark glass");
  let shine = 0, glassRows = 0;
  for (let i = 0; i < d.length; i++) if (d[i] === P.resolve("f")) shine++;
  for (let y = 0; y < 50; y++) if (d[y * W + 19] === P.resolve("rock.0")) glassRows++;
  assert.ok(shine >= 4 && shine <= 30, `a small specular plus a shine line (${shine})`);
  assert.ok(glassRows >= 14 && glassRows <= 26, `about half empty (${glassRows} rows)`);
  assert.ok(!new Session().apply(`canvas pixel 10x10\n${pal}shape b rect size=4x4 at=(0,0) fill=g\nglass b level=2 color=o shine=f`).ok);
});

test("gradients are clean bands by default; dither seams stay short; critique counts specks and colors", () => {
  const s = new Session();
  ok(s, `canvas pixel 64x96\nspec subject=test\n${pal}shape sky rect size=64x96 at=(0,0) fill=w\ngradient sky from=top`);
  const d = render(s.doc).canvas.data;
  for (let y = 0; y < 96; y++) assert.equal(new Set(d.subarray(y * 64, y * 64 + 64)).size, 1, `row ${y} is one color`);
  ok(s, "gradient sky from=top dither=true seam=2");
  const e = render(s.doc).canvas.data;
  const mixed = Array.from({ length: 96 }, (_, y) => new Set(e.subarray(y * 64, y * 64 + 64)).size > 1).filter(Boolean).length;
  assert.ok(mixed > 0 && mixed <= 6 * 2, `dither only at the seams (${mixed} rows)`);
  const n = new Session();
  ok(n, `canvas pixel 96x96\nspec subject=noise\n${pal}shape sky rect size=96x96 at=(0,0) fill=w\ngradient sky from=top dither=true seam=8\ntexture sky kind=grain density=1`);
  assert.match(critique(n.doc), /specks/);
});

test("new generators: branching tree has clumps and branches; mountains split lit and shadow faces", () => {
  const s = new Session();
  ok(s, `canvas pixel 160x100\nspec light=top_left\n${pal}make oak tree size=44x56 at=(4,40) leaf=leaf.2 wood=wood\nmake r mountains size=100x40 at=(56,20) stone=rock.2\nmake c cactus size=16x30 at=(140,60) leaf=g.2\nmake m mesa size=40x24 at=(100,70) stone=a.2\nmake cb cloudbank size=60x16 at=(4,2) fill=cloud.2`);
  const kids = (n: string) => s.doc.get(s.doc.find(n)).children.map((c) => s.doc.get(c).name);
  assert.ok(kids("oak").includes("crown"), "one crown silhouette");
  assert.ok(kids("oak").filter((k) => k.startsWith("pocket")).length >= 1, "dark pockets in the crown");
  assert.ok(kids("oak").some((k) => k.startsWith("branch")), "branches");
  const r = render(s.doc), P = s.doc.palette;
  const steps = new Set<number>();
  for (const [x, y] of mask(s, "r")) steps.add(P.entry(r.canvas.data[y * 160 + x])!.step);
  assert.ok(steps.has(2) && steps.has(3), `mountains show a shadow face and a lit face (${[...steps]})`);
});

test("gradient wave= bends band boundaries into streaks; rows stop being one color", () => {
  const s = new Session();
  ok(s, `canvas pixel 96x64\n${pal}shape sky rect size=96x64 at=(0,0) fill=w\ngradient sky from=top wave=3`);
  const d = render(s.doc).canvas.data;
  let mixedRows = 0;
  for (let y = 0; y < 64; y++) if (new Set(d.subarray(y * 96, y * 96 + 96)).size > 1) mixedRows++;
  assert.ok(mixedRows >= 6, `boundaries wander (${mixedRows} mixed rows)`);
  assert.ok(!new Session().apply(`canvas pixel 8x8\n${pal}shape sky rect size=8x8 at=(0,0) fill=w\ngradient sky wave=40`).ok);
});

test("glow color= mixes toward a light color and fades; haze lightens a far layer; palette grade moves hues", () => {
  const s = new Session();
  ok(s, `canvas pixel 64x40\n${pal}palette ramp au base=#40d090 steps=3\nshape sky rect size=64x40 at=(0,0) fill=w.1 layer=sky\nshape curtain rect size=40x20 at=(10,5) fill=au\nhide curtain\nglow sky source=curtain mode=area color=au.2 strength=1 fade=top`);
  const d = render(s.doc).canvas.data, P = s.doc.palette;
  assert.equal(d[2 * 64 + 30], P.resolve("w.1"), "outside the curtain: untouched");
  assert.notEqual(d[23 * 64 + 30], P.resolve("w.1"), "near the hem: tinted");
  ok(s, `shape hill rect size=30x10 at=(0,30) fill=g.1 layer=far\nhaze far amount=0.6 color=f`);
  const L = P.lightnessTable(), e = render(s.doc).canvas.data;
  assert.ok(L[e[35 * 64 + 5]] > L[P.resolve("g.1")], "far hill moved toward the haze color");
  const before = { ...P.entry(P.resolve("g.2"))!.rgb };
  ok(s, "palette grade color=#ff8040 amount=0.3 except=[o]");
  const after = P.entry(P.resolve("g.2"))!.rgb;
  assert.ok(after.r > before.r && after.b < before.b, "green warmed toward orange");
});

test("clear glass shows what is behind it; blobs melt parts into one form", () => {
  const s = new Session();
  ok(s, `canvas pixel 40x50\n${pal}shape wall rect size=40x50 at=(0,0) fill=a.1 layer=sky\nshape b lathe profile=[(0,3),(10,3),(16,9),(40,9)] at=(10,4) fill=g.2\nglass b level=0.4 color=w.0 shine=f clear=0.2`);
  const d = render(s.doc).canvas.data, P = s.doc.palette;
  const c = d[10 * 40 + 19];
  assert.ok(P.rampOf(c)?.indices.includes(P.resolve("a.1")) || c === P.resolve("a.1") || P.entry(c)!.group !== "g", "the empty neck shows the wall, not liquid");
  const t = new Session();
  ok(t, `canvas pixel 40x30\n${pal}shape body blobs parts=[(8,12,6),(24,12,6)] blend=8 at=(2,2) fill=g`);
  const mid = (m: [number, number][]) => { const xs = m.map((p) => p[0]), ys = m.map((p) => p[1]); return [Math.round((Math.min(...xs) + Math.max(...xs)) / 2), Math.round((Math.min(...ys) + Math.max(...ys)) / 2)]; };
  const has = (m: [number, number][], x: number, y: number) => m.some(([a, b]) => a === x && b === y);
  const m = mask(t, "body"), [mx, my] = mid(m);
  assert.ok(has(m, mx, my - 3), "the neck between the two parts is filled (smooth union)");
  const u = new Session();
  ok(u, `canvas pixel 40x30\n${pal}shape body blobs parts=[(8,12,6),(24,12,6)] blend=0 at=(2,2) fill=g`);
  const mu = mask(u, "body"), [ux, uy] = mid(mu);
  assert.ok(!has(mu, ux, uy - 3), "without blend the parts stay apart above the axis");
  assert.ok(!new Session().apply(`canvas pixel 10x10\n${pal}shape b blobs parts=[(1,2)] fill=g`).ok);
});

test("backlit sun keeps a skylit top on objects; auto rim is wider on big objects", () => {
  const s = new Session();
  ok(s, `canvas pixel 120x100\n${pal}shape ground rect size=120x20 at=(0,80) fill=g.3\nshape butte rect size=40x70 at=(40,11) fill=a.2\nlight sunset sun dir=right elevation=low color=f backlit=1 ground=[ground]`);
  const d = render(s.doc).canvas.data, P = s.doc.palette;
  assert.equal(d[11 * 120 + 50], P.resolve("a.2"), "top row keeps its tone (skylight)");
  assert.equal(d[40 * 120 + 50], P.resolve("a.1"), "the face toward us is backlit");
  assert.notEqual(d[40 * 120 + 78], P.resolve("a.1"), "2px rim on a 70px object");
});
