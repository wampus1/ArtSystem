// Everything a program needs from a picture, in the files THAT program reads: one sheet with all
// animations and poses, its description, maps for lighting, a cut-out rig when asked for.

import { planJSON, plansOf, shellOf, solidWalls, solvePlan } from "../plan/plan.js";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { ArtDocument, ArtNode } from "../core/document.js";
import { ArtError } from "../core/errors.js";
import { render } from "../core/render.js";
import { playOrder, Pose, posed } from "../core/rig.js";
import { extent, readSculpt, SAnim, SPose, stillPose } from "../core/sculpt.js";
import { posedAs, sculptProps } from "../core/sculptnode.js";
import { moodOf } from "../core/portrait.js";
import { withMood } from "../core/portraitnode.js";
import { followJoints } from "../core/fxnode.js";
import { groundSpeed } from "../core/motion.js";
import { animNames, frames } from "./frames.js";
import { baseMap, glowMap, normalMap } from "./maps.js";
import { GlbOptions, writeGlb } from "../mesh/write.js";
import { cutout } from "./cutout.js";
import { rootWith } from "./project.js";
export { rootWith } from "./project.js";
import { encodeIndexed, encodeRGBA } from "./png.js";

export const TARGETS = {
  json: "one sheet and a plain JSON file: any program",
  aseprite: "sheet and JSON in Aseprite's format: Phaser (load.aseprite), LÖVE, Defold, Bevy, MonoGame and most importers",
  pixi: "sheet and JSON for PixiJS (Assets.load gives spritesheet.animations)",
  godot: "sheet, SpriteFrames .tres and a ready scene .tscn (Godot 4)",
  unity: "sheet, JSON, and an importer script that slices it and makes the clips",
  gamemaker: "one _stripN.png per animation: drop them on the sprite editor",
  tiled: "sheet and .tsx tileset with animated tiles",
  minecraft: "one vertical strip per animation with its .mcmeta",
  frames: "a folder of single PNG files per animation",
  glb: "3D: a light mesh with a pixel texture, skeleton and clips for every sculpt (Godot, Unity, Unreal, three.js, Blender)",
  plan: "an interior (help interiors): NAME.json with rooms, walls to bump into, doors and the place of every thing in metres, and a .glb of each model it uses",
  web: "sheet, CSS classes and a page that plays everything",
} as const;
export type Target = keyof typeof TARGETS;
export const isTarget = (t: string): t is Target => Object.hasOwn(TARGETS, t);
export type BundleOptions = { target?: string; dir: string; name: string; scale?: number; maps?: boolean; rig?: boolean; trim?: boolean; node?: string; /** the ways it faces in the game: 4, 8 or names of DIRS */ dirs?: string; /** with a .glb: the runtime that draws the 3D world as steady pixel art */ pixels?: boolean } & Omit<GlbOptions, "maps">

interface Clip { name: string; fps: number; mode: string; speed: number; first: number; count: number; play: number[] }
interface Sheet { w: number; h: number; cols: number; W: number; H: number; pivot: [number, number]; clips: Clip[]; frames: Uint8Array[]; lut: Uint8Array; normal?: Uint8Array[]; base?: Uint8Array[]; glow?: Uint8Array[] }

/** Ways to face on a map seen from the front, as games name them: how far a sculpt turns for each. */
export const DIRS: Record<string, number> = { down: 90, left: 8, right: 172, up: 270, down_left: 45, down_right: 135, up_left: 315, up_right: 225 };
export function dirsOf(v: string): string[] {
  const all = Object.keys(DIRS), l = v === "4" ? all.slice(0, 4) : v === "8" ? all : v.split(",").map((q) => q.trim().toLowerCase()).map((q) => (q === "front" ? "down" : q === "back" ? "up" : q)), bad = l.find((q) => !(q in DIRS));
  if (bad !== undefined || new Set(l).size !== l.length) throw new ArtError(`dirs="${v}" is not a list of directions`, { hint: `4, 8 or some of ${all.join(", ")}` }); return l;
}
/** The same picture with every sculpt facing that way. Nothing is mirrored: light, scars and the sword hand stay where they belong. */
export function facing(doc: ArtDocument, dir: string): ArtDocument {
  const d = doc.clone(), list = [...d.nodes.values()].filter((n) => n.props.sculpt && !n.hidden); if (!list.length) throw new ArtError("dirs= needs a sculpt: only a body with depth can be turned", { hint: "help sculpt" });
  for (const n of list) { const was = readSculpt(n.props)!, yaw = was.right ? DIRS[dir.replace(/left|right/, (q) => (q === "left" ? "right" : "left"))] : DIRS[dir], m = { ...was, yaw }, e = extent(m, stillPose()), over = Math.ceil(Math.max(-(m.ox + e[0]), m.ox + e[2] - m.w)); if (over > 0) throw new ArtError(`${n.name} facing ${dir} does not fit its picture: ${over} px are cut off`, { hint: `make the canvas and size= ${2 * over + 2} px wider` }); n.props = sculptProps(d, n.props, posedAs(n.props), m).props; }
  followJoints(d); d.touch(); return d;
}

