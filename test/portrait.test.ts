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
import { measure } from "../src/perception/measure.js";
import { clusterStats } from "../src/perception/clusters.js";
import { drape, relit } from "../src/core/cloth.js";

const LET = "s=#b87858:skin k=#201820 w=#eee6da i=#4a7a90 l=#a85850 h=#6a4028 r=#486a8c c=#d8c8a0 m=#9098a8:metal", person = (args = "", more = "") => `canvas 48x64\nportrait p size=48x64 ${args} ${LET.split(" ").filter((q) => (q[0] !== "m" || /^ {2}m /m.test(more))).join(" ")}\n  s face\n  k eyes white=w iris=i\n  h brows\n  l mouth\n  h hair len=8\n  r garment open=[(-3,-9),(3,-9),(0,-18)] trim=c\n${more}end`;
const sized = (z: string, args = "", more = "") => person(args, more).replace("canvas 48x64", `canvas ${z}`).replace("size=48x64", `size=${z}`);
const go = (t: string) => { const s = new Session(), r = s.apply(t); assert.ok(!r.failed, r.text); const n = [...s.doc.nodes.values()].find((q) => q.props.portrait)!; return { s, n, r, rows: n.props.rows.split("/") }; };
const mid = (rows: string[], l: string) => { let a = 0, n = 0; rows.forEach((r) => [...r].forEach((c, x) => { if (c === l) { a += x; n++; } })); return n ? a / n : NaN; }, count = (rows: string[], l: string) => rows.join("").split(l).length - 1;

