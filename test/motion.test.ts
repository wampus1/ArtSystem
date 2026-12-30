import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Session } from "../src/session.js";
import { fxRows, FX_KINDS, Fx } from "../src/core/fx.js";
import { frames } from "../src/render/frames.js";
import { render } from "../src/core/render.js";
import { readSculpt, SAnim, sculptAt, solveJoints } from "../src/core/sculpt.js";
import { cutout } from "../src/render/cutout.js";
import { decodePNG } from "../src/render/png.js";
import { bundle, collect, TARGETS } from "../src/render/targets.js";
import { build, detect, init } from "../src/workflow.js";

const make = (t: string) => { const s = new Session(), r = s.apply(t); assert.equal(r.failed, 0, r.text); return s; };
const BODY = `canvas 72x64
sculpt b size=72x64 yaw=8 pitch=4 room=4 shadow=none a=#a06040 c=#e0d8c0
  joint hip (0,30,0)
  joint thigh (0,27,6) parent=hip
  joint knee (4,15,6) parent=thigh
  joint foot (0,3,6) parent=knee
  chain tail (-8,30,0) (-20,28,0) (-26,34,0) n=4 parent=hip
  part all
    a ball (hip,0,2,0,11,9,8)
    a limb (thigh,6) (knee,4) (foot,3) blend=1
    c ball (foot,3,-1,0,3,2,3) blend=0
    a limb (hip,-6,0,0,3) (tail*,2.4,1.4)
end
`;
const drives = (t: string) => { const s = make(BODY + t), n = s.doc.get(s.doc.find("b")), m = readSculpt(n.props)!, a = Object.values(JSON.parse(n.props.anims) as Record<string, SAnim>)[0]; return { s, n, m, a, at: (f: number) => solveJoints(m, sculptAt(m, a, f)).at }; };

