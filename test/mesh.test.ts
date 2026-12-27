import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Session } from "../src/session.js";
import { mesh, MeshOptions, Model } from "../src/mesh/model.js";
import { glb } from "../src/mesh/write.js";
import { pixelShot, posed, shot } from "../src/render/meshview.js";
import { bundle } from "../src/render/targets.js";
import { view } from "../src/render/views.js";
import { V3 } from "../src/core/sculpt.js";
import { helpText } from "../src/script/help.js";

const INK = "a=#8a6a4a b=#b0a890 m=#c8a040:metal r=#4a5f86 e=#e8f060! w=#a0d0e0";
const make = (lines: string, more = "", head = "yaw=45 pitch=30") => { const s = new Session(), r = s.apply(`canvas 96x96\nsculpt den size=96x96 ${head} outline=none ${INK}\n${lines}\nend\n${more}`); assert.doesNotMatch(r.text, /FAILED/, r.text); return s; };
const model = (s: Session, o: MeshOptions = {}) => mesh(s.doc, [...s.doc.nodes.values()].find((n) => n.props.sculpt)!, o);
const read = (b: Buffer) => { assert.equal(b.toString("latin1", 0, 4), "glTF"); assert.equal(b.readUInt32LE(8), b.length); const n = b.readUInt32LE(12); return JSON.parse(b.toString("utf8", 20, 20 + n)); };
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const volume = (m: Model) => m.parts.reduce((s, p) => s + p.tris.reduce((q, t) => q + dot(p.pos[t[0]], cross(p.pos[t[1]], p.pos[t[2]])) / 6, 0), 0);
const BODY = "  joint hip (0,20,0)\n  joint neck (10,24,0) parent=hip\n  joint tail (-10,20,0) parent=hip\n  part body\n    a limb (hip,7) (neck,5) blend=2\n    a ball (neck,4,2,0,6) blend=2\n    a limb (hip,5) (tail,3) (tail,-8,4,0,1.5) blend=2\n    e dot (neck,9,4,3)";

test("a box is twelve triangles, closed, with its faces outward and its true size", () => {
  const m = model(make("  part p\n    a box (0,10,0,8,10,6)")); assert.equal(m.tris, 12); assert.ok(Math.abs(volume(m) - 16 * 20 * 12) < 40, `${volume(m)}`);
  assert.deepEqual([...m.lo, ...m.hi].map(Math.round), [-8, 0, -6, 8, 20, 6]);
  const tall = model(make("  part p\n    a box (0,10,0,8,10,6)"), { height: 2 }); assert.ok(Math.abs((tall.hi[1] - tall.lo[1]) * tall.unit - 2) < 1e-6);
  // texels are square and whole: 16 x 20 of them on the broad side
  const p = m.parts[0], t = p.tris.find((q) => Math.abs(p.nor[q[0]][2]) > 0.9)!, d = [1, 2].map((k) => [Math.abs(p.uv[t[k]][0] - p.uv[t[0]][0]) * m.tex.w, Math.abs(p.uv[t[k]][1] - p.uv[t[0]][1]) * m.tex.h]); assert.ok(d.flat().every((v) => [0, 16, 20].some((w) => Math.abs(v - w) < 1e-6)), JSON.stringify(d));
});

test("melted flesh is one closed skin near its true form, and a limit is kept", () => {
  const m = model(make("  part p\n    a ball (0,12,0,10)")), v = (4 / 3) * Math.PI * 1000; assert.ok(Math.abs(volume(m) - v) < v * 0.06, `${volume(m)}`); for (const p of m.parts) for (const q of p.pos) assert.ok(Math.abs(Math.hypot(q[0], q[1] - 12, q[2]) - 10) < 0.6);
  for (const p of m.parts) for (const t of p.tris) { const n = cross(sub(p.pos[t[1]], p.pos[t[0]]), sub(p.pos[t[2]], p.pos[t[0]])); assert.ok(dot(n, sub(p.pos[t[0]], [0, 12, 0])) > 0, "a face looks inward"); }
  const few = model(make("  part p\n    a ball (0,12,0,10)"), { tris: 90 }); assert.ok(few.tris <= 90 && few.tris >= 20, `${few.tris}`);
});

test("what nobody can see is left out, and faces in one plane come apart", () => {
  const m = model(make("  part p\n    a box (0,10,0,8,10,6)\n    b box (0,10,0,2,2,2)")); assert.equal(m.tris, 12);
  const q = model(make("  part p\n    a box (0,10,0,8,10,6)\n    b box (0,10,3,4,4,3)")), z = q.parts.flatMap((p) => p.pos.map((v) => v[2])).filter((v) => v > 5.9); assert.ok(Math.max(...z) - Math.min(...z) > 0.03 && Math.max(...z) - Math.min(...z) < 0.3, "the later form lies in front by a hair");
});

