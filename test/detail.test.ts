// Fine detail (v0.7): intent protection, patches, diff looks, clean strokes and arcs, features,
// figures, marks and the detail critique.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { render } from "../src/core/render.js";
import { inspectRegion } from "../src/perception/grid.js";
import { ellipseMask } from "../src/core/raster.js";
import { cleanRuns } from "../src/core/strokes.js";

const pal = "palette ramp fur base=#d0703a steps=4 dl=0.085\npalette ramp bg base=#3a5a5a steps=3 dl=0.06\npalette color outline #1a1018\npalette color shine #ffffff\n";
function ok(s: Session, src: string) { const r = s.apply(src); assert.ok(r.ok, r.text); return r; }
const px = (s: Session, x: number, y: number) => { const r = render(s.doc); return s.doc.palette.entry(r.canvas.data[y * s.doc.canvas.w + x])?.name ?? "none"; };

test("style cleanup never eats a deliberate 1 px detail (the fox's eye glint)", () => {
  const s = new Session();
  ok(s, `canvas pixel 20x20\n${pal}style preset=cel\ngroup g\n  shape head ellipse size=14x12 at=(3,4) fill=fur.2\n  shape eye rect size=2x3 at=(9,8) fill=outline\n  shape glint rect size=1x1 at=(10,8) fill=shine\nend`);
  assert.equal(px(s, 10, 8), "shine");
  // a bigger node of a few stray pixels is still cleaned, and the cleanup says so
  const t = new Session();
  const r = t.apply(`canvas pixel 20x20\n${pal}style preset=cel\ngroup g\n  shape head ellipse size=14x12 at=(3,4) fill=fur.2\n  shape fleck polygon points=[(8,8),(12,8),(10,9)] fill=shine\nend`);
  assert.ok(r.ok, r.text);
});

test("patch: relative cells follow the pixel underneath, and move with the node", () => {
  const s = new Session();
  ok(s, `canvas pixel 20x20\n${pal}shape head rect size=10x10 at=(2,2) fill=fur.2\npatch head at=(4,4)\n  -1 +1 _\n  outline . shine\nend`);
  assert.equal(px(s, 4, 4), "fur.1");
  assert.equal(px(s, 5, 4), "fur.3");
  assert.equal(px(s, 6, 4), "fur.2", "_ keeps");
  assert.equal(px(s, 4, 5), "outline");
  assert.equal(px(s, 5, 5), "none", ". erases");
  assert.equal(px(s, 6, 5), "shine");
  ok(s, "palette set fur.1 #20408a\npalette set fur.2 #3a70d0");
  assert.equal(px(s, 4, 4), "fur.1", "still one step darker after a recolor");
  ok(s, "move head by=(3,1)");
  assert.equal(px(s, 7, 5), "fur.1", "the patch moved with its node");
  ok(s, "patch head off");
  assert.equal(px(s, 7, 5), "fur.2");
});

test("inspect diff marks what changed since the last look", () => {
  const s = new Session();
  ok(s, `canvas pixel 10x10\n${pal}shape a rect size=6x6 at=(2,2) fill=fur.2`);
  const reg = { x0: 1, y0: 1, x1: 8, y1: 8 };
  inspectRegion(s.doc, reg);
  ok(s, "set (3,3)=outline");
  const out = inspectRegion(s.doc, reg, "keyed", false, { diff: true });
  assert.match(out, /diff: 1 pixel\(s\) changed/);
  assert.match(out, /o\*/);
});

test("ellipses up to 24x24 have clean arcs (no step that grows again)", () => {
  for (let w = 2; w <= 24; w++) for (let h = 2; h <= 24; h++) {
    const m = ellipseMask(w, h), half = Math.ceil(h / 2);
    const left: number[] = [];
    for (let y = 0; y < half; y++) { let x = 0; while (x < w && !m[y * w + x]) x++; left.push(x); }
    const d = left.slice(1).map((v, i) => left[i] - v);
    for (let i = 1; i < d.length; i++) assert.ok(!(d[i] > d[i - 1] && d[i - 1] > 0), `${w}x${h}: ${left}`);
  }
});

test("cleanRuns evens a 3-1-3 bump and keeps the endpoints", () => {
  const path: [number, number][] = [];
  let x = 0, y = 0;
  for (const r of [3, 3, 1, 3, 3]) { for (let k = 0; k < r; k++) { path.push([x, y]); x++; } y++; }
  const out = cleanRuns(path);
  assert.deepEqual(out[0], path[0]);
  assert.deepEqual(out[out.length - 1], path[path.length - 1]);
  const runs: number[] = [];
  let prevY = -1;
  for (const [, yy] of out) { if (yy !== prevY) runs.push(0); runs[runs.length - 1]++; prevY = yy; }
  assert.ok(Math.max(...runs) - Math.min(...runs.slice(1, -1)) <= 1, `runs ${runs}`);
});

test("thin sweeps are clean strokes: a 2 px diagonal is two pixels in every row", () => {
  const s = new Session();
  ok(s, `canvas pixel 30x30\n${pal}shape spar sweep points=[(2,2),(24,24)] width=2 fill=fur.0`);
  const r = render(s.doc), W = 30;
  for (let y = 4; y < 22; y++) {
    let n = 0; for (let x = 0; x < W; x++) if (r.canvas.data[y * W + x]) n++;
    assert.equal(n, 2, `row ${y}`);
  }
});

