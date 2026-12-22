// Rigs (v0.12): whole parts on bones, poses, animation, GIF and sheets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Session } from "../src/session.js";
import { render } from "../src/core/render.js";
import { boneEnds, compose, poseAt, readPose, readRig, solve } from "../src/core/rig.js";
import { frames } from "../src/render/frames.js";
import { encodeGIF } from "../src/render/gif.js";
import { decodePNG } from "../src/render/png.js";
import { view } from "../src/render/views.js";
import { critique } from "../src/perception/critique.js";
import { describe } from "../src/perception/describe.js";
import { helpText } from "../src/script/help.js";

const go = (src: string) => { const s = new Session(); const r = s.apply(src); assert.ok(r.ok, r.text); return s; };
const node = (s: Session, n: string) => s.doc.nodes.get(s.doc.find(n)!)!;
const rows = (s: Session, n = "box") => node(s, n).props.rows.split("/");
// a slab with one two-bone limb in front of it
const RIG = `canvas 40
sprite box a=#806050:planes b=#5080a0 c=#5080a0:scales
  bone base (12,20) (28,20)
  bone up (20,16) (20,24) parent=base
  bone low (20,24) (20,32) parent=up
  part slab bones=base
    a poly (10,10) (30,10) (30,28) (10,28)
  part limb bones=[up,low] z=2
    b limb (20,15,3) (20,24,2) (20,32,2)
end`;
const tip = (s: Session, bone: string) => { const n = node(s, "box"), rig = readRig(n.props)!; return boneEnds(rig, solve(rig, readPose(n.props))).find((b) => b.name === bone)!.b; };

test("rig: parts are complete under each other; moving the limb uncovers the body", () => {
  const s = go(RIG);
  assert.equal(rows(s)[24][20], "b");
  const r = s.apply("pose box out up=-90"); assert.ok(r.ok, r.text);
  assert.equal(rows(s)[24][20], "a", "the slab was there all along");
  assert.equal(rows(s)[16][34], "b", "the limb points right");
  assert.ok(s.apply("pose box rest").ok);
  assert.equal(rows(s).join("/"), rows(go(RIG)).join("/"), "rest is the drawing");
});

test("rig: the covered part keeps its light when what covers it moves", () => {
  const s = go(RIG), before = render(s.doc).canvas.data.slice();
  s.apply("pose box out up=-90 low.len=0.5");
  const after = render(s.doc).canvas.data; let same = 0, all = 0;
  for (let y = 12; y < 27; y++) for (let x = 11; x < 16; x++) { all++; if (before[y * 40 + x] === after[y * 40 + x]) same++; }
  assert.ok(same / all > 0.95, `${same}/${all} cells of the slab unchanged`);
});

