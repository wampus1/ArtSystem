import { after, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { check, closeBrowser, create, lag, look, play, serve, tune, web } from "../src/game/tools.js";
import { findBrowser } from "../src/game/browser.js";
import { runtime } from "../src/game/site.js";
import { decodePNG } from "../src/render/png.js";
import { Session } from "../src/session.js";
import { helpText } from "../src/script/help.js";

const made = (code: string, files: Record<string, string> = {}) => { const dir = mkdtempSync(join(tmpdir(), "game-")); create(dir, []); writeFileSync(join(dir, "game.js"), code); for (const [f, t] of Object.entries(files)) { mkdirSync(join(dir, f, ".."), { recursive: true }); writeFileSync(join(dir, f), t); } return dir; };
const G = (body: string, before = "") => made(`${before}\nexport default (game) => {\n${body}\n};\n`);
const GROUND = "game.ground({ size: [30, 30] }); game.player({ at: [0, 0] });";
after(closeBrowser);

test("a new game is empty, walks, and holds its own test", async () => {
  const dir = mkdtempSync(join(tmpdir(), "game-")); create(dir, []); const code = readFileSync(join(dir, "game.js"), "utf8"); assert.ok(code.length < 300, "nothing in it that leads anywhere"); assert.doesNotMatch(code, /kind|paint|model/);
  const r = await check({ path: dir, secs: 5 }); assert.ok(r.ok, r.text); assert.match(r.text, /1 of 1 tests hold/); assert.throws(() => create(dir, []), /holds a game already/);
});
test("a script walks around a wall, through a door, uses, takes, answers, and says what happened", async () => {
  const dir = G(`${GROUND} game.block({ at: [0, -4], size: [10, 3, 0.4] }); game.kind("leaf", { model: { box: [1, 2, 0.1] }, opens: { turn: 90 } });
    game.map({ rows: ["#####", "#.x.#", "##+##"], cell: 2, at: [0, -9], legend: { x: "chest", "+": "leaf" }, high: 2.5 });`.replace("game.map", `game.kind("chest", { model: { box: [0.6, 0.5, 0.5] }, use: { label: "look in", do(e) { game.ask(e, "Take it?", [{ text: "Yes", do: () => { game.state.has = true; game.emit("taken"); } }, "No"]); } } }); game.map`));
  const r = await play({ path: dir, script: "use chest\nanswer yes\nexpect state.has : it is mine\nexpect happened('taken') === 1\nexpect happened('opened') >= 1\nmap\nsee" }); assert.ok(r.ok, r.text); assert.match(r.text, /used|look in/); assert.match(r.text, /asked/); assert.match(r.text, /@/);
  const bad = await play({ path: dir, script: "expect state.has === true\ngo chset" }); assert.equal(bad.ok, false); assert.match(bad.text, /undefined, expected/); assert.match(bad.text, /chest/, "names the right one");
});
test("errors name the line, the wrong word and the right one", async () => {
  const typo = await play({ path: G(`game.ground({ size: [9, 9] });\ngame.kind("a", { modle: "a" });`), script: "see" }); assert.equal(typo.ok, false); assert.match(typo.text, /modle/); assert.match(typo.text, /did you mean "model"/); assert.match(typo.text, /game\.js:4/);
  const verb = await play({ path: G("game.plcae('a', [0, 0]);"), script: "see" }); assert.match(verb.text, /game\.plcae does not exist/); assert.match(verb.text, /place/);
});
test("the same seed plays the same; Math.random is caught", async () => {
  const dir = G(`${GROUND} game.kind("b", { model: { ball: 0.2 }, loose: true, solid: false }); game.every(0.5, () => { const e = game.place("b", [0, 2, -3], {}); e.vel.x = game.random.between(-3, 3); game.state.x = (game.state.x ?? 0) + e.vel.x; });`), S = "wait 4\ndo game.log(state.x)";
  const a = await play({ path: dir, script: S, seed: 3 }), b = await play({ path: dir, script: S, seed: 3 }), c = await play({ path: dir, script: S, seed: 4 }), x = (t: string) => /log\s+(\S+)/.exec(t)![1]; assert.equal(x(a.text), x(b.text)); assert.notEqual(x(a.text), x(c.text));
  const r = await check({ path: G(`${GROUND} game.state.x = Math.random();`), secs: 2 }); assert.equal(r.ok, false); assert.match(r.text, /Math\.random/);
});
test("check finds what floats, what can't be reached, what is missing and unheard", async () => {
  const r = await check({ path: G(`${GROUND} game.kind("stone", { model: { box: [1, 1, 1] } }); game.place("stone", [4, 3, 4], { name: "up" }); game.kind("lamp", { model: "not_there_yet" }); game.place("lamp", [-5, 5]);
    game.kind("prize", { model: { box: [0.4, 0.4, 0.4] }, use() {} }); game.place("prize", [8, -8]); for (const [x, z, a, b] of [[8, -6, 6, 0.4], [8, -10, 6, 0.4], [6, -8, 0.4, 4], [10, -8, 0.4, 4]]) game.block({ at: [x, z], size: [a, 3, b] }); game.on("never", () => {});`), secs: 6 });
  assert.match(r.text, /up .*(air|float)|(air|float).*up/i); assert.match(r.text, /can't get to: prize/); assert.match(r.text, /not_there_yet/); assert.match(r.text, /never/);
});
test("people find ways around what stands there, follow what moves, open doors, and say when there is none", async () => {
  const { Game } = await runtime("engine/engine.js"), game = (f: (g: any) => void) => { const g = new Game({ seed: 1 }); g.begin(f); return g; }, run = (g: any, s: number) => { for (let i = 0; i < s * 60; i++) g.step(); };
  let e: any, t: any; const g = game((q) => { q.ground({ size: [30, 30] }); q.kind("man", { model: { post: [0.25, 1.7] }, walk: 2 }); q.kind("goal", { model: { post: [0.25, 1.7] }, walk: 1 }); q.block({ at: [0, 0], size: [12, 2, 0.4] }); e = q.place("man", [0, 4]); t = q.place("goal", [0, -4]); e.walkTo(t, { near: 1 }); t.walkTo([5, -6]); });
  run(g, 14); assert.ok(e.distance(t) < 1.6, `${e.distance(t)}`); const shut = game((q) => { q.ground({ size: [30, 30] }); q.kind("man", { model: { post: [0.25, 1.7] }, walk: 2 }); for (const [x, z, a, b] of [[0, 2, 4, 0.4], [0, -2, 4, 0.4], [2, 0, 0.4, 4], [-2, 0, 0.4, 4]]) q.block({ at: [x, z], size: [a, 2, b] }); e = q.place("man", [0, 0]); e.walkTo([8, 8]); }); run(shut, 3); assert.ok([...shut.warnings.values()].some((w: any) => /could not walk/.test(w.text)));
});
test("states, levels, carrying and saving", async () => {
  const dir = G(`game.kind("ball", { model: { ball: 0.2 }, loose: true, use: { do: (e, p) => p.hold(e) } }); game.kind("bell", { model: { post: [0.2, 1] }, states: { still: { on: { ring: (e) => e.to("loud") } }, loud: { enter: (e) => { e.data.n = (e.data.n ?? 0) + 1; }, update: (e) => { if (e.stateTime > 1) e.to("still"); } } } });
    for (const n of ["one", "two"]) game.level(n, () => { game.ground({ size: [20, 20] }); game.player({ at: [0, 0] }); if (n === "one") { game.place("ball", [2, 0], { name: "mine", data: { mark: 7 } }); game.place("bell", [-4, 0]); } });`);
  const r = await play({ path: dir, script: "do game.emit('ring')\nwait 0.2\nexpect one('bell').state === 'loud'\nwait 1.5\nexpect one('bell').state === 'still'\nexpect one('bell').data.n === 1\nuse mine\ndo state.kept = game.save()\nhold back 2\ndo player.drop()\nwait 1\ndo game.load(state.kept)\nwait 0.1\nexpect dist([0, 0]) < 2.5\nexpect player.holds[0].name === 'mine'\ndo game.go('two')\nwait 0.1\nexpect level === 'two'\nexpect player.holds[0].data.mark === 7" }); assert.ok(r.ok, r.text);
});
test("generated rooms can all be reached, and scatter keeps its distance and its rules", async () => {
  const gen = await runtime("engine/gen.js"); for (let s = 1; s <= 12; s++) { const d = gen.rooms(gen.chance(s), { size: [30, 24], n: 7 }); assert.ok(d.rooms.every((r: any) => r.far >= 0)); const open = (x: number, z: number) => ".+".includes(d.rows[z]?.[x] ?? " "), seen = new Set<string>(), q = [d.rooms[0].middle]; while (q.length) { const [x, z] = q.pop()!; if (!open(x, z) || seen.has(`${x},${z}`)) continue; seen.add(`${x},${z}`); q.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]); } assert.ok(d.rooms.every((r: any) => seen.has(r.middle.join())), `seed ${s}`); }
  const { Game } = await runtime("engine/engine.js"), g = new Game({ seed: 2 }); let l: any[] = []; g.begin((q: any) => { q.ground({ size: [40, 40], height: (x: number) => (x < 0 ? -2 : 1), water: 0 }); q.kind("bush", { model: { ball: 0.4 } }); l = q.scatter("bush", { apart: 3, keep: [[[10, 0], 5]] }); }); assert.ok(l.length > 8); for (const a of l) { assert.ok(a.pos.x > 0, "not in the water"); assert.ok(Math.hypot(a.pos.x - 10, a.pos.z) >= 5); for (const b of l) if (a !== b) assert.ok(a.distance(b) >= 2.9); }
});
test("values are listed, set within their limits, and compared over many plays", async () => {
  const dir = G(`${GROUND} const T = game.tune({ gap: { value: 2, min: 1, max: 9, note: "seconds" } }); game.after(T.gap, () => game.finish("won"));`); assert.match((await tune({ path: dir })).text, /gap = 2 {2}1\.\.9 {2}seconds/); await assert.rejects(tune({ path: dir, set: { gap: 20 } }), /outside/); await assert.rejects(tune({ path: dir, set: { gpa: 2 } }), /gpa/);
  await tune({ path: dir, set: { gap: 3 } }); assert.match(readFileSync(join(dir, "tune.json"), "utf8"), /"gap": 3/); const s = await tune({ path: dir, sweep: { gap: [1, 4] }, measure: ["time"], script: "wait until ended for 9", seeds: 2 }); assert.match(s.text, /^1 +1\.\d.*won/m); assert.match(s.text, /^4 +4\.\d.*won/m);
});
test("lag names the code that costs the time, and where it stands", async () => {
  const r = await lag({ path: G(`${GROUND} game.kind("busy", { model: { box: [1, 1, 1] }, update(e) { let x = 0; for (let i = 0; i < 4e5; i++) x += Math.sqrt(i); e.data.x = x; } }); game.kind("calm", { model: { box: [1, 1, 1] }, update() {} }); game.place("busy", [8, 8]); game.place("calm", [-8, 8]);`), picture: false, secs: 2 }); const first = r.text.split("\n").find((l) => /\.update/.test(l))!; assert.match(first, /busy\.update/); assert.match(r.text, /mostly busy/); assert.match(r.text, /DO FIRST\n\s+1\. busy\.update/);
});
test("a source in art/ becomes a model of the game by itself, with its clip and its size", async () => {
  const dir = G(`${GROUND} game.kind("thing", { model: "beast", fit: 2 }); game.place("thing", [0, -4]);`); mkdirSync(join(dir, "art"), { recursive: true }); writeFileSync(join(dir, "art", "beast.art"), "canvas 48x48\nsculpt s size=48x48 yaw=30 a=#8a6a4a\n  joint root (0,0,0)\n  joint top (0,14,0) parent=root\n  part p\n    a ball (0,6,0,6)\n    a ball (top,5)\nend\npose s lean root=(0,0,20)\nanim s idle frames=4\n  0 rest\n  2 lean\n  3 rest\nend\n");
  const r = await play({ path: dir, script: "wait 0.2\nexpect one('thing').model.clips.length > 0\nexpect one('thing').clip === 'idle'\nexpect Math.abs(one('thing').tall - 2) < 0.2" }); assert.ok(existsSync(join(dir, "models", "beast.glb")), r.text); assert.ok(r.ok, r.text); assert.match((await check({ path: dir, secs: 2 })).text, /metres high: thing 2\.0/);
});
test("a page to play: served from here only, or packed as plain files", async () => {
  const dir = G(GROUND), s = await serve(dir); try { assert.match(s.url, /127\.0\.0\.1|localhost/); const get = async (p: string) => (await fetch(new URL(p, s.url))).status; assert.equal(await get("/"), 200); assert.equal(await get("/game.js"), 200); assert.equal(await get("/engine/engine/engine.js"), 200); assert.notEqual(await get("/..%2f..%2fetc/passwd"), 200); } finally { s.close(); }
  await web({ path: dir }); for (const f of ["index.html", "game.js", "engine/engine/engine.js"]) assert.ok(existsSync(join(dir, "web", f)), f);
});
test("pictures come from the same play as the words", { skip: !findBrowser() && "no browser here" }, async () => {
  const dir = G(`game.paints({ red: { color: "#c03030" } }); ${GROUND} game.kind("b", { model: { box: [2, 2, 2], paint: "red" } }); game.place("b", [0, -5]);`); const a = await look({ path: dir, width: 320, height: 180 }); assert.ok(a.ok, a.text); assert.deepEqual(a.shots?.map((q) => q.name), ["picture", "picture marked"]); assert.equal(a.shots![0].png.toString("latin1", 1, 4), "PNG"); const p = await play({ path: dir, script: "hold forward 0.5\nshot near", width: 320, height: 180 }); assert.deepEqual(p.shots?.map((q) => q.name), ["near", "near marked"]);
});
test("the marked picture says what is where, how far, and what hides what", { skip: !findBrowser() && "no browser here" }, async () => {
  const dir = G(`game.ground({ size: [30, 30] }); game.kind("b", { model: { box: [2, 2, 2] } }); game.kind("wide", { model: { box: [6, 3, 0.4] } }); game.kind("spot", { zone: [1, 1], enter() {} }); game.kind("many", { model: { box: [0.4, 0.4, 0.4] } });
    game.place("b", [-3, 7], { name: "west" }); game.place("wide", [5, 8], { name: "screen" }); game.place("b", [5, 11], { name: "behind" }); game.place("spot", [0, 6], { name: "gate" }); for (let i = 0; i < 6; i++) game.place("many", [i * 0.6 - 1.6, 12]); game.player({ at: [0, 0], turn: 0 });`), size = { width: 480, height: 270 };
  const [a, bare, two] = await Promise.all([look({ path: dir, ...size }), look({ path: dir, ...size, marks: false }), play({ path: dir, script: "shot one\nshot two", ...size })]); assert.ok(a.ok, a.text); const text = a.shots![1].text!, row = (n: string) => text.split("\n").find((l) => new RegExp(`^\\s+\\d+ ${n}\\b`).test(l));
  assert.match(text, /Looking south/); const east = row("screen"), west = row("west"); assert.ok(east && west, text); const x = (l: string) => l.match(/x (\d+)-(\d+)/)!.slice(1).map(Number); assert.ok(x(east!)[1] < 240 && x(west!)[0] > 240, "looking south, east lies left"); const far = Number(west!.match(/: ([\d.]+) m/)![1]); assert.ok(Math.abs(far - Math.hypot(6, 2)) < 0.8, west);
  assert.match(text, /hidden: .*behind behind screen/); assert.match(text, /without a form: gate/); assert.match(text, /many x6/);
  assert.deepEqual(bare.shots!.map((q) => q.name), ["picture"]); assert.ok(!a.shots![0].png.equals(a.shots![1].png)); assert.deepEqual(two.shots!.map((q) => q.name), ["one", "one marked", "two", "two marked"]); assert.ok(two.shots![0].png.equals(two.shots![2].png), "marking leaves nothing behind in the next picture");
});
test("whoever stands on something that moves goes along, turns with it, and is not carried through a wall", async () => {
  const dir = G(`${GROUND} game.kind("raft", { model: { box: [2, 0.3, 2] } }); game.place("raft", [4, 0], { name: "a" }); game.place("raft", [-6, 0], { name: "b" }); game.kind("body", { model: { post: [0.2, 1] }, walk: 1 });
    game.block({ at: [8, 0], size: [0.4, 6, 4] });`);
  const r = await play({ path: dir, script: `do player.pos.x = 4; player.pos.y = 0.3\nwait 0.2\nexpect player.onGround && Math.abs(player.pos.y - 0.3) < 0.02\ndo one("a").tween({ x: 5.5, y: 2 }, 1)\nwait 1.2\nexpect Math.abs(player.pos.x - 5.5) < 0.05 && Math.abs(player.pos.y - 2.3) < 0.05\ndo one("a").tween({ x: 9 }, 1)\nwait 1.2\nexpect player.pos.x < 7.6
    do Object.assign(player.pos, { x: -5.5, y: 0.3, z: 0 })\nwait 0.2\ndo one("b").tween({ turn: 90 }, 1)\nwait 1.2\nexpect Math.abs(player.pos.x + 6) < 0.05 && Math.abs(player.pos.z + 0.5) < 0.05` }); assert.ok(r.ok, r.text);
});
test("what is shot meets thin walls and small things at any speed, hurts what has life, and minds hits, drop and safe", async () => {
  const dir = G(`${GROUND} game.block({ at: [0, -8], size: [9, 3, 0.05] }); game.kind("foe", { model: { box: [0.3, 1, 0.3] }, life: 3 }); game.kind("wall", { model: { box: [1, 2, 0.1] }, life: 9 }); game.kind("dart", { model: { ball: 0.05 }, flies: { speed: 90 } }); game.kind("slow", { model: { ball: 0.05 }, flies: { speed: 14, drop: 1, hits: "foe", harm: 2 } });
    game.place("foe", [0, -6]); game.place("foe", [5, -6], { name: "other" });`);
  const r = await play({ path: dir, script: `do player.shoot("dart", { at: "foe1" })\nwait 0.3\nexpect one("foe1").life === 2\nexpect count("dart") === 0\ndo one("foe1").remove()\ndo player.shoot("dart", { yaw: 180, pitch: 0 })\nwait 0.5\nexpect count("dart") === 0 : the thin wall stopped it\nexpect happened("hit") === 2
    do player.shoot("slow", { at: "other" })\nwait 1.5\nexpect one("other").life === 1 : thrown in a bow it still gets there\ndo one("other").hurt(5)\nwait 0.1\nexpect !has("other")\nexpect happened("died") === 1` }); assert.ok(r.ok, r.text);
});
test("life, a moment of safety, checkpoints, falling, and a world that stands still when it is over", async () => {
  const dir = G(`game.block({ at: [0, 0, 0], size: [8, 1, 8] }); game.state.n = 0; game.every(0.1, () => game.state.n++); game.hud("left", () => game.who.life, { of: 3 }); game.player({ at: [0, 1, 0], life: 3, safe: 0.5, lowest: -4 });`);
  const r = await play({ path: dir, script: `do player.hurt(1, { by: [1, 0, 0], push: 2 }); player.hurt(1)\nexpect player.life === 2\nexpect hud("left").includes("2 of 3")\nwait 0.6\nexpect player.pos.x < 0 : pushed away\ndo game.checkpoint([2, 1, 2])\ndo Object.assign(player.pos, { x: 20 })\nwait 2\nexpect happened("fell") >= 1\nexpect player.pos.x === 2 && player.pos.z === 2\ndo player.hurt(9)\nwait 0.1\nexpect player.life === 3 : back at the checkpoint with all of it
    do game.finish("lost"); state.was = state.n\nwait 1\nexpect state.n === state.was\nexpect player.hurt(1) === false` }); assert.ok(r.ok, r.text);
});
test("names count per kind, timers end with their thing, what is wrong is said in the words of the game", async () => {
  const dir = G(`${GROUND} game.kind("a", { model: { ball: 0.2 }, start(e) { e.every(0.1, () => { game.state.n = (game.state.n ?? 0) + 1; }); } }); game.kind("b", { model: { ball: 0.2 }, solid: false }); game.place("b", [2, 0]); game.place("a", [3, 0]); game.place("a", [4, 0]); game.place("b", [5, 0], { name: "own" }); game.place("b", [6, 0]);`);
  const r = await play({ path: dir, script: `expect has("a1") && has("a2") && has("b1") && has("b2") && has("own")\nwait 0.5\ndo one("a1").remove(); one("a2").remove(); state.was = state.n\nwait 0.5\nexpect state.n === state.was && state.n > 4\nexpect !game.ray([0, 1, 0], { yaw: 90 }, { far: 3 }).hit` }); assert.ok(r.ok, r.text);
  const none = await play({ path: dir, script: `do game.all("a").forEach((e) => e.remove())\ngo a` }); assert.match(none.text, /there is no a at the moment/); const flat = await play({ path: dir, script: `do one("b1").scale = [1, 2, 1]\nwait 0.1` }); assert.match(flat.text, /scale of "b1" is \[1,2,1\]: it is one number/);
  const early = await play({ path: G(`game.map({ rows: ["#x#"], legend: { x: "late" } }); game.kind("late", {});`), script: "see" }); assert.match(early.text, /above the first line that places it/);
});
test("a script can look before it acts: if, else, while, and it stops what goes on failing", async () => {
  const dir = G(`${GROUND} game.kind("c", { model: { ball: 0.2 }, solid: false, zone: 0.6, enter(e) { e.remove(); } }); for (let i = 0; i < 3; i++) game.place("c", [i * 2 - 2, -4]);`);
  const r = await play({ path: dir, script: `while count("c")\n  go c\nend\nif has("c")\n  expect false\nelse\n  do state.ok = true\nend\nexpect state.ok\nif near("c", 3)\n  expect false : there is none\nend` }); assert.ok(r.ok, r.text);
  const bad = await play({ path: dir, script: "while true for 30\n  go (99, 99)\nend" }); assert.equal(bad.ok, false); assert.match(bad.text, /failed three rounds running/); assert.ok(bad.text.length < 2500, "it does not say it a hundred times"); const slow = await play({ path: dir, script: "while true for 2\n  wait 0.1\nend" }); assert.match(slow.text, /still so after 2 s/);
});
const SIDE = `game.block({ at: [0, -2, 0], size: [8, 2, 3] }); game.block({ at: [8, -2, 0], size: [4, 2, 3] }); game.block({ at: [8, 1, 0], size: [2, 0.2, 2], through: true }); game.kind("lift", { model: { box: [2, 0.3, 2] }, start(e) { const go = (k) => e.tween({ x: k ? 17 : 12 }, 2.5, "smooth", () => go(!k)); go(true); } }); game.place("lift", [12, -0.3, 0]);
  game.block({ at: [22, -2, 0], size: [5, 2, 3] }); game.kind("goal", { model: { ball: 0.2 }, solid: false, zone: 0.6 }); game.place("goal", [8, 1.4, 0], { name: "shelf" }); game.place("goal", [23, 0.4, 0], { name: "far" }); game.kind("coin", { model: { ball: 0.15 }, solid: false, zone: 0.6, enter(e) { e.remove(); } }); game.place("coin", [5, 1.3, 0]);`;
