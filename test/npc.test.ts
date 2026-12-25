import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Session } from "../src/session.js";
import { helpText } from "../src/script/help.js";
import { bundle, dirsOf } from "../src/render/targets.js";
import { reviewSculpt } from "../src/perception/creature.js";
import { readSculpt } from "../src/core/sculpt.js";
import { lint } from "../src/perception/lint.js";
import { gridOf, toneBlocks } from "../src/perception/mixels.js";
import { render } from "../src/core/render.js";
import { view } from "../src/render/views.js";

const person = (yaw: number, hair = "h hair (head,9) len=4 fringe=0.3", size = "32x44") => `canvas ${size}
sculpt t size=${size} scale=0.5 yaw=${yaw} pitch=0 s=#e0a880:skin h=#7a4426 k=#1c2036 r=#4656b0 b=#6a5238 l=#3f2618 g=#e0b040
  joint hip (0,24,0)
  joint chest (0,34,0) parent=hip
  joint neck (0,41,0) parent=chest
  joint head (0,50,0) parent=neck
  joint sho_l (0,38,7) parent=chest
  joint elb_l (-2,30,10) parent=sho_l
  joint hand_l (2,23,10) parent=elb_l
  joint sho_r (0,38,-7) parent=chest
  joint elb_r (-2,30,-10) parent=sho_r
  joint hand_r (2,23,-10) parent=elb_r
  joint thigh_l (0,22,4) parent=hip
  joint knee_l (1,12,4) parent=thigh_l
  joint foot_l (0,3,4) parent=knee_l
  joint thigh_r (0,22,-4) parent=hip
  joint knee_r (1,12,-4) parent=thigh_r
  joint foot_r (0,3,-4) parent=knee_r
  part p
    r torso (hip,5.4) (chest,6) (neck,2.6) hips=b belt=l neck=s skirt=5 hem=g
    b leg (thigh_l,4.6) (knee_l,3.6) (foot_l,2.8) boot=l
    b leg (thigh_r,4.6) (knee_r,3.6) (foot_r,2.8) boot=l
    l foot (foot_l,3) len=10
    l foot (foot_r,3) len=10
    r arm (sho_l,3.6) (elb_l,2.8) (hand_l,2.4)
    r arm (sho_r,3.6) (elb_r,2.8) (hand_r,2.4)
    s hand (hand_l,2.7) dir=(0,-1,0)
    s hand (hand_r,2.7) dir=(0,-1,0)
    s head (head,9) eye=k
    ${hair}
end`;
const go = (src: string) => { const s = new Session(), r = s.apply(src); assert.ok(r.ok, r.text); const n = [...s.doc.nodes.values()].find((q) => q.props.sculpt)!; return { s, n, rows: n.props.rows.split("/") }; };

