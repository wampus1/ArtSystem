import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { render } from "../src/core/render.js";
import { lint } from "../src/perception/lint.js";

const base = "canvas pixel 64x48\npalette ramp a base=#b04a5a steps=6\npalette ramp g base=#4f8f5a steps=5\npalette color o #1b1325\n";

test("aa: places in-between tones in notches between materials, never on the silhouette", () => {
  const s = new Session();
  s.apply(base + "group f\n  shape body ellipse size=40x28 at=(2,10) fill=a.3\n  shape leaf polygon points=[(10,4),(30,8),(20,14)] fill=g.4\nend\noutline f color=o");
  const before = render(s.doc).canvas.data.slice();
  s.apply("aa f");
  const after = render(s.doc).canvas.data;
  const W = 64;
  let changed = 0;
  for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) {
    changed++;
    const x = i % W, y = (i - x) / W;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) assert.notEqual(before[(y + dy) * W + x + dx], 0, "AA must not touch silhouette pixels");
    assert.notEqual(before[i], s.doc.palette.resolve("o"), "AA must not recolor the outline");
  }
  assert.ok(changed > 0 && changed < 30, `sparse AA (${changed} px)`);
  assert.match(s.apply("aa f edges=outer").text, /needs against=/);
});

test("shade dither=true: checker transitions on big forms, not on small ones; dots are not orphan warnings", () => {
  const s = new Session();
  s.apply(base + "shape big ellipse size=40x30 at=(2,2) fill=a\nshape small ellipse size=8x6 at=(50,2) fill=a\nshade big light=top_left dither=true\nshade small light=top_left dither=true");
  const d = render(s.doc).canvas.data, W = 64;
  let checker = 0;
  for (let y = 1; y < 47; y++) for (let x = 1; x < 63; x++) {
    const c = d[y * W + x];
    if (c && d[y * W + x + 1] !== c && d[y * W + x - 1] !== c && d[(y + 1) * W + x + 1] === c && d[(y - 1) * W + x - 1] === c) checker++;
  }
  assert.ok(checker > 5, `dither pattern present (${checker})`);
  assert.ok(!lint(s.doc).some((f) => f.rule === "orphan_pixel" && f.severity === "warn" && f.node === "big"));
});

test("banding and pure_black rules", () => {
  const s = new Session();
  // three parallel tone strips: a.1 | a.3 (1px) | a.5, 12px long
  const rows = Array.from({ length: 12 }, () => "a1 a1 a3 a5 a5").join("\n");
  s.apply(base + "palette color ink #000000\ngrid at=(10,10)\n" + rows + "\nend\nset (40,40)=ink");
  const fs = lint(s.doc);
  assert.ok(fs.some((f) => f.rule === "banding"), JSON.stringify(fs.map((f) => f.id)));
  assert.ok(fs.some((f) => f.rule === "pure_black" && f.severity === "info"));
  // incremental lint keeps banding exact: break the strip, extend it, compare with a full pass
  const ids = (d: typeof s.doc) => lint(d).map((f) => f.id + f.msg).sort();
  for (const cmd of ["set (12,15)=a5", "set (12,15)=a3", "grid at=(10,22)\na1 a1 a3 a5 a5\na1 a1 a3 a5 a5\nend", "set (12,10)=a1"]) {
    s.apply(cmd);
    assert.deepEqual(ids(s.doc), ids(s.doc.clone()), cmd);
  }
});