test("in a side view go jumps over gaps, up through ledges, waits for a lift and rides it; what is too high is said to be", async () => {
  const dir = G(`${SIDE} game.place("goal", [0, 6, 0], { name: "sky" }); game.player({ at: [0, 0, 0], view: "side", model: { post: [0.25, 1.2] }, jump: 1.5, lowest: -5 });`);
  const r = await play({ path: dir, script: "map\ngo coin\nexpect !has('coin') : it hangs over the gap\ngo shelf\nexpect player.pos.y > 1.1\ngo far\nexpect player.pos.x > 22\nexpect happened('fell') === 0" }); assert.ok(r.ok, r.text); assert.match(r.text, /FROM THE SIDE/); assert.match(r.text, /=/); assert.match(r.text, /:/); assert.match(r.text, /ride/);
  const no = await play({ path: dir, script: "go sky" }); assert.equal(no.ok, false); assert.match(no.text, /no way to sky .* by steps/); const c = await check({ path: dir, secs: 10 }); assert.doesNotMatch(c.text, /can't get to[^\n]*(shelf|far)/, c.text);
});
test("no way leads through a locked door that is thin", async () => {
  const dir = G(`game.kind("gate", { model: { box: [2, 3, 0.2] }, opens: { lift: 2.8 } }); const m = game.map({ cell: 2, high: 3, rows: ["#####", "#...#", "##+##", "#...#", "#####"], legend: { "+": { place: "gate", with: { name: "gate", locked: true } } } }); game.player({ at: m.at(2, 3) }); game.state.to = m.at(2, 1);`);
  const r = await play({ path: dir, script: "expect !can(state.to)\ndo one('gate').locked = false\nexpect can(state.to)" }); assert.ok(r.ok, r.text);
});
test("bursts, beams and bars are drawn, models stand side by side, a dark picture is called dark", { skip: !findBrowser() }, async () => {
  const dir = G(`game.paints({ earth: { color: "#808080" }, p: { color: "#ff20ff", glow: true } }); ${GROUND} game.kind("a", { model: { box: [1, 2, 1] }, start() { game.state.a = 1; } }); game.kind("b", { model: { ball: 0.3 }, scale: 2 }); game.kind("dot", { model: { box: [0.1, 0.1, 0.1] } }); game.place("a", [6, 6]); `), at = (s: string) => look({ path: dir, script: s, marks: false, width: 480, height: 270 });
  const [none, beam, burst, all, dark] = await Promise.all([at("wait 0.2"), at(`do game.beam([[-3, 1, -4], [3, 2, -4]], { paint: "p", width: 0.1 })\nwait 0.2`), at(`do game.burst([0, 1.6, -3], { paint: "p", n: 40 })\nwait 0.2`), look({ path: dir, show: "models", marks: false, width: 480, height: 270 }), at("do game.light({ hour: 0, sun: 0, sky: 0, indoor: true })\nwait 0.2")]);
  const shine = (o: any) => { const { rgba: data } = decodePNG(o.shots[0].png); let n = 0; for (let i = 0; i < data.length; i += 4) if (data[i] > 150 && data[i + 1] < 110 && data[i + 2] > 150) n++; return n; }; assert.equal(shine(none), 0); assert.ok(shine(beam) > 200, String(shine(beam))); assert.ok(shine(burst) > 60, String(shine(burst)));
  assert.match(beam.text, /Beams: p/); assert.match(all.text, /a +1\.00 x 2\.00 x 1\.00/); assert.match(all.text, /b +1\.20 x 1\.20/); assert.match(dark.text, /DARK/); assert.doesNotMatch(none.text, /DARK/);
});
test("one broken line in a source is told once, not once for each line that needed it", () => {
  const s = new Session(), r = s.apply("canvas 32 32\nshape body nonsense\nhide body\nmove body by=1,1\nhide body"); assert.match(r.text, /lines 3, 4, 5: left out, "body" is missing/); assert.equal(r.text.match(/"body" is missing/g)!.length, 1);
});
test("the engine ships without any model, picture, sound or art of a game", () => {
  const all = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? all(join(d, f.name)) : [join(d, f.name)])); const root = resolve(import.meta.dirname, "../.."), files = all(join(root, "runtime")); assert.ok(files.length > 10); assert.deepEqual(files.filter((f) => !/\.(js|gd|cs)$/.test(f)), []); for (const f of files) assert.doesNotMatch(readFileSync(f, "utf8"), /data:(image|model|audio)|base64,[A-Za-z0-9+/]{40}|tessera/i, f);
  assert.deepEqual(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).files, ["dist/src", "runtime", "docs/artscript.md", "README.md"]); assert.deepEqual(all(join(root, "dist/src")).filter((f) => !/\.(js|ts|map)$/.test(f)), []);
});
test("help covers the engine page by page, without a recipe", () => {
  for (const [t, re] of [["engine", /THE ROUND/], ["engine world", /game\.scatter/], ["engine things", /walkTo/], ["engine make", /game\.rooms/], ["engine play", /expect EXPRESSION/], ["engine look", /show=above/], ["engine lag", /DO FIRST/], ["engine tune", /sweep/]] as const) { const h = helpText(t); assert.match(h, re, t); assert.doesNotMatch(h, /#[0-9a-f]{3,6}\b|\[\s*-?\d+\s*,\s*-?\d+/i, t); }
});
