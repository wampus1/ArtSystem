import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Session } from "../src/session.js";
import { decodePNG, encodeRGBA } from "../src/render/png.js";
import { render } from "../src/core/render.js";
import { detectUpscale } from "../src/core/importer.js";
import { Overlay } from "../src/core/overlay.js";

const rgbOf = (s: Session) => {
  const r = render(s.doc), lut = s.doc.palette.lut();
  return Array.from(r.canvas.data, (v) => (v ? (lut[v * 4] << 16) | (lut[v * 4 + 1] << 8) | lut[v * 4 + 2] : -1));
};

test("export -> import round-trips exactly (upscale detected, ramps recovered)", () => {
  const src = new Session();
  src.apply(readFileSync("examples/knight.art", "utf8"));
  const dir = mkdtempSync(join(tmpdir(), "artsys-"));
  const file = join(dir, "k.png");
  writeFileSync(file, src.exportPNG(6));
  const s = new Session();
  const rec = s.apply(`canvas pixel 8x8\nimport k file=${file} fit`);
  assert.match(rec.text, /detected 6x upscaling/);
  assert.deepEqual(rgbOf(s), rgbOf(src));
  // the knight's 4-step steel ramp comes back as one ramp
  assert.ok([...s.doc.palette.ramps.values()].some((r) => r.indices.length === 4), s.doc.palette.describe());
});

test("decoder handles RGBA with partial alpha and k-means caps colors", () => {
  const w = 40, h = 30, px = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { px[i * 4] = (i * 7) & 255; px[i * 4 + 1] = (i * 13) & 255; px[i * 4 + 2] = (i * 3) & 255; px[i * 4 + 3] = i % 5 ? 255 : 100; }
  const d = decodePNG(encodeRGBA(w, h, px));
  assert.deepEqual(Buffer.from(d.rgba), Buffer.from(px));
  assert.equal(detectUpscale(d), 1);
  const dir = mkdtempSync(join(tmpdir(), "artsys-"));
  writeFileSync(join(dir, "n.png"), encodeRGBA(w, h, px));
  const s = new Session();
  const r = s.apply(`canvas pixel 40x30\nimport n file=${join(dir, "n.png")} max_colors=16`);
  assert.match(r.text, /reduced to 16/);
  assert.ok(s.doc.palette.size <= 16);
});

test("overlay: tiles, copy-on-write clones, serialization", () => {
  const o = new Overlay();
  for (let y = -20; y < 60; y++) for (let x = -50; x < 50; x++) o.set(x, y, ((x * 7 + y * 3) & 127) + 1);
  const c = o.clone();
  c.set(0, 0, 9); c.delete(-50, -20);
  assert.notEqual(o.get(0, 0), 9);
  assert.ok(o.has(-50, -20));
  const j = JSON.parse(JSON.stringify(o.toJSON()));
  assert.ok(!Array.isArray(j), "large overlays serialize as tiles");
  assert.ok(Overlay.fromJSON(j).equals(o));
  assert.equal(o.clearRect(0, 0, 9, 9) >= 0, true);
  const b = o.bounds()!;
  let mx = Infinity; o.forEach((x) => { mx = Math.min(mx, x); });
  assert.equal(b[0], mx);
});

test("analyze/compare: craft statistics and flags", async () => {
  const { analyze, formatCompare } = await import("../src/perception/analyze.js");
  const s = new Session();
  s.apply("canvas pixel 64x32\npalette ramp a base=#b04a5a steps=5\npalette color o #1b1325\nshape clean ellipse size=28x20 at=(2,4) fill=a\nshade clean light=top_left\noutline clean color=o\nshape noisy rect size=28x20 at=(34,4) fill=a");
  // sprinkle noise into "noisy"
  const pts: string[] = [];
  for (let i = 0; i < 60; i++) pts.push(`(${35 + ((i * 7) % 26)},${5 + ((i * 11) % 18)})=a.${i % 2 ? 0 : 4}`);
  s.apply("set " + pts.join(" "));
  const a = analyze(s.doc, { node: "noisy" }), b = analyze(s.doc, { node: "clean" });
  assert.ok(a.smallClusterPx > b.smallClusterPx);
  assert.ok(b.outlineCoverage > 0.9);
  const txt = formatCompare(a, b, "noisy", "clean");
  assert.match(txt, /tiny clusters|outline/);
});
