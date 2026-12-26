import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Session } from "../src/session.js";
import { INK } from "../src/mesh/bake.js";
import { inkLight, stage, TONES } from "../src/mesh/ink.js";
import { mesh, Model } from "../src/mesh/model.js";
import { bundle } from "../src/render/targets.js";
import { inkShot } from "../src/render/inkview.js";
import { view } from "../src/render/views.js";
import { V3 } from "../src/core/sculpt.js";
import { helpText } from "../src/script/help.js";

const make = (lines: string, head = "yaw=45 pitch=30") => { const s = new Session(), r = s.apply(`canvas 96x96\nsculpt den size=96x96 ${head} outline=none a=#8a6a4a c=#4a5f86 m=#c8a040:metal e=#e8f060!\n${lines}\nend`); assert.doesNotMatch(r.text, /FAILED/, r.text); return s; };
const model = (s: Session): Model => mesh(s.doc, [...s.doc.nodes.values()].find((n) => n.props.sculpt)!, {});
const BODY = "  joint hip (0,20,0)\n  joint neck (10,24,0) parent=hip\n  part body\n    a limb (hip,7) (neck,5) blend=2\n    m ball (neck,4,2,0,6)\n    c box (-6,8,0,4,4,4)\n    e dot (neck,9,4,3)";
const eye = (deg: number): { at: V3; to: V3; fov: number } => { const a = (deg * Math.PI) / 180; return { at: [70 * Math.cos(a), 34, 70 * Math.sin(a)], to: [2, 18, 0], fov: 40 }; };