test("small people: eyes are level, 1x2 and even around the middle; the shape is mirrored; no tone is a speck", () => {
  const { n, rows } = go(person(90)), eyes = rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === "k" ? [[x, y]] : [])));
  assert.equal(eyes.length, 4); const xs = [...new Set(eyes.map((e) => e[0]))].sort((a, b) => a - b), ys = [...new Set(eyes.map((e) => e[1]))]; assert.equal(xs.length, 2); assert.equal(ys.length, 2);
  const mid = (xs[0] + xs[1]) / 2; let off = 0, all = 0; rows.forEach((r) => [...r].forEach((c, x) => { if (c === ".") return; all++; if ((r[2 * mid - x] ?? ".") === ".") off++; })); assert.ok(off <= all * 0.03, `${off} of ${all} without a partner`);
  const w = rows[0].length, L = rows.join(""), T = n.props.tones; let lone = 0; for (let i = w; i < L.length - w; i++) if (L[i] !== "." && T[i] !== "." && [1, -1, w, -w].every((d) => L[i + d] === L[i] && T[i + d] !== T[i])) lone++; assert.equal(lone, 0);
  for (const c of "rb") assert.ok(new Set([...T].filter((_, i) => L[i] === c)).size <= 4, "few tones for one material");
});
test("hat=1 keeps hair out of what covers it", () => {
  const top = (h: string) => go(person(90, h)).rows.findIndex((r) => r.includes("h")); assert.ok(top("h hair (head,9) len=4 fringe=0.3 hat=1") >= top("h hair (head,9) len=4 fringe=0.3") + 2);
});
test("dirs: one model gives every animation in four directions; a picture too small says so", () => {
  const { s } = go(person(90)); assert.ok(s.apply("pose t a thigh_l=20\npose t b thigh_l=-20\nanim t walk frames=4\n 0 a\n 2 b\nend").ok);
  const dir = mkdtempSync(join(tmpdir(), "npc-")); bundle(s.doc, { dir, name: "t", target: "json", dirs: "4" });
  const j = JSON.parse(readFileSync(join(dir, "t.json"), "utf8")); for (const d of ["down", "left", "right", "up"]) { assert.equal(j.animations[`walk_${d}`].frames.length, 4); assert.ok(j.animations[`still_${d}`]); }
  bundle(s.doc, { dir, name: "one", target: "json" }); assert.ok(JSON.parse(readFileSync(join(dir, "one.json"), "utf8")).animations.walk, "without dirs nothing changes");
  assert.deepEqual(dirsOf("front,left"), ["down", "left"]); assert.throws(() => dirsOf("north"), /directions/);
  assert.match(view(s.doc, { kind: "dirs" }).note, /four ways to face/);
  const long = go(person(90).replace("part p", "part p\n    l limb (hip,0,0,0,1) (hip,44,0,0,1)")); assert.throws(() => bundle(long.s.doc, { dir, name: "x", target: "json", dirs: "4" }), /does not fit/);
});
test("a color whose hex ends in digits keeps its own tone", () => {
  const { s } = go(person(90)), p = s.doc.palette, e = p.entry(p.resolve("c4656b0"))!; assert.deepEqual([e.rgb].flat().length > 0 && JSON.stringify(e.rgb), JSON.stringify(p.entry(p.ramps.get("c4656b0")!.indices[p.ramps.get("c4656b0")!.baseStep])!.rgb));
});
test("help npc explains and shows no body", () => { const t = helpText("npc"); assert.match(t, /dirs=4/); assert.doesNotMatch(t, /(limb|ball|box|head|torso|leg|arm) \([a-z_]*,?-?\d/); });

const with_ = (x: string, yaw = 90) => go(person(yaw).replace("\nend", `\n    ${x}\nend`)), wideOf = (rows: string[], c: string) => Math.max(0, ...rows.map((r) => r.lastIndexOf(c) - r.indexOf(c) + (r.includes(c) ? 1 : 0)));
test("wear colors the body from the right side and adds no pixel", () => {
  const plain = go(person(90)).rows, body = (r: string[]) => r.join("").replace(/\./g, "").length, front = with_("l wear (hip) (chest) arc=-50,50 span=0.3,1.1").rows, back = with_("l wear (hip) (chest) arc=-50,50 span=0.3,1.1", 270).rows;
  assert.equal(body(front), body(plain)); const count = (r: string[]) => r.join("").split("l").length; assert.ok(count(front) > count(plain) + 12); assert.equal(count(back), count(go(person(270)).rows));
  const strip = with_("g wear (hip) (chest) arc=0,360 span=0.5,0.52").rows; assert.ok(wideOf(strip, "g") >= 5, "never thinner than a pixel");
});
test("a hat is fitted to a small head and leaves the eyes free", () => {
  const { rows } = with_("g lathe (head,0,-3,0) profile=[(0,24),(12,22),(12,2),(30,0)] thick=4 trim=l lining=l"), head = wideOf(go(person(90)).rows, "h"); assert.ok(wideOf(rows, "g") <= head * 1.7, `${wideOf(rows, "g")} over ${head}`);
  assert.equal(rows.join("").split("k").length - 1, 4); assert.ok(!rows.slice(0, 16).join("").includes("l"));
});
test("advice names a hat that is too wide and a trunk of too many solids", () => {
  const { s, n } = with_("g disc (head,0,4,0,22,1) axis=y\n    g ball (chest,8)\n    g ball (hip,8)\n    b ball (chest,2,0,0,8)"), t = reviewSculpt(s.doc, n.id, readSculpt(n.props)!, []).join("\n"); assert.match(t, /wide hat/); assert.match(t, /barrel/);
});

test("small people have no mixels, with or without a key light; lint finds them in other art", () => {
  const share = (src: string) => { const { s, n } = go(src), p = s.doc.palette; return toneBlocks(render(s.doc).nodes.get(n.id)!.raster, (c) => { const e = p.entry(c); return e && e.step >= 0 ? e.group.length * 1000 + e.group.charCodeAt(1) + 1 : 0; }).share; };
  for (const yaw of [0, 90, 180, 270]) for (const key of ["", "  light key color=#fff0d8 from=top_left\n"]) assert.ok(share(person(yaw).replace("  part p", `${key}  part p`)) < 0.03, `yaw ${yaw} ${key}`);
  const w = 16, h = 16, big = new Uint8Array(w * h).map((_, i) => 1 + ((((i % w) >> 1) * 7 + ((i / w) >> 1) * 5) % 3)); assert.equal(gridOf({ x: 0, y: 0, w, h, data: big }), 2); big[37] = 9; assert.equal(gridOf({ x: 0, y: 0, w, h, data: big }), 1);
  const flat = new Uint8Array(20 * 20).fill(2); for (const [x, y] of [[4, 4], [10, 4], [4, 10], [10, 10]]) for (let k = 0; k < 9; k++) flat[(y + ((k / 3) | 0)) * 20 + x + (k % 3)] = 3; assert.equal(toneBlocks({ x: 0, y: 0, w: 20, h: 20, data: flat }, () => 1).n, 4);
  const { s } = go(person(90)); assert.equal([lint(s.doc, { rules: ["mixels"] })].flat().filter((f) => f.rule === "mixels").length, 0);
});
test("lint reports square patches of tone on a drawn node", () => {
  const s = new Session(), r = s.apply("canvas 24x24\npalette ramp green #4c8c3a\nrect body at=(2,2) size=20x20 fill=green.3\nset (5,5)-(7,7)=green.1\nset (13,5)-(15,7)=green.1\nset (5,13)-(7,15)=green.1"); assert.ok(r.ok, r.text);
  const f = [lint(s.doc, { rules: ["mixels"] })].flat(); assert.equal(f.length, 1, JSON.stringify(f)); assert.match(f[0].msg, /rectangles/);
});
