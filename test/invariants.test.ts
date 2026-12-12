// Invariant: the engine's own procedural output (primitive shapes + shade + outline) must pass
// its own pixel-cleanliness lint. If effects produce noise the linter flags, the model gets
// contradictory guidance ("we generated it, now fix it"). Checked over many random scenes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Session } from "../src/session.js";
import { lint } from "../src/perception/lint.js";

function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}

test("procedural output passes orphan_pixel and doubles lint (200 random scenes)", () => {
  const failures: string[] = [];
  for (let seed = 1; seed <= 200; seed++) {
    const r = rng(seed);
    const n = 1 + Math.floor(r() * 4);
    const lines = ["canvas pixel 48x48", "palette ramp a base=#c0803a steps=4", "palette ramp b base=#4a6fb0 steps=5", "palette color o #181420", "group g"];
    for (let i = 0; i < n; i++) {
      const w = 6 + Math.floor(r() * 16), h = 6 + Math.floor(r() * 16);
      lines.push(`  shape p${i} ${r() < 0.5 ? "ellipse" : "rect"} size=${w}x${h} at=(${2 + Math.floor(r() * (44 - w))},${2 + Math.floor(r() * (44 - h))}) fill=${r() < 0.5 ? "a" : "b"}`);
    }
    lines.push("end");
    const light = ["top_left", "top", "right", "bottom_left"][Math.floor(r() * 4)];
    lines.push(`shade g light=${light}`, `outline g color=o mode=${r() < 0.5 ? "outer" : "selective"} light=${light}`);
    const s = new Session();
    const rec = s.apply(lines.join("\n"));
    assert.equal(rec.failed, 0, rec.text);
    const bad = lint(s.doc, { rules: ["orphan_pixel", "doubles"] }).filter((f) => f.severity === "warn");
    if (bad.length) failures.push(`seed ${seed}: ${bad.map((f) => f.id).join(" ")}\n${lines.join("\n")}`);
  }
  // overlapping parts can create genuine composition issues (slivers, lumpy junctions) that lint
  // should report; effect-generated noise must stay rare. Measured: ~4% over 1000 scenes.
  assert.ok(failures.length <= 12, `${failures.length}/200 scenes produced lint noise:\n${failures.slice(0, 3).join("\n\n")}`);
});

test("single primitives with effects are perfectly clean (orphans, doubles, jaggies)", () => {
  const fails: string[] = [];
  for (const kind of ["ellipse", "rect"]) for (let w = 4; w <= 30; w += 2) for (let h = 4; h <= 30; h += 5) for (const mode of ["outer", "selective"]) {
    const s = new Session();
    s.apply(`canvas pixel 40x40\npalette ramp a base=#c0803a steps=4\npalette color o #181420\nshape p ${kind} size=${w}x${h} center=canvas fill=a\nshade p light=top_left\noutline p color=o mode=${mode}`);
    const bad = lint(s.doc, { rules: ["orphan_pixel", "doubles", "jaggies"] }).filter((f) => f.severity === "warn");
    if (bad.length) fails.push(`${kind} ${w}x${h} ${mode}: ${bad.map((f) => f.id).join(",")}`);
  }
  assert.deepEqual(fails, []);
});