test("ink map: sizes in the last row, one ramp per material, kinds as the finish says", () => {
  const k = model(make(BODY)).ink, at = (x: number, y: number) => [...k.px.subarray((y * k.w + x) * 4, (y * k.w + x) * 4 + 4)], last = k.h - 1, two = (x: number) => at(x, last)[0] * 256 + at(x, last)[1];
  assert.deepEqual([two(0), two(1), two(2)], [k.W, k.H, k.rows]); assert.equal(k.w, Math.max(TONES, 2 * k.W)); assert.equal(k.h, k.H + k.rows + 1); assert.equal(at(0, last)[2], 255, "the light on a creature turns with who looks");
  const kinds = new Set<number>(); for (let y = 0; y < k.H; y++) for (let x = 0; x < k.W; x++) { const c = at(k.W + x, y); assert.ok(c[0] < k.rows); kinds.add(c[2]); } for (const w of [INK.metal, INK.plain, 0]) assert.ok(kinds.has(w), `kind ${w} in ${[...kinds]}`);
  for (let r = 0; r < k.rows; r++) { const l = Array.from({ length: TONES }, (_, x) => { const c = at(x, k.H + r); return 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2]; }); assert.ok(l.every((v, i) => !i || v >= l[i - 1] - 1), "a ramp goes from dark to light"); }
});
test("ink map: a place keeps its light while somebody walks about in it", () => {
  const k = model(make("  part p\n    a box (0,10,0,30,10,30)", "place=true")).ink; assert.equal(k.px[(k.h - 1) * k.w * 4 + 2], 0);
});
test("ink light: from every side a sprite's light is in front of the viewer, a shadow darkens, metal glints", () => {
  for (let a = 0; a < 360; a += 30) { const V: V3 = [Math.cos(a), 0, Math.sin(a)]; const L = stage(V); assert.ok(Math.abs(Math.hypot(...L) - 1) < 1e-9 && L[0] * V[0] + L[2] * V[2] > 0.5 && L[1] > 0.5); }
  const V: V3 = [0, 0, 1], L = stage(V); for (const c of Object.values(INK)) if (c) { const up = inkLight(L, L, V, 1, 1, c), sh = inkLight(L, L, V, 1, 0, c); assert.ok(up >= sh && Number.isFinite(up)); }
  const h: V3 = [L[0], L[1], L[2] + 1], n = Math.hypot(...h), H = h.map((v) => v / n) as V3; assert.ok(inkLight(H, L, V, 1, 1, INK.metal) - inkLight(L, L, V, 1, 1, INK.metal) > 0.15);
});
test("ink picture: only colors of the ramps and the line, and no side sinks into black", () => {
  const m = model(make(BODY)), k = m.ink, ok = new Set(["28,20,38", "70,74,92"]); for (let r = 0; r < k.rows; r++) for (let x = 0; x < TONES; x++) ok.add([...k.px.subarray(((k.H + r) * k.w + x) * 4, ((k.H + r) * k.w + x) * 4 + 3)].join());
  const mean = [0, 60, 120, 180, 240, 300].map((a) => { const p = inkShot(m, 80, 80, eye(a), { sun: [0.5, 0.7, 0.5], follow: 0.75, line: false }); let s = 0, n = 0; for (let i = 0; i < p.length; i += 4) { const c = [...p.subarray(i, i + 3)].join(); assert.ok(ok.has(c), `${c} is in no ramp`); if (c !== "70,74,92") { s += p[i + 1]; n++; } } assert.ok(n > 300); return s / n; });
  assert.ok(Math.min(...mean) > 0.6 * Math.max(...mean), mean.map(Math.round).join()); const e = eye(30); assert.deepEqual(inkShot(m, 60, 60, e), inkShot(m, 60, 60, e));
  // close by, with corners behind the eye, nothing is left out
  const w = model(make("  part p\n    a box (0,0,0,40,2,40)", "place=true")), p = inkShot(w, 40, 40, { at: [0, 12, 0], to: [30, 0, 0], fov: 70 }, { sun: [0.4, 0.8, 0.3], follow: 0, line: false }); assert.notEqual([...p.subarray((39 * 40 + 20) * 4, (39 * 40 + 20) * 4 + 3)].join(), "70,74,92");
});
test("ink export: map in the .glb with tangents, beside it for Godot, not with baked light", () => {
  const dir = mkdtempSync(join(tmpdir(), "ink-")), s = make(BODY), json = (f: string) => { const b = readFileSync(join(dir, f)); return JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12))); };
  bundle(s.doc, { target: "glb", dir, name: "a", ink: true }); const j = json("a.glb"); assert.ok(existsSync(join(dir, "artsystem-ink.js"))); assert.ok(!existsSync(join(dir, "artsystem-pixels.js"))); assert.ok(j.materials.every((q: any) => j.textures[q.extras.ink])); assert.ok(j.meshes.every((q: any) => q.primitives.every((p: any) => p.attributes.TANGENT !== undefined)));
  bundle(s.doc, { target: "glb", dir, name: "plain" }); assert.ok(!JSON.stringify(json("plain.glb")).includes('"ink"'), "nobody pays who did not ask");
  bundle(s.doc, { target: "glb", dir, name: "b", pixels: true, light: "baked" }); assert.ok(!JSON.stringify(json("b.glb")).includes('"ink"')); assert.throws(() => bundle(s.doc, { target: "glb", dir, name: "c", ink: true, light: "baked" }), /one of the two/);
  writeFileSync(join(dir, "project.godot"), ""); bundle(s.doc, { target: "glb", dir, name: "g", pixels: true }); for (const f of ["g_ink.png", "g_ink.png.import", "artsystem_ink.gd", "artsystem_pixels.gd"]) assert.ok(existsSync(join(dir, f)), f); assert.match(readFileSync(join(dir, "g_ink.png.import"), "utf8"), /mipmaps\/generate=false/);
});
test("ink: preview puts the sprite beside the model, help tells how, all three versions share their numbers", () => {
  const v = view(make(BODY).doc, { kind: "pixels", budget: 900 }); assert.match(v.note, /flat sprite/); const h = helpText("ink"); assert.match(h, /follow/); assert.doesNotMatch(h, /=#[0-9a-f]{6}|((-?\d+,){3})/);
  const src = ["runtime/artsystem-ink.js", "runtime/artsystem_ink.gd", "src/mesh/ink.ts", "src/render/inkview.ts"].map((f) => readFileSync(f, "utf8").replace(/\b0\./g, ".")); for (const f of src.slice(0, 3)) for (const k of [".35 + .65", ".3 + .7", ".62 *", "1.45", "18", "24", "60"]) assert.ok(f.includes(k), k); for (const f of [src[0], src[1], src[3]]) for (const k of ["-1.3 *", "14", "2.4"]) assert.ok(f.includes(k), k);
});
