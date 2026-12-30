import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeBrowser, create, lag, look, play, solve } from "../src/game/tools.js";
import { findBrowser } from "../src/game/browser.js";
import { runtime } from "../src/game/site.js";
import { Session } from "../src/session.js";
import { helpText } from "../src/script/help.js";

const G = (body: string, tests: Record<string, string> = {}) => { const dir = mkdtempSync(join(tmpdir(), "game-")); create(dir, []); writeFileSync(join(dir, "game.js"), `export default (game) => {\n${body}\n};\n`); mkdirSync(join(dir, "tests"), { recursive: true }); for (const [n, t] of Object.entries(tests)) writeFileSync(join(dir, "tests", `${n}.play`), t); return dir; };
const holds = async (dir: string, script: string) => { const r = await play({ path: dir, script }); assert.ok(r.ok, r.text); return r.text; };
after(closeBrowser);

test("the ground is dug, heaped and painted; what stands on it goes along, a trench stops who walks", async () => {
  const dir = G(`game.paints({ a: { color: "#707070" }, b: { color: "#404040" } }); game.ground({ size: [24, 24], cell: 0.4, paint: "a" }); game.kind("post", { model: { post: [0.2, 1] } }); game.place("post", [6, 6], { name: "post" }); game.player({ at: [0, 8] });`);
  await holds(dir, `do state.out = game.shape([6, 6], { r: 2, by: -1, paint: "b", min: -0.8 })\nexpect state.out < -2\nexpect height(6, 6) > -0.81 && height(6, 6) < -0.7 : it stops at min\nexpect game.painted([6, 6]) === "b"\nexpect game.painted([-6, 6]) === "a"\nwait 0.2\nexpect one("post").pos.y < -0.6
    expect can([0, -8])\ndo for (let x = -12; x <= 12; x += 0.5) game.shape([x, 0], { r: 1.2, by: -3, min: -3 })\nexpect !can([0, -8]) : too steep\ndo globalThis.kept = JSON.stringify(game.save())\ndo game.shape([6, 6], { r: 3, to: 0 })\nexpect Math.abs(height(6, 6)) < 0.05\ndo game.load(JSON.parse(globalThis.kept))\nexpect height(6, 6) < -0.7 : loading brings the hole back`);
});
test("running water keeps its volume, finds one level, is held by a wall and let through when it is gone; things float on it", async () => {
  const dir = G(`game.ground({ size: [16, 8], cell: 0.4, height: (x) => (Math.abs(x) > 7 ? 2 : 0) }); game.kind("dam", { model: { box: [0.6, 2, 8] } }); game.place("dam", [0, 0], { name: "dam" }); game.kind("cork", { model: { box: [0.4, 0.4, 0.4] }, floats: 0.5 }); game.place("cork", [-4, 0], { name: "cork" }); const w = game.water({ cell: 0.4 }); game.on("fill", () => w.pour([-4, 0], 20)); game.update(() => { game.state.m = w.total; });`);
  const t = await holds(dir, `graph depth([-4, 2]) every 1\ndo game.emit("fill")\nwait 8\nexpect Math.abs(state.m - 20) < 0.01\nexpect Math.abs(depth([-6, 2]) - depth([-2, -2])) < 0.03 : one level\nexpect depth([4, 0]) === 0 : the dam holds\nexpect one("cork").pos.y > 0.15\nexpect one("cork").wet > 0.15\ndo one("dam").remove()\nwait 90\nexpect depth([4, 0]) > 0.1\nexpect Math.abs(depth([-4, 1]) - depth([4, 1])) < 0.04\nexpect Math.abs(state.m - 20) < 0.01`); assert.match(t, /GRAPH depth/);
});
test("shade counts: a wall takes the light away, more of it for who is small; go avoids it, map of draws it", async () => {
  const dir = G(`game.ground({ size: [24, 24] }); game.light({ hour: 9 }); game.block({ at: [0, 0], size: [0.6, 3, 14] }); game.player({ at: [8, 10] });`);
  const t = await holds(dir, `expect lit([8, 0]) === 1\nexpect lit([-1, 0]) === 0\nexpect lit([-1, 0], { tall: 6 }) > 0 : its head looks over the wall\nexpect where((x, z) => !lit([x, z])) !== null\nmap of lit([x, z])\ngo (8, -10) avoid Math.abs(z) < 2 && x > 3 && x < 11`); assert.match(t, /0 is 0, 9 is 1/); assert.match(t, /there, (and never|but 0\.[12] s of it) in what was to be avoided/);
});
test("a tape is played by another thing at the same places, with its marks, and takes its maker back", async () => {
  const dir = G(`game.ground({ size: [24, 24] }); game.kind("plate", { model: { box: [1, 0.1, 1] }, solid: false, zone: 1, zoneFor: "all", enter: (z, e) => { game.state.on = (game.state.on ?? "") + e.kind + " "; } }); game.place("plate", [0, -5]); game.kind("past", { model: { post: [0.3, 1.7] }, solid: false }); game.player({ at: [0, 0] }); const t = game.tape(game.who);
    game.on("again", () => { t.mark("done", 7); const c = t.cut(); game.place("past", [9, 9], { name: "past" }).follow(c, { mark: (e, n, d) => { game.state.mark = n + d; }, then: () => { game.state.over = true; } }); }); game.on("back", () => { t.back(1); });`);
  await holds(dir, `go (0, -5)\nwait 0.5\ndo game.emit("again")\ngo (0, 0)\nexpect state.on === "player past " : the past steps on it as well\nwait until state.over for 9\nexpect state.mark === "done7"\nexpect dist("past", [0, -5]) < 0.3\nhold right 2\nexpect player.pos.x < -5\ndo game.emit("back")\nexpect player.pos.x > -4.5`);
});
test("what sticks goes round with the ball; what is stuck is no goal any more; growing makes a body larger", async () => {
  const dir = G(`game.ground({ size: [30, 30] }); game.kind("bit", { model: { box: [0.3, 0.3, 0.3] }, solid: false }); game.place("bit", [1, 0], { name: "bit" }); game.place("bit", [6, 0], { name: "far" }); game.player({ at: [0, 0], view: "third", model: { ball: 0.5 }, rolls: true });`);
  await holds(dir, `do state.y = one("bit").pos.y\ndo player.stick(one("bit"), { sink: 0.5 })\nexpect one("bit").stuckTo === player || player.stuck.length === 1\nexpect near(player, 20, "bit").length === 1\ngo (0, -2.2)\nexpect Math.abs(one("bit").pos.y - state.y) > 0.05 || dist("bit") < 1.2\nexpect dist("bit", player) < 1.2 : it came along\ndo state.r = player.radius\ndo player.scale = 2\nwait 0.1\nexpect Math.abs(player.radius / state.r - 2) < 0.05`);
});
test("the hand clicks what is seen, not what lies behind it, and drags over the ground", async () => {
  const dir = G(`game.ground({ size: [20, 20] }); game.kind("thing", { model: { box: [1, 1, 1] }, click(e) { e.data.n = (e.data.n ?? 0) + 1; } }); game.kind("wall", { model: { box: [6, 5, 0.4] } }); game.place("thing", [-4, 0], { name: "open" }); game.place("thing", [5, -2], { name: "behind" }); game.place("wall", [5, 0]); game.camera({ far: 24, pitch: -30 }); game.pointer({ drag: (p) => { if (p.ground) game.state.x = p.ground.x; } });`);
  await holds(dir, `click open\nexpect one("open").data.n === 1\ndrag (-6, 6) to (6, 6) for 1\nexpect state.x > 5.5`); const r = await play({ path: dir, script: "click behind" }); assert.equal(r.ok, false); assert.match(r.text, /wall/); const none = await play({ path: dir, script: "expect player.pos.x > 0" }); assert.match(none.text, /nobody is played/);
});
const PUZZLE = (more: string) => `game.ground({ size: [20, 20] }); game.player({ at: [0, 0] }); game.state.a = false; game.state.b = false; game.kind("lever", { model: { box: [0.4, 1, 0.4] }, use: { do(e) { ${more} if (game.state.a && game.state.b) game.finish("won"); } } }); game.place("lever", [4, 0], { name: "A" }); game.place("lever", [-4, 0], { name: "B" });`;
test("solve finds the shortest way, proves that there is none, and names where one is lost", async () => {
  const way = G(PUZZLE(`if (e.name === "A") game.state.a = true; else if (game.state.a) game.state.b = true; else game.state.broken = true; if (game.state.broken) game.state.a = false;`)), r = await solve({ path: way, moves: ["use lever*"], secs: 20 }); assert.ok(r.ok, r.text); assert.match(r.text, /POSSIBLE.*after 2 moves/); assert.match(r.text, /use A ; use B/); assert.match(r.text, /DEAD ENDS[\s\S]*use B/);
  const none = await solve({ path: G(PUZZLE(`if (e.name === "A") { game.state.a = true; game.state.b = false; } else { game.state.b = true; game.state.a = false; }`)), moves: ["use lever*"], secs: 20 }); assert.equal(none.ok, false); assert.match(none.text, /IMPOSSIBLE/); await assert.rejects(solve({ path: way, moves: [] }), /needs moves/);
});
test("look shows a test at a second of it", { skip: !findBrowser() }, async () => {
  const dir = G(`game.ground({ size: [30, 30] }); game.player({ at: [0, 0], walk: 2 }); game.hud("x", () => Math.round(game.who.pos.x));`, { far: "go (12, 0)\nexpect true" }); const words = async (secs?: number) => (await look({ path: dir, show: "words", test: "far", secs })).text; assert.match(await words(), /x: 12/); assert.match(await words(2), /x: [234]\b/);
  const f = await play({ path: dir, script: "film 0.3\ngo (3, 0)\nfilm end", width: 480, height: 270 }); assert.ok(f.ok, f.text); assert.ok(f.shots!.length >= 1);
});
test("a gate that was opened lets one through even when it is locked", async () => {
  const dir = G(`game.kind("gate", { model: { box: [2, 3, 0.2] }, opens: { lift: 2.8 } }); const m = game.map({ cell: 2, high: 3, rows: ["#####", "#...#", "##+##", "#...#", "#####"], legend: { "+": { place: "gate", with: { name: "gate", locked: true } } } }); game.player({ at: m.at(2, 3) }); game.state.to = m.at(2, 1);`);
  await holds(dir, "expect !can(state.to)\ndo one('gate').open()\nwait 1\nexpect can(state.to)\ndo one('gate').close()\nwait 1\nexpect !can(state.to)");
});
test("only what moves is counted as moving", async () => {
  const r = await lag({ path: G(`game.ground({ size: [30, 30] }); game.player({ at: [0, 0] }); game.kind("box", { model: { box: [0.5, 0.5, 0.5] } }); for (let i = 0; i < 12; i++) game.place("box", [i - 6, 8]); game.one("box").tween({ x: 9 }, 1);`), script: "wait 2", picture: false }); assert.match(r.text, /box +12.*1 move/);
});
test("help finds the lines that have a word, and the pages for mechanics hold no recipe", () => {
  assert.match(helpText("engine checkpoint"), /these lines have it[\s\S]*game\.checkpoint/); assert.match(helpText("engine flurbl"), /no line in any page/); for (const [t, re] of [["engine mechanics", /game\.shape/], ["engine solve", /IMPOSSIBLE/]] as const) { const h = helpText(t); assert.match(h, re); assert.doesNotMatch(h, /#[0-9a-f]{3,6}\b|\[\s*-?\d+\s*,\s*-?\d+/i); }
});
test("a stud on a shell stays on it in the model, and one that is sunk into it is named", async () => {
  const src = (y: number, thick = 2) => `canvas 40x40\nsculpt cap size=40x40 yaw=30 pitch=20 r=#c04040 w=#f0f0f0\n  joint base (0,0,0)\n  part all\n    r lathe (base,0,4,0) profile=[(12,0),(11,4),(7,8),(0,10)] thick=${thick}\n    w ball (base,0,${y},0,2.4,1.4,2.4) blend=0\nend`; const s = new Session(); assert.doesNotMatch(s.apply(src(15)).text, /does not show it/); const { mesh } = await import("../src/mesh/model.js"), doc = (s as any).doc, m = mesh(doc, doc.root.children?.find((n: any) => n.name === "cap") ?? [...doc.nodes.values()].find((n: any) => n.name === "cap")); let high = -1e9; for (const p of m.parts) for (const v of p.pos) high = Math.max(high, v[1]); assert.ok(high > 15.3 * (m as any).unit || high > 15.3, String(high));
  assert.match(new Session().apply(src(9, 0)).text, /line 6 \(w ball\) (lies wholly inside|stands only)[^\n]*line 5 \(r lathe\)/);
});
