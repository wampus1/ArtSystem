import { after, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { check, closeBrowser, create, lag, look, play, serve, tune, web } from "../src/game/tools.js";
import { findBrowser } from "../src/game/browser.js";
import { runtime } from "../src/game/site.js";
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
test("the engine ships without any model, picture, sound or art of a game", () => {
  const all = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? all(join(d, f.name)) : [join(d, f.name)])); const root = resolve(import.meta.dirname, "../.."), files = all(join(root, "runtime")); assert.ok(files.length > 10); assert.deepEqual(files.filter((f) => !/\.(js|gd|cs)$/.test(f)), []); for (const f of files) assert.doesNotMatch(readFileSync(f, "utf8"), /data:(image|model|audio)|base64,[A-Za-z0-9+/]{40}|tessera/i, f);
  assert.deepEqual(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).files, ["dist/src", "runtime", "docs/artscript.md", "README.md"]); assert.deepEqual(all(join(root, "dist/src")).filter((f) => !/\.(js|ts|map)$/.test(f)), []);
});
test("help covers the engine page by page, without a recipe", () => {
  for (const [t, re] of [["engine", /THE ROUND/], ["engine world", /game\.scatter/], ["engine things", /walkTo/], ["engine make", /game\.rooms/], ["engine play", /expect EXPRESSION/], ["engine look", /show=above/], ["engine lag", /DO FIRST/], ["engine tune", /sweep/]] as const) { const h = helpText(t); assert.match(h, re, t); assert.doesNotMatch(h, /#[0-9a-f]{3,6}\b|\[\s*-?\d+\s*,\s*-?\d+/i, t); }
});
