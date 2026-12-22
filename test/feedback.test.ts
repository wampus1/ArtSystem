import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Session } from "../src/session.js";
import { V3, readSculpt, solveJoints, stillPose } from "../src/core/sculpt.js";
import { decodeLegend, encodeLegend } from "../src/core/sprite.js";
import { frames } from "../src/render/frames.js";
import { cutout } from "../src/render/cutout.js";
import { buildOne } from "../src/workflow.js";

const go = (t: string) => { const s = new Session(), r = s.apply(t); assert.equal(r.failed, 0, r.text); return { s, r, n: s.doc.get(s.doc.find("t")) }; };
const LEG = `canvas 72x64
sculpt t size=72x64 yaw=0 pitch=0 a=#a06040
  joint hip (0,34,0)
  joint tail (-10,34,0) parent=hip
  joint thigh (0,30,4) parent=hip
  joint knee (6,20,4) parent=thigh
  joint hock (-4,10,4) parent=knee
  joint foot (0,2,4) parent=hock
  part p
    a limb (hip,6) (thigh,5) (knee,4) (hock,3) (foot,3)
    a limb (hip,3) (tail,2)
end
`;
/** Bends at knee and hock, signed. */
const bends = (P: V3[]) => [1, 2].map((k) => { const a = P[k].map((v, i) => v - P[k - 1][i]), b = P[k + 1].map((v, i) => v - P[k][i]); return Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) * 180 / Math.PI; });