test("a creature is skinned: weights add up, bones have names, clips move them and loops close", () => {
  const s = make(BODY, "pose den up neck=(0,0,30) tail=(0,0,-20)\npose den down neck=(0,0,-20)\nanim den nod frames=6 fps=12\n  0 up\n  3 down\nend", "yaw=0 pitch=0"), m = model(s); assert.ok(m.skinned); assert.deepEqual(m.bones.map((b) => b.name), ["den", "hip", "neck", "tail"]);
  for (const p of m.parts) for (let i = 0; i < p.pos.length; i++) { assert.equal(p.weights.subarray(i * 4, i * 4 + 4).reduce((a, b) => a + b, 0), 255); for (let k = 0; k < 4; k++) assert.ok(p.joints[i * 4 + k] < m.bones.length); }
  const c = m.clips.find((q) => q.name === "nod")!; assert.ok(c.loop); assert.equal(c.times.length, 7); assert.ok(Math.abs(c.seconds - 0.5) < 1e-9); for (const t of c.tracks) assert.deepEqual(t.r[0], t.r[6]);
  const a = posed(m, "up")[2], b = posed(m, "down")[2]; assert.ok(Math.hypot(...sub(a.r[0], b.r[0])) > 0.5); assert.deepEqual(m.clips.filter((q) => q.pose).map((q) => q.name).sort(), ["down", "up"]);
  const j = read(glb(m)); assert.equal(j.skins[0].joints.length, 4); assert.deepEqual(j.animations.map((q: { name: string }) => q.name).sort(), ["down", "nod", "up"]); assert.ok(read(glb(m, { godot: true })).animations.some((q: { name: string }) => q.name === "nod-loop"));
  // a pupil of one texel is there on its side
  let yellow = 0; for (let k = 0; k < m.tex.color.length; k += 4) if (m.tex.color[k] === 0xe8 && m.tex.color[k + 1] === 0xf0 && m.tex.color[k + 2] === 0x60) yellow++; assert.ok(yellow >= 1);
});

test("things that move stiffly stay stiff; lamps, glass and glow come along", () => {
  const s = make("  part base\n    a box (0,2,0,10,2,10)\n  joint lid (-10,4,0)\n  part top\n    b box (lid,10,1,0,10,1,10)\n    m ball (lid,18,3,0,1.5)\n  part pane\n    w box (0,12,-9,6,4,0.5) clear\n  light lamp color=#ffc080 at=(0,16,0) power=1 reach=30", "pose den open lid=(0,0,70)\nanim den lift frames=5 fps=10 mode=once\n  0 rest\n  4 open\nend", "yaw=30 pitch=20 room=4"), m = model(s, { split: true }); assert.equal(m.skinned, false);
  const j = read(glb(m)); assert.ok(j.nodes.some((n: { name: string; mesh?: number }) => n.name === "lid" && n.mesh !== undefined)); assert.ok(j.materials.some((q: { alphaMode?: string }) => q.alphaMode === "BLEND")); assert.equal(j.extensions.KHR_lights_punctual.lights.length, 1); assert.equal(m.clips.find((c) => c.name === "lift")!.loop, false);
  const b = model(s, { light: "baked" }); assert.ok(b.unlit && !b.lamps.length); assert.ok(read(glb(b)).extensionsUsed.includes("KHR_materials_unlit"));
});

test("both ways to face give faces that look outward in the file", () => {
  for (const right of ["", " right"]) { const s = make(BODY, "", `yaw=0 pitch=0${right}`), m = model(s), b = glb(m), j = read(b), at = 28 + b.readUInt32LE(12), get = (i: number) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], T = a.componentType === 5126 ? 4 : 2, n = a.count * (a.type === "VEC3" ? 3 : 1); return Array.from({ length: n }, (_, k) => (T === 4 ? b.readFloatLE(at + v.byteOffset + k * 4) : b.readUInt16LE(at + v.byteOffset + k * 2))); };
    const p = j.meshes[0].primitives[0], pos = get(p.attributes.POSITION), ix = get(p.indices), V = (i: number): V3 => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]; let vol = 0; for (let k = 0; k < ix.length; k += 3) vol += dot(V(ix[k]), cross(V(ix[k + 1]), V(ix[k + 2]))) / 6; assert.ok(vol > 0, `turned inside out${right}`); }
});

