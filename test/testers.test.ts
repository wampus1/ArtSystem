import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { brute, playtest, play } from "../src/game/tools.js";

const engine = (f: string) => import(new URL(`../../runtime/engine/${f}`, import.meta.url).href), { Game } = await engine("engine.js"), { Player } = await engine("play.js"), { Net, ABOUT, CHOICE } = await engine("brain.js"), { Sight, Hands } = await engine("sight.js"), { chance } = await engine("gen.js");
const make = (f: (game: any) => void) => { const g = new Game({}); g.begin((game: any) => { game.paints({ a: { color: "#888888" } }); f(game); }); return g; }, run = async (g: any, script: string, o: any = {}) => { const p = new Player(g, { quiet: true, ...o }); if (o.sight) p.sight = new Sight(g, {}); if (o.hands) p.human = new Hands(o.hands, chance("t")); await p.run(script); return p; };
const box = (...s: number[]) => ({ box: s, paint: "a" }), root = mkdtempSync(join(tmpdir(), "testers-")); after(() => rmSync(root, { recursive: true, force: true }));
const folder = (name: string, code: string) => { const d = join(root, name); mkdirSync(d); writeFileSync(join(d, "game.js"), code); return d; };

test("the network learns which choice is good in which situation", () => {
  const N = new Net(3), r = chance("data"), one = () => { const s = new Float32Array(ABOUT), o = new Float32Array(CHOICE), a = r() < 0.5 ? 1 : 0, b = r() < 0.5 ? 1 : 0; s[3] = a; o[5] = b; return { s, o, y: [a === b ? 1 : 0, 0] }; };
  const bad = () => { let n = 0; for (let i = 0; i < 100; i++) { const q = one(); N.about(q.s); if (!(Math.abs(N.judge(q.o)[0] - q.y[0]!) < 0.3)) n++; } return n; }, before = bad(); for (let i = 0; i < 400; i++) N.learn(Array.from({ length: 16 }, one), [], 0.005); const left = bad(); assert.ok(before > 40 && left <= 3, `${before} then ${left} of 100 wrong`);
});
test("a script may try a line; going ends when a panel stops the world; what hangs on a player that left does not run in a circle", async () => {
  const g = make((game) => { game.ground({ size: [60, 60], paint: "a" }); game.kind("sign", { model: box(1, 1, 1) }); game.place("sign", [0, 20]); game.player({ at: [0, 0] }); game.update(() => { if (game.who.pos.z > 5 && !game.state.met) { game.state.met = true; game.panel("halt", () => [{ press: "on", do: () => game.panel("halt", null) }], { pause: true }); } }); });
  const p = await run(g, "try go nowhere\ntry go sign\nexpect player.pos.z < 7\npress [on]\ngo sign\nexpect player.pos.z > 15"); assert.deepEqual(p.fails, []);
  const h = make((game) => { for (const n of ["one", "two"]) game.level(n, () => { game.ground({ size: [40, 40], paint: "a" }); game.player({ at: [0, 0] }); }); }), old = h.player; h.go("two"); h.step(); h.step(); assert.notEqual(old, h.player); assert.doesNotThrow(() => h.ray(old, [0, 1, 10]));
});
const ROOM = `export default (game) => {
  game.paints({ a: { color: "#777777" } }); game.state.coins = 2; game.state.gems = 0; game.state.order = [];
  game.map({ rows: ["############", "#..........#", "#..........#", "#..........#", "#####.######", "#..........#", "############"], cell: 2, high: 3, wall: "a", floor: "a", at: [0, 0] });
  game.kind("shop", { model: { box: [1, 1, 1] }, use: { label: "buy", do: () => { game.state.coins -= 1; game.state.gems += 1; } } });
  game.kind("lever", { model: { box: [0.4, 1, 0.4] }, use: { label: "pull", do: (e) => { game.state.order.push(e.name); if (game.state.order.slice(-2).join() === "lever2,lever1") game.nothing.here(); } } });
  game.kind("key", { model: { box: [0.3, 0.3, 0.3] }, use: { label: "take", do: (e) => { game.state.key = true; e.remove(); } } });
  game.kind("chest", { model: { box: [1, 0.8, 0.8] }, use: { label: "open", do: () => { if (game.state.key || game.state.gems > 2) game.finish("won", "the chest opens"); else game.say("It is locked."); } } });
  const R = (c, r) => [c * 2 + 1 - 12, r * 2 + 1 - 7]; game.place("shop", R(2, 1)); game.place("lever", R(5, 1)); game.place("lever", R(8, 1)); game.place("key", R(10, 3)); game.place("chest", R(3, 5)); game.player({ at: R(5, 3) });
};`;
test("brute force finds the error, the broken rule and the way around the key, and each find is a test that repeats it", { timeout: 90000 }, async () => {
  const d = folder("room", ROOM), r = await brute({ path: d, secs: 9, never: ["state.coins < 0"], without: ["key"], cores: 2, anew: true }); assert.equal(r.ok, false); assert.match(r.text, /ERROR/); assert.match(r.text, /RULE BROKEN[\s\S]*state\.coins < 0/); assert.match(r.text, /REACHED: won in/); assert.match(r.text, /WON AS WELL WITHOUT:[\s\S]*key/); assert.ok(existsSync(join(d, ".brute", "net.json")));
  const win = readFileSync(join(d, ".brute", "brute-win.play"), "utf8"), again = await play({ path: d, script: win }); assert.ok(again.ok, again.text);
});
test("a person is not told what cannot be seen: words too short to read, a blow from behind, keys nobody named", async () => {
  const g = make((game) => { game.ground({ size: [60, 60], paint: "a" }); game.kind("arrow", { model: box(0.5, 0.5, 0.5) }); game.kind("crate", { model: box(1, 1, 1), use: { label: "open", do() {} } }); const b = game.place("arrow", [0, -8]); game.place("crate", [0, 6]); game.place("crate", [0, -3]); game.action("zap", { key: "q", label: "zap", do: () => {} }); game.player({ at: [0, 0], view: "first", turn: 0, life: 5 }); game.after(1, () => game.show("The bridge in the north falls down at the third bell of the evening", 0.6)); game.after(2, () => game.who.hurt(1, { by: b })); });
  const p = await run(g, "wait 1\npress zap\nwait 2", { sight: true }), t = p.sight.report(); assert.match(t, /GONE BEFORE IT COULD BE READ: 1/); assert.match(t, /NEVER TOLD[^\n]*zap \[q\]/); assert.match(t, /HURT WITHOUT A CHANCE: 1 of 1[\s\S]*not in the picture/); assert.match(t, /WALKED PAST[^\n]*crate2/); assert.doesNotMatch(t, /crate1/);
});
test("looking changes nothing in the game, and slower hands take longer", async () => {
  const def = (game: any) => { game.ground({ size: [60, 60], paint: "a" }); game.kind("crate", { model: box(1, 1, 1), use: { label: "open", do() {} } }); game.place("crate", [3, 9]); game.player({ at: [0, 0] }); }, s = "use crate\npress jump\nhold left 1\nuse crate", a = make(def), b = make(def), c = make(def); await run(a, s); await run(b, s, { sight: true }); await run(c, s, { hands: "new" }); assert.deepEqual([a.time, a.player.pos.x, a.player.pos.z], [b.time, b.player.pos.x, b.player.pos.z]); assert.ok(c.time > a.time + 0.8, `${c.time} ${a.time}`);
});
test("a visit gives numbers instead of names, goes on step by step, and ends with what was unclear", { timeout: 60000 }, async () => {
  const d = folder("visit", ROOM), o = { path: d, picture: false }, a = await playtest({ ...o, begin: true }); assert.match(a.text, /#1 /); assert.doesNotMatch(a.text, /lever|chest|shop/);
  await assert.rejects(playtest({ ...o, do: "use" }), /goal= and expect=/); const b = await playtest({ ...o, do: "walk to #1; use", goal: "none, I do not know", expect: "the chest opens", took: "1 = a stone" }); assert.match(b.text, /You spoke of "chest"/);
  const c = await playtest({ ...o, do: "walk forward 1", goal: "look around", expect: "I move", felt: "confused: nothing said what it did", end: true, keep: "first" }); assert.doesNotMatch(c.text, /HAS CHANGED/); assert.match(c.text, /DID NOT KNOW WHAT TO DO: 1/); assert.match(c.text, /NOT AS EXPECTED: 1/); assert.match(c.text, /a stone  \|  /); assert.match(c.text, /spoke of things that had not been shown: chest/);
  const k = await play({ path: d, test: "first" }); assert.ok(k.ok, k.text); const w = await playtest({ path: d, test: "first" }); assert.match(w.text, /practised +\d+ of \d+ get through/);
});