test("a hind leg folds at knee and hock together and reaches its point", () => {
  const m = readSculpt(go(LEG).n.props)!, l = ["thigh", "knee", "hock", "foot"], at = (to?: V3) => { const p = stillPose(); if (to) p.to.foot = to; const q = solveJoints(m, p).at; return l.map((j) => q.get(j)!.p); }, rest = bends(at());
  for (const to of [[8, 6, 4], [-8, 4, 4], [2, 14, 4], [0, 1, 4]] as V3[]) {
    const P = at(to), b = bends(P); assert.ok(Math.hypot(...P[3].map((v, i) => v - to[i])) < 0.1, `${to}: ${P[3]}`);
    assert.ok(b.every((v, i) => Math.sign(v) === Math.sign(rest[i])), `no joint bends the wrong way: ${b}`); assert.ok(Math.abs(b[0] / rest[0] - b[1] / rest[1]) < 0.35, `both share the fold: ${b} of ${rest}`);
  }
  const straight = readSculpt(go(LEG.replace("(6,20,4)", "(0,20,4)").replace("(-4,10,4)", "(0,10,4)")).n.props)!, p = stillPose(); p.to.foot = [4, 8, 4]; assert.ok(Math.hypot(...solveJoints(straight, p).at.get("foot")!.p.map((v, i) => v - [4, 8, 4][i])) < 0.1, "also a leg drawn straight");
});
test("the runtime folds a hind leg the same way", async () => {
  const { s, n } = go(LEG), { data } = cutout(s.doc, n, "t.png", 1), { ArtRig } = await import(pathToFileURL(resolve("runtime/artsystem-rig.js")).href) as any, r = new ArtRig(data), l = ["thigh", "knee", "hock", "foot"], P = () => l.map((n) => [r.bones[n].x, r.bones[n].y, 0] as V3), rest = bends(P()), f = P()[3];
  assert.deepEqual(r.leg("foot"), l.slice(0, 3)); r.reach("foot", f[0] + 6, f[1] - 5); const b = bends(P()); assert.ok(Math.hypot(P()[3][0] - f[0] - 6, P()[3][1] - f[1] + 5) < 0.1); assert.ok(b.every((v, i) => Math.sign(v) === Math.sign(rest[i])));
});
test("shineN caps how light a material gets, in sculpts and drawn sprites", () => {
  const ball = (f: string) => { const { n } = go(`canvas 48\nsculpt t size=48x48 yaw=0 pitch=0 a=#804020${f}\n  joint hip (0,24,0)\n  part p\n    a ball (hip,16)\nend`); return Math.max(...n.props.tones.replace(/\./g, "").split("").map(Number)); };
  const top = ball(":wet"); assert.ok(ball(":wet:shine1") < top); assert.equal(ball(":wet:shine1") - ball(":wet:shine0"), 1); assert.equal(ball(":wet:shine5"), top);
  const { s, n } = go("canvas 16\nsprite t a=#804020:metal:shine0\n.aaaaaaaa.\naaaaaaaaaa\naaaaaaaaaa\naaaaaaaaaa\naaaaaaaaaa\naaaaaaaaaa\naaaaaaaaaa\n.aaaaaaaa.\nend"), lg = decodeLegend(n.props.legend); assert.equal(lg.get("a")!.shine, 0); assert.equal(encodeLegend(lg), n.props.legend); assert.ok(s);
});
test("a coat stays off toes and off whatever bare= names", () => {
  const n = (c: string, more = "") => go(`canvas 64\nsculpt t size=64x64 yaw=0 pitch=0 a=#a06040 b=#e0d0b0 k=#f0f0e0\n  joint hip (0,30,0)\n  joint foot (0,12,0) parent=hip\n  part p\n    a ball (hip,10)\n    a ball (foot,9)\n    ${more}\n    b coat on=a len=6 step=3 ${c}\nend`).n.props.rows.split("/");
  const low = (r: string[]) => r.filter((l) => /[ab]/.test(l)).slice(-16).join("").split("b").length - 1; const all = low(n("")); assert.ok(all > 60);
  assert.ok(low(n("bare=[foot]")) < all * 0.35, "a joint"); assert.ok(low(n("bare=[(foot,0,0,0,12)]")) < all * 0.2, "an area"); assert.equal(n("bare=[a]").join("").includes("b"), false, "a letter");
  const claws = (c: string) => n(c, "k digits (foot,6,-6,0,5) n=3 len=7 claw=k").join("").split("k").length; assert.ok(claws("") > claws("bare=none"), "toes by default");
});
test("in a side view the review says how to part legs and toes, and never asks for a turn", () => {
  const src = (yaw: number, toes: string) => go(`canvas 96\nsculpt t size=96x96 yaw=${yaw} pitch=0 a=#a06040\n  joint hip (0,40,0)\n  joint foot (6,6,8) parent=hip mirror\n  part p\n    a ball (hip,30,20,12)\n    a limb (hip,8) (foot,6) mirror\n    a digits (foot,6) n=4 len=8 mirror ${toes}\nend`).r.advice.join("\n");
  const a = src(0, ""); assert.match(a, /strict side view: the left and right foot/); assert.match(a, /stagger=/); assert.doesNotMatch(a, /yaw 20|Turn the body|turn the body/); assert.doesNotMatch(src(0, "stagger=2"), /toes stand behind/); assert.doesNotMatch(src(35, ""), /side view/);
});
test("a quick look draws only the frames asked for", () => {
  const { s } = go(LEG + "anim t sway frames=12 fps=8\n  0 rest\n  6 rest tail=20\nend"), f = frames(s.doc, "sway", undefined, 4), all = frames(s.doc, "sway"); assert.deepEqual(f.index, [0, 3, 6, 9]); f.index.forEach((k, i) => assert.deepEqual(f.frames[i], all.frames[k]));
});
test("advice arrives although nothing failed: build, export, --json, --strict", () => {
  const d = mkdtempSync(join(tmpdir(), "art-")), file = join(d, "x.art"); writeFileSync(file, "canvas 72\nsculpt t size=72x72 yaw=0 a=#a06040\n  joint hip (0,30,0)\n  part p\n    a ball (hip,28)\nend\n");
  const b = buildOne({ file, dir: d, name: "x", opt: { target: "json" } }); assert.ok(b.ok); assert.ok(b.advice!.some((t) => /^t: .*clay/.test(t)), b.advice!.join());
  writeFileSync(join(d, "artsystem.json"), '{"art":".","out":"out","target":"json"}'); const run = (...a: string[]) => spawnSync(process.execPath, [resolve("dist/src/cli.js"), ...a], { encoding: "utf8" });
  const one = run("build", d); assert.equal(one.status, 0, one.stderr); assert.match(one.stdout, /still looks unfinished[\s\S]*clay/);
  const two = run("build", d, "--json", "--strict"); assert.equal(two.status, 1); assert.ok(JSON.parse(two.stdout).built[0].advice.length, "kept for unchanged files too"); assert.match(run("build", d).stdout, /advice still open/);
});
