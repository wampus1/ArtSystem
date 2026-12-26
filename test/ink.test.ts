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
import { readSculpt, stillPose, V3 } from "../src/core/sculpt.js";
import { helpText } from "../src/script/help.js";
import { authorEye } from "../src/mesh/tune.js";
import { plainPerson } from "../src/perception/person.js";
import { sculptProps } from "../src/core/sculptnode.js";
import { decodeLegend } from "../src/core/sprite.js";
import { lostIn, lostText } from "../src/render/lost.js";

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
test("into 3D: a leaf blade keeps both halves, whoever looks and wherever it stands", () => {
  for (const yaw of [0, 45, 90]) { const m = model(make("  joint hip (0,20,0)\n  part p\n    a blade (hip,0,0,0) (hip,0,14,0) (hip,0,30,0) w=6", `yaw=${yaw} pitch=0`)), a = ((90 - yaw) * Math.PI) / 180;
    const wide = (k: number) => { const p = inkShot(m, 80, 80, { at: [90 * Math.cos(a) * k, 35, 90 * Math.sin(a) * k], to: [0, 35, 0], fov: 40 }, { line: false }); let most = 0; for (let y = 0; y < 80; y++) { let n = 0; for (let x = 0; x < 80; x++) if (p[(y * 80 + x) * 4] !== 70) n++; most = Math.max(most, n); } return most; };
    assert.ok(wide(1) >= 12 && Math.abs(wide(1) - wide(-1)) <= 2, `yaw ${yaw}: ${wide(1)} and ${wide(-1)} wide`); }
});
test("into 3D: tufts that stand off make an outline, what lies flat costs nothing", () => {
  const body = "  joint hip (0,30,0)\n  part p\n    a ball (hip,0,0,0,14)\n", m0 = model(make(body)), up = model(make(body + "    c coat on=a len=7 w=1.6 step=3 dir=(0,1,0) lift=0.8"));
  assert.ok(up.tris > m0.tris + 40 && up.tris < m0.tris + 1100, `${m0.tris} to ${up.tris}`); assert.ok(up.hi[1] > m0.hi[1] + 0.5, `${m0.hi[1]} to ${up.hi[1]}`);
});
test("into 3D: light falls through thin things, and their two sides are alike", () => {
  const V: V3 = [0, 0, 1], L = stage(V), back = L.map((v) => -v) as V3; assert.ok(inkLight(back, L, V, 1, 1, INK.thin) > inkLight(back, L, V, 1, 1, INK.cloth) + 0.1);
});
test("view pixels says in words what the model lost, and names its line", () => {
  const legend = make(BODY), n = [...legend.doc.nodes.values()].find((q) => q.props.sculpt)!, W = 12, H = 12, flat = Array.from({ length: H }, (_, y) => (y < 6 ? "a".repeat(W) : "m".repeat(W))), row = new Int16Array(W * H).fill(-1), dark = new Uint8Array(W * H).fill(1); row.fill(0, 0, 6 * W);
  const group = (c: string) => legend.doc.palette.entry(legend.doc.palette.resolve(decodeLegend(n.props.legend).get(c)!.color))!.group, one = { name: "BEHIND", row, dark }, l = lostIn(legend.doc, n.props.legend, W, H, flat, { ...one, dark: new Uint8Array(W * H) }, [one], [group("a")]);
  const t = lostText(l, readSculpt(n.props)!); assert.match(t, /"m" \(body: ball\) has 72 pixels in the sprite and 0/); assert.match(t, /"a" \(body: limb\) is 100% in its darkest color BEHIND/); assert.ok(l.gone > 0.2);
  assert.match(view(legend.doc, { kind: "pixels", budget: 1500 } as never).note, /Counted against the sprite|LOST ON THE WAY/);
});
test("a marker color is not a dark line: the receipt says so", () => {
  const s = new Session(), t = s.apply("canvas 48x48\nsculpt thing size=48x48 a=#8a6a4a k=#ff00ff!\n  joint hip (0,20,0)\n  part p\n    a ball (hip,10)\n    k line (hip,-4,0,10) (hip,4,0,10)\nend").text; assert.match(t, /"k" is pure magenta[^\n]*groove/);
});
test("the ramps of a model are set by its sprite: as dark and as light as there", () => {
  const s = make(BODY, "yaw=20 pitch=10"), n = [...s.doc.nodes.values()].find((q) => q.props.sculpt)!, m = model(s), S = readSculpt(n.props)!, N = 128, row = new Int16Array(N * N).fill(-1), p = inkShot(m, N, N, authorEye(m, S, 0.52 * Math.hypot(...m.hi.map((v, i) => v - m.lo[i]))), { line: false, seen: { row, dark: new Uint8Array(N * N) } });
  const pose = sculptProps(s.doc, n.props, stillPose(), S).r, legend = decodeLegend(n.props.legend), g = s.doc.palette.entry(s.doc.palette.resolve(legend.get("a")!.color))!.group, steps = s.doc.palette.ramps.get(g)!.indices, lut = s.doc.palette.lut(), lum = (c: ArrayLike<number>, i: number) => 0.3 * c[i] + 0.55 * c[i + 1] + 0.15 * c[i + 2];
  const A: number[] = [], B: number[] = []; pose.rows.forEach((r, y) => { for (let x = 0; x < S.w; x++) if (r[x] === "a") A.push(lum(lut, steps[+pose.tones[y * S.w + x]] * 4)); }); row.forEach((r, i) => { if (r >= 0 && m.ink.groups[r] === g) B.push(lum(p, i * 4)); });
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length, wide = (l: number[]) => { const k = mean(l); return Math.sqrt(mean(l.map((v) => (v - k) ** 2))); };
  assert.ok(Math.abs(mean(A) - mean(B)) < 12, `mean ${mean(A)} and ${mean(B)}`); assert.ok(wide(B) > 0.8 * wide(A), `spread ${wide(A)} and ${wide(B)}`);
});
test("what breaks through a garment in small islands goes back under it, an arm stays", () => {
  const coat = "\n    c lathe (hip,0,12,0) profile=[(9,0),(9,-26)] thick=1", m = model(make("  joint hip (0,30,0)\n  part p\n    a ball (hip,0,0,0,7,12,7)\n    a ball (hip,-6,0,0,4)" + coat, "yaw=0 pitch=0")), a = model(make("  joint hip (0,30,0)\n  part p\n    a ball (hip,0,0,0,7,12,7)\n    a limb (hip,-4,0,0,3) (hip,-24,0,0,3)" + coat, "yaw=0 pitch=0"));
  assert.ok(m.lo[0] > -9.9, `the bump is under the coat: ${m.lo[0]}`); assert.ok(a.lo[0] < -22, `the arm is still there: ${a.lo[0]}`);
});
test("a person from tubes and balls is called a dummy, one from the forms for people is not", () => {
  const J = "  joint hip (0,30,0)\n  joint chest (1,44,0) parent=hip\n  joint head (3,60,0) parent=chest\n  joint wrist (6,30,12) parent=chest mirror\n  joint ankle (0,4,5) parent=hip mirror\n", S = (t: string) => readSculpt([...make(J + t).doc.nodes.values()].find((n) => n.props.sculpt)!.props)!;
  const t = plainPerson(S("  part p\n    a limb (hip,7) (chest,8)\n    c ball (head,7)\n    a limb (chest,0,4,7,3) (wrist,2) mirror\n    c limb (hip,0,-2,4,4) (ankle,3) mirror")); assert.match(t ?? "", /DUMMY.*face.*hands.*feet.*LETTER hand/);
  assert.equal(plainPerson(S("  part p\n    a torso (hip,7) (chest,8) (head,0,-8,0,3)\n    c head (head,7) eye=e\n    a hair (head,7)\n    a arm (chest,0,4,7,4) (chest,2,-4,11,3) (wrist,2) mirror\n    c hand (wrist,3) mirror\n    c leg (hip,0,-2,4,5) (hip,2,-14,5,4) (ankle,3) mirror\n    a foot (ankle,3) mirror\n    m panel (hip,8,3,0) shape=[(-2,2),(2,2),(2,-2),(-2,-2)] face=front\n    m shell (chest,2,0,0,9,9,9) on=a")), undefined);
  assert.equal(plainPerson({ ...S("  part p\n    a box (hip,8,8,8)"), joints: [] }), undefined, "a thing is no person");
});
