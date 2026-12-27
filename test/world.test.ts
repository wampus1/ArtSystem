import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Session } from "../src/session.js";
import { mesh, Model } from "../src/mesh/model.js";
import { bundle, shipped } from "../src/render/targets.js";
import { helpText } from "../src/script/help.js";

const make = (lines: string, more = "") => { const s = new Session(), r = s.apply(`canvas 96x96\nsculpt den size=96x96 yaw=45 pitch=20 outline=none a=#8a6a4a b=#b0a890 g=#ffb040:glow\n${lines}\nend\n${more}`); assert.doesNotMatch(r.text, /FAILED/, r.text); return s; };
const model = (s: Session): Model => mesh(s.doc, [...s.doc.nodes.values()].find((n) => n.props.sculpt)!, {});
const json = (f: string) => { const b = readFileSync(f); return JSON.parse(b.toString("utf8", 20, 20 + b.readUInt32LE(12))); };
const out = (s: Session, o: object = {}, godot = false) => { const dir = mkdtempSync(join(tmpdir(), "world-")); if (godot) writeFileSync(join(dir, "project.godot"), ""); const r = bundle(s.doc, { target: "glb", dir, name: "t", height: 2, ...o }); return { dir, text: r.text, j: json(join(dir, "t.glb")) }; };
const load = (f: string) => import(pathToFileURL(resolve(shipped(f))).href);
const still = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } };

// two posts and a beam: a way through that has to stay one
const GATE = "  part gate\n    a box (0,20,-16,3,20,4)\n    a box (0,20,16,3,20,4)\n    b box (0,38,0,3,2,20)";
test("what is solid comes out of the form: walls stop, the way between them stays open", async () => {
  const { j } = out(make(GATE)), solid = j.scenes[0].extras.solid; assert.ok(solid.boxes.length >= 3 && solid.boxes.length < 12, `${solid.boxes.length}`);
  const { Solids } = await load("artsystem-solid.js"), w = new Solids(), me = { r: 0.25, tall: 1.6 }, walk = (x: number) => { let p = { x, y: 0, z: -2 }; for (let i = 0; i < 100; i++) p = w.move(p, { x: 0, z: 0.04 }, me); return p; }; w.add({ ...still, name: "gate", userData: { solid } });
  assert.ok(walk(0).z > 1.9, "through the middle"); assert.ok(walk(0.8).z < 0.1, "not through a post"); assert.equal(w.free(0, 0, 0, me), true); assert.equal(w.free(0.8, 0, 0, me), false);
  const turned = new Solids(); turned.add({ ...still, name: "gate", userData: { solid } }, { at: [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1] }); assert.equal(turned.free(0, 0, 0.8, me), false, "turns with the thing"); assert.equal(turned.free(0.8, 0, 0, me), true);
});
test("what moves takes its solid form along; people are a post; collision=false leaves it out; Godot gets bodies", () => {
  const leaf = "  joint post (0,0,0)\n  joint hinge (0,0,-10) parent=post\n  part frame\n    a box (post,0,20,-12,2,20,2)\n  part leaf\n    b box (hinge,0,20,10,1,18,9)", turn = "pose den ajar hinge=(0,80,0)\nanim den open frames=6\n  0 rest\n  5 ajar\nend", s = make(leaf, turn), { j } = out(s); const p = j.scenes[0].extras.solid.parts ?? []; assert.ok(p.some((q: { node: string }) => q.node === "hinge"), JSON.stringify(p));
  assert.equal(out(s, { collision: false }).j.scenes[0].extras?.solid, undefined); assert.ok(out(s, {}, true).j.nodes.some((n: { name: string }) => /colonly$/.test(n.name)));
});

test("a slope is walked on as a slope, also when it is turned, moved and scaled", async () => {
  // two boards that lie like the roof of a tent, and a flat box beside
  const { j } = out(make("  part tent\n    a panel (0,14,0) shape=[(-30,-14),(0,14),(30,-14)] face=front thick=24 sharp")), solid = j.scenes[0].extras.solid, slope = solid.slopes; assert.ok(slope?.length >= 2 && slope.length < 20, JSON.stringify(slope));
  const { Solids } = await load("artsystem-solid.js"), walk = (at: number[] | undefined, way: number[], from: number[], n: number) => { const w = new Solids(); w.add({ ...still, name: "tent", userData: { solid } }, at ? { at } : {}); const ys: number[] = []; let y = 0; for (let i = 0; i < n; i++) ys.push((y = w.ground(from[0] + way[0] * i, from[1] + way[1] * i, y, { floor: 0, step: 0.35 }))); return ys; };
  const X = Math.max(...solid.boxes.map((b: number[]) => b[3])), Z = Math.max(...solid.boxes.map((b: number[]) => b[5])), along = Z > X ? [0, 1] : [1, 0], L = Math.max(X, Z), run = (at?: number[], turn = false, k = 1) => walk(at, (turn ? [along[1], -along[0]] : along).map((v) => v * 0.01 * k), (turn ? [along[1], -along[0]] : along).map((v) => -v * L * 1.05 * k), Math.floor((L * 2.1) / 0.01)), jump = (l: number[]) => Math.max(...l.slice(1).map((v, i) => Math.abs(v - l[i])));
  const a = run(); assert.ok(Math.max(...a) > 0.4 * L, "gets to the top"); assert.ok(jump(a) < 0.035, `no stairs: ${jump(a)}`);
  const b = run([0, 0, -2, 0, 0, 2, 0, 0, 2, 0, 0, 0, 0, 0, 0, 1], true, 2); assert.ok(Math.abs(Math.max(...b) - 2 * Math.max(...a)) < 0.03); assert.ok(jump(b) < 0.07, `turned: ${jump(b)}`);
});

