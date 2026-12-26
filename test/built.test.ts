import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { render } from "../src/core/render.js";
import { measure } from "../src/perception/measure.js";
import { helpText } from "../src/script/help.js";

const go = (t: string, w = 96, h = 64) => { const s = new Session(), r = s.apply(`canvas ${w}x${h}\n${t}`); return { s, text: r.text }; };
const box = (lines: string, head = "yaw=0 pitch=0", inks = "", w = 96, h = 64) => go(`sculpt a size=${w}x${h} ${head} shadow=none outline=none w=#c0a080 g=#203050 f=#804020 y=#ffe080! ${inks}\n  joint o (0,0,0)\n  part p\n    w box (0,20,0,40,20,6)\n${lines}\nend`, w, h);
const rows = (s: Session, n = "a") => s.doc.get(s.doc.find(n)).props.rows.split("/");
const at = (R: string[], c: string) => R.flatMap((r, y) => [...r].flatMap((q, x) => (q === c ? [[x, y]] : [])));
/** 4-connected groups of one letter, each as its cells relative to its own corner. */
function blobs(R: string[], c: string): string[] {
  const left = new Set(at(R, c).map((p) => p.join())), out: string[] = [];
  while (left.size) { const st = [[...left][0]], got: number[][] = []; left.delete(st[0]); while (st.length) { const [x, y] = st.pop()!.split(",").map(Number); got.push([x, y]); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${x + a},${y + b}`; if (left.delete(k)) st.push(k); } } const x0 = Math.min(...got.map((p) => p[0])), y0 = Math.min(...got.map((p) => p[1])); out.push(got.map(([x, y]) => `${x - x0}.${y - y0}`).sort().join(" ")); }
  return out;
}

test("a row of windows: as many as asked, each one exactly like the others, also on a slanted wall", () => {
  for (const [head, dir] of [["yaw=0 pitch=0", "(0,0,1)"], ["yaw=0 pitch=25", "(0,0,1)"]]) {
    const { s, text } = box(`    y window (-28,20,6,4,5) row=5 by=(14,0,0) dir=${dir} frame=f`, head); assert.doesNotMatch(text, /FAILED/, text); const b = blobs(rows(s), "y"); assert.equal(b.length, 5); assert.equal(new Set(b).size, 1, "all equal");
  }
  const { s } = box("    y window (-28,20,6,4,5) row=5 by=(14,0,0) skip=[2,5] frame=f"); assert.equal(blobs(rows(s), "y").length, 3, "left out");
  const grid = box("    y window (-28,12,6,3,3) row=4x2 by=(14,0,0) up=(0,16,0)"); assert.equal(blobs(rows(grid.s), "y").length, 8);
  const shape = box("    f box (-28,20,8,2,2,2) row=3 by=(16,0,0)"); assert.equal(blobs(rows(shape.s), "f").length, 3, "any shape can be repeated");
});

test("bars divide a window, a door has a knob, a wheel spokes, a dial two hands", () => {
  const w = box("    y window (0,20,6,12,10) bars=3x2 frame=f"); assert.equal(blobs(rows(w.s), "y").length, 6);
  const d = box("    f door (0,12,6,6,11) knob=y frame=g"); assert.equal(at(rows(d.s), "y").length, 1);
  const k = box("    f wheel (0,20,9,12,1) axis=z n=6 hub=y"); assert.doesNotMatch(k.text, /FAILED/, k.text); assert.ok(at(rows(k.s), "y").length > 0);
  const c = (t: string) => rows(box(`    y dial (0,20,6,12,1) time=${t} hand=g rim=f`).s).join("/"); assert.notEqual(c("3:00"), c("9:30")); assert.equal(c("3:00"), c("3,0")); assert.ok(c("3:00").includes("g"));
  assert.match(box("    f tiles (0,20,6,40,20) form=round").text, /boards, square, checker, bricks or cobble/); assert.match(box("    f roof (0,40,0,40,10,8) form=dome").text, /gable .*hip .*shed/);
});

test("tiles lie only on their own letter and change tones, never the material", () => {
  const plain = box("    f box (0,20,8,6,6,2)"), tiled = box("    f box (0,20,8,6,6,2)\n    w tiles (20,20,6,40,20) dir=(0,0,1) form=bricks size=8,4"); assert.deepEqual(rows(plain.s), rows(tiled.s)); const px = (s: Session) => Buffer.from(render(s.doc).nodes.get(s.doc.find("a"))!.raster.data).toString("hex"); assert.notEqual(px(plain.s), px(tiled.s));
});

test("a roof stands on its point, reaches its height and leans on every side that its form says", () => {
  const top = (q: string, head = "yaw=0 pitch=0") => { const R = rows(box(`    f roof (0,40,0,44,16,10) ${q}`, head).s), c = at(R, "f"), y0 = Math.min(...c.map((p) => p[1])), y1 = Math.max(...c.map((p) => p[1])), wide = (y: number) => c.filter((p) => p[1] === y).length; return { h: y1 - y0 + 1, top: wide(y0 + 1), low: wide(y1) }; };
  const g = top("form=gable"), h = top("form=hip"), z = top("form=gable ridge=z"); assert.ok(Math.abs(g.h - 16) <= 1, String(g.h)); assert.ok(g.top > 80 && g.low > 80, "seen from the long side a gable is a rectangle"); assert.ok(h.top < h.low - 10, "a hip narrows"); assert.ok(z.top < 14, "the gable end is a triangle");
  const f = top("form=hip flare=1"); assert.ok(f.h >= 15);
});

test("a veil lets the picture behind it through, and a lamp inside shows", () => {
  const scene = (w: string, k: number) => render(go(`palette ramp sea #101830 #204060 #3080a0\nshape bg rect 64x64 at=(0,0) color=sea.${k}\nsculpt a size=64x64 yaw=0 pitch=0 shadow=none outline=none b=#a070d0\n  joint o (0,0,0)\n  part p\n    b ball (0,30,0,22) ${w}\nend`, 64, 64).s.doc);
  const through = (w: string) => { const a = scene(w, 0), b = scene(w, 2); let n = 0; for (let i = 0; i < a.owner.length; i++) if (a.owner[i] !== a.owner[0] && a.canvas.data[i] !== b.canvas.data[i]) n++; return n; };
  assert.equal(through(""), 0); assert.ok(through("veil ribs=8") > 200, "mixed with what is behind"); assert.match(box("    f ball (0,20,0,9) ribs=x").text, /FAILED/);
});

test("glow from a joint of a sculpt; seen from below; a ragged disc keeps its flat top", () => {
  const t = "palette ramp sea #101830 #204060 #3080a0\nshape bg rect 96x64 at=(0,0) color=sea.0\n", { s } = go(`${t}sculpt a size=96x64 yaw=0 pitch=-30 shadow=none b=#a070d0\n  joint o (0,0,0)\n  joint lamp (20,30,0) parent=o\n  part p\n    b ball (0,20,0,6)\nend\nglow bg source=a.lamp radius=20 strength=1`);
  const d = render(s.doc).canvas.data, base = s.doc.palette.resolve("sea.0"), lit = [...d].flatMap((v, i) => (v === s.doc.palette.resolve("sea.1") ? [i % 96] : [])); assert.ok(lit.length > 50); assert.ok(Math.abs(lit.reduce((a, b) => a + b, 0) / lit.length - 48) > 8, "around the joint, not the middle"); assert.ok(base);
  assert.match(go(`${t}sculpt a size=96x64 b=#a070d0\n  joint o (0,0,0)\n  part p\n    b ball (0,20,0,6)\nend\nglow bg source=a.nose`).text, /no joint "nose"/);
  const rim = (q: string) => at(rows(box(`    f disc (0,30,0,30,1) axis=y ${q}`, "yaw=0 pitch=60").s), "f").length; assert.notEqual(rim("ragged=6"), rim(""));
});

test("ground texture runs to a horizon: rows get narrower", () => {
  const { s, text } = go("palette ramp st #202028 #404050 #606070 #808090\nshape g rect 96x64 at=(0,0) color=st\ntexture g kind=checker scale=12 horizon=-6 vanish=48"); assert.doesNotMatch(text, /FAILED/, text); const d = render(s.doc).canvas.data, turns = (y0: number, y1: number) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = 1; x < 96; x++) if (d[y * 96 + x] !== d[y * 96 + x - 1]) n++; return n; }; assert.ok(turns(20, 32) > turns(50, 62), [0, 8, 16, 24, 32, 40, 48, 56].map((y) => turns(y, y + 8)).join());
});

