// Micro-benchmarks for the hot paths an agent hits every turn: apply (parse + execute + receipt,
// which includes a full render and two lint passes), render, lint, inspect, view.
import { Session } from "../src/session.js";
import { render } from "../src/core/render.js";
import { lint } from "../src/perception/lint.js";
import { describe } from "../src/perception/describe.js";
import { view } from "../src/render/views.js";
import { inspectRegion, regionFor } from "../src/perception/grid.js";

function scene(size: number, parts: number): string {
  const lines = [`canvas pixel ${size}x${size}`, "palette ramp a base=#d9a066 steps=5", "palette ramp b base=#3f5fa8 steps=5", "palette color o #1b1325", "group g"];
  for (let i = 0; i < parts; i++) {
    const w = 4 + ((i * 7) % (size / 4)), h = 4 + ((i * 5) % (size / 4));
    const x = (i * 13) % (size - w), y = (i * 17) % (size - h);
    lines.push(`  shape p${i} ${i % 2 ? "ellipse" : "rect"} size=${w}x${h} at=(${x},${y}) fill=${i % 3 ? "a" : "b"}`);
  }
  lines.push("end", "shade g light=top_left", "outline g color=o mode=selective");
  return lines.join("\n");
}

function time(label: string, n: number, fn: () => void) {
  fn(); // warm
  const t = performance.now();
  for (let i = 0; i < n; i++) fn();
  const ms = (performance.now() - t) / n;
  console.log(`${label.padEnd(44)} ${ms.toFixed(2).padStart(8)} ms`);
}

const sizes = (process.env.BENCH_SIZES ?? "32,64,128,256,512,1024,2048").split(",").map(Number);
for (const size of sizes) {
  const parts = Math.min(400, Math.round(size / 2 + 10));
  console.log(`\n== ${size}x${size}, ${parts} parts`);
  const s = new Session();
  const src = scene(size, parts);
  time("apply full scene (fresh session)", size >= 1024 ? 1 : 5, () => { new Session().apply(src); });
  s.apply(src);
  time("render (uncached, after touch)", size >= 1024 ? 2 : 10, () => { s.doc.touch(); render(s.doc); });
  time("render (cached)", 1000, () => { render(s.doc); });
  time("lint (all rules)", size >= 1024 ? 2 : 10, () => { s.doc.touch(); lint(s.doc); });
  time("apply: 1 pixel edit (incl. receipt + lint delta)", size >= 1024 ? 3 : 10, () => { s.apply("set (1,1)=a.3"); });
  time("apply: 16x16 grid write", size >= 1024 ? 3 : 10, () => { s.apply("grid at=(0,0)\n" + Array.from({ length: 16 }, () => Array(16).fill("a2").join(" ")).join("\n") + "\nend"); });
  time("describe", 10, () => { describe(s.doc); });
  time("inspect 32x32 keyed", 10, () => { inspectRegion(s.doc, regionFor(s.doc, { x0: 0, y0: 0, x1: 31, y1: 31 })); });
  if (size <= 128) time("view zoom (budget 1200)", 5, () => { view(s.doc, { kind: "zoom", region: { x0: 0, y0: 0, x1: Math.min(size, 64) - 1, y1: Math.min(size, 64) - 1 } }); });
}