/** All animations, then all poses nobody animates, as frames of one size cut to what is ever drawn. */
export function collect(doc: ArtDocument, o: { scale?: number; maps?: boolean; trim?: boolean; node?: string; dirs?: string } = {}): Sheet {
  const s = Math.max(1, Math.min(16, Math.floor(o.scale ?? 1))), clips: Clip[] = [], docs: ArtDocument[] = [], lone = (d: ArtDocument) => { if (!o.node) return d; const id = d.find(o.node), up = new Set<number>(); for (let k = id; k >= 0; k = d.get(k).parent) up.add(k); const keep = (n: ArtNode): boolean => up.has(n.id) || n.props.fx !== undefined && JSON.parse(n.props.fx).follow?.split(".")[0] === d.get(id).name; const below = (k: number) => { for (const c of d.get(k).children) { if (c === id) continue; if (up.has(c)) below(c); else if (!keep(d.get(c))) d.get(c).hidden = true; } }; below(0); d.touch(); return d; };
  const add = (name: string, fps: number, mode: string, list: ArtDocument[], play: number[], speed = 0) => { clips.push({ name, fps, mode, speed, first: docs.length, count: list.length, play }); docs.push(...list); };
  const start = lone(doc.clone()), ways = o.dirs ? dirsOf(o.dirs) : [""]; let base = start;
  for (const way of ways) { const first = docs.length, clip0 = clips.length, tail = way && `_${way}`; if (way) base = facing(start, way);
  for (const a of animNames(base)) { const f = frames(base, a), sp = Math.max(0, ...[...base.nodes.values()].filter((n) => n.props.sculpt && n.props.anims).map((n) => { const q = (JSON.parse(n.props.anims) as Record<string, SAnim>)[a]; return q ? groundSpeed(q) * readSculpt(n.props)!.scale : 0; })); add(a + tail, f.anim.fps, f.anim.mode, f.docs, playOrder(f.anim), sp); }
  const posers = [...base.nodes.values()].filter((n) => !n.hidden && n.props.poses), names = [...new Set(posers.flatMap((n) => Object.keys(JSON.parse(n.props.poses))))].filter((n) => !clips.some((c) => c.name === n + tail));
  for (const p of names) { const d = base.clone(); for (const n of posers) { const m = d.get(n.id), q = JSON.parse(n.props.poses)[p]; if (q) m.props = m.props.sculpt ? sculptProps(d, m.props, q as SPose).props : posed(m.props, q as Pose); } followJoints(d); d.touch(); add(p + tail, 1, "once", [d], [0]); }
  if (!way) for (const n of [...base.nodes.values()].filter((q) => q.props.portrait && q.props.moods && !q.hidden)) for (const m of n.props.moods.split(",")) { // faces for a dialog: each mood, and with talk the frames that speak and blink
    const face = (plus: Record<string, number>) => { const d = base.clone(), q = d.get(n.id); q.props = withMood(d, q.props, { ...moodOf(m), ...plus }); d.touch(); return d; }, tag = m.replace(/[^a-z0-9]+/gi, "_"), nm = clips.some((c) => c.name === tag) ? `${n.name}_${tag}` : tag, still = face({}); add(nm, 1, "once", [still], [0]);
    if (n.props.talk) { add(`${nm}_talk`, 9, "loop", [still, face({ talk: 1 }), face({ talk2: 1 }), face({ talk: 0.6 })], [0, 1, 2, 3]); add(`${nm}_blink`, 12, "once", [face({ lid: 0.55 }), face({ blink: 1 }), face({ lid: 0.55 })], [0, 1, 2]); } }
  if (docs.length === first || (way && !clips.slice(clip0).some((c) => /^(still|idle|stand)/.test(c.name)))) add(way ? `still${tail}` : "still", 1, "once", [base], [0]);
  }
  const { w: CW, h: CH } = doc.canvas, bg = doc.canvas.bg !== "transparent" ? doc.palette.resolve(doc.canvas.bg) : 0, raw = docs.map((d) => { const c = render(d).canvas.data; return bg ? c.map((v) => v || bg) : c; });
  let x0 = CW, y0 = CH, x1 = -1, y1 = -1; for (const r of raw) for (let i = 0; i < r.length; i++) if (r[i]) { const x = i % CW, y = (i / CW) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new ArtError("the picture is empty: nothing to export"); if (o.trim === false) { x0 = y0 = 0; x1 = CW - 1; y1 = CH - 1; }
  const w = x1 - x0 + 1, h = y1 - y0 + 1, big = (d: Uint8Array, b: number) => { const out = new Uint8Array(w * s * h * s * b); for (let y = 0; y < h * s; y++) for (let x = 0; x < w * s; x++) { const i = ((y0 + ((y / s) | 0)) * CW + x0 + ((x / s) | 0)) * b; for (let k = 0; k < b; k++) out[(y * w * s + x) * b + k] = d[i + k]; } return out; };
  // the pivot is the ground under the creature: it stays put through every animation
  const hero = [...base.nodes.values()].find((n) => n.props.sculpt && !n.hidden), box = hero && render(base).layout.boxes.get(hero.id), m = hero && readSculpt(hero.props)!, pivot: [number, number] = box && m ? [(box.x + m.ox - x0) * s, (box.y + m.oy - y0) * s] : [(w * s) / 2, h * s];
  const n = docs.length, W = w * s, H = h * s, cols = Math.max(1, Math.min(n, Math.floor(8192 / W), Math.max(1, Math.ceil(Math.sqrt((n * H) / W))))); if (Math.ceil(n / cols) * H > 16384) throw new ArtError(`${n} frames of ${W}x${H} do not fit on one sheet`, { hint: "a smaller scale=, or fewer animations per file" });
  const glow = o.maps ? docs.map((d) => big(glowMap(d), 4)) : undefined;
  return { w: W, h: H, cols, W: cols * W, H: Math.ceil(n / cols) * H, pivot, clips, frames: raw.map((r) => big(r, 1)), lut: doc.palette.lut(), ...(o.maps ? { normal: docs.map((d) => big(normalMap(d), 4)), base: docs.map((d) => big(baseMap(d), 4)) } : {}), ...(glow?.some((g) => g.some((v) => v)) ? { glow } : {}) };
}
const sheetOf = (q: Sheet, list: Uint8Array[], b: number, cols = q.cols, fill = 0) => { const W = cols * q.w, out = new Uint8Array(W * Math.ceil(list.length / cols) * q.h * b); if (fill) for (let i = 0; i < out.length; i += 4) { out[i] = out[i + 1] = 128; out[i + 2] = 255; } list.forEach((f, k) => { const X = (k % cols) * q.w, Y = Math.floor(k / cols) * q.h; for (let y = 0; y < q.h; y++) out.set(f.subarray(y * q.w * b, (y + 1) * q.w * b), ((Y + y) * W + X) * b); }); return out; };

const HERE = dirname(fileURLToPath(import.meta.url));
/** Files that ship with the package, found from dist/ or from the sources. */
export function shipped(file: string): string { for (const up of ["../../..", "../..", ".."]) { const p = resolve(HERE, up, "runtime", file); if (existsSync(p)) return p; } throw new ArtError(`runtime/${file} is missing from this installation`); }

/** An interior for the game: the places as data, the models beside it, all in the same measure. */
function planBundle(doc: ArtDocument, o: BundleOptions): { files: string[]; text: string } {
  const l = Object.keys(plansOf(doc)), n = (o.node ?? l[0])?.toLowerCase(); if (!n) throw new ArtError("target=plan needs a plan", { hint: "help interiors" }); if (o.height !== undefined || o.density !== undefined) throw new ArtError("the plan sets the size itself: metre= on its first line", { hint: "help interiors" });
  const P = solvePlan(doc, n), shell = shellOf(doc, P)?.name, files: string[] = [], models = [...new Set([...(shell ? [shell] : []), ...P.puts.flatMap((p) => p.thing.model ?? []), ...P.holes.flatMap((h) => h.model ?? [])])]; mkdirSync(o.dir, { recursive: true });
  for (const m of models) { const { target: _t, node: _n, ...more } = o; files.push(...bundle(doc, { ...more, target: "glb", node: m, name: doc.get(doc.find(m)).name, unitOf: 1 / P.metre }).files); }
  const file = join(o.dir, `${o.name}.json`); writeFileSync(file, JSON.stringify({ ...planJSON(P), ...(shell ? { shell } : {}), models: Object.fromEntries(models.map((m) => [m, `${m}.glb`])) }, null, 1)); const wait = [...new Set(P.puts.filter((p) => !p.thing.model).map((p) => p.thing.name))];
  return { files: [file, ...new Set(files)], text: `${file}: ${P.rooms.length} rooms, ${P.puts.length} things, ${solidWalls(P).length} wall boxes, ${P.holes.length} openings, in metres; ${models.length} models beside it${shell ? `, ${shell} is the shell (at zero, not turned)` : ". No shell yet: a sculpt with `plan ${n} wall=LETTER floor=LETTER` in it makes walls and floors"}\nthree.js: for (const t of plan.things) { const o = models[t.model].clone(); o.position.fromArray(t.at); o.rotation.y = t.turn; o.scale.multiplyScalar(t.scale); scene.add(o) }   plan.walls and thing.body are boxes to bump into; with runtime/artsystem-solid.js the forms in the .glb files do it finer${wait.length ? `\nwithout a model yet: ${wait.join(", ")}` : ""}${P.faults.length ? `\nTO REPAIR: ${P.faults.slice(0, 8).join(" · ")}` : ""}` };
}

export function bundle(doc: ArtDocument, o: BundleOptions): { files: string[]; text: string } {
  const target = (o.target ?? "json").toLowerCase(); if (!isTarget(target)) throw new ArtError(`there is no target "${target}"`, { suggestions: Object.keys(TARGETS), hint: Object.entries(TARGETS).map(([k, v]) => `${k}: ${v}`).join("\n") });
  if (!/^[\w.-]+$/.test(o.name) || /^\.+$/.test(o.name)) throw new ArtError(`"${o.name}" can't be a file name`, { hint: "letters, digits, _ and -" });
  if (target === "plan") return planBundle(doc, o);
  const { pixels, ...rest } = o; o = rest;
  if (target === "glb") { if (o.rig || o.dirs || o.scale !== undefined) throw new ArtError("rig, dirs and scale are for flat pictures", { hint: "a .glb always has its skeleton and is seen from every side; height= or density= sets its size, texel= how fine the pixels are" }); const ink = o.ink ?? (!!pixels && o.light !== "baked"); if (ink && o.light === "baked") throw new ArtError("light=baked paints the light in, the ink shader computes it: one of the two", { hint: "help ink" }); const r = writeGlb(doc, { ...o, ink }), G = !!rootWith(o.dir, "project.godot"); if (ink) for (const f of G ? ["artsystem_ink.gd"] : ["artsystem-ink.js"]) { const to = join(G ? rootWith(o.dir, "project.godot")! : o.dir, f); copyFileSync(shipped(f), to); r.files.push(to); r.text += `, ${to}\nink shader, lit like the sprite: ${G ? "ArtSystemInk.apply(node) once it is in the scene (a node ArtSystemPixels does it by itself)" : 'import { ink } from "./artsystem-ink.js"; await ink(gltf)'} (help ink)`; } if (r.fx.length) { const to = join(G ? rootWith(o.dir, "project.godot")! : o.dir, G ? "artsystem_fire.gd" : "artsystem-fire.js"); copyFileSync(shipped(G ? "artsystem_fire.gd" : "artsystem-fire.js"), to); r.files.push(to); r.text += `, ${to}\neffects: ${G ? "ArtSystemFire.apply(node) once it is in the scene (a node ArtSystemPixels does it by itself)" : "new Fire(), fire.add(gltf.scene), px.fire = fire (help fire3d)"}`; } if (!G && (ink || pixels) && o.collision !== false) { const to = join(o.dir, "artsystem-solid.js"); copyFileSync(shipped("artsystem-solid.js"), to); r.files.push(to); r.text += `, ${to}\nwhat is solid: new Solids(), world.add(gltf.scene), world.move(...) (help solid)`; } if (!pixels) return r;
    const root = rootWith(o.dir, "project.godot"), file = root ? "artsystem_pixels.gd" : "artsystem-pixels.js", to = join(root ?? o.dir, file); copyFileSync(shipped(file), to); r.files.push(to); // one copy per project: it declares a class
    return { files: r.files, text: `${r.text}, ${to}\n3D pixels: ${root ? "add a node ArtSystemPixels to the running scene, tonemapper of the environment on Linear" : 'import { Pixels } from "./artsystem-pixels.js"; const px = new Pixels(renderer, scene, camera); px.render() in place of renderer.render()'} (help pixels3d)` }; }
  if (pixels !== undefined) throw new ArtError("pixels belongs to target=glb", { hint: "help pixels3d" });
  for (const k of ["height", "density", "texel", "tris", "lod", "light", "split", "stepped", "collision", "ink"] as const) if (o[k] !== undefined) throw new ArtError(`${k} belongs to target=glb`, { hint: "help 3d" });
  const q = collect(doc, { ...o, maps: o.maps }), dir = o.dir, files: string[] = [], n = o.name, notes: string[] = [];
  mkdirSync(dir, { recursive: true });
  const put = (f: string, data: string | Buffer) => { const p = join(dir, f); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, data); files.push(p); }, xy = (k: number) => ({ x: (k % q.cols) * q.w, y: Math.floor(k / q.cols) * q.h, w: q.w, h: q.h });
  const strip = target === "gamemaker" || target === "minecraft" || target === "frames";
  if (!strip) {
    put(`${n}.png`, encodeIndexed(q.W, q.H, sheetOf(q, q.frames, 1), q.lut));
    if (q.normal) put(`${n}_n.png`, encodeRGBA(q.W, q.H, sheetOf(q, q.normal, 4, q.cols, 1))); if (q.base) put(`${n}_base.png`, encodeRGBA(q.W, q.H, sheetOf(q, q.base, 4))); if (q.glow) put(`${n}_glow.png`, encodeRGBA(q.W, q.H, sheetOf(q, q.glow, 4)));
  }
  const maps = { ...(q.normal ? { normal: `${n}_n.png` } : {}), ...(q.base ? { base: `${n}_base.png` } : {}), ...(q.glow ? { glow: `${n}_glow.png` } : {}) }, plain = { format: "artsystem-sheet", version: 1, image: `${n}.png`, ...maps, frameWidth: q.w, frameHeight: q.h, columns: q.cols, pivot: { x: q.pivot[0], y: q.pivot[1] }, animations: Object.fromEntries(q.clips.map((c) => [c.name, { fps: c.fps, mode: c.mode, ...(c.speed ? { groundSpeed: +(c.speed * (o.scale ?? 1)).toFixed(1) } : {}), frames: c.play.map((k) => c.first + k) }])), frames: q.frames.map((_, k) => xy(k)) };
  if (target === "json" || target === "unity") put(`${n}.json`, JSON.stringify(plain, null, 1));
  if (target === "aseprite") put(`${n}.json`, JSON.stringify({ frames: Object.fromEntries(q.clips.flatMap((c) => Array.from({ length: c.count }, (_, k) => [String(c.first + k), { frame: xy(c.first + k), rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: q.w, h: q.h }, sourceSize: { w: q.w, h: q.h }, duration: Math.round(1000 / c.fps) }]))), meta: { app: "https://www.aseprite.org/", version: "1.3", image: `${n}.png`, format: "I8", size: { w: q.W, h: q.H }, scale: "1", frameTags: q.clips.map((c) => ({ name: c.name, from: c.first, to: c.first + c.count - 1, direction: c.mode === "pingpong" ? "pingpong" : "forward", ...(c.mode === "once" ? { repeat: "1" } : {}) })), layers: [{ name: n, opacity: 255, blendMode: "normal" }], slices: [{ name: "pivot", color: "#0000ffff", keys: [{ frame: 0, bounds: { x: 0, y: 0, w: q.w, h: q.h }, pivot: { x: Math.round(q.pivot[0]), y: Math.round(q.pivot[1]) } }] }] } }, null, 1));
  if (target === "pixi") { const key = (c: Clip, k: number) => `${n}_${c.name}_${k}`; put(`${n}.json`, JSON.stringify({ frames: Object.fromEntries(q.clips.flatMap((c) => Array.from({ length: c.count }, (_, k) => [key(c, k), { frame: xy(c.first + k), rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: q.w, h: q.h }, sourceSize: { w: q.w, h: q.h }, anchor: { x: +(q.pivot[0] / q.w).toFixed(4), y: +(q.pivot[1] / q.h).toFixed(4) } }]))), animations: Object.fromEntries(q.clips.map((c) => [c.name, c.play.map((k) => key(c, k))])), meta: { image: `${n}.png`, size: { w: q.W, h: q.H }, scale: "1" } }, null, 1)); }
  if (target === "godot") {
    const root = rootWith(dir, "project.godot"), res = root ? `res://${[relative(root, resolve(dir)).split(sep).join("/"), ""].filter((v, i) => v || i).join("/")}`.replace(/\/*$/, "/").replace(/^res:\/$/, "res://") : "res://"; if (!root) notes.push("no project.godot above this folder: the paths inside assume the files lie in the project's root (res://); export into the project and they are right");
    const atlas = q.frames.map((_, k) => { const f = xy(k); return `[sub_resource type="AtlasTexture" id="f${k}"]\natlas = ${q.normal ? 'SubResource("lit")' : 'ExtResource("1")'}\nregion = Rect2(${f.x}, ${f.y}, ${f.w}, ${f.h})\n`; });
    const anims = q.clips.map((c) => `{\n"frames": [${c.play.map((k) => `{\n"duration": 1.0,\n"texture": SubResource("f${c.first + k}")\n}`).join(", ")}],\n"loop": ${c.mode !== "once"},\n"name": &"${c.name}",\n"speed": ${c.fps.toFixed(1)}\n}`);
    put(`${n}.tres`, `[gd_resource type="SpriteFrames" format=3]\n\n[ext_resource type="Texture2D" path="${res}${n}.png" id="1"]\n${q.normal ? `[ext_resource type="Texture2D" path="${res}${n}_n.png" id="2"]\n` : ""}\n${q.normal ? '[sub_resource type="CanvasTexture" id="lit"]\ndiffuse_texture = ExtResource("1")\nnormal_texture = ExtResource("2")\ntexture_filter = 1\n\n' : ""}${atlas.join("\n")}\n[resource]\nanimations = [${anims.join(", ")}]\n`);
    put(`${n}.tscn`, `[gd_scene format=3]\n\n[ext_resource type="SpriteFrames" path="${res}${n}.tres" id="1"]\n\n[node name="${n}" type="AnimatedSprite2D"]\ntexture_filter = 1\nsprite_frames = ExtResource("1")\nanimation = &"${q.clips[0].name}"\nautoplay = "${q.clips[0].name}"\ncentered = false\noffset = Vector2(${-q.pivot[0]}, ${-q.pivot[1]})\n`);
  }
  if (target === "unity") { const root = rootWith(dir, "Assets"), ed = root ? join(root, "Assets", "Editor") : join(dir, "Editor"); mkdirSync(ed, { recursive: true }); const f = join(ed, "ArtSystemImporter.cs"); copyFileSync(shipped("ArtSystemImporter.cs"), f); files.push(f); }
  if (target === "tiled") put(`${n}.tsx`, `<?xml version="1.0" encoding="UTF-8"?>\n<tileset version="1.10" name="${n}" tilewidth="${q.w}" tileheight="${q.h}" tilecount="${q.cols * Math.ceil(q.frames.length / q.cols)}" columns="${q.cols}">\n <image source="${n}.png" width="${q.W}" height="${q.H}"/>\n${q.clips.map((c) => ` <tile id="${c.first}" type="${c.name}">\n${c.count > 1 ? `  <animation>\n${c.play.map((k) => `   <frame tileid="${c.first + k}" duration="${Math.round(1000 / c.fps)}"/>`).join("\n")}\n  </animation>\n` : ""} </tile>`).join("\n")}\n</tileset>\n`);
  if (target === "web") {
    put(`${n}.css`, q.clips.map((c) => { const cls = `.${n}-${c.name}`, at = (k: number) => { const f = xy(c.first + k); return `background-position: ${-f.x}px ${-f.y}px`; }; return `${cls} { width: ${q.w}px; height: ${q.h}px; background-image: url("${n}.png"); image-rendering: pixelated; ${at(0)};${c.count > 1 ? ` animation: ${n}-${c.name} ${(c.play.length / c.fps).toFixed(3)}s step-end ${c.mode === "once" ? "1 forwards" : "infinite"};` : ""} }${c.count > 1 ? `\n@keyframes ${n}-${c.name} { ${c.play.map((k, i) => `${((i * 100) / c.play.length).toFixed(3)}% { ${at(k)}; }`).join(" ")} }` : ""}`; }).join("\n") + "\n"); put(`${n}.json`, JSON.stringify(plain, null, 1));
    put(`${n}.html`, `<!doctype html><meta charset="utf-8"><title>${n}</title><link rel="stylesheet" href="${n}.css"><style>body{background:#6f8268;color:#fff;font:14px system-ui;display:flex;flex-wrap:wrap;gap:28px;padding:28px}figure{margin:0}figure div{zoom:${Math.max(1, Math.floor(260 / Math.max(q.w, q.h)))}}</style>${q.clips.map((c) => `<figure><div class="${n}-${c.name}"></div><figcaption>${c.name}</figcaption></figure>`).join("")}\n`);
  }
  if (strip) for (const c of q.clips) {
    const list = c.play.map((k) => q.frames[c.first + k]), nm = `${n}_${c.name}`;
    if (target === "gamemaker") put(`${nm}_strip${list.length}.png`, encodeIndexed(q.w * list.length, q.h, sheetOf(q, list, 1, list.length), q.lut));
    else if (target === "minecraft") { put(`${nm}.png`, encodeIndexed(q.w, q.h * list.length, sheetOf(q, list, 1, 1), q.lut)); if (list.length > 1) put(`${nm}.png.mcmeta`, JSON.stringify({ animation: { frametime: Math.max(1, Math.round(20 / c.fps)), width: q.w, height: q.h } }, null, 1)); }
    else list.forEach((f, k) => put(`${n}/${c.name}_${String(k).padStart(2, "0")}.png`, encodeIndexed(q.w, q.h, f, q.lut)));
  }
  if (o.rig) for (const m of [...doc.nodes.values()].filter((m) => m.props.sculpt && !m.hidden && (!o.node || doc.find(o.node) === m.id))) {
    const nm = [...doc.nodes.values()].filter((k) => k.props.sculpt && !k.hidden).length > 1 && !o.node ? `${n}_${m.name}` : n, r = cutout(doc, m, `${nm}.rig.png`, Math.max(1, Math.floor(o.scale ?? 1))); put(`${nm}.rig.png`, r.png); put(`${nm}.rig.json`, JSON.stringify(r.data));
    if (target === "godot") {
      const root = rootWith(dir, "project.godot"), rel = root ? relative(root, resolve(dir)).split(sep).join("/") : "", res = `res://${rel ? rel + "/" : ""}`;
      const had = root ? join(root, "artsystem_rig.gd") : join(dir, "artsystem_rig.gd"); copyFileSync(shipped("artsystem_rig.gd"), had); files.push(had); // one copy per project: it declares a class
      put(`${nm}_rig.tscn`, `[gd_scene format=3]\n\n[ext_resource type="Script" path="res://artsystem_rig.gd" id="1"]\n\n[node name="${nm}_rig" type="Node2D"]\nscript = ExtResource("1")\nrig = "${res}${nm}.rig.json"\nanimation = "${Object.keys(r.data.animations)[0] ?? ""}"\n`);
    } else { const f = join(dir, "artsystem-rig.js"); copyFileSync(shipped("artsystem-rig.js"), f); if (!files.includes(f)) files.push(f); }
  }
  return { files, text: `${target}: ${q.clips.map((c) => `${c.name}${c.count > 1 ? ` (${c.count})` : ""}`).join(", ")} · ${q.frames.length} frames of ${q.w}x${q.h}, pivot (${q.pivot.map((v) => Math.round(v)).join(",")})\nwrote ${files.join(", ")}${notes.map((t) => `\nnote: ${t}`).join("")}` };
}
