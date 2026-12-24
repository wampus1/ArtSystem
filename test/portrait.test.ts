import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Session } from "../src/session.js";
import { helpText } from "../src/script/help.js";
import { bundle } from "../src/render/targets.js";
import { view } from "../src/render/views.js";
import { MOODS, faceOf } from "../src/core/portrait.js";

const LET = "s=#b87858:skin k=#201820 w=#eee6da i=#4a7a90 l=#a85850 h=#6a4028 r=#486a8c c=#d8c8a0 m=#9098a8:metal", person = (args = "", more = "") => `canvas 48x64\nportrait p size=48x64 ${args} ${LET.split(" ").filter((q) => (q[0] !== "m" || /^ {2}m /m.test(more))).join(" ")}\n  s face\n  k eyes white=w iris=i\n  h brows\n  l mouth\n  h hair len=8\n  r garment open=[(-3,-9),(3,-9),(0,-18)] trim=c\n${more}end`;
const go = (t: string) => { const s = new Session(), r = s.apply(t); assert.ok(!r.failed, r.text); const n = [...s.doc.nodes.values()].find((q) => q.props.portrait)!; return { s, n, r, rows: n.props.rows.split("/") }; };
const mid = (rows: string[], l: string) => { let a = 0, n = 0; rows.forEach((r) => [...r].forEach((c, x) => { if (c === l) { a += x; n++; } })); return n ? a / n : NaN; }, count = (rows: string[], l: string) => rows.join("").split(l).length - 1;