test("a planted foot slides back evenly at ground speed and lifts between", () => {
  const { at, s } = drives("anim b walk frames=16 fps=8\n 0 rest\n step [foot] stride=10 lift=4 duty=0.5\nend"), y = Array.from({ length: 16 }, (_, f) => at(f).get("foot")!.p); const down = y.map((p, f) => ({ p, f })).filter((q) => Math.abs(q.p[1] - Math.min(...y.map((p) => p[1]))) < 0.05);
  assert.ok(down.length >= 7 && down.length <= 10); const st = down.filter((q) => down.some((o) => o.f === q.f + 1)).map((q) => down.find((o) => o.f === q.f + 1)!.p[0] - q.p[0]); assert.ok(Math.max(...st) - Math.min(...st) < 0.2 && Math.max(...st) < 0, st.join());
  assert.ok(Math.max(...y.map((p) => p[1])) - Math.min(...y.map((p) => p[1])) > 3); assert.ok(s.doc);
});
test("a crank pushes a slider through a rod of constant length", () => {
  const { at } = drives("anim b run frames=12 fps=12\n 0 rest\n turn [thigh] turns=1\n slide [tail1] along=(1,0,0) rod=knee\nend"), d = Array.from({ length: 12 }, (_, f) => { const q = at(f), u = q.get("knee")!.p, v = q.get("tail1")!.p; return Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]); }); assert.ok(Math.max(...d) - Math.min(...d) < 0.1, d.join());
});
test("springs lag, keep bone lengths and close the loop", () => {
  const { at } = drives("anim b sway frames=12 fps=12\n 0 rest\n wave [hip] amp=8\n spring [tail*] stiff=0.3 damp=0.3 gravity=0.2\nend"), P = Array.from({ length: 12 }, (_, f) => at(f).get("tail4")!.p), step = P.map((p, i) => Math.hypot(...p.map((v, k) => v - P[(i + 1) % 12][k]))); assert.ok(Math.max(...step) > 0.3); assert.ok(step[11] < 2 * Math.max(...step.slice(0, 11)) + 0.01, "no jump at the seam");
  const L = Array.from({ length: 12 }, (_, f) => { const q = at(f), u = q.get("tail3")!.p, v = q.get("tail4")!.p; return Math.hypot(...u.map((c, k) => c - v[k])); }); assert.ok(Math.max(...L) - Math.min(...L) < 0.05);
});
test("effects loop, stay in their box and are the same every time", () => {
  for (const kind of FX_KINDS) { const q: Fx = { kind, w: 24, h: 20, steps: 5, frames: 12, seed: 3, n: 6, dir: kind === "fall" ? 270 : 90, sway: 1, size: 2, speed: 1, dx: 0, dy: 0 }; if (kind !== "burst") assert.deepEqual(fxRows(q, 0), fxRows(q, 1), kind); const r = fxRows(q, 0.3); assert.deepEqual(r, fxRows(q, 0.3)); assert.ok(r.length === 20 && r.every((l) => /^[.0-4]{24}$/.test(l)), kind); assert.ok(r.join("").replace(/\./g, "").length > 3, kind); }
});
test("an effect follows a joint, starts and stops, and needs a color", () => {
  const s = make(BODY + "anim b wag frames=12 fps=12\n 0 rest\n wave [hip] amp=20\nend\nfx f fire size=10x12 color=#ff8020 follow=b.tail4 start=3 stop=6"), F = frames(s.doc), id = s.doc.find("f"), lit = F.docs.map((d) => /\d/.test(d.get(id).props.rows)), places = new Set(F.docs.map((d) => JSON.stringify(d.get(id).place))); assert.equal(lit[0], false); assert.equal(lit[4], true); assert.ok(places.size > 2);
  assert.match(new Session().apply("fx f fire size=10x12").text, /needs color=/); assert.match(new Session().apply("fx f fire size=10x12 color=#ff0000 follow=x.y").text, /not a joint/);
});
test("the assembled cut-out rig is the sprite, pixel for pixel", () => {
  const s = make(BODY + "anim b wag frames=4 fps=8\n 0 rest\n wave [hip] amp=9\nend"), n = s.doc.get(s.doc.find("b")), { data, png } = cutout(s.doc, n, "b.png", 1), im = decodePNG(png), { w, h } = s.doc.canvas, out = new Int32Array(w * h).fill(-1), m = readSculpt(n.props)!;
  for (const p of data.parts) { const b = data.bones.find((q) => q.name === p.bone)!; for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const i = ((p.y + y) * im.w + p.x + x) * 4; if (!im.rgba[i + 3]) continue; const X = Math.round(b.x - p.px + x + m.ox), Y = Math.round(b.y - p.py + y + m.oy); out[Y * w + X] = (im.rgba[i] << 16) | (im.rgba[i + 1] << 8) | im.rgba[i + 2]; } }
  const c = render(s.doc).canvas, lut = s.doc.palette.lut(); let bad = 0, where = ""; for (let i = 0; i < w * h; i++) { const v = c.data[i] ? (lut[c.data[i] * 4] << 16) | (lut[c.data[i] * 4 + 1] << 8) | lut[c.data[i] * 4 + 2] : -1; if (v !== out[i]) { bad++; where += ` (${i % w},${(i / w) | 0}): ${v.toString(16)} not ${out[i].toString(16)}`; } } assert.equal(bad, 0, where);
});
test("the runtime plays, reaches and springs without blowing up", async () => {
  const { ArtRig } = await import(pathToFileURL(resolve("runtime/artsystem-rig.js")).href), s = make(BODY + "anim b wag frames=4 fps=8\n 0 rest\n wave [hip] amp=9\nend"), { data } = cutout(s.doc, s.doc.get(s.doc.find("b")), "b.png", 1), r = new ArtRig(data);
  for (let i = 0; i < 600; i++) { r.play("wag").update(1 / 60); r.spring(["tail1", "tail2", "tail3"], 1 / 60, { gravity: 200, stiff: 0.3 }); for (const b of Object.values(r.bones) as any[]) assert.ok(Math.abs(b.x) < 200 && Math.abs(b.y) < 200); }
  r.rest(); const miss = r.reach("foot", 3, -8); assert.ok(miss < 0.01 && Math.hypot(r.bones.foot.x - 3, r.bones.foot.y + 8) < 0.01);
});
test("every target writes files that agree with each other", () => {
  const s = make(BODY + "anim b wag frames=4 fps=8\n 0 rest\n wave [hip] amp=9\nend\npose b up hip=20"), dir = mkdtempSync(join(tmpdir(), "art-")), q = collect(s.doc); assert.deepEqual(q.clips.map((c) => [c.name, c.count]), [["wag", 4], ["up", 1]]);
  for (const t of Object.keys(TARGETS).filter((k) => k !== "plan")) { const r = bundle(s.doc, { target: t, dir: join(dir, t), name: "b", maps: true, rig: t === "json" }); assert.ok(r.files.length && r.files.every((f) => existsSync(f)), t); for (const f of r.files) if (/\.(json|mcmeta)$/.test(f)) JSON.parse(readFileSync(f, "utf8")); }
  const a = JSON.parse(readFileSync(join(dir, "aseprite/b.json"), "utf8")), im = decodePNG(readFileSync(join(dir, "aseprite/b.png"))); assert.equal(im.w, a.meta.size.w); assert.equal(Object.keys(a.frames).length, 5); assert.deepEqual(a.meta.frameTags.map((x: any) => x.name), ["wag", "up"]);
  assert.throws(() => bundle(s.doc, { target: "nope", dir, name: "b" })); assert.throws(() => bundle(s.doc, { dir, name: "../b" }));
});
test("init finds the engine, keeps what is there, and build is incremental", async () => {
  const d = mkdtempSync(join(tmpdir(), "art-")); writeFileSync(join(d, "project.godot"), ""); writeFileSync(join(d, ".mcp.json"), '{"mcpServers":{"x":{"command":"y"}}}'); assert.equal(detect(d).target, "godot"); init(d); init(d);
  const m = JSON.parse(readFileSync(join(d, ".mcp.json"), "utf8")); assert.deepEqual(Object.keys(m.mcpServers), ["x", "ai-game-toolkit"]);
  writeFileSync(join(d, "art/dot.art"), "canvas 8x8\npalette color red #ff0000\nshape a rect size=4x4 at=(2,2) fill=red\n"); mkdirSync(join(d, "art/sub")); writeFileSync(join(d, "art/sub/bad.art"), "shape nonsense\n");
  let r = await build(d); assert.equal(r.ok, false); assert.ok(existsSync(join(d, "art_out/dot.tres")), r.text); assert.ok(!existsSync(join(d, "art_out/sub/bad.tres"))); writeFileSync(join(d, "art/sub/bad.art"), "canvas 8x8\npalette color red #ff0000\nshape a rect size=3x3 at=(2,2) fill=red\n"); r = await build(d); assert.equal(r.ok, true, r.text); assert.match(r.text, /1 built, 1 unchanged/); assert.match(readFileSync(join(d, "art_out/sub/bad.tscn"), "utf8"), /res:\/\/art_out\/sub\/bad\.tres/);
});
test("the server starts through a link, as npx starts it", () => {
  const d = mkdtempSync(join(tmpdir(), "art-")), l = join(d, "artsystem-mcp"); symlinkSync(resolve("dist/src/mcp/server.js"), l); const ask = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "t", version: "1" } } }) + "\n";
  for (const a of [[l], [resolve("dist/src/cli.js"), "mcp"]]) { const r = spawnSync(process.execPath, a, { input: ask, encoding: "utf8", timeout: 20000 }); assert.match(r.stdout, /"name":"ai-game-toolkit"/); }
});