test("a groove in another color shows what is inside", () => {
  const { s } = box("    f groove (-20,30,8) (20,30,8) w=1"); assert.ok(at(rows(s), "f").length > 20); assert.equal(at(rows(box("    w groove (-20,30,8) (20,30,8) w=1").s), "f").length, 0);
});

test("a set is compared: size, camera, twins", () => {
  const one = (n: string, x: number, r: number, p = 20) => `sculpt ${n} at=(${x},0) size=32x32 pitch=${p} shadow=none b=#a070d0\n  joint o (0,0,0)\n  part p\n    b ball (0,14,0,${r})\nend\n`, { s } = go(one("a", 0, 12) + one("b", 32, 12) + one("c", 64, 5, 60)); const t = measure(s.doc, "set", { a: "a,b,c" });
  assert.match(t, /c is small/); assert.match(t, /a and b have nearly the same outline/); assert.match(t, /different heights/); assert.equal(measure(s.doc, "set", {}), t); assert.throws(() => measure(s.doc, "set", { a: "a" }), /two or more/);
});

test("machines and rooms get advice for machines and rooms; help teaches without a recipe", () => {
  const { text } = box("    y box (-28,20,6.5,4,5,0.6)\n    y box (-14,20,6.5,4,5,0.6)\n    y box (0,20,6.5,4,5,0.6)\n    y box (14,20,6.5,4,5,0.6)\n    f window (28,20,6,4,5)"); assert.match(text, /row=/); assert.doesNotMatch(text, /coat|claws/);
  const h = helpText("places"); for (const w of ["roof", "window", "dial", "wheel", "tiles", "row=N", "veil", "horizon=", "measure what=set"]) assert.ok(h.includes(w), w); assert.doesNotMatch(h, /=#[0-9a-f]{3}/i); assert.doesNotMatch(h, /\((-?\d+,){3}/);
});