test("a portrait has a face with two eyes, a mouth, hair above and clothes below", () => {
  const { rows } = go(person()); assert.equal(rows.length, 64); assert.ok(rows.every((r) => r.length === 48)); for (const l of "skwilhrc") assert.ok(count(rows, l) > 2, l);
  const y = (l: string) => rows.map((r, i) => (r.includes(l) ? i : -1)).filter((i) => i >= 0); assert.ok(y("h")[0] < y("i")[0] && y("i")[0] < y("l")[0] && y("l")[0] < y("r")[0] + 20);
});
test("the head turns to the side it is told to, and the eyes look where they should", () => {
  const eyes = (a: string) => mid(go(person(a)).rows, "i"); assert.ok(eyes("turn=(30)") > eyes("turn=(0)") + 1); assert.ok(eyes("turn=(-30)") < eyes("turn=(0)") - 1); for (const [from, to] of [[0, 24], [24, 48]]) { // each eye by itself
    const one = (a: string) => mid(go(person(a)).rows.map((r) => r.slice(from, to)), "i"); assert.ok(one("turn=(0) gaze=(1,0)") > one("turn=(0) gaze=(-1,0)") + 0.5, `eye from ${from}`); }
});
test("moods change the face and nothing else; the same input gives the same picture", () => {
  const a = go(person()), b = go(person()); assert.deepEqual(a.rows, b.rows); const before = count(a.rows, "r"); a.s.apply("portrait p mood=laugh"); const rows = a.n.props.rows.split("/"); assert.notDeepEqual(rows, b.rows); assert.ok(count(rows, "i") < 3, "a laugh shuts the eyes"); assert.ok(Math.abs(count(rows, "r") - before) < 25);
  a.s.apply("portrait p mood=calm"); assert.deepEqual(a.n.props.rows.split("/"), b.rows); for (const m of Object.keys(MOODS)) assert.ok(Object.values(faceOf({ [m]: 1 })).every(Number.isFinite));
});
test("a hood covers the hair and leaves the face free", () => {
  const { rows } = go(person("turn=(15)", "  m lathe profile=[(0,12),(5,11),(7.8,7),(7.8,-4),(9,-13)] open=[(-5,6),(5,6),(5,-6),(0,-10),(-5,-6)]\n")); assert.ok(count(rows, "m") > 200); assert.ok(count(rows, "i") >= 2); assert.ok(count(rows, "h") < count(go(person("turn=(15)")).rows, "h") / 2);
});
test("add keeps the rest, advice names what is missing, mistakes say where", () => {
  const { s, n } = go(person()), was = count(n.props.rows.split("/"), "r"); assert.ok(!s.apply("portrait p add=true l=#a85850\n  l mouth width=1.3 full=1\nend").failed); assert.ok(count(n.props.rows.split("/"), "r") > was - 20);
  const r = new Session().apply("canvas 48x64\nportrait q turn=(0) s=#b87858:skin\n  s face\nend"); assert.match(r.text, /no eyes/); assert.match(r.text, /straight ahead/); assert.match(new Session().apply("canvas 48x64\nportrait q s=#b87858:skin\n  s face jaww=1\nend").text, /line 3: face has no jaww=/); assert.match(new Session().apply(person("mood=hapy")).text, /no mood "hapy"/);
});
test("moods are exported as frames for a dialog, and shown side by side", () => {
  const { s } = go(person("moods=calm,anger:0.7 talk=true")), dir = mkdtempSync(join(tmpdir(), "art-")); bundle(s.doc, { dir, name: "p", target: "json" }); const j = JSON.parse(readFileSync(join(dir, "p.json"), "utf8")); for (const k of ["calm", "calm_talk", "calm_blink", "anger_0_7", "anger_0_7_talk"]) assert.ok(j.animations[k], k);
  assert.match(JSON.stringify(view(s.doc, { kind: "moods" })).slice(-4000), /moods/);
});
test("the help teaches the language and gives no ready-made person", () => {
  const t = helpText("portrait").split("syntax:")[0]; assert.match(t, /BEFORE THE FIRST LINE/); assert.ok(!/(lock|limb|ball|line|dot|rings) \(-?\d/.test(t)); assert.ok(!/(profile|shape|open)=\[\(-?\d/.test(t)); assert.ok(!/=#[0-9a-f]{6}/i.test(t));
});
test("faces are quiet by default: at most five broad tones of skin (whole and half steps), no painted lips; real= brings the anatomy back", () => {
  const tones = (x: string) => { const { n, rows } = go(person("turn=(20)").replace("s face", `s face${x}`)), T = n.props.tones, eye = rows.findIndex((r) => r.includes("i")), all: string[] = []; for (let y = eye - 6; y < eye + 8; y++) for (let i = 0; i < 48; i++) if (rows[y][i] === "s" && T[y * 48 + i] !== "0") all.push(T[y * 48 + i]); const set = new Set(all.filter((t) => all.filter((u) => u === t).length > all.length * 0.05)); return { set, // broad tones; the nose is drawn with single pixels, tone 0 is the contour
 lips: count(rows, "l") }; };
  const a = tones(""), b = tones(" real=1"); assert.ok(a.set.size <= 5, [...a.set].join()); assert.ok(b.lips > a.lips);
});
test("a portrait is drawn: contours part jaw, hair and collar, ink=0 leaves them out", () => {
  const a = count(go(person("turn=(20)")).rows, "k"), b = count(go(person("turn=(20) ink=0")).rows, "k"); assert.ok(a > b + 40, `${a} ${b}`);
});
test("plates overlap in lames, brows never lie on a helmet", () => {
  const plate = (x: string) => count(go(person("turn=(20)", `  m lathe profile=[(6,-9),(9,-16)] at=(0,0,-4) on=body${x}\n`)).rows, "k"); assert.ok(plate(" lames=3") > plate("") + 8);
  const { rows, n } = go(person("turn=(20) mood=surprise", "  m lathe profile=[(0,12),(6,10),(8,1.6)]\n")); void n; const low = rows.findIndex((r) => r.includes("i")); assert.ok(rows.slice(0, low - 6).every((r) => !/m+h+m/.test(r)));
  assert.match(new Session().apply(person("", "  m ball (13,-16,-4,5) on=body mirror\n  m panel shape=[(-6,-15),(6,-15),(0,-30)]\n")).text, /smooth all over/);
});
test("hair lies over the eyebrows and close to the skull", () => {
  const text = (hair: string) => `canvas 80x104\nportrait p size=80x104 turn=(0) s=#b87858:skin k=#201820 w=#eee6da i=#4a7a90 h=#6a4028 b=#20c040 r=#486a8c\n  s face\n  k eyes white=w iris=i\n  b brows\n  h hair ${hair}\n  r garment\nend`;
  const open = go(text("len=9")).rows, deep = go(text("len=9 fringe=0.6")).rows; assert.ok(count(open, "b") > 8); assert.ok(count(deep, "b") < count(open, "b") / 2, `${count(deep, "b")} of ${count(open, "b")}`);
  const wide = (v: number) => { const c = go(text(`len=9 volume=${v}`)).rows.map((r) => r.lastIndexOf("h") - r.indexOf("h")); return Math.max(...c); }, head = 62; assert.ok(wide(0.3) < head * 0.86, String(wide(0.3))); assert.ok(wide(1) > wide(0.3));
});
test("stitches and rivets run along an edge without touching, and never leak onto other forms", () => {
  const { rows } = go(person("turn=(20)", "  r garment open=[(-6,-9),(6,-9),(0,-26)] thick=1 stitch=w\n  m lathe profile=[(0,12.4),(6.2,9.4),(7.8,4.2)] trim=k tw=1 rivets=w\n")), top = rows.slice(0, 26), low = rows.slice(44);
  assert.ok(count(top, "w") >= 2, `rivets ${count(top, "w")}`); assert.ok(count(low, "w") >= 4, `stitches ${count(low, "w")}`);
  for (const part of [top, low]) for (const [y, r] of part.entries()) for (let x = 0; x < r.length; x++) if (r[x] === "w") assert.ok(r[x + 1] !== "w" && part[y + 1]?.[x] !== "w");
});
const inks = (n: { props: Record<string, string> }, l: string, x0: number, x1: number, y0: number, y1: number) => { const r = n.props.rows.split("/"), w = r[0].length; let c = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (r[y][x] === l && n.props.tones[y * w + x] === "0") c++; return c; };
test("modeled is the default; style=drawn has big eyes, coloured lines and vivid ramps and is kept by later edits", () => {
  const a = go(person("turn=(20) style=drawn")), b = go(person("turn=(20)")); assert.ok(count(a.rows, "i") + count(a.rows, "w") > 1.5 * (count(b.rows, "i") + count(b.rows, "w"))); assert.ok(inks(a.n, "h", 0, 48, 0, 40) > 12, "hair is lined in its own dark"); assert.notDeepEqual(a.rows, b.rows);
  a.s.apply("portrait p mood=joy"); assert.equal(JSON.parse(a.n.props.portrait).style, "drawn"); b.s.apply("portrait p mood=joy"); assert.equal(JSON.parse(b.n.props.portrait).style, undefined);
  assert.match(new Session().apply(person("style=manga")).text, /drawn or modeled/);
});
test("a drawn head mirrors, keeps both eyes at any turn, and every mood is its own picture", () => {
  for (const y of [-55, -35, 0, 35, 55]) { const { rows } = go(person(`turn=(${y}) style=drawn`)); assert.ok(count(rows, "i") >= 8, `turn ${y}`); } const seen = new Set<string>(); const q = go(person("turn=(20) style=drawn")); for (const m of Object.keys(MOODS)) { q.s.apply(`portrait p mood=${m}`); seen.add(q.n.props.rows + q.n.props.tones); } assert.equal(seen.size, Object.keys(MOODS).length);
});
const HAIR = (k: string) => person(`turn=(15)`).replace(/  h hair[^\n]*/, `  h hair ${k}`);
test("short hair stays above the jaw, long hair falls past it, and a small tilt leaves the mouth level", () => {
  const low = (r: string[]) => r.reduce((m, q, y) => (q.includes("h") ? y : m), 0), a = go(HAIR("len=6")), b = go(HAIR("len=20")); assert.ok(low(b.rows) - low(a.rows) > 8, `${low(a.rows)} ${low(b.rows)}`);
  const at = (t: string) => { const { n } = go(person(t)), r = n.props.rows.split("/"), ys = r.map((q, y) => (q.includes("l") ? y : -1)).filter((y) => y >= 0); return Math.max(...ys) - Math.min(...ys); }; assert.ok(at("turn=(10,0,4)") <= at("turn=(10)") + 1);
});
test("faces are sculpted: relief gives the skin more tones, detail=0 leaves them out, and a frown folds the brow", () => {
  const at = (x: string, m = "calm") => go(person(`turn=(20) mood=${m}`).replace("s face", `s face${x}`)), used = (q: ReturnType<typeof go>) => { const T = q.n.props.tones, c = new Map<string, number>(); q.n.props.rows.replace(/\//g, "").split("").forEach((l: string, i: number) => { if (l === "s") c.set(T[i], (c.get(T[i]) ?? 0) + 1); }); return [...c.values()].filter((n) => n > 3).length; };
  const a = at(""), b = at(" detail=0"); assert.ok(used(a) >= 5, String(used(a))); assert.notEqual(a.n.props.tones, b.n.props.tones); assert.notEqual(at("", "anger").n.props.tones, a.n.props.tones);
});
