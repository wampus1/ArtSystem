import { test } from "node:test";
import assert from "node:assert/strict";
import { ellipseMask, linePoints, pixelPerfect, polylinePoints, curvePoints, Pt } from "../src/core/raster.js";
import { generateRamp, parseHex, lightness } from "../src/core/color.js";
import { Palette } from "../src/core/palette.js";
import { parseExpr, evalExpr } from "../src/core/expr.js";
import { parseScript } from "../src/script/parse.js";
import { ArtError, suggest } from "../src/core/errors.js";

const rowWidths = (m: Uint8Array, w: number, h: number) => Array.from({ length: h }, (_, y) => m.subarray(y * w, y * w + w).reduce((a, b) => a + b, 0));

test("ellipse: conventional 8x8 circle", () => {
  assert.deepEqual(rowWidths(ellipseMask(8, 8), 8, 8), [4, 6, 8, 8, 8, 8, 6, 4]);
});

test("ellipse: symmetric in both axes for all sizes 1..40", () => {
  for (let w = 1; w <= 40; w++) for (let h = 1; h <= 40; h += 3) {
    const m = ellipseMask(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      assert.equal(m[y * w + x], m[y * w + (w - 1 - x)], `h-sym ${w}x${h}`);
      assert.equal(m[y * w + x], m[(h - 1 - y) * w + x], `v-sym ${w}x${h}`);
    }
    assert.ok(rowWidths(m, w, h).every((r) => r > 0), `no empty rows ${w}x${h}`);
  }
});

const hasL = (pts: Pt[]) => pts.some((c, i) => {
  if (i === 0 || i === pts.length - 1) return false;
  const p = pts[i - 1], n = pts[i + 1];
  return (p[0] === c[0] || p[1] === c[1]) && (n[0] === c[0] || n[1] === c[1]) && p[0] !== n[0] && p[1] !== n[1];
});

test("lines and polylines have no L-corners (no doubles)", () => {
  for (let x = -12; x <= 12; x++) for (let y = -12; y <= 12; y++) assert.ok(!hasL(linePoints(0, 0, x, y)));
  assert.ok(!hasL(polylinePoints([[0, 0], [5, 0], [5, 5], [10, 7]])));
  assert.ok(!hasL(curvePoints([[0, 10], [5, 0], [10, 10], [15, 3]])));
  assert.deepEqual(pixelPerfect([[0, 0], [1, 0], [1, 1], [2, 1]]), [[0, 0], [1, 1], [2, 1]]);
});

test("ramps: darkest first, strictly increasing lightness, base kept exactly", () => {
  const base = parseHex("#d9a066")!;
  const r = generateRamp(base, { steps: 5, hueShift: 12, dl: 0.1 });
  assert.equal(r.length, 5);
  for (let i = 1; i < r.length; i++) assert.ok(lightness(r[i]) > lightness(r[i - 1]));
  assert.deepEqual(r[2], base); // ceil((5-1)/2) = 2
});

test("palette keys are stable when entries are added later", () => {
  const p = new Palette();
  p.generateRamp("skin", "#d9a066", { steps: 4, hueShift: 10, dl: 0.12 });
  const before = p.entry(p.resolve("skin.2"))!.key;
  p.addColor("shadow", parseHex("#222244")!);
  p.addColor("sky", parseHex("#88aaff")!);
  assert.equal(p.entry(p.resolve("skin.2"))!.key, before);
  assert.notEqual(p.entry(p.resolve("shadow"))!.key, p.entry(p.resolve("sky"))!.key);
  const p2 = Palette.fromJSON(JSON.parse(JSON.stringify(p.toJSON())));
  for (const n of ["skin.0", "skin.3", "shadow", "sky"]) assert.equal(p2.entry(p2.resolve(n))!.key, p.entry(p.resolve(n))!.key);
});

test("palette: raw hex is refused with the nearest entry suggested; typos get suggestions", () => {
  const p = new Palette();
  p.addColor("outline", parseHex("#1b1325")!);
  assert.throws(() => p.resolve("#1c1426"), (e: ArtError) => /palette color NAME/.test(e.format()) && /outline/.test(e.format()));
  assert.throws(() => p.resolve("outlne"), (e: ArtError) => (e.suggestions ?? []).includes("outline"));
  assert.equal(p.resolve("."), 0);
});

test("expressions: points, refs, arithmetic", () => {
  const ref = (n: string) => (n === "head.w" ? 10 : n === "canvas.bottom_center" ? ([16, 32] as [number, number]) : 0);
  assert.equal(evalExpr(parseExpr("head.w*1.3"), ref), 13);
  assert.deepEqual(evalExpr(parseExpr("canvas.bottom_center+(0,-2)"), ref), [16, 30]);
  assert.deepEqual(evalExpr(parseExpr("mid((0,0),(4,8))"), ref), [2, 4]);
  assert.throws(() => evalExpr(parseExpr("(1,2)+3"), ref));
});

test("parser: # comments vs hex colors, blocks, unclosed blocks", () => {
  const r = parseScript(`palette color o #1b1325 # the outline\ngroup a\n  shape b rect size=2x2 fill=o\nend\ngrid at=(0,0)\n o o\nend`);
  assert.equal(r.errors.length, 0);
  assert.equal(r.commands[0].pos[2], "#1b1325");
  assert.equal(r.commands[1].children?.length, 1);
  assert.equal(r.commands[2].rows?.length, 1);
  const bad = parseScript("group a\n shape b rect size=1x1");
  assert.match(bad.errors[0].format(), /no `end`/);
  assert.equal(parseScript("shape a rect at=(canvas.center + (1, 2))").commands[0].kv.get("at"), "(canvas.center + (1, 2))");
});

test("suggest finds close names", () => {
  assert.deepEqual(suggest("elipse", ["ellipse", "rect", "line"]), ["ellipse"]);
  assert.deepEqual(suggest("zzz", ["ellipse"]), []);
});