const inks = (n: { props: Record<string, string> }, l: string, x0: number, x1: number, y0: number, y1: number) => { const r = n.props.rows.split("/"), w = r[0].length; let c = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (r[y][x] === l && n.props.tones[y * w + x] === "0") c++; return c; };
const HAIR = (k: string) => person(`turn=(15)`).replace(/  h hair[^\n]*/, `  h hair ${k}`);
test("a portrait has a face with two eyes, a mouth, hair above and clothes below", () => {
  const { rows } = go(person()); assert.equal(rows.length, 64); assert.ok(rows.every((r) => r.length === 48)); for (const l of "skwilhrc") assert.ok(count(rows, l) > 2, l);
  const y = (l: string) => rows.map((r, i) => (r.includes(l) ? i : -1)).filter((i) => i >= 0); assert.ok(y("h")[0] < y("i")[0] && y("i")[0] < y("l")[0] && y("l")[0] < y("r")[0] + 20);
});
test("moods change the face and nothing else; the same input gives the same picture", () => {
  const a = go(person()), b = go(person()); assert.deepEqual(a.rows, b.rows); const before = count(a.rows, "r"); a.s.apply("portrait p mood=laugh"); const rows = a.n.props.rows.split("/"); assert.notDeepEqual(rows, b.rows); assert.ok(count(rows, "i") < 3, "a laugh shuts the eyes"); assert.ok(Math.abs(count(rows, "r") - before) < 25);
  a.s.apply("portrait p mood=calm"); assert.deepEqual(a.n.props.rows.split("/"), b.rows); for (const m of Object.keys(MOODS)) assert.ok(Object.values(faceOf({ [m]: 1 })).every(Number.isFinite));
});
test("add keeps the rest, advice names what is missing, mistakes say where", () => {
  const { s, n } = go(person()), was = count(n.props.rows.split("/"), "r"); assert.ok(!s.apply("portrait p add=true l=#a85850\n  l mouth width=1.3 full=1\nend").failed); assert.ok(count(n.props.rows.split("/"), "r") > was - 20);
  const r = new Session().apply("canvas 48x64\nportrait q turn=(0) s=#b87858:skin\n  s face\nend"); assert.match(r.text, /no eyes/); assert.match(r.text, /straight ahead/); assert.match(new Session().apply("canvas 48x64\nportrait q s=#b87858:skin\n  s face jaww=1\nend").text, /line 3: face has no jaww=/); assert.match(new Session().apply(person("mood=hapy")).text, /no mood "hapy"/);
});
test("the help teaches the language and gives no ready-made person", () => {
  const t = helpText("portrait").split("syntax:")[0]; assert.match(t, /BEFORE THE FIRST LINE/); assert.ok(!/(lock|limb|ball|line|dot|rings) \(-?\d/.test(t)); assert.ok(!/(profile|shape|open)=\[\(-?\d/.test(t)); assert.ok(!/=#[0-9a-f]{6}/i.test(t));
});
test("a portrait is drawn: contours part jaw, hair and collar, ink=0 leaves them out", () => {
  const big = (x: string) => count(go(sized("96x120", `turn=(20) head=64 ${x}`)).rows, "k"); assert.ok(big("") > big("ink=0") + 40);
  const line = (x: string) => { const { n } = go(person(`turn=(20) ${x}`)), L = n.props.rows.replace(/\//g, ""); return [...L].filter((l, i) => "shr".includes(l) && n.props.tones[i] === "0").length; }; assert.ok(line("") > line("ink=0") + 25, `small: lines in the darkest tone of the thing itself, ${line("")} ${line("ink=0")}`);
});
test("hair lies over the eyebrows and close to the skull", () => {
  const text = (hair: string) => `canvas 80x104\nportrait p size=80x104 turn=(0) s=#b87858:skin k=#201820 w=#eee6da i=#4a7a90 h=#6a4028 b=#20c040 r=#486a8c\n  s face\n  k eyes white=w iris=i\n  b brows\n  h hair ${hair}\n  r garment\nend`;
  const open = go(text("len=9")).rows, deep = go(text("len=9 fringe=0.6")).rows; assert.ok(count(open, "b") > 8); assert.ok(count(deep, "b") < count(open, "b") / 2, `${count(deep, "b")} of ${count(open, "b")}`);
  const wide = (v: number) => { const c = go(text(`len=9 volume=${v}`)).rows.map((r) => r.lastIndexOf("h") - r.indexOf("h")); return Math.max(...c); }, head = 62; assert.ok(wide(0.3) < head * 0.86, String(wide(0.3))); assert.ok(wide(1) > wide(0.3));
});
test("modeled is the default; style=drawn has big eyes, coloured lines and vivid ramps and is kept by later edits", () => {
  const a = go(person("turn=(20) style=drawn")), b = go(person("turn=(20)")); assert.ok(count(a.rows, "i") + count(a.rows, "w") > 1.5 * (count(b.rows, "i") + count(b.rows, "w"))); assert.ok(inks(a.n, "h", 0, 48, 0, 40) > 12, "hair is lined in its own dark"); assert.notDeepEqual(a.rows, b.rows);
  a.s.apply("portrait p mood=joy"); assert.equal(JSON.parse(a.n.props.portrait).style, "drawn"); b.s.apply("portrait p mood=joy"); assert.equal(JSON.parse(b.n.props.portrait).style, undefined);
  assert.match(new Session().apply(person("style=manga")).text, /drawn or modeled/);
});
test("short hair stays above the jaw, long hair falls past it, and a small tilt leaves the mouth level", () => {
  const low = (r: string[]) => r.reduce((m, q, y) => (q.includes("h") ? y : m), 0), a = go(HAIR("len=6")), b = go(HAIR("len=20")); assert.ok(low(b.rows) - low(a.rows) > 8, `${low(a.rows)} ${low(b.rows)}`);
  const at = (t: string) => { const { n } = go(person(t)), r = n.props.rows.split("/"), ys = r.map((q, y) => (q.includes("l") ? y : -1)).filter((y) => y >= 0); return Math.max(...ys) - Math.min(...ys); }; assert.ok(at("turn=(10,0,4)") <= at("turn=(10)") + 1);
});
test("hair and beard are carved: len, fringe, part and rough change the mass, and long hair lies on the shoulders, not in them", () => {
  const at = (h: string, b = "") => go(sized("64x80", "turn=(20)", b).replace("h hair len=8", `h hair ${h}`)).rows, low = (r: string[]) => Math.max(...r.map((q, y) => (q.includes("h") ? y : -1)));
  const short = at("len=6"), long = at("len=24"); assert.ok(low(long) > low(short) + 15, `${low(long)} ${low(short)}`); assert.ok(count(long, "h") > count(short, "h") * 1.3); assert.notDeepEqual(at("len=8 fringe=3"), at("len=8")); assert.notDeepEqual(at("len=8 part=-0.8"), at("len=8 part=0.8")); assert.notDeepEqual(at("len=12 rough=0"), at("len=12 rough=1"));
  const bearded = at("len=6", "  h beard len=6 full=1\n"); assert.ok(count(bearded, "h") > count(short, "h") + 100);
});
test("carve cuts and raises: a groove and a ridge light opposite sides, only the named material changes", () => {
  const at = (l: string) => go(sized("96x120", "turn=(0) head=60", l)).n.props, plain = at(""), cut = at("  r carve (5,-13) (9,-19) w=0.5 h=-1\n"), ridge = at("  r carve (5,-13) (9,-19) w=0.5 h=1\n"); assert.equal(cut.rows, plain.rows); assert.notEqual(cut.tones, plain.tones); assert.notEqual(cut.tones, ridge.tones);
  const L = plain.rows.replace(/\//g, ""); [...cut.tones].forEach((t, i) => { if (t !== plain.tones[i]) assert.equal(L[i], "r"); }); assert.ok(new Session().apply(person("", "  r carve (5,-13)\n")).failed);
});
test("one calm tone carries each material: skin and cloth are not cut into equal shares, and carved metal survives the cleanup", () => {
  const p = go(sized("96x120", "turn=(20) head=60")).n.props, L = p.rows.replace(/\//g, ""), share = (l: string) => { const c = new Map<string, number>(); let n = 0; [...L].forEach((q, i) => { if (q === l) { n++; c.set(p.tones[i], (c.get(p.tones[i]) ?? 0) + 1); } }); return Math.max(...c.values()) / n; }; assert.ok(share("s") > 0.35, String(share("s"))); assert.ok(share("r") > 0.45, String(share("r")));
  const at = (x: string) => go(sized("96x120", "turn=(0) head=60", `  m panel shape=[(-7,-13),(7,-13),(7,-30),(-7,-30)]\n${x}`)).n.props.tones, a = at(""), b = at("  m carve (-3,-15) (3,-18) w=0.3 h=-1\n"); let d = 0; [...a].forEach((t, i) => { if (t !== b[i]) d++; }); assert.ok(d > 12, String(d));
});
test("a small portrait gets the finish of a small sprite: few tones, lines in the color of the thing, hardly a stray pixel", () => {
  const { s, n, r } = go(sized("48x48", "turn=(22) head=42")), p = n.props, L = p.rows.replace(/\//g, ""); assert.ok(!/fills the frame/.test(r.text), r.text);
  for (const l of "shr") { const t = new Set([...L].flatMap((q, i) => (q === l ? [p.tones[i]] : []))); assert.ok(t.size <= 6, `${l}: ${t.size} tones`); }
  assert.equal((n.effects.find((e) => e.type === "outline") as { mode: string }).mode, "tinted");
  const key = [...L].map((c, i) => (c === "." ? "." : c + p.tones[i])); let lone = 0, all = 0; key.forEach((k, i) => { if (k === "." || "kwil".includes(k[0])) return; all++; if (![i - 1, i + 1, i - 48, i + 48, i - 49, i - 47, i + 47, i + 49].some((j) => key[j] === k)) lone++; }); assert.ok(lone / all < 0.03, `${lone} of ${all}`);
  const dark = s.doc.palette.lightnessTable()[s.doc.palette.ramps.get([...s.doc.palette.ramps.keys()].find((q) => q.startsWith("t6a4028"))!)!.indices[0]]; assert.ok(dark > 0.12, "the darkest hair tone is a color, not black");
});
