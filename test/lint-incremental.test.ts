// Incremental lint must agree exactly with a from-scratch full pass, whatever the edits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { lint, lintStats } from "../src/perception/lint.js";
import { render } from "../src/core/render.js";

function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

test("incremental render + lint == from-scratch render + lint after random edits (60 scenes x 12 edits)", () => {
  let checked = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const R = rng(seed), size = 48 + Math.floor(R() * 48);
    const s = new Session();
    const lines = [`canvas pixel ${size}x${size}`, "palette ramp a base=#c0803a steps=4", "palette ramp b base=#4a6fb0 steps=5", "palette color o #181420", "group g"];
    const parts = 2 + Math.floor(R() * 6);
    for (let i = 0; i < parts; i++) {
      const w = 4 + Math.floor(R() * 20), h = 4 + Math.floor(R() * 20);
      lines.push(`  shape p${i} ${R() < 0.5 ? "ellipse" : "rect"} size=${w}x${h} at=(${Math.floor(R() * (size - w))},${Math.floor(R() * (size - h))}) fill=${R() < 0.5 ? "a" : "b"}`);
    }
    lines.push("end", "shade g light=top_left", "outline g color=o mode=selective");
    lines.push(`shape stroke line from=(${Math.floor(R() * size)},${Math.floor(R() * size)}) to=(${Math.floor(R() * size)},${Math.floor(R() * size)}) color=o`);
    s.apply(lines.join("\n"));
    lint(s.doc);
    for (let e = 0; e < 12; e++) {
      const keys = ["a1", "a2", "a3", "b2", "b4", "o", "."];
      const k = () => keys[Math.floor(R() * keys.length)];
      const x = Math.floor(R() * (size - 6)), y = Math.floor(R() * (size - 6));
      let cmd: string;
      const t = R();
      if (t < 0.5) cmd = `set (${x},${y})=${k()}`;
      else if (t < 0.8) cmd = `draw line from=(${x},${y}) to=(${Math.min(size - 1, x + Math.floor(R() * 30))},${Math.min(size - 1, y + Math.floor(R() * 12))}) color=${k()}`;
      else cmd = `grid at=(${x},${y})\n${Array.from({ length: 4 }, () => Array.from({ length: 4 }, k).join(" ")).join("\n")}\nend`;
      s.apply(cmd);
      const rc = render(s.doc), rf = render(s.doc.clone());
      assert.ok(Buffer.from(rc.canvas.data).equals(Buffer.from(rf.canvas.data)), `cached render differs from fresh render: seed ${seed} edit ${e}`);
      assert.ok(Buffer.from(rc.owner.buffer).equals(Buffer.from(rf.owner.buffer)), `cached owners differ: seed ${seed} edit ${e}`);
      const inc = lint(s.doc).map((f) => `${f.id}|${f.msg}|${f.node}`).sort();
      const fresh = lint(s.doc.clone()).map((f) => `${f.id}|${f.msg}|${f.node}`).sort(); // clone has no cache: full pass
      assert.deepEqual(inc, fresh, `seed ${seed} edit ${e}: ${cmd}`);
      checked++;
    }
  }
  assert.ok(lintStats.incremental > checked / 2, `incremental path used (${lintStats.incremental} of ${checked})`);
});