test("rig: .to reaches the point, .flip bends the other way, .hold keeps the angle", () => {
  const s = go(RIG);
  assert.ok(s.apply("pose box a low.to=(26,26)").ok);
  const [x, y] = tip(s, "low"), knee = tip(s, "up");
  assert.ok(Math.hypot(x - 26, y - 26) < 0.1, `${x},${y}`);
  s.apply("pose box b low.to=(26,26) low.flip=1");
  assert.ok(Math.hypot(tip(s, "low")[0] - 26, tip(s, "low")[1] - 26) < 0.1);
  assert.ok(Math.hypot(tip(s, "up")[0] - knee[0], tip(s, "up")[1] - knee[1]) > 3, "the knee is on the other side");
  s.apply("pose box c up=40 low.hold=0");
  const k = tip(s, "up"), e = tip(s, "low"); assert.ok(Math.abs(k[0] - e[0]) < 0.01, "low still hangs straight");
  assert.match(s.apply("pose box far low.to=(39,2)").text, /can't reach/);
});

test("rig: small features move whole, they are not resampled", () => {
  const s = go(`canvas 40\nsprite box a=#806050 e=#101010! w=#ffffff!\n  bone base (12,20) (28,20)\n  part slab bones=base\n    a oval (20,20,10,8)\n    e dot (16,18) (16,19)\n    w dot (15,18)\nend\npose box tilt base=8 base.move=(2,1)`);
  const m = rows(s).join("");
  assert.equal([...m].filter((c) => c === "e").length, 2); assert.equal([...m].filter((c) => c === "w").length, 1);
  const i = m.indexOf("w"); assert.equal(m[i + 1], "e"); assert.equal(m[i + 41], "e");
});

test("rig: unfinished creatures are reported", () => {
  const cut = go(`canvas 40\nsprite box a=#806050 b=#5080a0\n  bone base (12,20) (18,20)\n  bone up (22,12) (22,28) parent=base\n  part slab bones=base\n    a poly (8,10) (18,10) (18,30) (8,30)\n  part limb bones=up z=2\n    b poly (19,10) (25,10) (25,30) (19,30)\nend`);
  assert.match(critique(cut.doc), /slab stops at the edge of limb/);
  assert.doesNotMatch(critique(go(RIG).doc), /stops at the edge|not drawn/);
  const loose = go(RIG.replace("(20,15,3) (20,24,2)", "(20,23,3) (20,24,2)"));
  assert.match(critique(loose.doc), /limb is not drawn at its joint/);
});

const ANIM = "pose box l low.to=(15,30)\npose box r low.to=(25,30)\nanim box swing frames=8 fps=12\n  0 l\n  4 r\nend";
test("anim: keys are hit exactly, the loop closes, planted points stay planted", () => {
  const s = go(`${RIG}\n${ANIM}`), n = node(s, "box"), rig = readRig(n.props)!, a = JSON.parse(n.props.anims).swing;
  const at = (f: number) => boneEnds(rig, solve(rig, poseAt(rig, a, f))).find((b) => b.name === "low")!.b;
  assert.ok(Math.hypot(at(0)[0] - 15, at(0)[1] - 30) < 0.1); assert.ok(Math.hypot(at(4)[0] - 25, at(4)[1] - 30) < 0.1);
  for (let f = 0; f < 8; f++) { assert.ok(Math.abs(at(f)[1] - 30) < 0.1, "it slides along one height"); assert.ok(at(f)[0] > 14.9 && at(f)[0] < 25.1, "and never overshoots"); }
  assert.ok(Math.hypot(at(8)[0] - at(0)[0], at(8)[1] - at(0)[1]) < 1e-6);
  const F = frames(s.doc, "swing"); assert.equal(F.frames.length, 8);
  assert.notDeepEqual(F.frames[0], F.frames[4]);
});

test("anim: snap holds, waves loop, swap trades limbs, mistakes are named", () => {
  const two = `canvas 40\nsprite box a=#806050 b=#5080a0 c=#a05050\n  bone base (12,14) (28,14)\n  bone l (14,16) (14,30) parent=base\n  bone r (26,16) (26,30) parent=base\n  part slab bones=base\n    a poly (9,9) (31,9) (31,19) (9,19)\n  part l bones=l z=1\n    b limb (14,15,2) (14,30,2)\n  part r bones=r z=1\n    c limb (26,15,2) (26,30,2)\nend\n`;
  const s = go(`${two}pose box a l=20 r=-10\nanim box go frames=6\n  0 a ease=snap\n  3 a swap=[l:r]\n  wave [base] amp=3\nend`);
  const rig = readRig(node(s, "box").props)!, a = JSON.parse(node(s, "box").props.anims).go;
  assert.equal(poseAt(rig, a, 2).rot.l, 20); assert.equal(poseAt(rig, a, 3).rot.l, -10); assert.equal(poseAt(rig, a, 3).rot.r, 20);
  assert.ok(Math.abs(poseAt(rig, a, 0).rot.base - poseAt(rig, a, 6).rot.base) < 1e-9);
  assert.match(s.apply("pose box x arm=3").text, /no bone "arm"/);
  assert.match(s.apply("anim box go2 frames=6\n  9 a\nend").text, /0 to 5/);
  assert.match(s.apply("anim box go2 frames=6\n  0 nope\nend").text, /no pose "nope"/);
  assert.match(s.apply("sprite box row=2\n  aa\nend").text, /rigged/);
});

test("rig: redrawing one part keeps poses; copy, recolor, save and undo carry the rig", () => {
  const s = go(`${RIG}\n${ANIM}\npose box r`), was = rows(s).join("/");
  let r = s.apply("sprite box add=true d=#c0a040\n  part limb\n    d limb (20,15,4) (20,24,3) (20,32,3)\nend"); assert.ok(r.ok, r.text);
  assert.ok(rows(s).join("").includes("d") && !rows(s).join("").includes("b")); assert.ok(JSON.parse(node(s, "box").props.anims).swing);
  assert.ok(Math.hypot(tip(s, "low")[0] - 25, tip(s, "low")[1] - 30) < 0.1, "still in pose r");
  s.undo(); assert.equal(rows(s).join("/"), was);
  r = s.apply("copy twin box at=(0,0)\nedit twin b=#c04040\npose twin l"); assert.ok(r.ok, r.text);
  assert.equal(rows(s).join("/"), was); assert.notEqual(rows(s, "twin").join("/"), was);
  assert.deepEqual(frames(s.doc, "swing").nodes.sort(), ["box", "twin"]);
  const dir = mkdtempSync(join(tmpdir(), "rig-"));
  try { const p = join(dir, "a.art.json"); s.save(p); const o = Session.open(p); assert.deepEqual(render(o.doc).canvas.data, render(s.doc).canvas.data); assert.ok(o.apply("pose box rest").ok); }
  finally { rmSync(dir, { recursive: true }); }
  assert.match(describe(s.doc, { node: "box" }), /part limb bones=\[up,low\] z=2/);
});

function readGIF(b: Buffer) { // a small independent decoder
  const w = b.readUInt16LE(6), h = b.readUInt16LE(8), pal = b.subarray(13, 13 + 768), out: number[][] = []; let p = 13 + 768, delay = 0, loop = false;
  for (;;) {
    const t = b[p++]; if (t === 0x3b) return { w, h, pal, out, delay, loop };
    if (t === 0x21) { const l = b[p++]; if (l === 0xf9) delay = b.readUInt16LE(p + 2); if (l === 0xff) loop = true; let n = b[p++]; while (n) { p += n; n = b[p++]; } continue; }
    assert.equal(t, 0x2c); p += 9; const min = b[p++], data: number[] = []; let n = b[p++]; while (n) { data.push(...b.subarray(p, p + n)); p += n; n = b[p++]; }
    const px: number[] = []; let size = min + 1, dict: number[][] = [], prev: number[] | null = null, bit = 0;
    const reset = () => { dict = Array.from({ length: (1 << min) + 2 }, (_, i) => [i]); size = min + 1; prev = null; }; reset();
    for (;;) {
      let c = 0; for (let i = 0; i < size; i++, bit++) c |= ((data[bit >> 3] >> (bit & 7)) & 1) << i;
      if (c === 1 << min) { reset(); continue; } if (c === (1 << min) + 1) break;
      const q: number[] = c < dict.length ? dict[c] : [...prev!, prev![0]]; for (const v of q) px.push(v);
      if (prev && dict.length < 4096) { dict.push([...prev, q[0]]); if (dict.length === 1 << size && size < 12) size++; }
      prev = q;
    }
    out.push(px);
  }
}

test("gif: pixels survive the round trip, also past a full code table", () => {
  let k = 7; const rnd = () => (k = (k * 1103515245 + 12345) & 0x7fffffff) >> 16, noisy = Uint8Array.from({ length: 120 * 120 }, () => rnd() & 255), flat = new Uint8Array(120 * 120).fill(3), lut = Uint8Array.from({ length: 1024 }, (_, i) => i & 255);
  const g = readGIF(encodeGIF(120, 120, [noisy, flat], lut, 8));
  assert.deepEqual([g.w, g.h, g.out.length, g.delay, g.loop], [120, 120, 2, 8, true]);
  assert.deepEqual(Uint8Array.from(g.out[0]), noisy); assert.deepEqual(Uint8Array.from(g.out[1]), flat);
});

test("export and views: gif, sheet with description, rig and anim pictures", () => {
  const s = go(`${RIG}\n${ANIM}`), dir = mkdtempSync(join(tmpdir(), "rig-"));
  try {
    s.exportFiles(join(dir, "a.gif"), { anim: "swing", scale: 2 });
    const g = readGIF(readFileSync(join(dir, "a.gif"))); assert.deepEqual([g.w, g.h, g.out.length], [80, 80, 8]);
    s.exportFiles(join(dir, "a.png"), { anim: "swing" });
    const p = decodePNG(readFileSync(join(dir, "a.png"))), j = JSON.parse(readFileSync(join(dir, "a.json"), "utf8")); assert.equal(p.w, 320); assert.equal(j.frames.length, 8); assert.equal(j.fps, 12);
    assert.throws(() => s.exportFiles(join(dir, "b.gif"), { anim: "nope" }), /no animation/);
  } finally { rmSync(dir, { recursive: true }); }
  assert.ok(view(s.doc, { kind: "rig" }).width > 300); assert.match(view(s.doc, { kind: "anim", anim: "swing" }).note, /8 frames/);
  assert.match(helpText("rig"), /WHOLE/); assert.match(helpText("pose"), /clockwise/);
});

test("rig: frames are fast enough to iterate", () => {
  const s = go(`${RIG}\n${ANIM}`), rig = readRig(node(s, "box").props)!, a = JSON.parse(node(s, "box").props.anims).swing, t = performance.now();
  for (let f = 0; f < 8; f++) compose(rig, poseAt(rig, a, f + 0.01));
  assert.ok(performance.now() - t < 2000);
});

// a flat drawing with a mirrored pair, a joint inside a part and facets
const FLAT = `canvas 32
sprite box a=#806050:planes b=#5080a0 c=#5080a0:scales q=#e0d060
  a poly (6,6) (22,6) (24,20) (6,20)
  b limb (10,16,3) (9,22,2) (8,28,1.5) mirror
  -1 line (12,8) (18,8) on=a
  q dot (12,12)
end`;
const TAKE = `sprite box add=true ROOM
  bone base (15,18) (15,6)
  bone l (10,16) (8,28) parent=base
  bone r (21,16) (23,28) parent=base
  part slab bones=base take=[a,q]
  part one bones=l take=[2a]
  part two bones=r take=[2b]
end`;

test("rig: a finished drawing becomes a rig with the same shapes at rest", () => {
  const flat = go(FLAT), s = go(FLAT), r = s.apply(TAKE.replace(" ROOM", ""));
  assert.ok(r.ok, r.text);
  assert.match(r.text, /every shape is where the drawing has it/);
  assert.deepEqual(rows(s), rows(flat));
  assert.ok(s.apply("pose box out l=40").ok);
  assert.notDeepEqual(rows(s), rows(flat));
});

test("rig: one bone around a whole drawing changes no pixel", () => {
  const flat = go(FLAT), s = go(FLAT), r = s.apply("sprite box add=true\n  bone base (15,18) (15,6)\n  part all bones=base take=[1-4]\nend");
  assert.ok(r.ok, r.text);
  assert.deepEqual([...render(s.doc).canvas.data], [...render(flat.doc).canvas.data]);
});

test("rig: room= adds space, coordinates stay those of the drawing", () => {
  const s = go(FLAT.replace("canvas 32", "canvas 48")), r = s.apply(TAKE.replace("ROOM", "room=[8,2,6,4]"));
  assert.ok(r.ok, r.text);
  const flat = rows(go(FLAT.replace("canvas 32", "canvas 48"))), now = rows(s);
  assert.equal(now.length, flat.length + 6); assert.equal(now[0].length, flat[0].length + 14);
  flat.forEach((row, y) => assert.equal(now[y + 2].slice(8, 8 + row.length), row));
  assert.ok(s.apply("pose box step l.to=(5,27)").ok);
  const n = node(s, "box"), rig = readRig(n.props)!; void n;
  const b = boneEnds(rig, solve(rig, readPose(node(s, "box").props))).find((q) => q.name === "l")!.b;
  assert.ok(Math.abs((b[1] - 2) / (b[0] - 8) - 27 / 5) < 1.5, `the limb points at the drawing's (5,27): ${b}`);
});

test("rig: lines left over or taken twice are named", () => {
  const s = go(FLAT);
  assert.match(s.apply(TAKE.replace(" ROOM", "").replace("take=[2b]", "")).text, /went to no part.*2/);
  assert.match(s.apply(TAKE.replace(" ROOM", "").replace("take=[2b]", "take=[2a]")).text, /already went/);
  assert.match(s.apply(TAKE.replace(" ROOM", "").replace("take=[a,q]", "take=[a,z]")).text, /no such letter/);
});

test("rig: turning a bone slides what is drawn on it, the outline stays", () => {
  const src = `canvas 32
sprite box a=#806050 q=#e0d060
  bone base (15,26) (15,4)
  part ball bones=base
    a oval (15,15,11,11)
    q dot (15,15)
end`, s = go(src), before = rows(s);
  assert.ok(s.apply("pose box side base.turn=(25,0)").ok);
  const after = rows(s), at = (r: string[]) => r.map((v) => v.indexOf("q")).find((v) => v >= 0)!;
  assert.ok(at(after) >= at(before) + 2, `${at(before)} -> ${at(after)}`);
  const w = (r: string[]) => Math.max(...r.map((v) => v.replace(/\./g, "").length));
  assert.ok(Math.abs(w(after) - w(before)) <= 1);
  assert.match(s.apply("pose box side base.turn=(80,0)").text, /second drawing/);
});

test("tile: a 64 px grass tile has patches, not only specks, and wraps", () => {
  const s = go("canvas 64\nspec subject=\"meadow tile\" tileable=true\nrect a size=64 at=(0,0) fill=grass.2\ntexture a grass seed=3"), d = render(s.doc).canvas.data, m = new Map<number, number>();
  for (const c of d) m.set(c, (m.get(c) ?? 0) + 1);
  const by = [...m.entries()].sort((a, b) => b[1] - a[1]);
  assert.ok(by[0][1] < 64 * 64 * 0.92 && by[0][1] > 64 * 64 * 0.6);
  assert.ok(by[1][1] > 64 * 64 * 0.05, "a second tone with area");
});
