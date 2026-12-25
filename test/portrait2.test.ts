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
test("the head turns to the side it is told to, and the eyes look where they should", () => {
  const eyes = (a: string) => mid(go(person(a)).rows, "i"); assert.ok(eyes("turn=(30)") > eyes("turn=(0)") + 1); assert.ok(eyes("turn=(-30)") < eyes("turn=(0)") - 1); for (const [from, to] of [[0, 24], [24, 48]]) { // each eye by itself
    const one = (a: string) => mid(go(person(a)).rows.map((r) => r.slice(from, to)), "i"); assert.ok(one("turn=(0) gaze=(1,0)") > one("turn=(0) gaze=(-1,0)") + 0.5, `eye from ${from}`); }
});
test("a hood covers the hair and leaves the face free", () => {
  const { rows } = go(person("turn=(15)", "  m lathe profile=[(0,12),(5,11),(7.8,7),(7.8,-4),(9,-13)] open=[(-5,6),(5,6),(5,-6),(0,-10),(-5,-6)]\n")); assert.ok(count(rows, "m") > 200); assert.ok(count(rows, "i") >= 2); assert.ok(count(rows, "h") < count(go(person("turn=(15)")).rows, "h") / 2);
});
test("moods are exported as frames for a dialog, and shown side by side", () => {
  const { s } = go(person("moods=calm,anger:0.7 talk=true")), dir = mkdtempSync(join(tmpdir(), "art-")); bundle(s.doc, { dir, name: "p", target: "json" }); const j = JSON.parse(readFileSync(join(dir, "p.json"), "utf8")); for (const k of ["calm", "calm_talk", "calm_blink", "anger_0_7", "anger_0_7_talk"]) assert.ok(j.animations[k], k);
  assert.match(JSON.stringify(view(s.doc, { kind: "moods" })).slice(-4000), /moods/);
});
test("faces are quiet by default: at most five broad tones of skin (whole and half steps), no painted lips; real= brings the anatomy back", () => {
  const tones = (x: string) => { const { n, rows } = go(person("turn=(20)").replace("s face", `s face${x}`)), T = n.props.tones, eye = rows.findIndex((r) => r.includes("i")), all: string[] = []; for (let y = eye - 6; y < eye + 8; y++) for (let i = 0; i < 48; i++) if (rows[y][i] === "s" && T[y * 48 + i] !== "0") all.push(T[y * 48 + i]); const set = new Set(all.filter((t) => all.filter((u) => u === t).length > all.length * 0.05)); return { set, // broad tones; the nose is drawn with single pixels, tone 0 is the contour
 lips: count(rows, "l") }; };
  const a = tones(""), b = tones(" real=1"); assert.ok(a.set.size <= 5, [...a.set].join()); assert.ok(b.lips > a.lips);
});
test("plates overlap in lames, brows never lie on a helmet", () => {
  const plate = (x: string) => { const { n } = go(person("turn=(20)", `  m lathe profile=[(6,-9),(9,-16)] at=(0,0,-4) on=body${x}\n`)), L = n.props.rows.replace(/\//g, ""); return [...L].filter((l, i) => l === "m" && n.props.tones[i] === "0").length; }; assert.ok(plate(" lames=3") > plate("") + 8, `${plate(" lames=3")} ${plate("")}`);
  const { rows, n } = go(person("turn=(20) mood=surprise", "  m lathe profile=[(0,12),(6,10),(8,1.6)]\n")); void n; const low = rows.findIndex((r) => r.includes("i")); assert.ok(rows.slice(0, low - 6).every((r) => !/m+h+m/.test(r)));
  assert.match(new Session().apply(person("", "  m ball (13,-16,-4,5) on=body mirror\n  m panel shape=[(-6,-15),(6,-15),(0,-30)]\n")).text, /smooth all over/);
});
test("stitches and rivets run along an edge without touching, and never leak onto other forms", () => {
  const { rows } = go(person("turn=(20)", "  r garment open=[(-6,-9),(6,-9),(0,-26)] thick=1 stitch=w\n  m lathe profile=[(0,12.4),(6.2,9.4),(7.8,4.2)] trim=k tw=1 rivets=w\n")), top = rows.slice(0, 26), low = rows.slice(44);
  assert.ok(count(top, "w") >= 2, `rivets ${count(top, "w")}`); assert.ok(count(low, "w") >= 4, `stitches ${count(low, "w")}`);
  for (const part of [top, low]) for (const [y, r] of part.entries()) for (let x = 0; x < r.length; x++) if (r[x] === "w") assert.ok(r[x + 1] !== "w" && part[y + 1]?.[x] !== "w");
});
test("a drawn head mirrors, keeps both eyes at any turn, and every mood is its own picture", () => {
  for (const y of [-55, -35, 0, 35, 55]) { const { rows } = go(person(`turn=(${y}) style=drawn`)); assert.ok(count(rows, "i") >= 8, `turn ${y}`); } const seen = new Set<string>(); const q = go(person("turn=(20) style=drawn")); for (const m of Object.keys(MOODS)) { q.s.apply(`portrait p mood=${m}`); seen.add(q.n.props.rows + q.n.props.tones); } assert.equal(seen.size, Object.keys(MOODS).length);
});
test("faces are sculpted: relief gives the skin more tones, detail=0 leaves them out, and a frown folds the brow", () => {
  const at = (x: string, m = "calm") => go(sized("96x120", `turn=(20) head=64 mood=${m}`).replace("s face", `s face${x}`)), used = (q: ReturnType<typeof go>) => { const T = q.n.props.tones, c = new Map<string, number>(); q.n.props.rows.replace(/\//g, "").split("").forEach((l: string, i: number) => { if (l === "s") c.set(T[i], (c.get(T[i]) ?? 0) + 1); }); return [...c.values()].filter((n) => n > 3).length; };
  const a = at(""), b = at(" detail=0"); assert.ok(used(a) >= 5, String(used(a))); assert.notEqual(a.n.props.tones, b.n.props.tones); assert.notEqual(at("", "anger").n.props.tones, a.n.props.tones);
});
test("folds are relief: smooth cloth has slopes both toward and away from the lamp; loose=0 shows less of them", () => {
  let up = 0, down = 0; for (let x = -11; x <= 11; x += 0.5) for (let y = -22; y <= -12; y += 0.5) { const v = relit((a, b) => drape(a, b, 3, 1), x, y, [-0.55, 0.6, 0.62]); if (v > 0.1) up++; if (v < -0.1) down++; } assert.ok(up > 10 && down > 10, `${up} ${down}`);
  const at = (l: number) => go(sized("64x80", "head=40").replace("r garment", `r garment loose=${l}`)).n.props.tones; assert.notEqual(at(0), at(1));
});
test("measure what=portrait compares with drawn portraits and names the material that is off", () => {
  const n = 40, noise = new Int32Array(n * n).map((_, i) => (((i + 1) * 2654435761) >>> 24) % 5), flat = new Int32Array(n * n).map((_, i) => (i % n < 20 ? 1 : 2)), L = new Float32Array(n * n).fill(0.5); assert.ok(clusterStats(noise, L, n, n)!.crumbs > 0.1); assert.equal(clusterStats(flat, L, n, n)!.crumbs, 0); assert.ok(clusterStats(flat, L, n, n)!.mass > 0.3);
  const t = measure(go(sized("80x104", "")).s.doc, "portrait", { a: "p" }); assert.match(t, /63 drawn portraits/); assert.match(t, /s face/); assert.match(t, /h .*hair/); const s = new Session(); s.apply("canvas 32"); assert.throws(() => measure(s.doc, "portrait", {}), /no portrait/);
});
test("hair is one connected mass: lines run along the locks, and tucked hair shows the ear", () => {
  const look = (hair: string) => go(sized("128x160", "turn=(22) head=88").replace(/h hair [^\n]*/, `h hair ${hair}`));
  for (const hair of ["len=22 part=0.3", "len=16 part=-0.4", "len=12 part=0"]) { const { s } = look(hair), t = measure(s.doc, "portrait", {}), v = /lines across the locks\s+([\d.]+)/.exec(t); assert.ok(v && Number(v[1]) < 0.12, `${hair}: ${v?.[1]}`); }
  const skin = (hair: string) => count(look(hair).rows, "s"); assert.ok(skin("len=16 tuck=2") > skin("len=16") + 60, "the ear and the temple come free");
});
test("small portraits are modeled by the engine: light and shade on every form, marks of the material, two eyes on one row, no two names alike", () => {
  const hat = (m: string, light = "top_left") => go(sized("48x48", `turn=(20) head=38 at=(24,27) light=${light}`, "  m lathe profile=[(0,12.4),(6,11),(7.8,7),(7.9,4.6)]\n").replace(/ m=\S+/, ` m=${m}`)), share = (q: ReturnType<typeof go>, l: string, t: (k: number) => boolean) => { const L = q.n.props.rows.replace(/\//g, ""); let a = 0, n = 0; [...L].forEach((c, i) => { if (c !== l || q.n.props.tones[i] === ".") return; n++; if (t(Number(q.n.props.tones[i]))) a++; }); return a / n; };
  for (const light of ["top_left", "top_right"]) { const q = hat("#6a4a2a", light); assert.ok(share(q, "m", (k) => k >= 4) > 0.08, `light plane from ${light}`); assert.ok(share(q, "m", (k) => k <= 2) < 0.62, `not half black from ${light}`); }
  const plain = hat("#6a4a2a").n.props.tones; for (const s of ["straw", "knit", "rough", "fur"]) assert.notEqual(hat(`#6a4a2a:${s}`).n.props.tones, plain, s);
  for (const size of ["", " size=0.8", " open=0.7", " size=1.2"]) for (const yaw of [20, -26]) { const { n } = go(sized("48x48", `turn=(${yaw}) head=42 at=(24,25)`).replace("k eyes white=w iris=i", `k eyes white=w iris=i${size}`)), rows = n.props.rows.split("/"), at = (c: string) => rows.flatMap((r, y) => [...r].flatMap((q, x) => (q === c ? [[x, y]] : []))), I = at("i"), xs = I.map((q) => q[0]), mid = (Math.min(...xs) + Math.max(...xs)) / 2, L = I.filter((q) => q[0] < mid), R = I.filter((q) => q[0] > mid); assert.ok(L.length && R.length, "both eyes have an iris"); assert.equal(Math.max(...L.map((q) => q[1])), Math.max(...R.map((q) => q[1])), `level${size} ${yaw}`); }
  const as = (name: string, x = "") => go(sized("48x48", "turn=(20) head=42").replace(/portrait \S+/, `portrait ${name}`).replace("s face", `s face${x}`)).n.props; assert.notEqual(as("ada").rows + as("ada").tones, as("bo").rows + as("bo").tones); assert.equal(as("ada").rows, as("ada").rows); assert.ok(as("ada").rows.includes("~")); assert.ok(!as("ada", " blush=none").rows.includes("~"));
});