test("files: levels of detail, collision, Godot, and clear words where it can't work", () => {
  const dir = mkdtempSync(join(tmpdir(), "mesh-")), s = make(BODY), r = bundle(s.doc, { target: "glb", dir, name: "beast", lod: 2, collision: true }); for (const f of ["beast.glb", "beast_lod1.glb", "beast_lod2.glb", "beast_collision.glb"]) assert.ok(existsSync(join(dir, f)), f); assert.match(r.text, /triangles.*draw call.*texels per metre/);
  const count = (f: string) => { const j = read(readFileSync(join(dir, f))); return j.meshes[0].primitives.reduce((a: number, p: { indices: number }) => a + j.accessors[p.indices].count / 3, 0); }; assert.ok(count("beast_lod1.glb") < count("beast.glb") * 0.5 && count("beast_lod2.glb") < count("beast_lod1.glb"));
  writeFileSync(join(dir, "project.godot"), ""); bundle(s.doc, { target: "glb", dir, name: "b", collision: true }); assert.ok(read(readFileSync(join(dir, "b.glb"))).nodes.some((n: { name: string }) => /^den-(conv)?colonly$/.test(n.name)));
  const flat = new Session(); flat.apply("canvas 16x16\npalette color red #c03030\nshape a rect 4x4 at=(2,2) fill=red"); assert.throws(() => bundle(flat.doc, { target: "glb", dir, name: "x" }), /needs a sculpt/); assert.throws(() => bundle(s.doc, { target: "json", dir, name: "x", tris: 100 }), /target=glb/); assert.throws(() => bundle(s.doc, { target: "glb", dir, name: "x", dirs: "4" }), /flat pictures/);
});

test("the view shows it and says what it costs; help explains it without a recipe", () => {
  const v = view(make(BODY).doc, { kind: "mesh", budget: 900 }); assert.ok(v.width > 600); assert.match(v.note, /triangles/); const h = helpText("3d"); assert.match(h, /target=glb/); assert.doesNotMatch(h, /=#[0-9a-f]{6}|((-?\d+,){3})/);
});

test("3D pixels: the runtime comes along, belongs to a .glb, and the view shows it", () => {
  const dir = mkdtempSync(join(tmpdir(), "px-")), s = make(BODY), r = bundle(s.doc, { target: "glb", dir, name: "beast", pixels: true }); assert.ok(existsSync(join(dir, "artsystem-pixels.js")) && existsSync(join(dir, "beast.glb"))); assert.match(r.text, /help pixels3d/); assert.ok(!existsSync(join(dir, "artsystem_pixels.gd")));
  const sub = join(dir, "art"); mkdirSync(sub); writeFileSync(join(dir, "project.godot"), ""); bundle(s.doc, { target: "glb", dir: sub, name: "b", pixels: true }); assert.ok(existsSync(join(dir, "artsystem_pixels.gd")), "one copy at the root of the project"); assert.throws(() => bundle(s.doc, { target: "json", dir, name: "x", pixels: true }), /target=glb/);
  const v = view(s.doc, { kind: "pixels", budget: 900 }); assert.match(v.note, /3D pixels|pixels=true/); const h = helpText("pixels3d"); assert.match(h, /px\.moving/); assert.doesNotMatch(h, /=#[0-9a-f]{6}|((-?\d+,){3})/);
});

test("3D pixels: few tones, dark lines at edges, no sky touched, the same twice", () => {
  const m = model(make("  part p\n    a box (0,10,0,8,10,6)")), eye = { at: [60, 30, 40] as V3, to: [0, 10, 0] as V3, fov: 48 }, W = 96, H = 72, Z = new Float32Array(W * H), a = shot(m, W, H, eye, { depth: Z }), b = pixelShot(m, W, H, eye, { steps: 8, dither: 0 }), tones = new Set<number>(); let edge = 0;
  for (let i = 0; i < W * H; i++) { if (!Z[i]) { assert.deepEqual([...b.subarray(i * 4, i * 4 + 3)], [...a.subarray(i * 4, i * 4 + 3)]); continue; } tones.add(b[i * 4]); const x = i % W; if (x && !Z[i - 1]) { edge++; assert.ok(b[i * 4 + 1] < a[i * 4 + 1] * 0.75, "the rim is dark"); } }
  assert.ok(edge > 10 && tones.size <= 12, `${edge} rims, ${tones.size} tones`); assert.deepEqual(b, pixelShot(m, W, H, eye, { steps: 8, dither: 0 }));
});