const BODY = "  joint hip (0,30,0)\n  joint chest (0,50,0) parent=hip\n  joint arm (0,56,12) parent=chest\n  joint hand (0,36,20) parent=arm\n  part body\n    a limb (hip,8) (chest,9) blend=2\n    a ball (chest,0,16,0,7) blend=2\n  part arms\n    b limb (arm,4) (hand,3)\n", SWING = "pose den up arm=(0,0,60)\nanim den walk frames=8\n  0 rest\n  4 up\nend";
test("a blade that only leans on a swinging arm is drawn up to the body; what hovers on purpose is left alone", () => {
  const blade = (part: string) => `${BODY}  joint belt (0,34,13) parent=hip\n  part ${part}\n    a limb (belt,0,4,0,1.2) (belt,-2,-16,0,1.2)`; const m = model(make(blade("blade"), SWING)); assert.ok(m.notes.some((n) => /blade.*drawn up to the figure/.test(n)), m.notes.join("\n")); assert.ok(!model(make(blade("blade float"), SWING)).notes.some((n) => /drawn up/.test(n)));
  assert.ok(!model(make(BODY, SWING)).notes.some((n) => /drawn up|not joined/.test(n)), "a whole body is in order");
});
test("a leg whose knee hangs on the ground point stays one skin", () => {
  const leg = "  joint root (0,0,0)\n  joint hip (0,40,0) parent=root\n  joint spine (0,46,0) parent=hip\n  joint thigh (0,38,4) parent=spine\n  joint knee (2,20,5) parent=root\n  joint foot (0,3,5) parent=root\n  part body\n    a limb (hip,9) (spine,9) blend=2\n    a limb (thigh,6) (knee,4) blend=2\n    a limb (knee,4) (foot,3) blend=2", m = model(make(leg, "pose den low hip.move=(0,-2,0)\nanim den shift frames=4\n  0 rest\n  2 low\nend"));
  const id = new Map<string, number>(), top: number[] = [], find = (i: number): number => (top[i] === i ? i : (top[i] = find(top[i]))); for (const p of m.parts) for (const t of p.tris) { const [a, b, c] = t.map((v) => { const k = p.pos[v].map((q) => q.toFixed(2)).join(); if (!id.has(k)) { id.set(k, top.length); top.push(top.length); } return id.get(k)!; }); top[find(a)] = find(b); top[find(b)] = find(c); } assert.equal(new Set(top.map((_, i) => find(i))).size, 1);
});

test("fire on a joint leaves with the model and moves; a lump that glows is named", async () => {
  const torch = "  joint burn (0,30,0)\n  part stick\n    a limb (0,0,0,2) (0,30,0,2)", fx = "fx flame fire size=12x16 color=[#a03010,#f08020,#ffd060] follow=den.burn", { j, dir, text } = out(make(torch, fx)), n = j.nodes.find((q: { extras?: { fx?: unknown } }) => q.extras?.fx), f = n.extras.fx; assert.ok(existsSync(join(dir, "artsystem-fire.js"))); assert.match(text, /flame \(fire\)/);
  let cells = 0; const seen = new Set<string>(); for (const [, c, k] of f.rows.matchAll(/([.a-j])(\d*)/g)) { cells += +k || 1; seen.add(c); } assert.equal(cells, 12 * 16 * f.frames); assert.ok(seen.has(".") && seen.has("c") && f.colors.length === 3); assert.ok(Math.abs(f.size[1] / 2 - 16 / 32) < 0.06, "as large as the pixels of the sculpt");
  const g = out(make(torch, fx), {}, true); assert.ok(existsSync(join(g.dir, "artsystem_fire.gd"))); assert.match(readFileSync(join(g.dir, "t_fx.gd"), "utf8"), /fx_flame/); assert.ok(g.j.nodes.some((q: { name: string }) => q.name === "fx_flame"));
  assert.ok(model(make("  part torch\n    a limb (0,0,0,2) (0,30,0,2)\n    g ball (0,36,0,3,6,3)")).notes.some((q) => /stand still/.test(q)));
});
test("help for a whole game says what to check, without a recipe", () => { for (const t of ["game3d", "solid", "fire3d"]) { const h = helpText(t); assert.match(h, /world\.check/); assert.match(h, /follow=/); assert.doesNotMatch(h, /=#[0-9a-f]{6}|((-?\d+,){3})/); } });
