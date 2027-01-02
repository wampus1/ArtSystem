// How a game is made, step by step: the pages hold what they promise, and the tools they name measure what they say.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { check, create, play, tune } from "../src/game/tools.js";
import { runtime } from "../src/game/site.js";
import { helpText } from "../src/script/help.js";
import { ARTING, DESIGNING, FEEL, LEVELS, POLISH, PROCESS } from "../src/script/help-making.js";

const PAGES = { process: PROCESS, design: DESIGNING, level: LEVELS, feel: FEEL, art: ARTING, polish: POLISH, brute: helpText("engine brute"), playtest: helpText("engine playtest") };
const G = (body: string, tests: Record<string, string> = {}) => { const dir = mkdtempSync(join(tmpdir(), "game-")); create(dir, []); writeFileSync(join(dir, "game.js"), `export default (game) => {\n${body}\n};\n`); for (const [k, t] of Object.entries(tests)) writeFileSync(join(dir, "tests", `${k}.play`), t); return dir; };

test("the pages are found by the words one would ask with, and the first page of the engine names them", () => {
  for (const [q, p] of [["engine process", PROCESS], ["engine design", DESIGNING], ["game design", DESIGNING], ["level design", LEVELS], ["engine level", LEVELS], ["blockout", LEVELS], ["game feel", FEEL], ["engine art", ARTING], ["polish", POLISH], ["engine polish", POLISH]] as const) assert.equal(helpText(q), p, q);
  const first = helpText("engine"); for (const k of Object.keys(PAGES)) assert.match(first, new RegExp(`help "engine ${k}"`)); assert.match(helpText("design"), /^DESIGN: think/); assert.match(helpText("engine levels"), /game\.kind/);
});
test("no page asks for something that cannot be checked, and none holds a recipe", () => {
  const VAGUE = /\b(nice(ly)?|good|great|better|beautiful|cool|fun|interesting|engaging|immersive|exciting|stunning|appropriate(ly)?|proper(ly)?|suitable|reasonabl[ey]|adequate|high[- ]quality|professional|polished|as needed|if necessary|and so on|etc|somewhat|fairly|quite|rather|really|very|a bit|a little|some kind|sort of|try to|consider|should probably|make sure|feels? (right|good))\b/i;
  for (const [k, t] of Object.entries(PAGES)) { for (const l of t.split("\n")) assert.doesNotMatch(l, VAGUE, `${k}: ${l}`); assert.doesNotMatch(t, /#[0-9a-f]{3,6}\b|\[\s*-?\d+\s*,\s*-?\d+/i, k); assert.ok(t.length < 9000, `${k} is ${t.length} long: a page is read at one go`); for (const l of t.split("\n")) assert.ok(l.length < 215, `${k}: ${l}`); }
});
test("every step says when it is done", () => {
  for (const [k, n] of [["design", 10], ["level", 10], ["feel", 9], ["art", 10]] as const) { const parts = PAGES[k].split(/\n(?=\d+ [A-Z])/).slice(1); assert.equal(parts.length, n, k); const open = parts.filter((p) => !p.includes("done when")); assert.deepEqual(open.map((p) => p.slice(0, 40)), [], k); }
  const stages = PROCESS.split(/\n(?=\d [A-Z])/).slice(1); assert.equal(stages.length, 8); for (const s of stages) assert.match(s, /gate:/);
});
test("what the pages name exists: tools, calls, lines of a script, other pages, views", async () => {
  const E = await runtime("engine/engine.js"), P = await runtime("engine/play.js"), g = new E.Game({ models: {}, plans: {}, seed: 1 }); g.begin(() => {}); const server = readFileSync(new URL("../../src/mcp/server.ts", import.meta.url), "utf8");
  for (const [k, t] of Object.entries(PAGES)) {
    for (const m of t.matchAll(/\bgame\.([a-z]\w*)/g)) if (m[1] !== "js") assert.ok(m[1] in g.api, `${k}: game.${m[1]}`);
    for (const m of t.matchAll(/\b(game_[a-z]+)\b/g)) assert.ok(server.includes(`registerTool("${m[1]}"`), `${k}: ${m[1]}`);
    for (const m of t.matchAll(/help "?((?:engine )?[a-z]+)"?/g)) assert.doesNotMatch(helpText(m[1]), /^no (page|help)|there is no page/, `${k}: help ${m[1]}`);
    for (const m of t.matchAll(/kind=([a-z]+)/g)) assert.ok(helpText("view").includes(m[1]), `${k}: kind=${m[1]}`);
    for (const m of t.matchAll(/what=([a-z]+)/g)) assert.ok(helpText("measure").includes(m[1]), `${k}: what=${m[1]}`);
    for (const m of t.matchAll(/show=([a-z]+)/g)) assert.ok(["picture", "above", "models", "map", "words"].includes(m[1]), `${k}: show=${m[1]}`);
  }
  for (const c of ["metrics", "pace", "feedback", "graph", "film", "explore", "expect", "see", "go", "use", "press", "hold", "set", "do", "restart"]) assert.ok(P.COMMANDS.includes(c), c);
});
test("metrics: what it says about gaps and ledges holds in the game", async () => {
  const said = (await play({ path: G(`game.ground({ size: [20, 20] }); game.player({ at: [0, 0], view: "first" });`), script: "metrics" })).text, n = (re: RegExp) => Number(re.exec(said)![1]); const easy = n(/everybody clears\s+([\d.]+)/), hard = n(/a hard one ([\d.]+)/), stop = n(/one that stops: ([\d.]+)/), ledge = n(/ledge to jump on\s+([\d.]+)/), wall = n(/ledge to jump on.*a wall that stops: ([\d.]+)/), door = n(/door or gap to walk through\s+([\d.]+)/);
  const over = async (gap: number) => (await play({ path: G(`game.block({ at: [0, 0, -10], size: [4, 4, 20], paint: undefined }); game.block({ at: [0, 0, ${gap + 10}], size: [4, 4, 20] }); game.ground({ size: [60, 80] }); game.player({ at: [0, 4, -8], turn: 0, view: "first" });`.replace(", paint: undefined", "")), script: "hold run forward 1.35\nwhile player.pos.z < -0.35 for 3\nhold run forward 0.02\nend\nhold run forward jump 0.1\nhold run forward 1\nexpect player.pos.y > 3.9 && player.pos.z > 1" })).ok;
  assert.ok(await over(easy), `${easy} m`); assert.ok(await over(hard), `${hard} m`); assert.ok(!(await over(stop)), `${stop} m`);
  const up = async (h: number) => (await play({ path: G(`game.ground({ size: [40, 40] }); game.block({ at: [0, 0, 6], size: [6, ${h}, 4] }); game.player({ at: [0, 2], turn: 0, view: "first" });`), script: "hold forward 0.4\nhold forward jump 0.1\nhold forward 1.2\nexpect player.pos.y > 0.4" })).ok; assert.ok(await up(ledge)); assert.ok(!(await up(wall)));
  assert.ok((await play({ path: G(`game.ground({ size: [40, 40] }); for (const s of [-1, 1]) game.block({ at: [s * (4 + ${door} / 2), 0, 4], size: [8, 3, 0.4] }); game.player({ at: [3, 0], view: "first" });`), script: "go (0, 8) for 20" })).ok, `${door} m wide`);
});
const ROOM = `game.ground({ size: [30, 30] }); game.sounds({ a: { wave: "sine", from: 300, to: 200, secs: 0.1 } }); game.kind("near", { model: { box: [0.4, 1, 0.4] }, use: { label: "press", do(e) { if (e.data.mute) return; game.sound("a", e); e.tween({ scale: 1.1 }, 0.1); } } }); game.place("near", [0, 4], { name: "one" }); game.kind("dumb", { model: { box: [0.4, 1, 0.4] }, use: { label: "press", do() {} } }); game.place("dumb", [6, 4]); game.player({ at: [0, 0], view: "first" });`;
test("feedback names what nothing answers, pace the stretches in which nothing happens", async () => {
  const r = await play({ path: G(ROOM), script: "pace\nfeedback\nuse one\nuse dumb1\npress jump\nwait 20" }); assert.ok(r.ok, r.text); assert.match(r.text, /NOTHING ANSWERS: .*use dumb/); assert.match(r.text, /NOTHING ANSWERS: .*jump/); assert.doesNotMatch(r.text, /NOTHING ANSWERS: .*use near/); assert.match(r.text, /use near\s+1\s+1\s+1/); const quiet = Number(/longest without anything: ([\d.]+)/.exec(r.text)![1]); assert.ok(quiet > 19 && quiet < 22, String(quiet));
  assert.match((await play({ path: G(ROOM), script: "pace now" })).text, /stands alone/);
});
test("game_check lists what is not finished, without calling it broken", async () => {
  const bare = await check({ path: G(ROOM), secs: 5 }); assert.ok(bare.ok, bare.text); assert.match(bare.text, /NOT FINISHED/); assert.match(bare.text, /game has no end/); assert.match(bare.text, /plain forms: .*near/); assert.match(bare.text, /nothing on the screen/); assert.match(bare.text, /within 0\.1 s of: .*use dumb/);
  const end = `${ROOM} game.hud("n", () => 1); game.on("used", ({ thing }) => { if (thing.name === "one") game.finish("won", "done"); else game.finish("lost", "gone"); });`, a = await check({ path: G(end), secs: 3 }); assert.match(a.text, /no test in tests\/ plays to an end/); const b = await check({ path: G(end, { win: "use one\nexpect ended.result === \"won\"" }), secs: 3 }); assert.match(b.text, /no test reaches the end "lost"/); assert.doesNotMatch(b.text, /plays to an end|nothing on the screen/);
});
test("a sweep in which nothing changes says so, and a place with a number missing says where it comes from", async () => {
  const r = await tune({ path: G(`const T = game.tune({ idle: { value: 1, min: 0, max: 9 }, far: { value: 2, min: 0, max: 9 } }); ${ROOM} game.state.v = T.idle * 0; game.state.w = T.far;`), sweep: { idle: [1, 5] }, measure: ["state.v"], script: "wait 1", seeds: 1 }); assert.match(r.text, /NOTHING CHANGES with idle/); assert.doesNotMatch((await tune({ path: G(`const T = game.tune({ far: { value: 2, min: 0, max: 9 } }); ${ROOM} game.state.w = T.far;`), sweep: { far: [1, 5] }, measure: ["state.w"], script: "wait 1", seeds: 1 })).text, /NOTHING CHANGES/);
  assert.match((await play({ path: G(`${ROOM} const p = [1, 0, 2]; game.place("near", [p.x + 1, p.z]);`), script: "wait 1" })).text, /has a number missing/);
});
test("freeze takes no tick from a script, and refuses what is no moment", async () => {
  const run = async (f: string) => (await play({ path: G(`${ROOM} game.action("a", { key: "KeyF", label: "a", do() { ${f} } });`), script: "press a\nhold forward 1\nexpect time < 1.2" })); const a = await run("game.freeze(0.1);"), b = await run(""); assert.ok(a.ok, a.text); const at = (t: string) => /moved .*/.exec(t)?.[0]; assert.equal(at(a.text), at(b.text)); assert.match((await run("game.freeze(3);")).text, /at most 0\.5/);
});