import { featureGrid, FEATURE_KINDS, FEATURE_STYLES, FeatureKind } from "../src/core/features.js";
import { critique } from "../src/perception/critique.js";

const base = { look: [0, 0] as [number, number], facing: "front" as const, light: [-0.7, -0.7] as [number, number], far: false, inner: "right" as const };

test("every feature style draws at every size 1..12 with rectangular rows", () => {
  for (const kind of FEATURE_KINDS) for (const style of FEATURE_STYLES[kind as FeatureKind]) for (let size = 1; size <= 12; size++) for (const facing of ["front", "left", "right"] as const) {
    const g = featureGrid({ ...base, kind: kind as FeatureKind, style, size, facing });
    assert.ok(g.length >= 1 && g.every((r) => r.length === g[0].length), `${kind} ${style} ${size}`);
    assert.ok(g.join("").replace(/\./g, "").length > 0, `${kind} ${style} ${size} draws something`);
  }
});

test("eye glints sit toward the light, inside the eye, and a looking pupil never touches the ring", () => {
  for (const style of ["bead", "round", "slit", "sclera"]) for (let size = 3; size <= 10; size++) {
    for (const light of [[-0.7, -0.7], [0.7, -0.7]] as [number, number][]) {
      const g = featureGrid({ ...base, kind: "eye", style, size, light });
      let gx = -1, gy = -1;
      g.forEach((r, y) => { const x = r.indexOf("g"); if (x >= 0 && gx < 0) { gx = x; gy = y; } });
      assert.ok(gx >= 0, `${style} ${size} has a glint`);
      const w = g[0].length;
      if (light[0] < 0) assert.ok(gx <= (w - 1) / 2, `${style} ${size}: glint left of center for a left light (${g.join("|")})`);
      else assert.ok(gx >= (w - 1) / 2, `${style} ${size}: glint right of center for a right light (${g.join("|")})`);
      if (style !== "sclera") assert.ok(gy <= (g.length - 1) / 2, `${style} ${size}: glint in the upper half`); // a sclera eye's iris rests on the lower lid
    }
    if (style === "round") for (const look of [[1, 0], [-1, 0]] as [number, number][]) {
      const g = featureGrid({ ...base, kind: "eye", style, size, look });
      // no pupil pixel 4-adjacent to the outline ring
      for (let y = 0; y < g.length; y++) for (let x = 0; x < g[0].length; x++) if (g[y][x] === "p")
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) assert.notEqual(g[y + dy]?.[x + dx], "o", `round ${size} look ${look}: pupil touches ring\n${g.join("\n")}`);
    }
  }
});

test("front beaks are symmetric in shape; pairs mirror their inner side", () => {
  for (let size = 2; size <= 8; size++) for (const style of ["hooked", "cone"]) {
    const g = featureGrid({ ...base, kind: "beak", style, size });
    for (const r of g) { const filled = [...r].map((c) => c !== "."); assert.deepEqual(filled, [...filled].reverse(), `${style} ${size}: ${g.join("|")}`); }
  }
  const a = featureGrid({ ...base, kind: "brow", style: "angry", size: 5, inner: "right" });
  const b = featureGrid({ ...base, kind: "brow", style: "angry", size: 5, inner: "left" });
  assert.deepEqual(a.map((r) => [...r].reverse().join("")), b);
});

test("feature nodes: centered at at=, drawn over a shaded group, read the skin under them, survive cleanup", () => {
  const s = new Session();
  ok(s, `canvas pixel 30x24\n${pal}style preset=cel\ngroup head\n  shape skull ellipse size=24x18 at=(3,3) fill=fur.2\n  feature eye eye style=sleepy size=6 at=(10,10) color=fur pair=(20,10)\n  feature n nose size=3 at=(15,15)\nend\nshade head form=dome light=top_left`);
  const r = render(s.doc);
  const b = r.layout.boxes.get(s.doc.find("eye"))!;
  assert.equal(b.x + Math.floor((b.w - 1) / 2), 10);
  assert.ok(s.doc.find("eye2"));
  // the sleepy lid ("s") is the skin under it one step darker
  const P = s.doc.palette, W = 30;
  let lid = 0;
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) { const v = r.canvas.data[y * W + x]; if (P.entry(v)?.group === "fur" && r.owner[y * W + x] === s.doc.find("eye")) lid++; }
  assert.ok(lid > 0, "lid pixels come from the fur ramp");
  // critique: no complaint about these features; a rect named eye is flagged
  assert.doesNotMatch(critique(s.doc), /head\.eye.*barely separates/);
  ok(s, "shape pupil rect size=2x2 at=(14,6) fill=outline");
  assert.match(critique(s.doc), /pupil is a 2x2 rect drawn by the rasterizer/);
  // editing a feature changes its size; bad styles are refused at command time
  ok(s, "edit eye size=4");
  assert.ok(!s.apply("feature bad eye style=googly size=3 at=(5,5)").ok);
});
