// ArtScript command registry. Every command declares its syntax, allowed keys and an example;
// the same table drives validation (unknown keys -> suggestions), `help`, and docs/artscript.md.

import { isRelated, relate, unrelated } from "../core/relate.js";
import { alone, resolve } from "../core/group.js";
import { sayInstead } from "../perception/place.js";
import { easeOf, frameRef, openEnds, parseTween, WHOLE } from "../core/tween.js";
import { FLOOR_KINDS } from "../core/floor.js";
import { EXPECT_WORDS, parseExpect } from "../perception/expect.js";
import { poseAt, Anim, boneOrder, checkAnim, checkRig, compose, halves, Part, Pose, posed, readRig, restOf, restPose, Rig, rigLetters } from "../core/rig.js";
import { sheetSize } from "../perception/small.js";
import { reviewMotion } from "../perception/space.js";
import { isItem } from "../perception/item.js";
import { reviewPortrait } from "../perception/portrait.js";
import { reviewSculpt } from "../perception/creature.js";
import { checkSculpt, veilLetters, madeLetters, clearLetters, extent, readSculpt, SAnim, Sculpt, sculptAt, SPose, stillPose, sunk } from "../core/sculpt.js";
import { posedAs, sculptProps } from "../core/sculptnode.js";
import { FACE_KEYS, isSmall, MOODS, moodOf, parseForms, type PForm, Portrait, portraitLetters } from "../core/portrait.js";
import { portraitProps, readPortrait } from "../core/portraitnode.js";
import { settle } from "../core/anchor.js";
import { framesOf, joinUp, sunkIn } from "../core/joins.js";
import { describePlan, plansOf, shellLines, shellOf, shellText, solve, solvePlan } from "../plan/plan.js";
import { floating, foundLoose } from "../perception/contacts.js";
import { parseModel, parseSAnim, parseSPose, speedNote } from "./sculptcmd.js";
import { checkFx, Fx, FX_KINDS, FxKind } from "../core/fx.js";
import { followJoints, setFx } from "../core/fxnode.js";
import { jointsOf } from "../core/motion.js";
import { MATERIALS, FINISHES, Finish, Relief, SURFACES, SURFACE_ALIAS, Surface, finishFor, materialNames } from "../core/materials.js";
import { MapLine, drawMap, enlarge, isDrawing } from "../core/mapdraw.js";
import { LegendEntry, VOLUME_FROM, decodeLegend, encodeLegend, expandRows } from "../core/sprite.js";
import { normalize, presetColors } from "./forgive.js";
import { Overlay, ArtDocument, ArtNode, Effect, NodeKind, Placement, PointName, POINT_NAMES, ROOT, SHAPE_KINDS } from "../core/document.js";
import { ArtError, suggest } from "../core/errors.js";
import { BUILTIN_PALETTES } from "../core/palette.js";
import { parseHex, generateRamp, oklabToRgb, rgbToOklab, RGB, OKLab, toHex as toHexRGB } from "../core/color.js";
import { evalPoint, parseExpr, evalExpr, Val } from "../core/expr.js";
import { PixelWriter } from "../core/edit.js";
import { render } from "../core/render.js";
import { boxProp, splitList } from "../core/layout.js";
import { polylinePoints, curvePoints, floodRegion, Pt } from "../core/raster.js";
import { lightDir } from "../core/effects.js";
import { TEXTURE_KINDS, TEXTURE_DEFAULT_SCALE, TextureKind, nameSeed } from "../core/texture.js";
import { EDGE_STYLES, blobParts } from "../core/shapes.js";
import { LAYERS } from "../core/scene.js";
import { STYLE_PRESETS, DEFAULT_STYLE } from "../core/document.js";
import { Command, unquote, parseScript, toCommand, tokenize } from "./parse.js";
import { GENERATORS, GeneratorKind, generate } from "./generators.js";
import { importImage } from "../core/importer.js";
import { MARK_GLYPHS, MARK_ZONES, parseFlow } from "../core/marks.js";
import { FEATURE_KINDS, FEATURE_STYLES, FeatureKind, LOOKS, featureGrid, featureOpts } from "../core/features.js";
import { decodePNG } from "../render/png.js";
import { readFileSync } from "node:fs";

export interface ExecCtx {
  doc: ArtDocument;
  parent: number;
  changed: Set<number>;
  created: string[];
  pixels: number;
  info: string[];
  advice?: Map<string, string[]>; // per sculpt: what still looks unfinished
  warnings: string[];
}

export interface CommandDef {
  verb: string;
  syntax: string;
  summary: string;
  keys: Record<string, string>;
  flags?: string[];
  example: string;
  /** Group heading for help/docs. */
  topic: string;
  run(ctx: ExecCtx, c: Command): void;
}

// ---------------------------------------------------------------- shared helpers

const PLACEMENT_KEYS: Record<string, string> = {
  at: "(x,y) top-left in canvas pixels; with inside=, fractional position (0..1, 0..1) within the free space",
  anchor: "point expression; the node's own `pin` point is placed there (e.g. canvas.bottom_center+(0,-2))",
  pin: `which point of this node goes to anchor (${POINT_NAMES.join("|")}); defaults to the anchor's point name`,
  above: "node name: place directly above it", below: "node name: place directly below it",
  left_of: "node name: place to its left", right_of: "node name: place to its right",
  gap: "pixels between this node and the above/below/left_of/right_of reference (default 0 = touching)",
  align: "start|center|end along the other axis for above/below/left_of/right_of (default center)",
  inside: "node name: place within it (use at=(fx,fy), default (0.5,0.5) = centered)",
  center: "node name: shorthand for inside=NODE at=(0.5,0.5)",
  on: "node name: stand on its top surface (the engine finds the surface under this node's footprint); at=fx (0..1) slides along it; sink=px",
  embedded: "node name: sit IN it — sunk to the lowest surface point under the footprint, the part below the surface hidden (houses on rock, posts in sand)",
  sink: "with on=/embedded=: extra pixels to sink into the surface (default on: 1, embedded: 1)",
  offset: "(dx,dy) extra shift applied after placement",
};

const SHAPE_KEYS: Record<string, string> = {
  ...PLACEMENT_KEYS,
  size: "WxH, e.g. 10x8 (or use w= and h=)",
  w: "width (number or expression like head.w*1.3)", h: "height (number or expression)",
  fill: "palette color (key like s2, name like skin.2, ramp name for its base)",
  stroke: "palette color for a 1px inner border",
  color: "palette color for line/curve",
  points: "[(x,y), ...] for line/polygon/curve; node points allowed (hand.center)",
  from: "line start point", to: "line end point",
  tension: "curve tension 0..1 (0 = round, 1 = straight)", closed: "true to close a line into a loop",
  seed: "blob/edge: random seed (default from the name)", lumps: "blob: number of lumps on the upper rim (default 5)", flat: "blob: true cuts the bottom flat (clouds, mounds)",
  profile: "lathe: [(y,halfwidth), ...] from the top (y=0) down; symmetric with a regular taper, e.g. [(0,4),(36,7)]",
  odd: "lathe: true for an odd width (1px center column); default even",
  smooth: "lathe: true eases between profile points (bulges, bells) instead of straight tapers",
  width: "sweep: stroke width at each spine point, one value or [w1,w2,...] (tapers: [6,4,1])",
  rows: 'sketch: ["..##..", ".####.", ...] small ASCII silhouette (# filled, . empty), upscaled smoothly',
  parts: "blobs: [(x,y,r), (x,y,rx,ry), ...] circles/ellipses — in canvas pixels when the shape has no placement, else relative to its box — melted into one smooth form — creature bodies (chest + belly + haunch), heads (skull + snout + cheeks), mushrooms, slimes",
  blend: "blobs: how softly parts melt together, in px (default 3; 0 = plain union)",
  scale: "sketch: pixels per sketch cell (default 4)",
  edge: "carve an edge character: crag (angular rock), scallop (clouds, foliage), rough (worn, organic), smooth (rounded)",
  edge_amount: "edge: depth of the carving in px (default 2)", edge_scale: "edge: feature spacing in px (default 6)",
  clean: "contour cleanup: true (default for organic kinds), spurs (polygons: remove stray tip pixels), false",
  carve: "[node, ...] cut these nodes' silhouettes out of this shape (doorways, coves, bites)",
  clip: "node name: keep only the part of this shape inside that node's silhouette (windows, decals, stripes)",
  layer: "depth layer: sky | far | mid (default) | near | fore — drawing order across the scene",
  behind: "node name: always draw just behind it", in_front_of: "node name: always draw just in front of it",
  lip: "embedded: rows of overlap kept below the ground surface (default 1)",
  note: "free-text note stored on the node",
  depth: "inside a figure group: how far toward the viewer this part is, in steps (default 0; the near leg 2, the far leg -2, the head 1). Nearer parts cast shadow on farther ones and get a contact line along their edge",
  decal: "true: inside a figure, a marking on the part under it (shares its surface) rather than a form of its own; parts with clip= are decals automatically",
  lit: "false: a figure leaves this part's tones alone",
  surface: "inside a figure up to 48 px: how light behaves (matte, skin, metal, wet, gem, glass, glow) and what it is made of (folds, fur, feathers, scales, stone, cracks, wood, leaves, rough); both as wet:scales",
  relief: "inside a figure: round (default, inflated), slab (a plate with lit and shaded edges), flat (a plane: shields, signs), membrane (concave between its edges: wings, webbing)",
  keep: "true: the node's pixels are intended exactly as drawn; style cleanup never treats them as noise (automatic for nodes of 6 px or fewer)",
};

// ---- rigs

const POSE_WORDS = new Set(["from", "hide", "show", "turn", "ease", "swap", "rest"]);
/** Render a sculpt again after its model, pose, light or materials changed. */
function resculpt(ctx: ExecCtx, n: ArtNode, pose: SPose, model: Sculpt = readSculpt(n.props)!, relevel = false): void {
  if (relevel) { tintInside(ctx, n, model); tintLit(ctx, n, model); }
  if (relevel) { delete model.levels; model.levels = sculptProps(ctx.doc, n.props, stillPose(), model).r.levels; } // tones stay comparable over all poses
  const q = sculptProps(ctx.doc, n.props, pose, model); n.props = q.props;
  if (q.r.cut.length) { const e = q.r.box, fit = Math.min((model.w - 2) / (e[2] - e[0]), (model.h - 1 - (model.room ?? 1)) / (e[3] - e[1])); ctx.warnings.push(`${n.name} leaves its ${model.w}x${model.h} map at the ${q.r.cut.join(", ")}: at this angle it is ${Math.ceil(e[2] - e[0])}x${Math.ceil(e[3] - e[1])} px; give a larger size=${fit < 1 ? `, or scale=${(Math.floor(model.scale * fit * 100) / 100).toFixed(2)}` : ""}`); }
  for (const m of q.r.missed) ctx.warnings.push(`${n.name}: ${m.joint} can't reach that point: ${m.by} short; move the body closer or the point`);
  if (q.r.hidden.length) ctx.warnings.push(`${n.name}: not visible from here (covered, or off the body): ${q.r.hidden.join(", ")}`);
  ctx.doc.touch(); markChanged(ctx, n.id);
  // the map can be large enough and still hang over the edge of the picture
  const b = render(ctx.doc).layout.boxes.get(n.id), W = ctx.doc.canvas.w, H = ctx.doc.canvas.h; if (!b) return;
  const over = { left: 0, right: 0, top: 0, bottom: 0 };
  n.props.rows.split("/").forEach((r, y) => { const x0 = r.search(/[^.]/); if (x0 < 0) return; const x1 = r.search(/\.*$/) - 1; over.left = Math.max(over.left, -(b.x + x0)); over.right = Math.max(over.right, b.x + x1 - W + 1); over.top = Math.max(over.top, -(b.y + y)); over.bottom = Math.max(over.bottom, b.y + y - H + 1); });
  const cut = Object.entries(over).filter(([, v]) => v > 0);
  if (cut.length) ctx.warnings.push(`${n.name} is cut off by the ${W}x${H} canvas: ${cut.map(([k, v]) => `${v} px at the ${k}`).join(", ")}; move it with at=(x,y) (its ${model.w}x${model.h} map starts at (${b.x},${b.y})), or enlarge the canvas`);
}
/** Ramps for what a colored lamp shines on: warm where the fire is, and still inside the palette. */
function tintLit(ctx: ExecCtx, n: ArtNode, model: Sculpt): void {
  const p = ctx.doc.palette, lg = decodeLegend(n.props.legend); for (const k of [...lg.keys()]) if (k >= "\uf000" && k <= "\uf8ff") lg.delete(k); delete model.lit; delete model.graded; delete model.colors;
  const lamps = Object.values(JSON.parse(n.props.anims ?? "{}") as Record<string, SAnim>).flatMap((a) => a.drives ?? []).flatMap((d) => (d.k === "lamp" && d.color ? [d.color] : [])), own = model.lights ?? [];
  const lab = (c: string) => rgbToOklab(c.startsWith("#") ? parseHex(c) ?? (() => { throw new ArtError(`"${c}" is not a hex color`); })() : p.entry(p.resolve(c))!.rgb), kind = (k: string) => { const c = own.find((q) => q.kind === k)?.color; return c ? lab(c) : null; };
  const key = kind("key"), fill = kind("fill"), colors = [...new Set([...own.flatMap((q) => ((q.kind === "rim" || q.kind === "lamp" || q.kind === "sun") && q.color ? [q.color] : [])), ...lamps])], base = [...lg]; let at = 0;
  for (const r of [...p.ramps.keys()]) if (r.startsWith(`${n.name}_grade_`) || new RegExp(`^${n.name}_lit\\d*_`).test(r)) p.remove(r);
  const ramp = (k: string, e: LegendEntry, tag: string, mix: (x: OKLab, q: number) => OKLab): string | null => {
    const en = p.entry(p.resolve(e.color)); if (e.fixed || !en || en.step < 0 || e.finish === "glow") return null; const R = p.ramps.get(en.group)!, name = `${n.name}_${tag}${k.charCodeAt(0) < 128 ? k : k.charCodeAt(0).toString(16)}`;
    const mixed = R.indices.map((id, q) => oklabToRgb(mix(rgbToOklab(p.entry(id)!.rgb), q / Math.max(1, R.indices.length - 1))));
    p.addRamp(name, mixed, R.baseStep);
    const c = String.fromCharCode(0xf000 + at++); lg.set(c, { ...e, color: name }); return c;
  };
  const toward = (x: OKLab, c: OKLab, f: number, l = 0): OKLab => ({ L: x.L + (Math.max(x.L, c.L) - x.L) * l, a: x.a + (c.a - x.a) * f, b: x.b + (c.b - x.b) * f });
  if (key || fill) { model.graded = {}; for (const [k, e] of base) { const c = ramp(k, e, "grade_", (x, q) => { let y = x; if (fill) y = toward(y, fill, 0.55 * Math.max(0, 1 - q * 1.7), 0.12 * Math.max(0, 1 - q * 2)); if (key) y = toward(y, key, 0.42 * Math.max(0, (q - 0.25) / 0.75), 0); return y; }); if (c) model.graded[k] = c; } }
  if (colors.length) {
    // many materials under many lights would fill the palette: the ones drawn least then borrow the lit ramp of the material closest to them
    const live = base.filter(([, e]) => { const en = p.entry(p.resolve(e.color)); return !e.fixed && en && en.step >= 0 && e.finish !== "glow"; }), used = new Map(live.map(([k]) => [k, model.parts.reduce((q, t) => q + t.lines.filter((l) => l.text.startsWith(k) || l.text.includes(`=${k}`)).length, 0)]));
    let room = Math.max(colors.length * 7, p.free - 36); const steps = (e: LegendEntry) => p.ramps.get(p.entry(p.resolve(e.color))!.group)!.indices.length, own: typeof live = []; for (const q of [...live].sort((x, y) => used.get(y[0])! - used.get(x[0])!)) if (steps(q[1]) * colors.length <= room || !own.length) { own.push(q); room -= steps(q[1]) * colors.length; }
    const near = (e: LegendEntry) => { const c = lab(e.color), d = (q: LegendEntry) => { const v = lab(q.color); return Math.hypot(c.L - v.L, c.a - v.a, c.b - v.b); }; return own.reduce((x, y) => (d(y[1]) < d(x[1]) ? y : x))[0]; };
    const own2 = new Set((model.lights ?? []).flatMap((q) => (q.kind === "sun" && q.color ? [q.color] : [])));
    model.colors = colors; model.lit = colors.map((col, i) => { const c = lab(col), t: Record<string, string> = {}; for (const [k, e] of own) { const l = ramp(k, e, `lit${i || ""}_`, (x, q) => toward(x, c, own2.has(col) ? 0.28 + 0.27 * q : 0.24 + 0.36 * q, own2.has(col) ? 0.25 : 0.2)); if (l) t[k] = l; } for (const [k, e] of live) if (!t[k]) { const n = near(e), a = lab(e.color), b = lab(lg.get(n)!.color); if (Math.hypot(a.a - b.a, a.b - b.b) < 0.055) t[k] = t[n]; } return t; }); // a red blanket in moonlight is a lighter red, not the blue of the wall
    if (own.length < live.length) ctx.info.push(`${n.name}: ${live.length - own.length} of ${live.length} materials share their colors under the colored lights, the palette has no room for more`);
  }
  n.props.legend = encodeLegend(lg);
}
/** Colors for what shows through a clear body: its own ones mixed with the body's, less when near the surface, more when deep. */
function tintInside(ctx: ExecCtx, n: ArtNode, model: Sculpt): void {
  const lg = decodeLegend(n.props.legend), p = ctx.doc.palette, { clear, solid } = clearLetters(model); for (const k of [...lg.keys()]) if (k >= "\ue000" && k < "\uf000") lg.delete(k);
  delete model.tint; if (!clear.length) { n.props.legend = encodeLegend(lg); return; }
  const tint: Record<string, [string, string]> = {}; let i = 0;
  const steps = (e: LegendEntry) => { const id = p.resolve(e.color), en = p.entry(id)!; return e.fixed || en.step < 0 ? [en.rgb] : p.ramps.get(en.group)!.indices.map((k) => p.entry(k)!.rgb); };
  for (const c of clear) for (const s of solid) {
    const A = lg.get(s), B = lg.get(c); if (!A || !B) continue; const a = steps(A), b = steps(B);
    tint[s + c] = ((n.props.veil ?? veilLetters(model)).includes(c) ? (A.fixed || A.finish === "glow" ? [0.03, 0.08] : [0.18, 0.36]) : [0.38, 0.62]).map((f) => {
      const mixed = a.map((rgb, k) => { const x = rgbToOklab(rgb), y = rgbToOklab(b[Math.round((a.length > 1 ? k / (a.length - 1) : 0.45) * (b.length - 1))]), g = (u: number, v: number) => u + (v - u) * f; return oklabToRgb({ L: g(x.L, y.L), a: g(x.a, y.a), b: g(x.b, y.b) }); });
      const key = String.fromCharCode(0xe000 + i), name = `${n.name}_in${i++}`, old = p.ramps.get(name)?.indices ?? (p.has(name) ? [p.resolve(name)] : null);
      if (old && old.length === mixed.length) old.forEach((id, k) => p.setColor(id, mixed[k])); else { if (old) p.remove(name); if (mixed.length > 1) p.addRamp(name, mixed, Math.min(mixed.length - 1, p.ramps.get(p.entry(p.resolve(A.color))!.group)!.baseStep)); else p.addColor(name, mixed[0]); }
      lg.set(key, { ...A, color: name, finish: A.finish }); return key;
    }) as [string, string];
  }
  model.tint = tint; n.props.legend = encodeLegend(lg);
}
/** The deep ramp of a sculpted material: nearly black creases to bright glints around one color. */
function deepRamp(ctx: ExecCtx, src: string, warm = false, soft = false): string {
  const m = /^(#[0-9a-f]{6})(.*)$/i.exec(src), rgb = m && parseHex(m[1]); if (!m || !rgb || src.endsWith("!")) return src;
  const p = ctx.doc.palette, L = rgbToOklab(rgb).L, hi = Math.min(0.96, L + 0.32), lo = Math.max(0.13, L - 0.44), metal = /:metal|:gem/.test(m[2]), skin = soft && /:skin/.test(m[2]), steps = skin ? 10 : soft && !metal ? 6 : Math.max(5, Math.min(7, Math.round((hi - lo) / 0.13) + 1)), dl = soft && !metal ? (skin ? 0.0525 : 0.1) : (hi - lo) / (steps - 1), base = skin ? 6 : soft && !metal ? 3 : Math.round((L - lo) / dl);
  for (const [n, r] of p.ramps) if (r.options && !!r.options.warm === warm && toHexRGB(p.entry(r.indices[r.baseStep])!.rgb).toLowerCase() === m[1].toLowerCase() && r.indices.length === steps) return n + m[2];
  let nm = `c${m[1].slice(1).toLowerCase()}`; for (let k = 2; p.has(nm); k++) nm = `c${m[1].slice(1).toLowerCase()}_${k}`;
  p.generateRamp(nm, m[1], { steps, hueShift: 7, dl, baseIndex: base, ...(warm ? { warm } : {}) }); return nm + m[2];
}

/** What a brief leaves open about a face is not average: everybody would be the same mannequin. It is drawn from
 *  the name (so it stays the same from mood to mood), within what looks natural, and said aloud. */
function personal(m: { forms: PForm[] }, name: string, kv: Map<string, string>, legend: Map<string, LegendEntry> | null, skin: boolean): { said: string[] } {
  const said: string[] = [], roll = (k: string) => { let h = 2166136261; for (const ch of `${name}|${kv.get(m.forms.find((f) => f.kind === "face")?.letter ?? "") ?? ""}|${k}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
  const give = (kind: string, R: Record<string, [number, number]>) => { const i = m.forms.findIndex((f) => f.kind === kind); if (i < 0) return; const f = m.forms[i], add: Record<string, string> = {}; for (const [k, [a, b]] of Object.entries(R)) if (f.kv[k] === undefined) add[k] = String(Math.round((a + (b - a) * roll(kind + k)) * 100) / 100); const e = Object.entries(add); if (!e.length) return; m.forms = m.forms.map((q, j) => (j === i ? { ...f, kv: { ...f.kv, ...add } } : q)); said.push(`${kind} ${e.map(([k, v]) => `${k}=${v}`).join(" ")}`); };
  const face = m.forms.find((f) => f.kind === "face"); if (!face) return { said }; const plain = !["jaw", "chin", "cheek", "nose", "width"].some((k) => face.kv[k] !== undefined);
  if (plain) give("face", { width: [0.94, 1.05], jaw: [0.2, 0.75], chin: [0.25, 0.7], cheek: [0.3, 0.75], nose: [0.7, 1.15], ...(face.kv.age === undefined ? { young: [0.15, 0.7] as [number, number] } : {}) });
  if (!m.forms.some((f) => f.kind === "brows" && ["w", "arch", "tilt"].some((k) => f.kv[k] !== undefined))) give("brows", { w: [0.42, 0.75], arch: [0.3, 0.8], tilt: [0, 0.3] });
  if (face.kv.blush === undefined && skin && Number(face.kv.age ?? 0) < 0.5 && !m.forms.some((f) => f.kind === "beard")) { const src = kv.get(face.letter)?.slice(0, 7) ?? legend?.get(face.letter)?.color ?? "", rgb = parseHex(src); if (rgb) { const o = rgbToOklab(rgb); if (o.a > 0.015 && o.b > 0.01) { kv.set("~", `${toHexRGB(oklabToRgb({ L: o.L - 0.015, a: o.a + 0.012 + 0.03 * Math.min(1, Math.max(0, (o.L - 0.35) / 0.4)), b: o.b * 0.94 }))}:skin`); const i = m.forms.indexOf(m.forms.find((f) => f.kind === "face")!); m.forms = m.forms.map((q, j) => (j === i ? { ...q, kv: { ...q.kv, blush: "~" } } : q)); } } }
  return { said };
}
/** Colours for small portraits: few tones, clearly apart, picked as by hand. Shadows gain colour and lean to red and violet, lights to yellow; the darkest is a coloured line, never black. */
function smallRamp(ctx: ExecCtx, src: string): string {
  const m = /^(#[0-9a-f]{6})(.*)$/i.exec(src), rgb = m && parseHex(m[1]); if (!m || !rgb || src.endsWith("!") || /:metal|:gem|:glass|:glow/.test(m[2])) return deepRamp(ctx, src, true, true); const p = ctx.doc.palette, skin = /:skin/.test(m[2]), nm = `t${m[1].slice(1).toLowerCase()}${skin ? "s" : ""}`; if (p.has(nm)) return nm + m[2];
  const o = rgbToOklab(rgb), C = Math.hypot(o.a, o.b), H = Math.atan2(o.b, o.a), toward = (to: number, t: number) => { const d = Math.atan2(Math.sin(to - H), Math.cos(to - H)); return H + Math.sign(d) * Math.min(Math.abs(d), t); }, room = Math.max(0.05, o.L - 0.19), cool = H > 0.2 && H < 2.2 ? 0.45 : -1.25; // warm colors darken through red brown, the others through violet
  const down = [Math.min(0.4, room), Math.min(0.24, room * 0.72), Math.min(0.125, room * 0.4)], tone = (d: number, i: number) => { const q = Math.abs(i) / 3, h = i < 0 ? toward(cool, (skin ? 0.3 : 0.42) * q) : toward(1.7, 0.12 * i), c = i < 0 ? C * (1 - 0.1 * q) * (i === -3 ? 0.75 : 1) + 0.01 * q : C * (1 - 0.08 * i); return { L: Math.min(0.97, o.L + d), a: Math.cos(h) * c, b: Math.sin(h) * c }; };
  const T = [tone(-down[0], -3), tone(-down[1], -2), tone(-down[2], -1), o, tone(skin ? 0.075 : 0.105, 1), tone(skin ? 0.15 : 0.2, 2)], mix = (a: typeof o, b: typeof o) => ({ L: (a.L + b.L) / 2, a: (a.a + b.a) / 2, b: (a.b + b.b) / 2 });
  const cols = skin ? T.slice(0, 5).flatMap((c, i) => [c, mix(c, T[i + 1])]) : T; p.addRamp(nm, cols.map((c) => oklabToRgb(c)), skin ? 6 : 3); return nm + m[2];
}

/** Colours for the drawn portraits: shadows lean to violet and gain colour, lights lean to yellow, lines are the darkest tone of their own ramp. */
function vividRamp(ctx: ExecCtx, src: string): string {
  const m = /^(#[0-9a-f]{6})(.*)$/i.exec(src), rgb = m && parseHex(m[1]); if (!m || !rgb || src.endsWith("!")) return src; const p = ctx.doc.palette, nm = `v${m[1].slice(1).toLowerCase()}${/:metal/.test(m[2]) ? "m" : /:skin/.test(m[2]) ? "s" : ""}`; if (p.has(nm)) return nm + m[2];
  const o = rgbToOklab(rgb), C = Math.hypot(o.a, o.b), H = Math.atan2(o.b, o.a), skin = /:skin/.test(m[2]), metal = /:metal/.test(m[2]), toward = (from: number, to: number, t: number) => { const d = Math.atan2(Math.sin(to - from), Math.cos(to - from)); return from + Math.sign(d) * Math.min(Math.abs(d), t); }, cool = -1.25, warm = 1.65;
  const L = o.L, room = Math.max(0.3, L - 0.17), dark = [1, 0.66, 0.4, skin ? 0.165 : 0.19].map((q) => L - room * q * (skin ? 0.86 : 0.92)), light = [0.075, 0.16].map((q) => Math.min(0.97, L + q * (metal ? 1.3 : 1)));
  const cols = [...dark.map((l, i) => { const q = [1, 0.75, 0.5, 0.25][i], h = toward(H, cool, (skin ? 0.55 : 0.75) * q), c = C * [0.55, 0.85, 1.0, 1.06][i] + 0.022 * q + (C < 0.03 ? 0.012 * q : 0); return { L: Math.max(0.15, l), a: Math.cos(h) * c, b: Math.sin(h) * c }; }), o, ...light.map((l, i) => { const h = toward(H, warm, 0.16 * (i + 1)), c = C * [1.06, 0.9][i]; return { L: l, a: Math.cos(h) * c, b: Math.sin(h) * c }; })];
  p.addRamp(nm, cols.map((c) => oklabToRgb(c)), 4); return nm + m[2];
}
function rigArg(ctx: ExecCtx, c: Command): ArtNode {
  const n = nodeArg(ctx, c);
  if (!n.props.rig) throw new ArtError(`${n.name} has no rig`, { hint: "draw the sprite in parts: bone and part lines inside its sprite block (help rig)" });
  return n;
}
function boneNamed(rig: Rig, b: string) {
  if (!rig.bones.some((q) => q.name === b)) throw new ArtError(`there is no bone "${b}"`, { suggestions: suggest(b, rig.bones.map((q) => q.name)), hint: `bones: ${rig.bones.map((q) => q.name).join(", ")}` });
}
function pairOf(v: string, what: string): [number, number] {
  const m = /^\(?\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)?$/.exec(v);
  if (!m) throw new ArtError(`${what} must be (x,y), got "${v}"`);
  return [Number(m[1]), Number(m[2])];
}

/** bone and part lines of a sprite block. With `old`, the parts and bones given replace those of the same name. */
function parseRig(raw: { text: string; line: number }[], w: number, h: number, old: Rig | null, source: MapLine[] | null, room?: string): Rig {
  const rig: Rig = { ...(old ? { ox: old.ox, oy: old.oy, dw: old.dw, dh: old.dh } : {}), w, h, bones: old ? [...old.bones] : [], parts: old ? [...old.parts] : [] }, seen = new Set<string>();
  let part: Part | null = null;
  const taken = new Map<string, [Part, MapLine]>(); // lines of the flat drawing and the part they went to
  const put = <T extends { name: string }>(l: T[], v: T, line: number, what: string) => {
    if (!/^[a-z_][a-z0-9_]*$/.test(v.name) || (what === "bone" && POSE_WORDS.has(v.name))) throw new ArtError(`line ${line}: "${v.name}" can't be a ${what} name`, { hint: "use letters, digits and _, starting with a letter" });
    if (seen.has(what + v.name)) throw new ArtError(`line ${line}: ${what} ${v.name} is given twice`); seen.add(what + v.name);
    const i = l.findIndex((q) => q.name === v.name); if (i >= 0) l[i] = v; else l.push(v);
  };
  for (const r of raw) {
    if (!/^(bone|part)\s/i.test(r.text)) {
      if (!part) throw new ArtError(`line ${r.line}: "${r.text.slice(0, 40)}" belongs to no part`, { hint: "in a rigged sprite every drawing line comes after a `part NAME bones=...` line" });
      part.lines.push(r); continue;
    }
    const q = toCommand(tokenize(r.text), r.line, r.text), name = (q.pos[0] ?? "").toLowerCase();
    const only = (ks: string[]) => { for (const k of q.kv.keys()) if (!ks.includes(k)) throw new ArtError(`line ${r.line}: ${q.verb} has no "${k}="`, { hint: `it takes ${ks.join(", ")}` }); };
    if (q.verb === "bone") {
      only(["parent"]);
      if (q.pos.length !== 3) throw new ArtError(`line ${r.line}: a bone is: bone NAME (x,y) (x,y) [parent=BONE], from the joint to the tip`);
      const [x0, y0] = pairOf(q.pos[1], `bone ${name}: its joint`), [x1, y1] = pairOf(q.pos[2], `bone ${name}: its tip`);
      if (Math.hypot(x1 - x0, y1 - y0) < 0.5) throw new ArtError(`line ${r.line}: bone ${name} has no length`);
      put(rig.bones, { name, x0, y0, x1, y1, parent: q.kv.get("parent")?.toLowerCase() ?? null }, r.line, "bone");
    } else {
      only(["bones", "bone", "z", "depth", "take"]);
      const bones = splitList(q.kv.get("bones") ?? q.kv.get("bone") ?? "").map((b) => b.trim().toLowerCase()).filter(Boolean);
      const num = (k: string, d: number) => { const v = Number(q.kv.get(k) ?? d); if (!Number.isFinite(v)) throw new ArtError(`line ${r.line}: ${k} must be a number`); return v; };
      const was = old?.parts.find((p) => p.name === name);
      if (!bones.length && !was) throw new ArtError(`line ${r.line}: part ${name} needs bones=BONE, or bones=[a,b] to bend along several`);
      part = { name, bones: bones.length ? bones : was!.bones, z: num("z", was?.z ?? 0), depth: num("depth", was?.depth ?? 0), ...(q.pos.includes("off") ? { off: true } : {}), lines: [] };
      put(rig.parts, part, r.line, "part");
      for (const t of splitList(q.kv.get("take") ?? "").map((v) => v.trim()).filter(Boolean)) {
        if (!source) throw new ArtError(`line ${r.line}: take= hands lines of an existing drawing to a part`, { hint: "draw the sprite first (drawing lines, no letter rows), then: sprite NAME add=true / bone ... / part NAME bones=... take=[LETTERS or line numbers] / end; describe node=NAME numbers the lines" });
        const m = /^(\d+)(?:-(\d+)|([ab]))?$/.exec(t), hit = source.map((_, i) => i).filter((i) => (m ? i + 1 >= +m[1] && i + 1 <= +(m[2] ?? m[1]) : source[i].text.startsWith(t + " ")));
        if (!hit.length) throw new ArtError(`line ${r.line}: take=${t}: the drawing has no such ${m ? `line (it has ${source.length})` : "letter"}`);
        for (const i of hit) {
          const key = m?.[3] ? `${i}${m[3]}` : `${i}`;
          if (taken.has(key) || (m?.[3] && taken.has(`${i}`)) || (!m?.[3] && (taken.has(`${i}a`) || taken.has(`${i}b`)))) { if (m) throw new ArtError(`line ${r.line}: line ${i + 1} already went to another part`); continue; }
          if (m?.[3]) { const two = halves(source[i], w); if (two.length < 2) throw new ArtError(`line ${r.line}: line ${i + 1} has no mirrored half`); taken.set(key, [part, two[m[3] === "a" ? 0 : 1]]); }
          else taken.set(key, [part, source[i]]);
        }
      }
    }
  }
  if (source && taken.size) {
    // hand-placed tones go where the letters they lie on went; everything must go somewhere
    source.forEach((l, i) => {
      if (taken.has(`${i}`) || taken.has(`${i}a`) || taken.has(`${i}b`) || !/^([+-]\d|=\d)\s/.test(l.text)) return;
      const on = /\bon=(\S)/.exec(l.text)?.[1], of = [...taken].filter(([k]) => { const j = parseInt(k); return j < i && (!on || source[j].text.startsWith(on + " ")); }).sort((a, b) => parseInt(b[0]) - parseInt(a[0]))[0];
      if (of) taken.set(`${i}`, [of[1][0], l]);
    });
    const left = source.map((l, i) => ({ l, i })).filter(({ i }) => !taken.has(`${i}`) && !(taken.has(`${i}a`) && taken.has(`${i}b`)));
    if (left.length) throw new ArtError(`these lines of the drawing went to no part: ${left.slice(0, 8).map(({ l, i }) => `${i + 1} (${l.text.slice(0, 24)}${taken.has(`${i}a`) || taken.has(`${i}b`) ? ", one half" : ""})`).join(", ")}${left.length > 8 ? ` and ${left.length - 8} more` : ""}`, { hint: "every line needs a home: add its letter or number to a part's take=" });
    for (const p of rig.parts) { const mine = [...taken].filter(([, [q]]) => q === p).sort((a, b) => parseInt(a[0]) - parseInt(b[0]) || a[0].localeCompare(b[0])).map(([, [, l]]) => l); p.lines = [...mine, ...p.lines]; }
  }
  if (room) {
    const v = splitList(room).map(Number); if (![1, 4].includes(v.length) || v.some((n) => !Number.isInteger(n) || n < 0 || n > 64)) throw new ArtError(`room must be a number or [left,top,right,bottom], got "${room}"`);
    const [l, t, r, b] = v.length === 1 ? [v[0], v[0], v[0], v[0]] : v, dw = rig.dw ?? w, dh = h - (rig.oy ?? 0);
    if (old?.ox !== undefined) throw new ArtError("this rig already has its room", { hint: "send the whole sprite again to change it" });
    rig.ox = l; rig.oy = t; rig.dw = dw; rig.dh = dh; rig.w = dw + l + r; rig.h = dh + t + b;
    if (rig.w > 128 || rig.h > 128) throw new ArtError(`with this room the sprite is ${rig.w}x${rig.h}; at most 128x128`);
  }
  if (!rig.bones.length || !rig.parts.length) throw new ArtError("a rig needs bone lines and part lines", { hint: "help rig" });
  boneOrder(rig);
  for (const p of rig.parts) { p.bones.forEach((b) => boneNamed(rig, b)); if (!p.lines.length) throw new ArtError(`part ${p.name} has no drawing lines`); }
  return rig;
}

function rigDrawing(rig: Rig) {
  const c = compose(rig, restPose()), empty = restOf(rig).layers.filter((l) => l.rows.every((r) => /^\.*$/.test(r)));
  if (empty.length) throw new ArtError(`part ${empty.map((l) => l.part.name).join(", ")} draws nothing`);
  return { rows: c.rows, tones: c.tones, joins: c.joins, notes: [...new Set(c.notes)] };
}

/** Poses and animations survive a redrawn sprite as long as their bones still exist. */
function keepMotion(ctx: ExecCtx, old: ArtNode, props: Record<string, string>, rig: Rig) {
  const bones = new Set(rig.bones.map((b) => b.name)), parts = new Set(rig.parts.map((p) => p.name)), lost = new Set<string>();
  const fit = (p: Pose) => { for (const t of [p.rot, p.len, p.move, p.reach, p.flip, p.hold, p.yaw ?? {}] as Record<string, unknown>[]) for (const b of Object.keys(t)) if (!bones.has(b)) { delete t[b]; lost.add(b); } for (const t of [p.z, p.off] as Record<string, unknown>[]) for (const b of Object.keys(t)) if (!parts.has(b)) { delete t[b]; lost.add(b); } };
  const poses: Record<string, Pose> = JSON.parse(old.props.poses ?? "{}"), anims: Record<string, Anim> = JSON.parse(old.props.anims ?? "{}");
  Object.values(poses).forEach(fit);
  for (const a of Object.values(anims)) { a.keys.forEach((k) => fit(k.pose)); for (const w of [...a.waves, ...a.lags]) w.bones = w.bones.filter((b) => bones.has(b) || (lost.add(b), false)); a.waves = a.waves.filter((w) => w.bones.length); a.lags = a.lags.filter((w) => w.bones.length); }
  if (old.props.poses) props.poses = JSON.stringify(poses);
  if (old.props.anims) props.anims = JSON.stringify(anims);
  if (old.props.pose) { const p: Pose = JSON.parse(old.props.pose); fit(p); Object.assign(props, posed(props, p)); }
  if (lost.size) ctx.warnings.push(`poses and animations of ${old.name} dropped what they said about ${[...lost].join(", ")}, which no longer exists`);
}

/** Pose settings: BONE=ANGLE as keys, BONE.what=value as words. null when nothing is set. */
function parsePose(c: Command, words: string[], rig: Rig, all: Record<string, Pose>, start?: Pose): Pose | null {
  if (!words.length && !c.kv.size) return null;
  const from = c.kv.get("from")?.toLowerCase();
  if (from && from !== "rest" && !all[from]) throw new ArtError(`there is no pose "${from}"`, { suggestions: Object.keys(all) });
  const p: Pose = structuredClone(from && from !== "rest" ? all[from] : start ?? restPose()), num = (v: string, what: string) => { const q = Number(v); if (!v.trim() || !Number.isFinite(q)) throw new ArtError(`${what} must be a number, got "${v}"`); return q; };
  const partList = (k: string, off: boolean) => { for (const q of splitList(c.kv.get(k) ?? "")) { const n = q.trim().toLowerCase(); if (!n) continue; if (!rig.parts.some((x) => x.name === n)) throw new ArtError(`${k}: there is no part "${n}"`, { suggestions: suggest(n, rig.parts.map((x) => x.name)) }); p.off[n] = off; } };
  partList("hide", true); partList("show", false);
  if (c.kv.has("turn")) p.turn = pairOf(c.kv.get("turn")!, "turn");
  for (const [k, v] of c.kv) { if (POSE_WORDS.has(k)) continue; boneNamed(rig, k); p.rot[k] = num(v, k); delete p.reach[k]; delete p.hold[k]; }
  for (const w of words) {
    const m = /^([a-z_][a-z0-9_]*)\.([a-z]+)=(.+)$/is.exec(w);
    if (!m) throw new ArtError(`"${w}" is not a pose setting`, { hint: "BONE=ANGLE, BONE.len=, BONE.move=(dx,dy), BONE.to=(x,y), BONE.flip=1, BONE.turn=(sideways,up), BONE.hold=ANGLE, PART.z=N" });
    const b = m[1].toLowerCase(), k = m[2].toLowerCase(), v = m[3];
    if (k === "z") { if (!rig.parts.some((x) => x.name === b)) throw new ArtError(`there is no part "${b}"`, { suggestions: suggest(b, rig.parts.map((x) => x.name)) }); p.z[b] = num(v, w); continue; }
    boneNamed(rig, b);
    if (k === "len") { p.len[b] = num(v, w); if (p.len[b] < 0.05 || p.len[b] > 3) throw new ArtError(`${w}: .len is a factor from 0.05 to 3 (1 = as drawn)`); }
    else if (k === "move") p.move[b] = pairOf(v, w);
    else if (k === "to") { if (!rig.bones.find((x) => x.name === b)!.parent) throw new ArtError(`${b} has no parent to bend with, so it can't reach for a point`, { hint: `use ${b}.move=(dx,dy)` }); p.reach[b] = pairOf(v, w); delete p.rot[b]; }
    else if (k === "turn") { const q = v.includes(",") ? pairOf(v, w) : [num(v, w), 0] as [number, number]; if (Math.abs(q[0]) > 60 || Math.abs(q[1]) > 45) throw new ArtError(`${w}: a drawing can turn about 35 degrees before it needs a second drawing (show=/hide=)`); p.yaw = { ...p.yaw, [b]: q }; }
    else if (k === "hold") p.hold[b] = num(v, w);
    else if (k === "flip") p.flip[b] = !["0", "false", "no"].includes(v);
    else throw new ArtError(`"${w}": bones have .len, .move, .to, .flip, .turn and .hold; parts have .z`);
  }
  return p;
}

/** The same pose with pairs of bones traded; points keep their distance from the drawn tip. */
function swapPose(rig: Rig, p: Pose, pairs: [string, string][]): Pose {
  const q = structuredClone(p), tip = (b: string) => { const x = rig.bones.find((k) => k.name === b)!; return [x.x1, x.y1]; };
  for (const [a, b] of pairs) {
    for (const t of ["rot", "len", "move", "hold", "flip", "yaw"] as const) { const s = (p[t] ?? {}) as Record<string, any>, d = (q[t] ??= {} as any) as Record<string, any>; delete d[a]; delete d[b]; if (s[a] !== undefined) d[b] = s[a]; if (s[b] !== undefined) d[a] = s[b]; }
    delete q.reach[a]; delete q.reach[b];
    const go = (f: string, t: string) => { const r = p.reach[f]; if (r) { const A = tip(f), B = tip(t); q.reach[t] = [r[0] - A[0] + B[0], r[1] - A[1] + B[1]]; } };
    go(a, b); go(b, a);
  }
  return q;
}

function need(c: Command, i: number, what: string): string {
  const v = c.pos[i];
  if (v === undefined) throw new ArtError(`${c.verb}: missing ${what}`, { hint: `syntax: ${REGISTRY.get(c.verb)?.syntax}` });
  return v;
}

function checkKeys(c: Command, def: CommandDef) {
  for (const k of c.kv.keys()) {
    if (def.verb === "pose") continue; // bones
    if ((def.verb === "sprite" || def.verb === "sculpt" || def.verb === "portrait" || def.verb === "edit") && k.length === 1) continue; // letters of the legend
    if (!(k in def.keys)) throw new ArtError(`${c.verb}: unknown key "${k}="`, { suggestions: suggest(k, Object.keys(def.keys)), hint: `allowed: ${Object.keys(def.keys).join(", ")}` });
  }
}

function parseSize(c: Command, props: Record<string, string>) {
  const size = c.kv.get("size");
  if (size) {
    const m = /^(\d+)x(\d+)$/i.exec(size);
    if (!m) throw new ArtError(`size must look like 10x8, got "${size}"`);
    props.w = m[1]; props.h = m[2];
  }
  for (const k of ["w", "h"]) { const v = c.kv.get(k); if (v !== undefined) { parseExpr(v); props[k] = v; } }
}

/** Normalize a color token to its full stable name (keys can be reassigned; names can't). */
function colorName(doc: ArtDocument, tok: string): string {
  const i = doc.palette.resolve(tok);
  if (i === 0) return "none";
  return doc.palette.entry(i)!.name;
}

function parsePlacement(c: Command): Placement | null | undefined {
  const kv = c.kv;
  const rel = (["above", "below", "left_of", "right_of"] as const).find((d) => kv.has(d));
  const touching = c.pos.includes("touching");
  const onRef = kv.get("on") ?? kv.get("embedded");
  const modes = [kv.has("anchor"), !!rel, kv.has("inside") || kv.has("center"), kv.has("at") && !kv.has("inside") && !onRef, !!onRef].filter(Boolean).length;
  if (modes > 1) throw new ArtError("give only one placement: at=, anchor=, above=/below=/left_of=/right_of=, inside=/center=, or on=/embedded=");
  if (kv.has("on") && kv.has("embedded")) throw new ArtError("use on= or embedded=, not both");
  if (onRef) {
    let fx = 0.5;
    if (kv.has("at")) { fx = Number(kv.get("at")); if (!(fx >= 0 && fx <= 1)) throw new ArtError("with on=/embedded=, at= is a fraction 0..1 along the ground"); }
    const sink = Number(kv.get("sink") ?? 1);
    if (!Number.isFinite(sink)) throw new ArtError("sink must be a number of pixels");
    return { mode: "on", ref: onRef, fx, sink, embed: kv.has("embedded") };
  }
  if (rel) {
    const align = kv.get("align") ?? "center";
    if (!["start", "center", "end"].includes(align)) throw new ArtError(`align must be start, center or end; got "${align}"`);
    const gap = touching ? "0" : kv.get("gap") ?? "0";
    parseExpr(gap);
    return { mode: "rel", dir: rel, ref: kv.get(rel)!, gap, align: align as "start", offset: "(0,0)" };
  }
  if (kv.has("anchor")) {
    const target = kv.get("anchor")!;
    parseExpr(target);
    let pin = kv.get("pin") as PointName | undefined;
    if (!pin) {
      const m = /\.([a-z_]+)(?=$|[+\-*/])/.exec(target);
      pin = m && (POINT_NAMES as string[]).includes(m[1]) ? (m[1] as PointName) : "top_left";
    }
    if (!(POINT_NAMES as string[]).includes(pin)) throw new ArtError(`unknown pin "${pin}"`, { suggestions: suggest(pin, POINT_NAMES) });
    return { mode: "anchor", target, pin };
  }
  if (kv.has("inside") || kv.has("center")) {
    const ref = kv.get("inside") ?? kv.get("center")!;
    let fx = 0.5, fy = 0.5;
    const at = kv.get("at");
    if (at) {
      const v = evalPoint(at, () => { throw new ArtError("with inside=, at= is a fraction pair like (0.3,0.5), not an expression"); });
      [fx, fy] = v;
      if (fx < 0 || fx > 1 || fy < 0 || fy > 1) throw new ArtError(`with inside=, at= is fractional (0..1); got (${fx},${fy})`, { hint: "use offset=(dx,dy) for pixel nudges" });
    }
    return { mode: "inside", ref, fx, fy };
  }
  if (kv.has("at")) { parseExpr(kv.get("at")!); return { mode: "at", at: kv.get("at")! }; }
  return undefined; // no placement keys given
}

function nodeProps(ctx: ExecCtx, c: Command, kind: NodeKind, editing = false): Record<string, string> {
  const props: Record<string, string> = {};
  parseSize(c, props);
  for (const k of ["fill", "stroke", "color"]) { const v = c.kv.get(k); if (v !== undefined) props[k] = colorName(ctx.doc, v); }
  for (const k of ["points", "from", "to"]) {
    const v = c.kv.get(k);
    if (v !== undefined) { (k === "points" ? splitList(v) : [v]).forEach((e) => parseExpr(e)); props[k] = v; }
  }
  if (c.kv.has("tension")) props.tension = String(Number(c.kv.get("tension")));
  if (c.kv.has("closed")) props.closed = c.kv.get("closed") === "true" ? "true" : "false";
  if (c.kv.has("offset")) { parseExpr(c.kv.get("offset")!); props.offset = c.kv.get("offset")!; }
  for (const k of ["parts", "blend", "profile", "odd", "smooth", "width", "rows", "scale", "seed", "lumps", "flat", "edge", "edge_amount", "edge_scale", "clean", "carve", "clip", "layer", "behind", "in_front_of", "lip", "keep", "depth", "decal", "lit", "relief", "surface"]) {
    const v = c.kv.get(k);
    if (v === undefined) continue;
    if (k === "edge" && !(EDGE_STYLES as readonly string[]).includes(v)) throw new ArtError(`unknown edge "${v}"`, { suggestions: suggest(v, EDGE_STYLES), hint: `edges: ${EDGE_STYLES.join(", ")}` });
    if (k === "layer" && !(LAYERS as readonly string[]).includes(v)) throw new ArtError(`unknown layer "${v}"`, { suggestions: suggest(v, LAYERS), hint: `layers back to front: ${LAYERS.join(", ")}` });
    if (["seed", "lumps", "edge_amount", "edge_scale", "scale", "lip"].includes(k) && !Number.isFinite(Number(v))) throw new ArtError(`${k} must be a number`);
    if ((k === "keep" || k === "decal" || k === "lit") && v !== "true" && v !== "false") throw new ArtError(`${k} must be true or false`);
    if (k === "relief" && !["round", "slab", "flat", "membrane"].includes(v)) throw new ArtError("relief must be round, slab, flat or membrane");
    if (k === "surface") for (const t of v.split(":")) if (!(FINISHES as readonly string[]).includes(t) && !(SURFACES as readonly string[]).includes(SURFACE_ALIAS[t] ?? t)) throw new ArtError(`unknown surface "${t}"`, { suggestions: suggest(t, [...FINISHES, ...SURFACES]), hint: `finishes: ${FINISHES.join(", ")}; surfaces: ${SURFACES.join(", ")}; both: metal:cracks` });
    if (k === "depth" && !(Number.isFinite(Number(v)) && Math.abs(Number(v)) <= 20)) throw new ArtError("depth must be a number of steps, -20..20");
    if (["clip", "behind", "in_front_of"].includes(k)) ctx.doc.findIn(v, ctx.parent);
    if (k === "carve") for (const x of splitList(v)) ctx.doc.findIn(x, ctx.parent);
    props[k] = v;
  }
  if (!editing && (kind === "rect" || kind === "ellipse") && !props.fill && !props.stroke) ctx.warnings.push(`line ${c.line}: ${kind} without fill= or stroke= is invisible`);
  return props;
}

function nodeArg(ctx: ExecCtx, c: Command, i = 0): ArtNode {
  return ctx.doc.get(ctx.doc.find(need(c, i, "node name")));
}

function markChanged(ctx: ExecCtx, id: number) { ctx.changed.add(id); }

function parsePixelPoint(doc: ArtDocument, src: string): [number, number] {
  const canvasBox = { x: 0, y: 0, w: doc.canvas.w, h: doc.canvas.h };
  const r = render(doc);
  const v = evalPoint(src, (name): Val => {
    const { id, prop } = doc.splitRef(name);
    if (!prop) throw new ArtError(`"${name}" is a node; use a point like ${name}.center`);
    const b = id === "canvas" ? canvasBox : r.layout.boxes.get(id);
    if (!b) throw new ArtError(`${name}: node has no resolved position`);
    return boxProp(b, prop, true);
  });
  return [Math.round(v[0]), Math.round(v[1])];
}

function forcedTarget(ctx: ExecCtx, c: Command): number | null {
  const t = c.kv.get("in");
  return t ? ctx.doc.find(t) : null;
}

function finishWriter(ctx: ExecCtx, w: PixelWriter, c: Command) {
  w.commit();
  for (const id of w.changed) ctx.changed.add(id);
  ctx.pixels += w.written;
  if (w.outOfBounds) ctx.warnings.push(`line ${c.line}: ${w.outOfBounds} pixel(s) outside the ${ctx.doc.canvas.w}x${ctx.doc.canvas.h} canvas were ignored`);
}

/** Rows of a grid/patch block: cells, plus the canvas position of the first cell (from at= or
 *  from the y: labels and ruler that inspect_region prints). */
function gridRows(ctx: ExecCtx, c: Command): { x0: number; y0: number; cells: string[][] } {
  const rows = c.rows ?? [];
  if (!rows.length) throw new ArtError(`${c.verb} block is empty`);
  let ruler: number[] | null = null;
  const body: { cells: string[]; label: number | null; line: number }[] = [];
  for (const r of rows) {
    const toks = r.text.split(/\s+/).filter(Boolean);
    if (!body.length && !ruler && toks.every((t) => /^\d+$/.test(t)) && !r.text.includes(":")) { ruler = toks.map(Number); continue; }
    const m = /^(-?\d+):$/.exec(toks[0]);
    body.push({ cells: m ? toks.slice(1) : toks, label: m ? Number(m[1]) : null, line: r.line });
  }
  const width = body[0].cells.length;
  for (const b of body) {
    if (b.cells.length !== width) throw new ArtError(`row on line ${b.line}${b.label !== null ? ` (y=${b.label})` : ""}: expected ${width} cells (like the first row), got ${b.cells.length}`, { hint: "cells must be separated by spaces; nothing was written" });
  }
  if (ruler && ruler.length !== width) throw new ArtError(`ruler has ${ruler.length} columns but rows have ${width} cells`);
  const labeled = body.filter((b) => b.label !== null);
  if (labeled.length && labeled.length !== body.length) throw new ArtError("either label every row with `y:` or none");
  for (let i = 1; i < labeled.length; i++) if (labeled[i].label !== labeled[i - 1].label! + 1) throw new ArtError(`row labels must be consecutive; y=${labeled[i - 1].label} is followed by y=${labeled[i].label}`);
  let x0: number, y0: number;
  if (c.kv.has("at")) {
    [x0, y0] = parsePixelPoint(ctx.doc, c.kv.get("at")!);
    if (ruler && ruler[0] !== x0) throw new ArtError(`at= x is ${x0} but the ruler starts at ${ruler[0]}`);
    if (labeled.length && labeled[0].label !== y0) throw new ArtError(`at= y is ${y0} but the first row is labeled ${labeled[0].label}`);
  } else {
    if (!ruler || !labeled.length) throw new ArtError(`${c.verb} needs at=(x,y), or a column ruler line plus y: row labels`, { hint: "e.g. grid at=(12,6)" });
    x0 = ruler[0]; y0 = labeled[0].label!;
  }
  return { x0, y0, cells: body.map((b) => b.cells) };
}

/** Keys of `feature` (and of `edit` on a feature node). */
const FEATURE_KEYS: Record<string, string> = {
  style: "the feature's style (see the summary); default eye=bead nose=pad beak=cone mouth=line",
  size: "size in px: an eye's width, a mouth's width, a beak's length (1..32; most features are 2..8)",
  at: "(x,y) the feature's CENTER in canvas pixels",
  offset: "(dx,dy) nudge",
  look: `where the pupil looks: ${Object.keys(LOOKS).join(", ")} (default: the facing direction)`,
  facing: "left|right|front: which way the head faces; side beaks and noses point that way (default front)",
  view: "front|three_quarter: with pair=, the eye on the facing side is the far one and one pixel narrower",
  pair: "(x,y) center of the second of a pair (creates NAME2): eyes, brows, cheeks",
  color: "the feature's color: iris, beak, tongue, blush, petals, rivet (a ramp color; its neighbors give the light and dark sides)",
  pupil: "pupil color (default: outline)", glint: "glint color (default: shine / white / the lightest color)", white: "sclera and tooth color",
  outline: "outline color (default: the palette color named outline, else the darkest)", center: "flower center color",
  light: "where the light comes from (default: spec light, else top_left): the glint and lit side follow it",
  note: "free-text note",
};

function featureProps(ctx: ExecCtx, c: Command, kind: string, editing = false): Record<string, string> {
  const props: Record<string, string> = editing ? {} : { feature: kind };
  const style = c.kv.get("style");
  if (style !== undefined) {
    const styles = FEATURE_STYLES[kind as FeatureKind] as readonly string[];
    if (!styles.includes(style)) throw new ArtError(`unknown ${kind} style "${style}"`, { suggestions: suggest(style, [...styles]), hint: `${kind} styles: ${styles.join(", ")}` });
    props.style = style;
  }
  if (c.kv.has("size")) { const v = Number(c.kv.get("size")); if (!(Number.isInteger(v) && v >= 1 && v <= 32)) throw new ArtError("feature size is one number of pixels, 1..32", { hint: "e.g. size=4" }); props.size = String(v); }
  const look = c.kv.get("look");
  if (look !== undefined) { if (!LOOKS[look]) throw new ArtError(`unknown look "${look}"`, { suggestions: suggest(look, Object.keys(LOOKS)) }); props.look = look; }
  const facing = c.kv.get("facing");
  if (facing !== undefined) { if (!["left", "right", "front"].includes(facing)) throw new ArtError("facing must be left, right or front"); props.facing = facing; }
  for (const k of ["color", "pupil", "glint", "white", "outline", "center"]) { const v = c.kv.get(k); if (v !== undefined) props[k] = colorName(ctx.doc, v); }
  const light = c.kv.get("light");
  if (light !== undefined) { lightDir(light); props.light = light; }
  if (c.kv.has("offset")) { parseExpr(c.kv.get("offset")!); props.offset = c.kv.get("offset")!; }
  return props;
}


const defs0 = (c: Command) => [...c.kv].filter(([k]) => k.length === 1).map(([k, v]) => `${k}=${v}`);

/** cell=(col,row) of a sprite sheet → its rectangle [x, y, w, h]. */
function sheetCell(ctx: ExecCtx, src: string): [number, number, number, number] {
  const m = /^\(?\s*(\d+)\s*,\s*(\d+)\s*\)?$/.exec(src), n = /^\d+$/.exec(src);
  const s = /^(\d+)(?:x(\d+))?$/.exec(String(ctx.doc.spec.cell ?? "16x16"));
  if (!s) throw new ArtError(`spec cell must look like 16x16, not "${ctx.doc.spec.cell}"`);
  const cw = +s[1], ch = +(s[2] ?? s[1]), cols = Math.floor(ctx.doc.canvas.w / cw), rows = Math.floor(ctx.doc.canvas.h / ch);
  if (!m && !n) throw new ArtError(`cell must look like (col,row), counted from 0; got "${src}"`);
  const c = m ? +m[1] : +n![0] % Math.max(1, cols), r = m ? +m[2] : Math.floor(+n![0] / Math.max(1, cols));
  if (c >= cols || r >= rows) throw new ArtError(`cell (${c},${r}) is outside the sheet: a ${ctx.doc.canvas.w}x${ctx.doc.canvas.h} canvas has ${cols}x${rows} cells of ${cw}x${ch}`, { hint: "cells count from 0; make the canvas bigger, or set spec cell=WxH" });
  if (!ctx.doc.spec.cell && (cols > 1 || rows > 1)) { ctx.doc.spec.cell = `${cw}x${ch}`; ctx.info.push(`the canvas is now a sheet of ${cols}x${rows} cells of ${cw}x${ch} (spec cell): each cell is checked as its own picture`); }
  return [c * cw, r * ch, cw, ch];
}

/** The outline color to use: the one asked for, else the palette's `outline`, else a new near-black. */
function outlineColor(ctx: ExecCtx, asked?: string): string {
  if (asked !== undefined) return colorName(ctx.doc, asked);
  const p = ctx.doc.palette;
  if (p.singles.has("outline")) return "outline";
  if (p.ramps.has("outline")) return "outline.0";
  p.addColor("outline", parseHex("#1c1426")!);
  ctx.info.push('added palette color "outline" #1c1426');
  return "outline";
}

/** Add a material preset as a 4-step ramp (base = step 2). */
export function addMaterial(ctx: ExecCtx, name: string, big = false) {
  const m = MATERIALS[name], p = ctx.doc.palette;
  let hex = m.hex.map((h) => parseHex(h)!), base = 2;
  if (big) { // two in-between steps, on either side of the second darkest and the base
    const mid = (a: RGB, b: RGB): RGB => { const p = rgbToOklab(a), q = rgbToOklab(b); return oklabToRgb({ L: (p.L + q.L) / 2, a: (p.a + q.a) / 2, b: (p.b + q.b) / 2 }); };
    hex = [hex[0], hex[1], mid(hex[1], hex[2]), hex[2], mid(hex[2], hex[3]), hex[3]]; base = 3;
  }
  p.addRamp(name, hex, base);
  const line = ctx.info.find((l) => l.startsWith("materials added: "));
  const key = p.entry(p.resolve(name))!.key.replace(/\d+$/, "");
  if (line) ctx.info[ctx.info.indexOf(line)] = `${line}, ${name} (${key}0-${key}${hex.length - 1})`;
  else ctx.info.push(`materials added: ${name} (${key}0-${key}${hex.length - 1})`);
}

/** A color or material reference that may name a preset not in the palette yet ("steel", "steel.1"). */
function materialColor(ctx: ExecCtx, tok: string, big = false): string {
  const g = tok.split(".")[0], p = ctx.doc.palette;
  if (!p.ramps.has(g) && !p.singles.has(g) && MATERIALS[g] && !p.has(tok)) addMaterial(ctx, g, big);
  try { return colorName(ctx.doc, tok); }
  catch (e) {
    if (e instanceof ArtError) e.suggestions = suggest(tok, [...p.groupNames(), ...materialNames()]);
    throw e;
  }
}

/** `big`: the sprite has room for more tones, so ramps built here get six steps instead of four. */
/** The color programs use for "not a color": nobody paints with it. */
const isSign = (v: string): boolean => { const q = parseHex((/^#[0-9a-f]{3,6}/i.exec(v) ?? [""])[0]); return !!q && q.r > 235 && q.g < 45 && q.b > 235; };
function legendEntry(ctx: ExecCtx, src: string, rampName: string, big = false): LegendEntry {
  let s = src.trim();
  const fixed = s.endsWith("!");
  if (fixed) s = s.slice(0, -1);
  let finish: Finish | undefined, surface: Surface | undefined, relief: Relief | undefined, depth: number | undefined;
  const dm = /^(.+?)([+-]\d)$/.exec(s);
  if (dm) { s = dm[1]; depth = +dm[2] || undefined; }
  let shine: number | undefined;
  for (let m; (m = /^(.+):([a-z]+\d?)$/.exec(s)); s = m[1]) {
    if (/^shine\d$/.test(m[2])) { shine = +m[2][5]; continue; }
    const word = SURFACE_ALIAS[m[2]] ?? m[2];
    if ((FINISHES as readonly string[]).includes(word)) finish = word as Finish;
    else if ((SURFACES as readonly string[]).includes(word)) surface = word as Surface;
    else if (word === "slab" || word === "round" || word === "soft" || word === "dent" || word === "membrane" || word === "planes") relief = word;
    else throw new ArtError(`unknown finish or surface "${m[2]}"`, { suggestions: suggest(m[2], [...FINISHES, ...SURFACES, "slab"]), hint: `finishes (how light behaves): ${FINISHES.join(", ")}; surfaces (what it is made of): ${SURFACES.join(", ")}; form: round (default), slab (a flat plate), soft (a bulge growing out of its neighbor), dent (a hollow in it), planes (cut into flat facets: rock, armor, bone), membrane (sagging between its edges: wings, webbing); shine0 to shine5: at most that many steps lighter than its color (shine0 = never lighter)` });
  }
  if (s.startsWith("#")) {
    const rgb = parseHex(s);
    if (!rgb) throw new ArtError(`"${s}" is not a hex color`);
    const p = ctx.doc.palette, known = p.nearest(rgb);
    if (known && known.rgb.r === rgb.r && known.rgb.g === rgb.g && known.rgb.b === rgb.b) s = known.name;
    else {
      let nm = rampName;
      for (let k = 2; p.has(nm); k++) nm = `${rampName}${k}`;
      if (fixed) p.addColor(nm, rgb); else p.generateRamp(nm, s, big ? { steps: 6, hueShift: 9, dl: 0.1, baseIndex: 5 - Math.max(0, Math.min(2, Math.floor((0.97 - rgbToOklab(rgb).L) / 0.06))) } // a light color has less room above it
           : { steps: 4, hueShift: 14, dl: 0.13, baseIndex: 2 });
      ctx.info.push(`${s} added to the palette as "${nm}"`);
      s = nm;
    }
  }
  const color = materialColor(ctx, s, big);
  if (color === "none") throw new ArtError("a letter can't be transparent; use . in the map");
  const e = ctx.doc.palette.entry(ctx.doc.palette.resolve(color))!;
  if (!fixed && e.step < 0) ctx.warnings.push(`"${color}" is a single color, not a ramp, so ${rampName.split("_").pop()} gets no light and shadow`);
  return { color, finish: finish ?? finishFor(e.group), fixed, ...(surface ? { surface } : {}), ...(relief && relief !== "round" ? { relief } : {}), ...(depth ? { depth } : {}), ...(shine !== undefined ? { shine } : {}) };
}

/** "[steel=gold, red=blue]" → palette group swaps; presets are added on the way. */
function recolorMap(ctx: ExecCtx, src: string): Map<string, string> {
  const m = new Map<string, string>(), p = ctx.doc.palette;
  for (const t of splitList(src.startsWith("[") ? src : `[${src}]`).map((x) => x.trim()).filter(Boolean)) {
    const q = /^([a-z_][a-z0-9_]*)(?:=|->|:)([a-z_][a-z0-9_]*)$/.exec(t);
    if (!q) throw new ArtError(`recolor: "${t}" should look like old=new`, { hint: "palette ramp or color names, e.g. recolor=[steel=gold, red=blue]" });
    if (!p.ramps.has(q[1]) && !p.singles.has(q[1])) throw new ArtError(`recolor: no palette entry "${q[1]}"`, { suggestions: suggest(q[1], p.groupNames()) });
    materialColor(ctx, q[2]);
    m.set(q[1], q[2]);
  }
  if (!m.size) throw new ArtError("recolor needs [old=new, ...]");
  return m;
}

/** Swap palette groups in a node, its children, their effects and hand edits. */
function recolorNode(ctx: ExecCtx, root: ArtNode, m: Map<string, string>) {
  const p = ctx.doc.palette;
  let hits = 0;
  const to = (idx: number): number => {
    const e = p.entry(idx), g = e && m.get(e.group);
    if (!e || !g) return idx;
    hits++;
    const r = p.ramps.get(g);
    if (!r) return p.singles.get(g)!;
    if (e.step < 0) return r.indices[r.baseStep];
    const o = p.ramps.get(e.group)!; // same distance from the base; ramps may differ in length
    return r.indices[Math.max(0, Math.min(r.indices.length - 1, r.baseStep + e.step - o.baseStep))];
  };
  const name = (tok: string) => { if (!p.has(tok)) return tok; const i = p.resolve(tok); return i ? p.entry(to(i))!.name : tok; };
  for (const id of [root.id, ...descendants(ctx.doc, root.id)]) {
    const n = ctx.doc.get(id);
    for (const k of ["fill", "stroke", "color", "pupil", "glint", "white", "outline", "center"]) if (n.props[k]) n.props[k] = name(n.props[k]);
    if (n.kind === "sprite") n.props.legend = encodeLegend(new Map([...decodeLegend(n.props.legend)].map(([k, e]) => { const color = name(e.color), g = p.entry(p.resolve(color))!.group; return [k, { ...e, color, finish: color === e.color ? e.finish : finishFor(g) === "matte" ? e.finish : finishFor(g) }]; })));
    for (const e of n.effects) {
      if (e.type === "patch") e.rows = e.rows.map((r) => r.map(name));
      else for (const k of ["color", "shine", "against", "outline"] as const) { const o = e as unknown as Record<string, unknown>; if (typeof o[k] === "string") o[k] = name(o[k] as string); }
    }
    n.overlay.map(to);
  }
  if (!hits) ctx.warnings.push(`recolor: ${[...m.keys()].join(", ")} is not used in ${ctx.doc.path(root.id)}`);
}

// ---------------------------------------------------------------- commands

const defs: CommandDef[] = [
  {
    verb: "canvas", topic: "Document", syntax: "canvas pixel WxH [bg=COLOR|transparent]",
    summary: "Set the canvas mode and size (vector mode is planned for v0.3).",
    keys: { size: "WxH", bg: "background: transparent or a palette color (exports only)" },
    example: "canvas pixel 32x32 bg=transparent",
    run(ctx, c) {
      const mode = need(c, 0, "mode (pixel)");
      if (mode !== "pixel") throw new ArtError(`canvas mode "${mode}" is not available yet`, { hint: "v0.1 supports: canvas pixel WxH" });
      const m = /^(\d+)x(\d+)$/.exec(need(c, 1, "size like 32x32"));
      if (!m) throw new ArtError(`canvas size must look like 32x32`);
      const w = +m[1], h = +m[2];
      if (w < 1 || h < 1 || w > 4096 || h > 4096) throw new ArtError("canvas size must be between 1x1 and 4096x4096", { hint: "pixel art is usually 16–256 px per side; large canvases work but use view kind=overview and inspect format=blocks to navigate" });
      ctx.doc.canvas = { mode: "pixel", w, h, bg: c.kv.get("bg") ?? ctx.doc.canvas.bg };
      ctx.doc.touch();
      ctx.info.push(`canvas ${w}x${h}`);
    },
  },
  {
    verb: "palette", topic: "Palette",
    syntax: "palette add MATERIAL ... | palette use NAME | palette color NAME #hex [key=K] | palette ramp NAME base=#hex [steps=4] [hue_shift=16] [dl=0.12] [key=K] | palette ramp NAME #dark ... #light | palette set NAME #hex | palette grade color=#hex|C [amount=0.2] [except=[outline,...]] | palette remove NAME | palette show",
    summary: "Manage the semantic palette. Ramps are generated in OKLCH with hue shifting; index 0 is darkest. `palette add steel gold skin` adds ready-made 4-step material ramps (help materials). Giving an existing name again recolors it everywhere it is used. `palette grade` pulls every color's hue/chroma toward the scene's light (a warm sunset, a cold moon) so separately chosen ramps belong to one light — run it after defining the ramps.",
    keys: { colors: "ramp: its steps written out, dark to light: [#hex,#hex,...]", color: "grade: the light color (#hex or a palette color)", amount: "grade: 0..0.8 how far hues move toward the light (default 0.2)", except: "grade: [groups] to leave as they are (outline, a lamp)", base: "base color of a ramp", steps: "number of ramp steps (2-12)", hue_shift: "degrees of hue rotation per step (lighter→warm, darker→cool); default 16, measured pro references use 13-43", dl: "lightness change per step (OKLab L, default 0.12)", key: "explicit short key prefix for grids", base_step: "which step the base color sits at (default middle)" },
    example: "palette ramp skin base=#d9a066 steps=4 hue_shift=10\npalette color outline #1b1325",
    run(ctx, c) {
      const sub = ({ colour: "color", colors: "color", ramps: "ramp", delete: "remove", list: "show" } as Record<string, string>)[c.pos[0]] ?? need(c, 0, "subcommand (use|color|ramp|set|remove|show)");
      const p = ctx.doc.palette;
      /** Recolor an existing ramp or color in place: everything painted with it follows. */
      const recolor = (name: string, cols: { r: number; g: number; b: number }[]): boolean => {
        const old = p.ramps.get(name)?.indices ?? (p.singles.has(name) ? [p.singles.get(name)!] : null);
        if (!old) return false;
        if (old.length !== cols.length) throw new ArtError(`"${name}" already exists with ${old.length} color${old.length > 1 ? "s" : ""}, not ${cols.length}`, { hint: `give ${old.length} to recolor it in place, or palette remove ${name} first` });
        old.forEach((i, k) => p.setColor(i, cols[k]));
        ctx.info.push(`${name} recolored in place`);
        return true;
      };
      switch (sub) {
        case "add": {
          const names = c.pos.slice(1).flatMap((x) => x.split(",")).filter(Boolean);
          if (!names.length) throw new ArtError("palette add needs material names", { hint: `materials: ${materialNames().join(" ")}` });
          for (const nm of names) {
            if (!MATERIALS[nm]) throw new ArtError(`no material "${nm}"`, { suggestions: suggest(nm, materialNames()), hint: `materials: ${materialNames().join(" ")}; or palette ramp ${nm} base=#hex` });
            if (p.has(nm)) ctx.info.push(`${nm} is already in the palette`); else addMaterial(ctx, nm);
          }
          break;
        }
        case "use": {
          const name = need(c, 1, "palette name");
          const pal = BUILTIN_PALETTES[name];
          if (!pal) throw new ArtError(`no built-in palette "${name}"`, { suggestions: suggest(name, Object.keys(BUILTIN_PALETTES)), hint: `available: ${Object.keys(BUILTIN_PALETTES).join(", ")}` });
          let added = 0;
          for (const e of pal) if (!p.ramps.has(e.name) && !p.singles.has(e.name)) { p.addColor(e.name, parseHex(e.hex)!); added++; }
          ctx.info.push(`palette ${name}: added ${added} colors`);
          break;
        }
        case "color": {
          const name = need(c, 1, "color name"), hex = need(c, 2, "#hex");
          const rgb = parseHex(hex);
          if (!rgb) throw new ArtError(`"${hex}" is not a hex color like #1b1325`);
          if (recolor(name, [rgb])) break;
          p.addColor(name, rgb, c.kv.get("key"));
          ctx.info.push(`color ${name} key=${p.entry(p.resolve(name))!.key}`);
          break;
        }
        case "ramp": {
          const name = need(c, 1, "ramp name");
          const base = c.kv.get("base");
          const listed = [...c.pos.slice(2), ...(c.kv.get("colors")?.replace(/[\[\]()\s]/g, "").split(/[,;]/).filter(Boolean) ?? [])];
          if (listed.length > 1 && listed.every((h) => parseHex(h))) {
            const cols = listed.map((h) => parseHex(h)!);
            if (recolor(name, cols)) break;
            const ix = p.addRamp(name, cols, Math.ceil((cols.length - 1) / 2), c.kv.get("key"));
            ctx.info.push(`ramp ${name}: ${ix.map((i) => p.entry(i)!.key).join(" ")} (dark→light)`);
            break;
          }
          if (!base) throw new ArtError("palette ramp needs base=#hex", { hint: `palette ramp ${name} base=#c07a40, or list the steps dark to light: palette ramp ${name} #3a2018 #7a4a2c #c07a40` });
          if (p.has(name)) {
            const rgb = parseHex(base); if (!rgb) throw new ArtError(`"${base}" is not a hex color`);
            const n0 = p.ramps.get(name)?.indices.length ?? 1, steps = Number(c.kv.get("steps") ?? n0);
            recolor(name, generateRamp(rgb, { steps, hueShift: Number(c.kv.get("hue_shift") ?? 16), dl: Number(c.kv.get("dl") ?? 0.12), baseIndex: c.kv.has("base_step") ? Number(c.kv.get("base_step")) : p.ramps.get(name)?.baseStep }));
            break;
          }
          const steps = Number(c.kv.get("steps") ?? 4);
          const idx = p.generateRamp(name, base, {
            steps, hueShift: Number(c.kv.get("hue_shift") ?? 16), dl: Number(c.kv.get("dl") ?? 0.12),
            baseIndex: c.kv.has("base_step") ? Number(c.kv.get("base_step")) : undefined,
          }, c.kv.get("key"));
          ctx.info.push(`ramp ${name}: ${idx.map((i) => p.entry(i)!.key).join(" ")} (dark→light)`);
          break;
        }
        case "set": {
          const name = need(c, 1, "color name or ramp.step"), hex = need(c, 2, "#hex");
          const rgb = parseHex(hex);
          if (!rgb) throw new ArtError(`"${hex}" is not a hex color`);
          p.setColor(p.resolve(name), rgb);
          break;
        }
        case "remove": {
          const name = need(c, 1, "name");
          const ids = new Set(p.remove(name));
          const r = render(ctx.doc);
          let used = 0;
          for (const v of r.canvas.data) if (ids.has(v)) used++;
          if (used) ctx.warnings.push(`line ${c.line}: ${used} visible pixels used "${name}"; they now render as transparent`);
          break;
        }
        case "grade": {
          const hex = c.kv.get("color") ?? need(c, 1, "light color (#hex)");
          const rgb = parseHex(hex.startsWith("#") ? hex : (() => { const e = p.entry(p.resolve(hex)); return e ? toHexRGB(e.rgb) : hex; })());
          if (!rgb) throw new ArtError(`"${hex}" is not a hex color or palette color`);
          const amount = Number(c.kv.get("amount") ?? 0.2);
          if (!(amount > 0 && amount <= 0.8)) throw new ArtError("amount must be 0..0.8 (0.1-0.3 is a grade; more repaints the scene in one hue)");
          const except = new Set(splitList(c.kv.get("except") ?? "[]").map((x) => x.trim()).filter(Boolean));
          const n = p.grade(rgb, amount, except);
          ctx.info.push(`graded ${n} colors toward ${hex} by ${amount}${except.size ? ` (kept: ${[...except].join(", ")})` : ""}`);
          break;
        }
        case "show": ctx.info.push(p.describe()); return;
        default: throw new ArtError(`unknown palette subcommand "${sub}"`, { suggestions: suggest(sub, ["add", "use", "color", "ramp", "set", "grade", "remove", "show"]) });
      }
      ctx.doc.touch();
    },
  },
  {
    verb: "shape", topic: "Nodes",
    syntax: "shape NAME KIND [size=WxH | w= h=] [fill=] [stroke=] [color=] [points=[...]] PLACEMENT",
    summary: `Create a shape node. KIND: ${SHAPE_KINDS.filter((k) => k !== "pixels").join(", ")}. Shapes rasterize pixel-perfect (symmetric ellipses, no doubled pixels in lines).`,
    keys: SHAPE_KEYS, flags: ["touching"],
    example: "shape head ellipse size=10x9 above=body touching fill=skin.2\nshape sword line points=[(20,10),(26,4)] color=steel.3",
    run(ctx, c) {
      const name = need(c, 0, "name"), kind = need(c, 1, "kind") as NodeKind;
      const kinds: NodeKind[] = SHAPE_KINDS.filter((k) => k !== "pixels");
      if (!kinds.includes(kind)) throw new ArtError(`unknown shape kind "${kind}"`, { suggestions: suggest(kind, kinds), hint: `kinds: ${kinds.join(", ")}` });
      const props = nodeProps(ctx, c, kind);
      const bp = kind === "blobs" ? blobParts({ name, props } as unknown as ArtNode) : null; // validate now, not at render
      if (c.kv.has("note")) props.note = unquote(c.kv.get("note")!);
      // blobs without a placement: part coordinates ARE canvas coordinates (draw a creature in place)
      const place = parsePlacement(c) ?? (bp && !props.w ? { mode: "at" as const, at: `(${bp.x0},${bp.y0})` } : null);
      if (!place && (kind === "rect" || kind === "ellipse")) ctx.warnings.push(`line ${c.line}: ${name} has no placement; it sits at (0,0). Use anchor=, above=, inside= or at=`);
      const n = ctx.doc.addNode(ctx.parent, name, kind, props, place);
      ctx.created.push(ctx.doc.path(n.id));
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "feature", topic: "Nodes",
    syntax: "feature NAME KIND [style=] size=N at=(x,y) [look=] [facing=left|right|front] [pair=(x,y)] [view=front|three_quarter] [color=]",
    summary: `Place a small feature drawn as pixel decisions, not geometry: ${FEATURE_KINDS.map((k) => `${k} (${FEATURE_STYLES[k].join("/")})`).join(", ")}. at= is the feature's CENTER. Features draw on top of their group after it is shaded, read the pixels under them for relative tones (a sleepy lid is the skin a step darker, a blush mixes into the skin), put the eye glint on the side the light comes from, and are never cleaned away. Below ~8 px always use a feature instead of an ellipse or polygon.`,
    keys: FEATURE_KEYS,
    example: "feature eye eye style=round size=5 at=(44,20) pair=(52,20) color=amber look=right\nfeature beak beak style=hooked size=3 at=(48,26)",
    run(ctx, c) {
      const name = need(c, 0, "name"), kind = need(c, 1, "kind") as FeatureKind;
      if (!FEATURE_KINDS.includes(kind)) throw new ArtError(`unknown feature "${kind}"`, { suggestions: suggest(kind, FEATURE_KINDS), hint: `features: ${FEATURE_KINDS.join(", ")}` });
      if (!c.kv.has("at")) throw new ArtError("feature needs at=(x,y), its center");
      const props = featureProps(ctx, c, kind);
      const pair = c.kv.get("pair");
      const view = c.kv.get("view") ?? "front";
      if (view !== "front" && view !== "three_quarter") throw new ArtError("view must be front or three_quarter");
      const make = (nm: string, at: string, extra: Record<string, string>) => {
        parseExpr(at);
        const n = ctx.doc.addNode(ctx.parent, nm, "feature", { ...props, ...extra }, { mode: "at", at });
        if (c.kv.has("note")) n.note = unquote(c.kv.get("note")!);
        ctx.created.push(ctx.doc.path(n.id));
        markChanged(ctx, n.id);
        return n;
      };
      if (!pair) { make(name, c.kv.get("at")!, {}); }
      else {
        const [ax] = parsePixelPoint(ctx.doc, c.kv.get("at")!), [bx] = parsePixelPoint(ctx.doc, pair);
        // each eye's inner side faces the other; in a three-quarter view the eye on the facing side is the far one
        const facing = props.facing ?? "front";
        const farA = view === "three_quarter" && ((facing === "right" && ax > bx) || (facing === "left" && ax < bx));
        const farB = view === "three_quarter" && !farA && facing !== "front";
        make(name, c.kv.get("at")!, { inner: ax < bx ? "right" : "left", ...(farA ? { far: "true" } : {}) });
        make(name + "2", pair, { inner: bx < ax ? "right" : "left", ...(farB ? { far: "true" } : {}) });
      }
      // check now that the style/size combination draws
      featureGrid(featureOpts({ props: { ...props, feature: kind } } as unknown as ArtNode));
    },
  },
  {
    verb: "sprite", topic: "Nodes",
    syntax: "sprite NAME [PLACEMENT] [mirror=even|odd] [light=top_left] [outline=dark|tinted|selective|none|COLOR] [row=N | add=true] [scale=2] LETTER=COLOR[:FINISH][:SURFACE][+DEPTH] ...\n  ROW   (or drawing lines: LETTER path|poly|limb|oval|line|dot|spikes (x,y) ... [mirror] [on=LETTERS] [under]; -1 path ... places a shadow, +1 a light; join (x,y,r); stamp (x,y) + rows)\n  ...\nend",
    summary: "THE tool for small art (8x8 to 64x64 items, characters, monsters, tiles): draw it as a map of MATERIALS, one letter per pixel, and the engine picks every tone. Each touching area of one letter is one form, lit as a rounded solid from the light; metal gets hard contrast, gems get facets, fire glows from inside, a form under another gets a shadow row, forms that would merge are separated, and an outline is added around the whole. Use two letters with the same color for two forms that touch (an arm over a body). MATERIAL is a palette ramp or color, a ramp step (cloth.1 = darker base), a #hex (makes a ramp around it), or a ready-made ramp (help materials). Add a finish to say how light behaves: b=#9fb0c4:metal (matte, skin, metal, wet, gem, glass, glow, flat), a surface for bigger forms (folds, fur, feathers, scales, stone, cracks, bricks, wood, leaves, rough), slab for flat plates, planes for faceted rock and armor, soft for a bulge that grows out of its neighbor, and +1/-1 for nearer/farther: c=#4a6a80:folds-1. Maps from 21 px up are lit as real volumes (help 32x32). Above about 32 px draw the map with contour lines instead of typing rows (help 64x64). A trailing ! means exactly this color, no lighting: eyes, shines, emblems (e=black.0! h=white.3!). # is the outline color for inner lines; . is empty. Leave 1 px free on every side for the outline (a 14x14 map in a 16x16 canvas); without a placement the sprite is centered. Running it again with the same name replaces the map.",
    keys: { ...PLACEMENT_KEYS, cell: "(col,row): center it in that cell of a sprite sheet (16x16 cells, or spec cell=WxH)", mirror: "rows are the left half: even doubles the width (6 cells → 12), odd shares the middle column (6 → 11)", light: "light direction (default: spec light, else top_left)", add: "true: paint the drawing lines onto the sprite as it is, instead of starting over", scale: "2 or 3: enlarge the map with smooth contours (write 32x32, get 64x64), then refine", size: "WxH of the map (drawing lines: default the whole canvas or cell)", room: "a rig: N or [left,top,right,bottom] pixels of space around the drawing for its poses; coordinates stay those of the drawing", row: "N: replace the rows from row N on (0 = top) and keep the rest of the drawing", shading: "auto (default): maps from 21 px up, or using surfaces, are lit as volumes; simple = the few-tone look of tiny sprites at any size; volume = force it", outline: "dark (default: palette color outline), tinted (each material's own darkest tone: softer), selective (dark, tinted on the lit side), none (tiles), or a color", legend: "[b=steel, e=black.0!] — the same as writing LETTER=MATERIAL on the line; needed for letters that are uppercase or symbols", rows: 'the rows inline: ["..bb..", ...] instead of a block', note: "free-text note" },
    flags: ["touching"],
    example: "sprite thing a=#8a5a9c b=#c8b060:metal x=#201828! mirror=even\n  ..aa\n  .aaa\n  aaxa\n  aaaa\n  .bbb\nend",
    run(ctx, c) {
      const name = need(c, 0, "name"), doc = ctx.doc;
      const old = doc.get(ctx.parent).children.map((id) => doc.get(id)).find((n) => n.name === name);
      if (old && old.kind !== "sprite") throw new ArtError(`"${name}" exists and is a ${old.kind}`, { hint: `delete ${name} first, or use another name` });
      let mirror = (c.kv.get("mirror") ?? "none") as "none" | "even" | "odd";
      if ((mirror as string) === "true") mirror = "even";
      if ((mirror as string) === "false") mirror = "none";
      if (!["none", "even", "odd"].includes(mirror)) throw new ArtError(`mirror must be even, odd or none, not "${mirror}"`);
      const raw = c.kv.has("rows") ? splitList(c.kv.get("rows")!).map((t) => ({ text: unquote(t.trim()), line: c.line })) : c.rows ?? [];
      // legend lines inside the block: "a=#hex:folds b=steel"
      const inBlock: string[] = [];
      for (let i = raw.length - 1; i >= 0; i--) if (/^\S=[#a-zA-Z]\S+(\s+\S=[#a-zA-Z]\S+)*$/.test(raw[i].text)) inBlock.unshift(...raw.splice(i, 1)[0].text.split(/\s+/));
      const partial0 = c.kv.get("add") === "true", rigged = raw.some((r) => /^(bone|part)\s/i.test(r.text)), partial = c.kv.get("add") === "true" && !!old?.props.rig;
      if (old?.props.rig && !rigged && (c.kv.has("row") || c.kv.has("add"))) throw new ArtError(`${name} is rigged: its pixels come from its parts`, { hint: `sprite ${name} add=true / part NAME ... / its lines / end redraws that part and keeps the others, the poses and animations` });
      if (rigged && (c.kv.has("row") || c.kv.has("scale") || c.kv.has("mirror"))) throw new ArtError("row=, scale= and mirror= don't work with parts; mirror is a word at the end of a drawing line");
      const drawing = rigged || isDrawing(raw);
      if (c.kv.has("add") && !old) throw new ArtError(`add=true adds to an existing sprite; there is no "${name}" here yet`);
      if (!raw.length) throw new ArtError("the map is empty", { hint: "one row of letters per line, then end" });
      const size = c.kv.get("size"), sm = size ? /^(\d+)x(\d+)$/i.exec(size) : null;
      if (size && !sm) throw new ArtError(`size must look like 14x14, got "${size}"`);
      let rows: string[], tones: string | undefined, joins: string | undefined, rig: Rig | null = null;
      if (drawing) {
        const add = c.kv.get("add") === "true", all = add ? old!.props.rows.split("/") : undefined;
        const [dw, dh] = all ? [all[0].length, all.length] : sm ? [+sm[1], +sm[2]] : c.kv.has("cell") ? sheetCell(ctx, c.kv.get("cell")!).slice(2) : [doc.canvas.w, doc.canvas.h];
        if (!all && (dw > 96 || dh > 96)) throw new ArtError("a sprite is at most 96x96", { hint: "give size=WxH, or build bigger pictures from several nodes" });
        if (c.kv.has("mirror")) throw new ArtError("with drawing lines, mirror is a word at the end of a line (a limb (…) (…) mirror), not a key of the sprite");
        if (rigged) rig = parseRig(raw, dw, dh, partial ? readRig(old!.props) : null, add && old!.props.src ? JSON.parse(old!.props.src) : null, c.kv.get("room"));
        const r = rig ? rigDrawing(rig) : drawMap(raw, dw, dh, all, add ? old!.props.tones : undefined);
        rows = r.rows; tones = r.tones;
        joins = [...(!rig && add && old!.props.joins ? [old!.props.joins] : []), ...r.joins.map((q) => q.map((n) => +n.toFixed(1)).join(","))].join(";") || undefined; ctx.warnings.push(...r.notes);
        if (rows.every((q) => /^\.*$/.test(q))) throw new ArtError("the drawing is empty");
      } else {
        if (c.kv.get("add") === "true") throw new ArtError("add=true needs drawing lines (stamp (x,y) + rows places exact letters)");
        rows = expandRows(raw, mirror, sm ? [+sm[1], +sm[2]] : undefined);
      }
      if (c.kv.has("row")) { // replace some rows of the drawing, keep the rest
        const r0 = Number(c.kv.get("row"));
        if (!old) throw new ArtError(`row= replaces rows of an existing sprite; there is no "${name}" here yet`);
        const all = old.props.rows.split("/");
        if (!Number.isInteger(r0) || r0 < 0 || r0 >= all.length) throw new ArtError(`row must be 0..${all.length - 1}: the first row to replace`);
        if (r0 + rows.length > all.length) throw new ArtError(`${rows.length} rows from row ${r0} go past the last row (${all.length - 1})`);
        if (rows[0].length !== all[0].length) throw new ArtError(`${name} is ${all[0].length} cells wide; these rows are ${rows[0].length}`, { hint: mirror === "none" ? "for a mirrored drawing add mirror=even or mirror=odd and write the left half" : "drop mirror= to write whole rows" });
        if (old.props.tones) { const W = all[0].length; tones = old.props.tones.slice(0, r0 * W) + ".".repeat(rows.length * W) + old.props.tones.slice((r0 + rows.length) * W); if (/^\.*$/.test(tones)) tones = undefined; }
        joins = old.props.joins;
        rows = [...all.slice(0, r0), ...rows, ...all.slice(r0 + rows.length)];
      }
      if (c.kv.has("scale")) {
        const k = Number(c.kv.get("scale"));
        if (![1, 2, 3].includes(k)) throw new ArtError("scale must be 1, 2 or 3: the map is enlarged with smooth contours, then refined with row= or add=true");
        const fx = new Set([...defs0(c), ...inBlock].filter((t) => t.endsWith("!")).map((t) => t[0])); fx.add("#");
        if (k > 1 && tones) { const W = rows[0].length, t = tones; tones = rows.flatMap((_, y) => new Array(k).fill([...t.slice(y * W, (y + 1) * W)].map((q) => q.repeat(k)).join(""))).join(""); }
        if (k > 1 && joins) joins = joins.split(";").map((q) => { const [x, y, r] = q.split(",").map(Number); return [(x + 0.5) * k - 0.5, (y + 0.5) * k - 0.5, r * k].join(","); }).join(";");
        if (k > 1) rows = enlarge(rows, k, (q) => fx.has(q));
      }
      if (!rig && (rows[0].length > 96 || rows.length > 96)) throw new ArtError("a sprite map is at most 96x96", { hint: "bigger pictures: shapes, blobs and figure groups" });
      const defs = defs0(c).concat(inBlock, c.kv.has("legend") ? splitList(c.kv.get("legend")!).map((x) => x.trim()) : [], c.pos.slice(1).filter((p) => /^\S=./.test(p)));
      const used = rig ? rigLetters(rig) : new Set(rows.join("").replace(/\./g, ""));
      const ol = c.kv.get("outline") ?? "dark";
      const oc = outlineColor(ctx, !["dark", "tinted", "selective", "none"].includes(ol) ? ol : undefined);
      const legend = new Map<string, LegendEntry>([["#", { color: oc, finish: "flat", fixed: true }]]);
      if (old) for (const [k, e] of decodeLegend(old.props.legend)) if (used.has(k)) legend.set(k, e); // an edited map may leave out what stays the same
      const unused: string[] = [];
      const before = c.kv.get("add") === "true" && !rig ? new Set(old!.props.rows) : null;
      for (const t of defs) {
        const k = t[0];
        if (k === "." || k === "_") throw new ArtError(`"${k}" always means empty; use another letter`);
        if (!used.has(k)) { unused.push(k); continue; }
        if (before?.has(k) && k !== "/" && !raw.every((q) => !q.text.startsWith(k + " "))) ctx.warnings.push(`line ${c.line}: "${k}" already had a material in ${name}; the new one recolors every "${k}" cell, not only these. Use a letter that is still free if that is not meant`);
        legend.set(k, legendEntry(ctx, t.slice(2), `${name}_${/[a-z0-9]/.test(k) ? k : "c"}`, Math.max(rows.length, rows[0].length) >= VOLUME_FROM));
      }
      const missing = [...used].filter((k) => !legend.has(k));
      if (missing.length) throw new ArtError(`no material given for ${missing.map((k) => `"${k}"`).join(", ")}`, { hint: `add ${missing.map((k) => (/[a-z]/.test(k) ? `${k}=MATERIAL` : `legend=[${k}=MATERIAL]`)).join(" ")} to the sprite line; materials: help materials` });
      if (unused.length) ctx.warnings.push(`line ${c.line}: ${unused.map((k) => `"${k}"`).join(", ")} is given a material but never used in the map`);
      const light = c.kv.get("light") ?? old?.props.light ?? (doc.spec.light as string) ?? "top_left";
      lightDir(light);
      const props: Record<string, string> = { rows: rows.join("/"), legend: encodeLegend(legend), light };
      if (rig) {
        props.rig = JSON.stringify(rig);
        ctx.warnings.push(...checkRig(rig).map((q) => `${name}: ${q}`));
        ctx.info.push(`${name}: ${rig.bones.length} bones, ${rig.parts.length} parts; see them with view kind=rig, then pose ${name} NAME BONE=ANGLE`);
        if (old?.props.rig) keepMotion(ctx, old, props, rig);
        else if (partial0 && old?.props.src) { // how faithful is the rig to the drawing it came from?
          const was = old.props.rows.split("/"), ox = rig.ox ?? 0, oy = rig.oy ?? 0, off: [number, number][] = [];
          was.forEach((r, y) => [...r].forEach((q, x) => { if (rows[y + oy][x + ox] !== q) off.push([x, y]); }));
          const mx = off.map((q) => q[0]).sort((a, b) => a - b), my = off.map((q) => q[1]).sort((a, b) => a - b);
          ctx.info.push(off.length ? `${name}: at rest the rig differs from the drawing in ${off.length} px, around (${mx[mx.length >> 1]},${my[my.length >> 1]}) in x ${mx[0]}-${mx[mx.length - 1]}, y ${my[0]}-${my[my.length - 1]}: check the order of the parts there (listed back to front, or z=) and what you added to complete them` : `${name}: at rest every shape is where the drawing has it (a tone may shift where a covered part now has its full form)`);
        }
      }
      if (tones) props.tones = tones;
      if (old?.props.sculpt) { if (c.kv.get("add") === "true" && old.props.ground) props.ground = old.props.ground; ctx.warnings.push(`line ${c.line}: ${name} was a sculpt and is now a plain sprite: no other angles, poses or parts any more. undo brings the model back; to change it use sculpt ${name} add=true, for last touches on single pixels set, draw and grid with in=${name}`); }
      if (joins) props.joins = joins;
      // remember the lines: a finished drawing can be rigged later without drawing it again
      if (drawing && !rig && !c.kv.has("scale") && (c.kv.get("add") !== "true" || old!.props.src)) props.src = JSON.stringify([...(c.kv.get("add") === "true" ? JSON.parse(old!.props.src) : []), ...raw]);
      const shading = c.kv.get("shading") ?? old?.props.shading;
      if (shading && !["auto", "simple", "volume"].includes(shading)) throw new ArtError(`shading must be auto, simple or volume, not "${shading}"`);
      if (shading && shading !== "auto") props.shading = shading;
      if (c.kv.has("offset")) { parseExpr(c.kv.get("offset")!); props.offset = c.kv.get("offset")!; }
      for (const k of ["layer", "behind", "in_front_of", "keep"]) if (c.kv.has(k)) props[k] = c.kv.get(k)!;
      const w = rows[0].length, h = rows.length, W = doc.canvas.w, H = doc.canvas.h;
      const cell = c.kv.has("cell") ? sheetCell(ctx, c.kv.get("cell")!) : null;
      if (cell && parsePlacement(c)) throw new ArtError("give cell= or a placement, not both");
      const [CX, CY, CW, CH] = cell ?? [0, 0, W, H];
      const place = parsePlacement(c) ?? (cell ? null : rig?.ox !== undefined && !old?.props.rig ? null : old?.place) ?? { mode: "at" as const, at: `(${CX + Math.max(0, Math.floor((CW - w) / 2))},${CY + Math.max(0, Math.floor((CH - h) / 2))})` };
      let n: ArtNode;
      if (old) {
        if (old.overlay.size) ctx.warnings.push(`line ${c.line}: ${old.overlay.size} pixels painted by hand on the old ${name} were dropped with it; put them in the map as fixed letters (x=COLOR!)`);
        n = old; n.props = props; n.place = place; n.overlay = new Overlay(); doc.touch();
        ctx.info.push(`${name}: map replaced (${w}x${h})`);
      } else { n = doc.addNode(ctx.parent, name, "sprite", props, place); ctx.created.push(doc.path(n.id)); }
      if (c.kv.has("note")) n.note = unquote(c.kv.get("note")!);
      if (!old || c.kv.has("outline")) {
        n.effects = n.effects.filter((e) => e.type !== "outline");
        if (ol !== "none") n.effects.push({ type: "outline", color: oc, mode: ol === "tinted" ? "tinted" : ol === "selective" ? "selective" : "outer", corners: false, light });
      }
      markChanged(ctx, n.id);
      // does the outline fit?
      if (n.effects.some((e) => e.type === "outline")) {
        const b = render(doc).layout.boxes.get(n.id);
        if (b) {
          const cut: string[] = [];
          const col = (x: number) => rows.some((r) => r[x] !== "."), row = (y: number) => /[^.]/.test(rows[y]);
          const bx = b.x - CX, by = b.y - CY;
          if (bx <= 0 && col(Math.max(0, -bx))) cut.push("left");
          if (bx + w >= CW && col(Math.min(w - 1, CW - 1 - bx))) cut.push("right");
          if (by <= 0 && row(Math.max(0, -by))) cut.push("top");
          if (by + h >= CH && row(Math.min(h - 1, CH - 1 - by))) cut.push("bottom");
          if (cut.length) ctx.warnings.push(`line ${c.line}: ${name} (${w}x${h}) leaves no room for its outline at the ${cut.join(", ")} of the ${CW}x${CH} ${cell ? "cell" : "canvas"}: use at most ${CW - 2}x${CH - 2}, or outline=none`);
        }
      }
    },
  },
  {
    verb: "sculpt", topic: "Nodes",
    syntax: "sculpt NAME [size=WxH] [yaw=35] [pitch=20] [face=left|right] [scale=1] [room=N] [shadow=COLOR|none] [ground=cut] [place=true] [player=WxH[xSTEP]] [join=true|small|false] [light=top_left] [outline=dark|tinted|selective|none|COLOR] [PLACEMENT] [hide=[NAMES]] [from=SCULPT group=NAME] [add=true] LETTER=COLOR[:FINISH][:SURFACE] ...\n  group NAME [in=GROUP] [at=(x,y,z) turn=DEG | on= against= ...] [like=GROUP]   (help groups) · drop NAME\n  joint NAME (x,y,z) [parent=JOINT] [mirror]   or   joint NAME parent=JOINT [down=N] [forward=N] [out=N] ... [between=A,B at=0..1]\n  chain NAME (x,y,z) (x,y,z) ... n=N parent=JOINT [mirror] [ring=N axis=x|y|z arc=DEG vary=0..1 stagger=N]\n  light key|fill|rim|lamp|sun color=COLOR [from=DIRECTION] [at=JOINT] [reach=N] [power=N] [beam=0..1] [through=WINDOW to=NAME.top]\n  part NAME [at=(x,y,z) turn=DEG like=PART]   or placed by relation: [against=WALL[,WALL]] [below=WINDOW] [beside=PART.left] [before=PART] [on=THING spot=(FORWARD,LEFT)] [along=N%] [gap=N] (help places)\n  LETTER curtain on=WINDOW | beams on=NAME.front,left posts=N rails=N brace=up | fence on=GROUND from=DEG to=DEG | stairs on=DOOR | box on=NAME.top | window on=NAME.front spot=(ALONG,UP) (hw,hh); name=WORD on any line\n  LETTER limb (x,y,z,r) (JOINT,r) (JOINT,dx,dy,dz,r) ... | ball (x,y,z,r|rx,ry,rz) | box (x,y,z,hx,hy,hz) | roof (x,y,z,hx,HEIGHT,hz) form=gable|hip|shed thick=N gable=LETTER | wall|curtain|cushion|stairs (x,y,z,hx,hy,hz) build=stone|brick|boards holes=[(ALONG,BOTTOM,HALF_WIDTH,HEIGHT,FORM),..] | column (x,y,z,R,H) | window|door|vent|tiles (x,y,z,hw,hh) dir=(x,y,z) | dial|wheel (x,y,z,R,H) | any line: row=NxM by=(x,y,z) up=(x,y,z) skip=[..] | sheet (points) | lathe (JOINT) profile=[(r,h),...] | panel (JOINT) shape=[(a,b),...] | strap (points) | wear (JOINT) (JOINT) arc=A,B span=LOW,HIGH | spikes (x,y,z,length) ... | digits (x,y,z,r) n=4 len=4 claw=LETTER | coat [(x,y,z,r) ...] on=LETTERS len=4 w=1 step=3 form=hair|plate|bump | shell (x,y,z,rx,ry,rz) on=LETTERS thick=N trim=LETTER bands=N | fan (x,y,z,length) ... n=N dir= to= | branch (x,y,z,r) ... n=N len=N dir= | wing (JOINT) (JOINT) ... form=feather|membrane len=N n=N cover= bone= tip= | blade (points) w=N form=leaf|spade|arrow|fin|sword | cloth (x,y,z,halfwidth) ... folds=N trim=LETTER | hand (x,y,z,r) dir= grip=0..1 | foot (x,y,z,r) len=N sole=LETTER | body (REAR,R) (CHEST,R) [(NECK,R)] | flesh (JOINT,R) (JOINT,R) ... | eye (PLACE,R) iris=LETTER pupil=LETTER lid=LETTER open=0..1 slant=DEG | bone (p,R) (p,R) | ribs (p,R) (p,R) n=N | mold (PLACE,R) by=N (help anatomy) | muscle (PLACE) (PLACE) r=N peak=0..1 w=N | groove (points) deep=N | ridge (points) | foliage (PLACE,r) form=leaf|needle|drop tip=LETTER | cover (PLACE,r) form=moss|grass|hang | roots (PLACE,r) n=N len=N | paw (JOINT,r) form=toes|pad|hoof claw=LETTER | ear (PLACE) len=N cup=LETTER | dot (x,y,z) | line (points)   ragged=N lets an outline wander   any point may be ON the skin: (JOINT@front+up30+lift1,r), or between joints: (A:B:0.4,r)   [at=JOINT] [mirror] [blend=N] [tilt=(swing,out,twist)] [cut] [paint]\nend",
    summary: "Creatures and characters of 24 to 256 px, built in space and rendered as pixel art: say where hip, knee and wing tip ARE; the engine turns the body toward the viewer, foreshortens it, covers what is behind, lights it, darkens the creases and casts the shadow. x = forward (the nose), y = up (ground = 0), z = its own left; one unit is one pixel. The result is an ordinary sprite. A line `sculpt NAME yaw=70` without a block shows the same model from another side; add=true replaces the parts and joints you name and keeps the rest; pose and anim work on its joints. Read help sculpt first.",
    keys: { ...PLACEMENT_KEYS, size: "WxH of the picture (default: the canvas)", yaw: "how far the nose turns from the side view toward the viewer: 0 side, 35 three-quarter (default), 90 front, 180 other side; negative = seen from behind", pitch: "how far the camera looks down: 0 level, 20 (default), 60 steep top-down; negative = seen from below (what flies, hangs, swims above, or towers over the viewer)", face: "left (default) or right", scale: "pixels per unit", place: "true: lit as a room, building or land (lamps throw shadows, corners gather shade); comes by itself with wall, stairs, column, curtain or light sun", player: "WIDTHxHEIGHT[xSTEP] of the player's collision body in units: from then on gaps and doorways too tight to pass are reported (measure what=ways); none ends that", join: "small (default): a piece that stands a little off what holds it is drawn up to it, a post or rope that ends short goes on, and the receipt says so. true: all that hangs in the air, however far. false: nothing is moved. For one line or part: the words join, reach, float (help join)", room: "free pixels under the lowest point (default 1): space for a lunge or a blow", shadow: "COLOR of the shadow on the ground (default none)", ground: "cut: nothing below y=0 is drawn, so a body can rise out of the ground; none ends that", light: "light direction (default: spec light, else top_left)", add: "true: replace only the parts and joints given here", outline: "as for sprite (default dark)", hide: "[NAMES] parts and groups that are kept but not drawn: an open chest without its lid, a figure without its helmet; none shows all", from: "another sculpt to take a group out of, with group=", group: "the group (or part) that from= takes: it becomes a sculpt of its own, with its materials", note: "free-text note", layer: "scene layer", behind: "draw behind this node", in_front_of: "draw in front of this node" },
    flags: ["touching"],
    example: "sculpt thing size=48x48 a=#8a5a9c b=#c8b060:metal x=#201828!\n  joint base (0,10,0)\n  joint arm (4,16,6) parent=base mirror\n  part bulk\n    a ball (0,14,0,9,8,7)\n    a limb (arm,3) (arm,6,-6,2,2)\n    b box (0,24,0,4,2,4) tilt=10\n    x dot (8,16,3) mirror\nend",
    run(ctx, c) {
      const name = need(c, 0, "name"), doc = ctx.doc, old = doc.get(ctx.parent).children.map((id) => doc.get(id)).find((n) => n.name === name), was = old ? readSculpt(old.props) : null;
      if (old && !was) throw new ArtError(`"${name}" exists and is not a sculpt`, { hint: `delete ${name} first, or use another name` });
      const add = c.kv.get("add") === "true"; if (add && !was) throw new ArtError(`add=true changes an existing sculpt; there is no "${name}" here yet`);
      if (!c.rows?.length && !was && !c.kv.has("from")) throw new ArtError("the model is empty", { hint: "joint, part and shape lines, then end (help sculpt)" });
      if (c.rows?.some((r) => /^\s*plan\s/i.test(r.text))) c.rows = c.rows.flatMap((r) => { if (!/^\s*plan\s/i.test(r.text)) return [r]; const q = toCommand(tokenize(r.text), r.line, r.text); return shellLines(solvePlan(doc, q.pos[0]?.toLowerCase() ?? ""), q).map((text) => ({ text, line: r.line })); });
      const num = (k: string, d: number, lo: number, hi: number) => { if (!c.kv.has(k)) return d; const v = Number(c.kv.get(k)); if (!(v >= lo && v <= hi)) throw new ArtError(`${k} must be a number from ${lo} to ${hi}, got "${c.kv.get(k)}"`); return v; };
      const sm = c.kv.has("size") ? /^(\d+)x(\d+)$/i.exec(c.kv.get("size")!) : null; if (c.kv.has("size") && !sm) throw new ArtError(`size must look like 48x48, got "${c.kv.get("size")}"`);
      const w = sm ? +sm[1] : was?.w ?? doc.canvas.w, h = sm ? +sm[2] : was?.h ?? doc.canvas.h; if (w > 256 || h > 256 || w < 8 || h < 8) throw new ArtError(`a sculpt is 8x8 to 256x256, not ${w}x${h}`, { hint: "give size=WxH" });
      const face = c.kv.get("face"); if (face && face !== "left" && face !== "right") throw new ArtError(`face must be left or right, not "${face}"`);
      const src = c.kv.get("from"); let taken: Sculpt | null = null, donor: ArtNode | undefined; if (src) { donor = doc.get(doc.find(src)); const m = readSculpt(donor.props); if (!m) throw new ArtError(`from=${src} is not a sculpt`); if (!c.kv.has("group")) throw new ArtError("from=SCULPT needs group=NAME: the group that becomes a sculpt of its own"); taken = alone(m, c.kv.get("group")!); }
      const got = taken ? (c.rows?.length ? parseModel(c.rows, taken) : { joints: taken.joints, parts: taken.parts }) : c.rows?.length ? parseModel(c.rows, add ? was : null) : { joints: was!.joints, parts: was!.parts, ...(was!.lights ? { lights: was!.lights } : {}) };
      if (!got.parts.length) throw new ArtError("the model has joints but no shapes yet", { hint: "LETTER limb|ball|box|sheet (points) after a `part NAME` line" });
      const model: Sculpt = { w, h, ox: 0, oy: 0, scale: num("scale", was?.scale ?? 1, 0.2, 8), yaw: num("yaw", was?.yaw ?? 35, -360, 360), pitch: num("pitch", was?.pitch ?? 20, -60, 90), right: face ? face === "right" : was?.right ?? false, ...got };
      const pl = c.kv.get("place"); if (pl && pl !== "true" && pl !== "false") throw new ArtError(`place is true or false, not "${pl}"`); if (pl ? pl === "true" : was?.place || got.lights?.some((q) => q.kind === "sun") || got.parts.some((p) => p.lines.some((q) => /^\S\s+(wall|stairs|column|curtain)\b/.test(q.text)))) model.place = true;
      const py = c.kv.get("player"); if (py && py !== "none") { const q = /^([\d.]+)x([\d.]+)(?:x([\d.]+))?$/i.exec(py); if (!q || !(+q[1] > 0) || !(+q[2] > 0)) throw new ArtError(`player is WIDTHxHEIGHT[xSTEP] in units of the sculpt, got "${py}"`, { hint: "the body that collides: how wide, how high, and how high a step it climbs (a fifth of its height if left out)" }); model.player = { w: +q[1], h: +q[2], step: q[3] ? +q[3] : +q[2] / 5 }; } else if (!py && was?.player) model.player = was.player;
      const sh = c.kv.get("shadow") ?? was?.shadow; if (sh && sh !== "none") { if (sh.startsWith("#")) { const rgb = parseHex(sh); if (!rgb) throw new ArtError(`"${sh}" is not a hex color`); const k = doc.palette.nearest(rgb); if (k && toHexRGB(k.rgb) === toHexRGB(rgb)) model.shadow = k.name; else { let nm = "ground_shadow"; for (let q = 2; doc.palette.has(nm); q++) nm = `ground_shadow${q}`; doc.palette.addColor(nm, rgb); model.shadow = nm; } } else model.shadow = colorName(doc, sh); }
      const gr = c.kv.get("ground"); if (gr && gr !== "cut" && gr !== "none") throw new ArtError(`ground is cut or none, not "${gr}"`); if (gr ? gr === "cut" : was?.sunk) model.sunk = true;
      if (isRelated(model)) { Object.assign(model, unrelated(model)); const r = relate(model); if (r.said.length) ctx.info.push(`${name}: ${r.said.slice(0, 24).join(" · ")}${r.said.length > 24 ? ` · and ${r.said.length - 24} more` : ""}`); for (const w of new Set(r.warned)) ctx.warnings.push(w); }
      const spots = settle(model, new Set((c.rows ?? []).map((q) => /^\s*part\s+(\S+)/i.exec(q.text)?.[1].toLowerCase() ?? "body"))); if (spots.length) ctx.info.push(`${name}: placed ${spots.slice(0, 8).join(" · ")}${spots.length > 8 ? ` · and ${spots.length - 8} more` : ""}`);
      const jn = c.kv.get("join"); if (jn && !["true", "false", "small"].includes(jn)) throw new ArtError(`join is true, small or false, not "${jn}"`, { hint: "small (default): what is a little off is drawn up to what it hangs on. true: everything that hangs in the air, however far. false: nothing is moved" }); if (jn ? jn !== "small" : was?.join) model.join = jn ? (jn === "true" ? "all" : "off") : was!.join;
      { const names = new Set(model.joints.map((j) => j.name)), whole = (p: SPose) => [...Object.keys(p.rot), ...Object.keys(p.move), ...Object.keys(p.to)].every((j) => names.has(j)), P = JSON.parse(old?.props.poses ?? "{}") as Record<string, SPose>, A = JSON.parse(old?.props.anims ?? "{}") as Record<string, SAnim>;
        const okP = Object.fromEntries(Object.entries(P).filter(([, p]) => whole(p))), okA = Object.fromEntries(Object.entries(A).filter(([, a]) => a.keys.every((k) => whole(k.pose)) && a.waves.every((v) => v.joints.every((j) => names.has(j))) && (a.drives ?? []).every((d) => jointsOf(d).every((j) => names.has(j)))));
        checkSculpt({ ...model, hidden: undefined }); const hovers = /hover|float|orbit|levit/i.test(`${name} ${doc.spec.subject ?? ""}`), r = joinUp(hovers ? Object.assign(model, { join: model.join ?? "off" }) : model, framesOf(okP, okA, (n, f) => sculptAt(model, okA[n], f))); if (hovers && !jn && !was?.join) delete model.join; foundLoose(model, r.left); if (r.said.length) ctx.info.push(`${name}, joined: ${r.said.slice(0, 8).join(" · ")}${r.said.length > 8 ? ` · and ${r.said.length - 8} more` : ""}. Meant to hang free: part NAME float`); const deep = sunkIn(model); if (deep.length) ctx.warnings.push(`${deep.slice(0, 5).join(" · ")}${deep.length > 5 ? ` · and ${deep.length - 5} more` : ""}`); }
      for (const q of c.rows ?? []) { const t = /^\s*\S\s+lathe\b.*\bprofile=\[([^\]]*)\]/.exec(q.text); if (!t) continue; const P = [...t[1].matchAll(/\(\s*([-\d.]+)\s*,\s*([-\d.]+)/g)].map((v) => [Number(v[1]), Number(v[2])]), way = (k: number) => { const d = P.slice(1).map((v, i) => v[k] - P[i][k]).filter((v) => v); return d.length > 1 && (d.every((v) => v > 0) || d.every((v) => v < 0)); }, wide = (k: number) => Math.max(...P.map((v) => v[k])) - Math.min(...P.map((v) => v[k])); if (P.some((v) => v[0] < 0) || (P.length > 2 && way(0) && !way(1) && wide(0) > 1.5 * wide(1))) ctx.warnings.push(`line ${q.line}: a lathe profile is [(RADIUS,HEIGHT),...]. Here the first numbers run steadily and the second ones do not, so they may be swapped`); }
      const hd = c.kv.get("hide"); if (hd ? hd !== "none" : was?.hidden?.length) { const l = hd ? splitList(hd).map((q) => resolve(model.parts, q.trim()).name) : was!.hidden!.filter((n) => model.parts.some((p) => p.name === n)); if (l.length) model.hidden = l; }
      const used = checkSculpt({ ...model, hidden: undefined }), legend = new Map<string, LegendEntry>(); if (donor) for (const [k, e] of decodeLegend(donor.props.legend)) if (used.has(k)) legend.set(k, e); if (old) for (const [k, e] of decodeLegend(old.props.legend)) if (used.has(k)) legend.set(k, e);
      const unused: string[] = [];
      const crafted = madeLetters(model); for (const [k, v] of c.kv) if (k.length === 1) { if (used.has(k)) legend.set(k, legendEntry(ctx, deepRamp(ctx, v, crafted.has(k)), `${name}_${k}`, true)); else unused.push(k); }
      const missing = [...used].filter((k) => !legend.has(k)); if (missing.length) throw new ArtError(`no material given for ${missing.map((k) => `"${k}"`).join(", ")}`, { hint: `add ${missing.map((k) => `${k}=MATERIAL`).join(" ")} to the sculpt line; materials: help materials` });
      if (unused.length) ctx.warnings.push(`line ${c.line}: ${unused.map((k) => `"${k}"`).join(", ")} is given a material but no shape uses it`);
      const signs = [...c.kv].filter(([k, v]) => k.length === 1 && used.has(k) && isSign(v)).map(([k]) => `"${k}"`); if (signs.length) ctx.warnings.push(`line ${c.line}: ${signs.join(", ")} is pure magenta. If it marks where a dark line belongs, nothing here translates it: it stays pink. Say it with LETTER groove (PLACE) (PLACE) deep=1..3 in the letter of the surface it lies on: that darkens what is under it, in the sprite and in 3D`);
      const light = c.kv.get("light") ?? old?.props.light ?? (doc.spec.light as string) ?? "top_left"; lightDir(light);
      const room = num("room", was?.room ?? 1, 0, 64); if (room !== 1) model.room = room;
      const e = extent(model, stillPose()); model.ox = Math.round(w / 2 - (e[0] + e[2]) / 2); model.oy = Math.round(h - 0.5 - room + e[1]);
      const props: Record<string, string> = { rows: "", legend: encodeLegend(legend), light, sculpt: JSON.stringify(model) };
      for (const k of ["layer", "behind", "in_front_of"]) { const v = c.kv.get(k) ?? old?.props[k]; if (v) props[k] = v; } if (c.kv.has("offset")) { parseExpr(c.kv.get("offset")!); props.offset = c.kv.get("offset")!; }
      let pose = stillPose(); const names = new Set(model.joints.map((j) => j.name)), fits = (p: SPose) => [...Object.keys(p.rot), ...Object.keys(p.move), ...Object.keys(p.to)].every((j) => names.has(j));
      if (old) { // poses and animations live on while their joints do
        const ps = Object.entries(JSON.parse(old.props.poses ?? "{}") as Record<string, SPose>), as = Object.entries(JSON.parse(old.props.anims ?? "{}") as Record<string, SAnim>), okA = ([, a]: [string, SAnim]) => a.keys.every((k) => fits(k.pose)) && a.waves.every((v) => v.joints.every((j) => names.has(j))) && (a.drives ?? []).every((d) => jointsOf(d).every((j) => names.has(j)));
        const lost = [...ps.filter(([, p]) => !fits(p)), ...as.filter((a) => !okA(a))].map(([k]) => k); if (lost.length) ctx.warnings.push(`${name}: ${lost.join(", ")} used joints that are gone and was dropped`);
        const P = ps.filter(([, p]) => fits(p)), A = as.filter(okA); if (P.length) props.poses = JSON.stringify(Object.fromEntries(P)); if (A.length) props.anims = JSON.stringify(Object.fromEntries(A)); if (fits(posedAs(old.props))) pose = posedAs(old.props);
      }
      const W = doc.canvas.w, H = doc.canvas.h, centered = (mw: number, mh: number) => ({ mode: "at" as const, at: `(${Math.floor((W - mw) / 2)},${Math.floor((H - mh) / 2)})` });
      // a place nobody chose follows the size of the map; a chosen one stays
      const auto = !!was && old!.place?.mode === "at" && old!.place.at === centered(was.w, was.h).at, place = parsePlacement(c) ?? (auto ? null : old?.place) ?? centered(w, h);
      const ol = c.kv.get("outline") ?? "dark", oc = !old || c.kv.has("outline") ? outlineColor(ctx, !["dark", "tinted", "selective", "none"].includes(ol) ? ol : undefined) : "";
      let n: ArtNode; if (old) { if (old.overlay.size) ctx.warnings.push(`line ${c.line}: ${old.overlay.size} pixels painted by hand on the old ${name} were dropped with it: finish the model first, touch up last`); n = old; n.props = props; n.place = place; n.overlay = new Overlay(); } else { n = doc.addNode(ctx.parent, name, "sprite", props, place); ctx.created.push(doc.path(n.id)); }
      if (c.kv.has("note")) n.note = unquote(c.kv.get("note")!);
      if (oc) { n.effects = n.effects.filter((q) => q.type !== "outline"); if (ol !== "none") n.effects.push({ type: "outline", color: oc, mode: ol === "tinted" ? "tinted" : ol === "selective" ? "selective" : "outer", corners: false, light }); }
      resculpt(ctx, n, pose, model, true);
      ctx.info.push(`${name}: ${Math.ceil(e[2] - e[0])}x${Math.ceil(e[3] - e[1])} px at yaw ${model.yaw}, pitch ${model.pitch}; ${model.joints.length} joints, parts ${model.parts.map((p) => p.name).join(", ")}. Check the model from all sides with view kind=sculpt, the result with view kind=sprite`);
      if (model.place) { const l = sayInstead(doc, n.id, model); if (l.length > 1) ctx.info.push(`${name}: ${l.length} things stand at numbers. Said like this the engine finds the place, and finds it again when the room changes: ${l.slice(0, 5).join(" · ")}${l.length > 5 ? " · ..." : ""}`); }
      const rough = reviewSculpt(doc, n.id, model, sculptProps(doc, n.props, pose, model).r.joints); (ctx.advice ??= new Map()).set(name, rough); if (!was && !doc.spec.idea && Math.max(w, h) >= 48) ctx.info.push(`no plan is written down. Before you add detail: help design, then spec idea="..." shape="..." focus="..." values="...", and view kind=read to see whether the outline tells it`); if (rough.length) ctx.info.push(`${name} is not finished yet (${isItem(name, model) ? "a made thing: help items" : model.joints.length < 3 ? "for creatures; a hat, garment, bag, tool or other made thing: help items" : "for creatures; ignore what a plain object does not need"}):\n${rough.map((t) => `  - ${t}`).join("\n")}`);
    },
  },
  {
    verb: "portrait", topic: "Nodes",
    syntax: "portrait NAME [size=WxH] [head=PX] [at=(x,y)] [turn=(yaw,pitch,roll)] [body=DEG] [mood=NAME[:AMOUNT][+NAME:AMOUNT...]] [gaze=(x,y)] [moods=NAME,NAME,...] [talk=true] [style=modeled|drawn] [light=top_left] [rim=0..1] [outline=dark|tinted|selective|none|COLOR] [PLACEMENT] [add=true] LETTER=COLOR[:FINISH][:SURFACE] ...\n  LETTER FORM (points) key=value ...    (the forms: help portrait)\nend",
    summary: "The head and shoulders of a character, 32 to 192 px high, best at 48x48 shown 3 or 4 times as large: dialog portraits, character cards, avatars. A skull with a face that turns, features set pixel by pixel, hair in locks, clothes in layers, one light with its shadows, and moods that move brows, lids, cheeks and mouth. A line `portrait NAME mood=anger` without a block gives the same person another face; add=true replaces the forms of the same kind and letter. Read help portrait first.",
    keys: { ...PLACEMENT_KEYS, size: "WxH of the picture (default: the canvas)", fit: "true (default): a small head moves down and shrinks a little when a tall hat or hair would be cut off at the top; false keeps it as written", style: "modeled (default): a head built in space and lit; drawn: a flat cartoon head with very large eyes, only when that is asked for", ink: "modeled only. 1 (default): drawn, with dark contours between forms and flat tones; 0: painted, soft tones and no lines", head: "height of the head from crown to chin in pixels (default 0.86 of the height up to 60 px, 0.6 above; heads up to 52 px get the finish of small sprites)", at: "(x,y) where the point between the eyes sits when the head looks straight ahead (default the middle, 0.49 of the height)", turn: "(yaw,pitch,roll) of the head in degrees: + turns it to the right of the picture, lifts the chin, tips it to the right (default (24,0,0))", body: "how far the shoulders turn (default half the yaw)", mood: `one or more of ${Object.keys(MOODS).join(", ")}, or a single movement: ${FACE_KEYS.join(", ")}; joined with +, each with :amount`, moods: "a list of faces that export and view kind=moods show: calm,joy,anger:0.6,sad+gx:1; none ends it", talk: "true: every face of moods= also gets frames for speaking and blinking on export", gaze: "(x,y) from -1 to 1: where the eyes look", light: "where the lamp stands: a direction, or (x,y,z)", rim: "light from behind on the shaded side, 0 to 1 (default 0)", outline: "as for sprite (default dark; tinted for heads up to 52 px)", add: "true: keep the forms not given here", offset: "nudge (dx,dy)", note: "free-text note", layer: "scene layer", behind: "draw behind this node", in_front_of: "draw in front of this node" },
    flags: ["touching"],
    example: "portrait thing size=64x80 s=#a87050:skin k=#201820 w=#e0dcd0 r=#5a6a80\n  s face\n  k eyes white=w\n  r garment\nend",
    run(ctx, c) {
      const doc = ctx.doc, name = need(c, 0, "name"), old = doc.get(ctx.parent).children.map((id) => doc.get(id)).find((n) => n.name === name), was = old ? readPortrait(old.props) : null;
      if (old && !was) throw new ArtError(`"${name}" exists and is not a portrait`, { hint: `delete ${name} first, or use another name` }); if (!c.rows?.length && !was) throw new ArtError("the portrait is empty", { hint: "form lines, then end (help portrait)" });
      const sm = c.kv.has("size") ? /^(\d+)x(\d+)$/i.exec(c.kv.get("size")!) : null; if (c.kv.has("size") && !sm) throw new ArtError(`size must look like 80x104, got "${c.kv.get("size")}"`);
      const w = sm ? +sm[1] : was?.w ?? doc.canvas.w, h = sm ? +sm[2] : was?.h ?? doc.canvas.h; if (w < 24 || h < 24 || w > 256 || h > 256) throw new ArtError(`a portrait is 24x24 to 256x256, not ${w}x${h}`);
      const nums = (k: string, n: number, few = n): number[] | undefined => { const v = c.kv.get(k); if (v === undefined) return undefined; const l = v.replace(/[()]/g, "").split(",").map(Number); if (l.length > n || l.length < few || l.some(Number.isNaN)) throw new ArtError(`${k} must be ${n > 1 ? `(${"n,".repeat(n).slice(0, -1)})` : "a number"}, got "${v}"`); return l; };
      const got = c.rows?.length ? parseForms(c.rows, tokenize) : was!.forms, same = (a: (typeof got)[number], b: (typeof got)[number]) => a.kind === b.kind && (a.letter === b.letter || ["face", "eyes", "brows", "mouth", "torso"].includes(a.kind)), forms = c.rows?.length && was && c.kv.get("add") === "true" ? [...was.forms.filter((f) => !got.some((g) => same(f, g))), ...got] : got;
      const mood = c.kv.has("mood") ? moodOf(c.kv.get("mood")!) : was?.mood ?? {}, moods = c.kv.get("moods"); if (moods && moods !== "none") moods.split(",").forEach(moodOf);
      const lt = c.kv.get("light") ?? (was ? undefined : (doc.spec.light as string) ?? "top_left"); let light = was?.light ?? [-0.55, 0.6, 0.62]; if (lt?.includes(",")) light = nums("light", 3, 3) as [number, number, number]; else if (lt) { const [lx, ly] = lightDir(lt); light = [lx * 0.8, -ly * 0.8, 0.62]; }
      const t = nums("turn", 3, 1), turn: [number, number, number] = t ? [t[0], t[1] ?? 0, t[2] ?? 0] : was?.turn ?? [24, 0, 0]; if (Math.abs(turn[0]) > 80) throw new ArtError("a portrait turns up to 80 degrees; from behind there is no face", { hint: "help sculpt draws a figure from any side" });
      const st0 = c.kv.get("style") ?? was?.style ?? "modeled"; if (st0 !== "drawn" && st0 !== "modeled") throw new ArtError(`style is drawn or modeled, not "${st0}"`);
      const at = nums("at", 2, 2) ?? was?.at, gaze = nums("gaze", 2, 2) ?? was?.gaze, model: Portrait = { w, h, head: nums("head", 1)?.[0] ?? was?.head ?? Math.round(h * (h <= 60 ? 0.86 : 0.6)), ...(at ? { at: at as [number, number] } : {}), turn, body: nums("body", 1)?.[0] ?? (t || !was ? Math.round(turn[0] / 2) : was.body), light, rim: nums("rim", 1)?.[0] ?? was?.rim ?? 0, ...((nums("ink", 1)?.[0] ?? was?.ink) !== undefined ? { ink: nums("ink", 1)?.[0] ?? was?.ink } : {}), ...((st0 ?? "drawn") === "drawn" ? { style: "drawn" as const } : {}), mood, ...(gaze ? { gaze: gaze as [number, number] } : {}), forms };
      if (isSmall(model.head) && model.style !== "drawn" && c.rows?.length) { const { said } = personal(model, name, c.kv, old ? decodeLegend(old.props.legend) : null, /[^:]:skin/.test(c.kv.get(forms.find((f) => f.kind === "face")?.letter ?? "") ?? "x:skin")); if (said.length) ctx.info.push(`${name}: left open, so chosen for this name: ${said.join("  ")}. Write down what you want different: these make the person`); }
      const used = portraitLetters(model), legend = new Map<string, LegendEntry>(); if (old) for (const [k, e] of decodeLegend(old.props.legend)) if (used.has(k)) legend.set(k, e);
      const fc = forms.find((f) => f.kind === "face"), bl = fc?.kv.blush, sv = fc && c.kv.get(fc.letter), bv = bl && c.kv.get(bl); if (sv && bv && bl !== fc!.letter) { const a = parseHex(sv.slice(0, 7)), b = parseHex(bv.slice(0, 7)); if (a && b) { const x = rgbToOklab(a), y = rgbToOklab(b), g = (u: number, v: number) => u + (v - u) * 0.5; c.kv.set(bl!, toHexRGB(oklabToRgb({ L: x.L - 0.02, a: g(x.a, y.a), b: g(x.b, y.b) })) + bv.slice(7)); } } // blood under the skin, not paint on it
      const unused: string[] = []; for (const [k, v] of c.kv) if (k.length === 1) { if (used.has(k)) legend.set(k, legendEntry(ctx, model.style === "drawn" ? vividRamp(ctx, v) : isSmall(model.head) ? smallRamp(ctx, v) : deepRamp(ctx, v, true, true), `${name}_${k}`, true)); else unused.push(k); }
      const missing = [...used].filter((k) => !legend.has(k)); if (missing.length) throw new ArtError(`no material given for ${missing.map((k) => `"${k}"`).join(", ")}`, { hint: `add ${missing.map((k) => `${k}=MATERIAL`).join(" ")} to the portrait line` }); if (unused.length) ctx.warnings.push(`line ${c.line}: ${unused.map((k) => `"${k}"`).join(", ")} is given a material but no form uses it`);
      let props: Record<string, string> = { ...(old ? Object.fromEntries(Object.entries(old.props).filter(([k]) => ["moods", "talk", "layer", "behind", "in_front_of", "offset"].includes(k))) : {}), rows: "", legend: encodeLegend(legend) }; for (const k of ["layer", "behind", "in_front_of"]) if (c.kv.has(k)) props[k] = c.kv.get(k)!; if (c.kv.has("offset")) { parseExpr(c.kv.get("offset")!); props.offset = c.kv.get("offset")!; }
      if (moods) { if (moods === "none") delete props.moods; else props.moods = moods; } const tk = c.kv.get("talk"); if (tk === "true") props.talk = "1"; else if (tk === "false") delete props.talk;
      let made = portraitProps(doc, props, model); const cutTop = () => made.r.rows[0].replace(/\./g, "").length > 2;
      if (isSmall(model.head) && c.kv.get("fit") !== "false" && cutTop()) { // a hat needs the room above the skull: the head goes down first, then becomes smaller
        const h0 = model.head, y0 = model.at?.[1]; let low = 0; for (let k = 0; k < 24 && cutTop(); k++) { const e = made.r.eyes[0]; if (e && e[1] < 0.56 * h && k < 8) { low++; model.at = [model.at?.[0] ?? w / 2, (model.at?.[1] ?? e[1]) + 1]; } else if (model.head > Math.max(22, h * 0.56)) { model.head -= 1; if (model.at && e && e[1] >= 0.56 * h) model.at = [model.at[0], model.at[1]]; } else break; made = portraitProps(doc, props, model); }
        ctx.info.push(`${name}: the top was cut off by the frame, so the head went from ${h0} to ${model.head} px${low ? `${y0 === undefined ? "" : ` and from at y=${y0}`} to at=(${model.at!.map((v) => Math.round(v * 10) / 10)})` : ""}. fit=false keeps it cut`);
      }
      props = made.props; const kv = new Map(c.kv); kv.delete("at"); const place = parsePlacement({ ...c, kv }) ?? old?.place ?? { mode: "at" as const, at: `(${Math.floor((doc.canvas.w - w) / 2)},${doc.canvas.h - h})` };
      const ol = c.kv.get("outline") ?? (isSmall(model.head) && model.style !== "drawn" ? "tinted" : "dark"), oc = !old || c.kv.has("outline") ? outlineColor(ctx, !["dark", "tinted", "selective", "none"].includes(ol) ? ol : undefined) : ""; let n: ArtNode;
      if (old) { if (old.overlay.size) ctx.warnings.push(`line ${c.line}: ${old.overlay.size} pixels painted by hand on the old ${name} were dropped with it`); n = old; n.props = props; n.place = place; n.overlay = new Overlay(); } else { n = doc.addNode(ctx.parent, name, "sprite", props, place); ctx.created.push(doc.path(n.id)); } if (c.kv.has("note")) n.note = unquote(c.kv.get("note")!);
      if (oc) { n.effects = n.effects.filter((q) => q.type !== "outline"); if (ol !== "none") n.effects.push({ type: "outline", color: oc, mode: ol === "tinted" ? "tinted" : ol === "selective" ? "selective" : "outer", corners: false, light: "top_left" }); }
      doc.touch(); markChanged(ctx, n.id); ctx.info.push(`${name}: head ${model.head} px, turned ${turn[0]}, mood ${Object.entries(mood).map(([k, v]) => `${k} ${v}`).join(" + ") || "calm"}`); const rough = reviewPortrait(doc, props, model, made.r); (ctx.advice ??= new Map()).set(name, rough); if (rough.length) ctx.info.push(`${name} is not finished yet (help portrait):\n${rough.map((t) => `  - ${t}`).join("\n")}`);
    },
  },
  {
    verb: "fx", topic: "Nodes",
    syntax: "fx NAME fire|jet|smoke|sparks|bolt|burst|fall size=WxH color=#hex|RAMP|[#dark,...,#light] [dir=90] [n=N] [sway=1] [len=N] [speed=1] [frames=N] [fps=12] [seed=N] [follow=SCULPT.JOINT] [offset=(dx,dy)] [start=FRAME] [stop=FRAME] [PLACEMENT]",
    summary: "An effect that moves by itself and loops without a seam: fire (tongues that bend and let go of licks), jet (a stream that opens into a cone: breath, steam, a hose), smoke (lit puffs), sparks (thrown, falling, cooling), bolt (lightning that strikes anew), burst (an explosion, plays once), fall (rain, snow, ash, leaves; tiles in both directions). It draws in the flat steps of one ramp. follow= hangs it on a joint, so a torch burns in a moving hand and breath leaves a turning head. It burns along in every animation of the picture; alone its animation is called loop. A glow or point light with source=NAME flickers with it. A second fx in another color behind or in front makes it richer.",
    keys: { ...PLACEMENT_KEYS, size: "WxH of its box", color: "its color (five steps are made), a palette ramp, or a list from dark to light", dir: "where it goes, in degrees: 90 up (default), 0 right, 180 left, 270 down (default for fall)", n: "tongues (3), clouds of a jet (12), puffs (7), sparks (14), side branches (3), balls (9), drops (24)", sway: "restlessness 0 to 2 (default 1)", len: "sparks and drops: length in px; bolt: width", speed: "whole number: how often it repeats inside its loop", frames: "2 to 64 (default 12; burst 10)", fps: "default 12", seed: "another one of its kind", follow: "SCULPT.JOINT", offset: "(dx,dy) in pixels from that joint", start: "in the animation of a sculpt or rig: the frame at which it begins (a jet reaches out, a burst goes off)", stop: "the frame at which it is turned off; what is in the air flies on", layer: "scene layer", behind: "draw behind this node", in_front_of: "draw in front of this node", note: "free-text note" },
    example: "fx flame fire size=24x32 color=#ff7a20 n=3",
    run(ctx, c) {
      const doc = ctx.doc, name = need(c, 0, "name"), old = doc.get(ctx.parent).children.map((id) => doc.get(id)).find((n) => n.name === name), was: Fx | null = old?.props.fx ? JSON.parse(old.props.fx) : null;
      if (old && !was) throw new ArtError(`"${name}" exists and is not an effect`, { hint: "use another name" });
      const kind = (c.pos[1]?.toLowerCase() ?? was?.kind) as FxKind; if (!FX_KINDS.includes(kind)) throw new ArtError(kind ? `there is no effect "${kind}"` : "which effect?", { suggestions: [...FX_KINDS], hint: `fx NAME ${FX_KINDS.join("|")}` });
      const base = was?.kind === kind ? was : null, num = (k: string, d: number, lo: number, hi: number) => { const v = Number(c.kv.get(k) ?? d); if (!(v >= lo && v <= hi)) throw new ArtError(`${k} must be a number from ${lo} to ${hi}, got "${c.kv.get(k)}"`); return v; };
      const sm = /^(\d+)x(\d+)$/i.exec(c.kv.get("size") ?? (base ? `${base.w}x${base.h}` : "")); if (!sm) throw new ArtError("an effect needs size=WxH");
      const wasA = old ? JSON.parse(old.props.anims).loop : null, frames = Math.round(num("frames", base?.frames ?? (kind === "burst" ? 10 : 12), 2, 64)), fps = num("fps", wasA?.fps ?? 12, 1, 50), speed = num("speed", base?.speed ?? 1, 1, 16); if (speed % 1) throw new ArtError("speed must be a whole number, or the loop has a seam");
      let ramp = old && !c.kv.has("color") ? old.props.fxramp : ""; const col = c.kv.get("color");
      if (!ramp) {
        if (!col) throw new ArtError("an effect needs color=", { hint: "color=#hex, a palette ramp, or [#dark,...,#light]" });
        if (doc.palette.ramps.has(col)) ramp = col;
        else {
          const list = splitList(col), rgb = list.map((h) => parseHex(h) ?? (() => { throw new ArtError(`"${h}" is neither a hex color nor a palette ramp`, { suggestions: [...doc.palette.ramps.keys()] }); })()); if (rgb.length > 9) throw new ArtError("at most 9 colors");
          ramp = `${name}_fx`; if (doc.palette.ramps.has(ramp)) doc.palette.remove(ramp);
          if (rgb.length > 1) doc.palette.addRamp(ramp, rgb, rgb.length >> 1); else doc.palette.generateRamp(ramp, list[0], { steps: 5, baseIndex: 2, hueShift: kind === "smoke" || kind === "fall" ? 8 : 24, dl: 0.13, dc: 0 } as never);
        }
      }
      const ids = doc.palette.ramps.get(ramp)!.indices.slice(0, 10), many = { fire: 3, jet: 12, smoke: 7, sparks: 14, bolt: 3, burst: 9, fall: 24 }[kind], at = c.kv.get("offset"), off = at ? at.replace(/[()]/g, "").split(",").map(Number) : [base?.dx ?? 0, base?.dy ?? 0]; if (off.length !== 2 || off.some(Number.isNaN)) throw new ArtError(`offset must be (dx,dy), got "${at}"`);
      const q: Fx = { kind, w: +sm[1], h: +sm[2], steps: ids.length, frames, seed: num("seed", base?.seed ?? 1, 0, 99999), n: Math.round(num("n", base?.n ?? many, 1, 400)), dir: num("dir", base?.dir ?? (kind === "fall" ? 270 : 90), -360, 360), sway: num("sway", base?.sway ?? (kind === "fall" ? 0 : 1), 0, 2), size: num("len", base?.size ?? { fire: 1, jet: 1, smoke: 1, sparks: 3, bolt: 1, burst: 1, fall: 4 }[kind], 1, 64), speed, dx: off[0], dy: off[1] };
      const fo = c.kv.get("follow") ?? base?.follow; if (fo && fo !== "none") q.follow = fo; const st = c.kv.has("start") ? num("start", 0, 0, 63) : base?.start; if (st !== undefined) q.start = st; const en = c.kv.has("stop") ? num("stop", 0, 0, 63) : base?.stop; if (en !== undefined) q.stop = en; checkFx(q);
      const props: Record<string, string> = { rows: "", legend: ids.map((id, k) => `${k}=${ramp}.${doc.palette.entry(id)!.step}:glow!`).join(" "), light: "top_left", shading: "simple", fx: JSON.stringify(q), fxramp: ramp, anims: JSON.stringify({ loop: { frames, fps, mode: kind === "burst" ? "once" : "loop", keys: [], waves: [], lags: [] } }) };
      for (const k of ["layer", "behind", "in_front_of"]) { const v = c.kv.get(k) ?? old?.props[k]; if (v) props[k] = v; }
      const place = parsePlacement(c) ?? old?.place ?? { mode: "at" as const, at: `(${Math.floor((doc.canvas.w - q.w) / 2)},${Math.floor((doc.canvas.h - q.h) / 2)})` };
      const n = old ?? doc.addNode(ctx.parent, name, "sprite", props, place); if (old) { n.props = props; n.place = place; } else ctx.created.push(doc.path(n.id)); if (c.kv.has("note")) n.note = unquote(c.kv.get("note")!);
      setFx(n, kind === "burst" ? 0.3 : 0); doc.touch(); try { followJoints(doc, n); } catch (e) { if (!old) doc.removeNode(n.id); throw e; } doc.touch(); markChanged(ctx, n.id);
      ctx.info.push(`${name}: ${kind}, ${frames} frames at ${fps} fps${kind === "burst" ? ", once" : ", loops"}${q.follow ? `, on ${q.follow}` : ""}; look at it with view kind=anim`);
    },
  },
  {
    verb: "pose", topic: "Rigs",
    syntax: "pose SPRITE NAME [from=POSE] [BONE=ANGLE] [BONE.len=0.8] [BONE.move=(dx,dy)] [BONE.to=(x,y)] [BONE.flip=1] [BONE.hold=0] [BONE.turn=(20,0)] [PART.z=N] [hide=[parts]] [show=[parts]] [turn=(dx,dy)]",
    summary: "Pose a rigged sprite (help rig) or a sculpt (there angles are JOINT=SWING or (swing,out,twist) and points (x,y,z): help sculpt) and show it. For rigs: Everything is measured from the drawing: BONE=30 turns it 30 degrees clockwise and takes its children along; .len foreshortens (0.7 = pointing toward or away from the viewer); .move shifts the joint; .to=(x,y) puts the bone's tip on a point (in the drawing's coordinates) by bending it and its parent (hands on things, feet on the ground), .flip=1 bends that elbow or knee the other way; .hold keeps an angle whatever the parents do (a foot stays flat: .hold=0); .turn=(right,up) turns what the bone carries on its axis by degrees, up to about 35: eyes, nose and markings slide over the round of the head while its outline stays; PART.z= restacks; hide=/show= swap drawn alternatives (an open and a closed hand); turn= slides parts sideways by their depth, a small turn of the whole body. `pose SPRITE NAME` shows a pose again, `pose SPRITE rest` the drawing.",
    keys: { from: "start from this pose instead of the drawing", hide: "[parts] not drawn", show: "[parts] drawn though marked off", turn: "(dx,dy): parts of depth 3 slide this far, depth -3 the other way" },
    example: "pose beast crouch spine=12 leg_a.to=(20,55) neck=-10\npose beast crouch",
    run(ctx, c) {
      const sc = nodeArg(ctx, c), model = readSculpt(sc.props);
      if (model) {
        const name = need(c, 1, "pose name").toLowerCase(), all: Record<string, SPose> = JSON.parse(sc.props.poses ?? "{}"), p = parseSPose(c, c.pos.slice(2), model, all);
        if (name === "rest" && p) throw new ArtError('"rest" is the model itself; give the pose another name');
        if (p) { all[name] = p; sc.props.poses = JSON.stringify(all); }
        const pose = name === "rest" ? stillPose() : all[name];
        if (!pose) throw new ArtError(`${sc.name} has no pose "${name}"`, { suggestions: Object.keys(all), hint: `define it: pose ${sc.name} ${name} JOINT=ANGLE ...` });
        const under = sunk(readSculpt(sc.props)!, pose); if (under.length) ctx.warnings.push(`${sc.name}: ${under.map((q) => `${q.joint} is ${q.by} px under the ground`).join(", ")}; plant a foot with JOINT.to=(x,y,z), at rest ${under[0].joint} is at (${under[0].rest.join(",")})`);
        resculpt(ctx, sc, pose); followJoints(ctx.doc); ctx.doc.touch(); ctx.info.push(`${sc.name}: ${p ? `pose ${name} saved and shown` : `shows ${name}`}`); return;
      }
      const n = rigArg(ctx, c), rig = readRig(n.props)!, name = need(c, 1, "pose name").toLowerCase(), all: Record<string, Pose> = JSON.parse(n.props.poses ?? "{}");
      const sets = c.pos.slice(2), p = parsePose(c, sets, rig, all);
      if (name === "rest" && p) throw new ArtError('"rest" is the drawing itself; give the pose another name');
      if (p) { all[name] = p; n.props.poses = JSON.stringify(all); }
      const pose = name === "rest" ? restPose() : all[name];
      if (!pose) throw new ArtError(`${n.name} has no pose "${name}"`, { suggestions: Object.keys(all), hint: `define it: pose ${n.name} ${name} BONE=ANGLE ...` });
      n.props = posed(n.props, pose);
      if (name === "rest") delete n.props.pose; 
      const k = compose(rig, pose);
      for (const q of k.clipped) ctx.warnings.push(`line ${c.line}: ${q.part} leaves the canvas at the ${q.sides} (${q.n} px cut off)`);
      for (const q of k.missed) ctx.warnings.push(`line ${c.line}: ${q.bone} can't reach that point: ${q.by} px short; move the body closer or the point`);
      ctx.doc.touch(); markChanged(ctx, n.id);
      ctx.info.push(`${n.name}: ${p ? `pose ${name} saved and shown` : `shows ${name}`}`);
    },
  },
  {
    verb: "anim", topic: "Rigs",
    syntax: "anim SPRITE NAME frames=N [fps=10] [mode=loop|once|pingpong]\n  FRAME POSE [BONE=ANGLE ...] [ease=NAME] [hold=N] [swap=[a:b,...]]\n  wave [bones] amp=DEG [move=(dx,dy)] [lag=0.1] [cycles=1] [phase=0]\n  lag [bones] by=FRAMES\n  tween [NAMES] turn=|move=|size= [from] [start=F|after|with] [for=N] [ease=NAME] [stagger=N] [repeat=N] [yoyo]   (help motion)\n  step|spring|delay|noise|pulse|flex|turn|drive|aim|hold|slide [joints] ...   (sculpts, help motion)\n  lamp|light ...\nend",
    summary: "Animate a rigged sprite or a sculpt (help sculpt: also swap, spin, waves with amp=(swing,out,twist)): poses at key frames, the engine draws the frames between them (every one drawn and lit fresh, light and feet stay put). A key names a pose, or `rest`, plus changes. A key may also be a moment of another animation (walk@3). ease=snap holds the key until the next one, linear moves evenly; the default slows down at the extremes. swap=[a:b] exchanges two bones, so the second half of a cycle is the first with the limbs traded. wave swings a chain of bones (tail, hair, cloak, breath with move=), each a bit later than the one before; lag makes bones arrive late. View kind=anim shows the frames, export anim=NAME writes a GIF or a sheet. `anim SPRITE NAME` followed by `end` alone deletes it.",
    keys: { frames: "number of frames (2-64)", fps: "frames per second (default 10)", mode: "loop (default: the last frame leads back to the first), once, pingpong" },
    example: "anim beast breathe frames=8 fps=8\n  0 rest\n  wave [spine] move=(0,1) amp=0\n  wave [tail_a,tail_b] amp=9 lag=0.12\nend",
    run(ctx, c) {
      const sc = nodeArg(ctx, c), model = readSculpt(sc.props);
      if (model) {
        const name = need(c, 1, "animation name").toLowerCase(), all: Record<string, SAnim> = JSON.parse(sc.props.anims ?? "{}");
        if (!c.rows?.length) { if (!all[name]) throw new ArtError(`${sc.name} has no animation "${name}" and this one is empty`, { hint: "give key frames: FRAME POSE" }); delete all[name]; }
        else all[name] = parseSAnim(c, model, JSON.parse(sc.props.poses ?? "{}"), all[name], all);
        if (all[name]) { // does anything leave the picture on the way?
          const out = new Map<string, number[]>(); let more = 0;
          for (let f = 0; f < all[name].frames; f++) { const e = extent(model, sculptAt(model, all[name], f)); for (const [side, by] of [["left", -e[0] - model.ox], ["right", e[2] + model.ox - model.w], ["top", e[3] - model.oy], ["bottom", model.oy - e[1] - model.h]] as const) if (by > 0.5) { out.set(side, [...(out.get(side) ?? []), f]); more = Math.max(more, by); } }
          if (out.size) ctx.warnings.push(`${sc.name} ${name}: leaves the ${model.w}x${model.h} map by up to ${Math.ceil(more)} px at the ${[...out].map(([k, l]) => `${k} (frame ${l.join(", ")})`).join(" and the ")}: a larger size=${out.has("bottom") ? ", room=N for space underneath" : ""}, or a smaller move`);
        }
        const hadLamp = !!model.lit; sc.props.anims = JSON.stringify(all); if (hadLamp || all[name]?.drives?.some((d) => d.k === "lamp" && d.color)) resculpt(ctx, sc, posedAs(sc.props), model, true); ctx.doc.touch(); markChanged(ctx, sc.id);
        ctx.info.push(all[name] ? `${sc.name}: animation ${name}, ${all[name].frames} frames at ${all[name].fps} fps (${all[name].mode})${speedNote(all[name])}; look at it with view kind=anim anim=${name}, its timing with measure what=motion a=${sc.name} b=${name}` : `${sc.name}: animation ${name} deleted`);
        const rough = all[name] ? reviewMotion(model, all[name]) : []; if (all[name]) { const off = floating(ctx.doc, sc.id, { ...model }).filter((q) => q.when?.startsWith(`${name},`)); if (off.length) rough.unshift(`COMES APART, ${off.length} piece${off.length > 1 ? "s" : ""}: ${off.slice(0, 4).map((q) => q.text).join(" · ")}. It leans on something that moves away. Repair it: \`sculpt ${sc.name}\` alone draws it up to what stays with it, or part NAME join=WHAT_CARRIES_IT in the sculpt`); } (ctx.advice ??= new Map()).set(`${sc.name} ${name}`, rough); if (rough.length) ctx.info.push(`${name}, as an animator would see it:\n${rough.map((t) => `  - ${t}`).join("\n")}`); return;
      }
      if (!sc.props.rig) return moveNode(ctx, c, sc);
      const n = rigArg(ctx, c), rig = readRig(n.props)!, name = need(c, 1, "animation name").toLowerCase(), all: Record<string, Anim> = JSON.parse(n.props.anims ?? "{}");
      if (!c.rows?.length) {
        if (!all[name]) throw new ArtError(`${n.name} has no animation "${name}" and this one is empty`, { hint: "give key frames: FRAME POSE" });
        delete all[name]; n.props.anims = JSON.stringify(all); ctx.info.push(`${n.name}: animation ${name} deleted`); return;
      }
      const num = (v: string | undefined, d: number, what: string, lo: number, hi: number) => { const q = v === undefined ? d : Number(v); if (!(q >= lo && q <= hi)) throw new ArtError(`${what} must be a number from ${lo} to ${hi}, got "${v}"`); return q; };
      const mode = (c.kv.get("mode") ?? all[name]?.mode ?? "loop") as Anim["mode"];
      if (!["loop", "once", "pingpong"].includes(mode)) throw new ArtError(`mode must be loop, once or pingpong, not "${mode}"`);
      const a: Anim = { frames: Math.round(num(c.kv.get("frames"), all[name]?.frames ?? 8, "frames", 2, 64)), fps: num(c.kv.get("fps"), all[name]?.fps ?? 10, "fps", 1, 50), mode, keys: [], waves: [], lags: [] };
      const poses: Record<string, Pose> = JSON.parse(n.props.poses ?? "{}");
      for (const r of c.rows) {
        const w = toCommand(tokenize(r.text), r.line, r.text), bones = () => {
          const l = splitList(w.pos[0] ?? "").map((q) => q.trim().toLowerCase()); if (!l.length) throw new ArtError(`line ${r.line}: ${w.verb} needs [bones]`);
          for (const b of l) boneNamed(rig, b); return l;
        };
        const only = (ks: string[]) => { for (const k of w.kv.keys()) if (!ks.includes(k)) throw new ArtError(`line ${r.line}: ${w.verb} has no "${k}="`, { hint: `it takes ${ks.join(", ")}` }); };
        if (w.verb === "wave") {
          only(["amp", "move", "lag", "cycles", "phase"]);
          const b = bones(), cyc = num(w.kv.get("cycles"), 1, "cycles", 0, 32);
          if (mode === "loop" && cyc % 1) throw new ArtError(`line ${r.line}: in a loop cycles must be a whole number, or the end doesn't meet the start`);
          a.waves.push({ bones: b, amp: num(w.kv.get("amp"), w.kv.has("move") ? 0 : 6, "amp", -180, 180), move: w.kv.has("move") ? pairOf(w.kv.get("move")!, "move") : undefined, lag: num(w.kv.get("lag"), 0.1, "lag", -1, 1), cycles: cyc, phase: num(w.kv.get("phase"), 0, "phase", -1, 1) });
        } else if (w.verb === "tween") { a.tweens = [...(a.tweens ?? []), ...parseTween(w, r.line, a.frames, a.fps, a.tweens ?? [], (q) => { boneNamed(rig, q); return [q]; }, true)]; if (a.tweens.some((q) => ["yaw", "pitch", "power", "reach"].includes(q.prop))) throw new ArtError(`line ${r.line}: a drawn sprite has no camera and no lamp`);
        } else if (w.verb === "lag") { only(["by"]); a.lags.push({ bones: bones(), by: num(w.kv.get("by"), 1, "by", 0, 16) }); }
        else {
          const f = Number(w.verb);
          if (!Number.isInteger(f) || f < 0 || f >= a.frames) throw new ArtError(`line ${r.line}: a key starts with its frame, 0 to ${a.frames - 1}; got "${w.verb}"`, { hint: "FRAME POSE [BONE=ANGLE ...], or wave / lag lines" });
          if (a.keys.some((k) => k.f === f)) throw new ArtError(`line ${r.line}: frame ${f} has two keys`);
          const ease = w.kv.get("ease"); w.kv.delete("ease");
          if (ease) easeOf(ease);
          const swap = w.kv.get("swap"); w.kv.delete("swap");
          const base = w.pos[0] && !w.pos[0].includes("=") ? w.pos.shift()!.toLowerCase() : "rest";
          const ref = frameRef(base); if (ref && !all[ref[0]]) throw new ArtError(`line ${r.line}: there is no animation "${ref[0]}"`, { suggestions: Object.keys(all) });
          let p = base === "rest" ? restPose() : ref ? poseAt(rig, all[ref[0]], ref[1]) : poses[base];
          if (!p) throw new ArtError(`line ${r.line}: ${n.name} has no pose "${base}"`, { suggestions: Object.keys(poses), hint: `poses: rest, ${Object.keys(poses).join(", ") || "(none yet)"}` });
          if (swap) p = swapPose(rig, p, splitList(swap).map((q) => { const t = q.trim().toLowerCase().split(":"); if (t.length !== 2) throw new ArtError(`line ${r.line}: swap needs pairs, [near_leg:far_leg]`); t.forEach((b) => boneNamed(rig, b)); return [t[0], t[1]] as [string, string]; }));
          w.verb = "anim";
          a.keys.push({ f, pose: parsePose(w, w.pos, rig, poses, p) ?? p, ...(ease && ease !== "smooth" ? { ease } : {}) });
        }
      }
      a.keys.sort((x, y) => x.f - y.f);
      all[name] = a; n.props.anims = JSON.stringify(all); ctx.doc.touch(); markChanged(ctx, n.id);
      for (const q of [...openEnds(mode === "loop" ? a.tweens ?? [] : [], a.frames), ...checkAnim(rig, a)]) ctx.warnings.push(`${n.name} ${name}: ${q}`);
      ctx.info.push(`${n.name}: animation ${name}, ${a.frames} frames at ${a.fps} fps (${mode}); look at it with view kind=anim anim=${name}`);
    },
  },
  {
    verb: "pixels", topic: "Nodes",
    syntax: "pixels NAME size=WxH PLACEMENT",
    summary: "Create an empty pixel-layer node to paint into with grid/set/draw (in=NAME).",
    keys: { ...PLACEMENT_KEYS, size: "WxH", w: "width", h: "height", note: "free-text note" }, flags: ["touching"],
    example: "pixels emblem size=5x5 inside=shield",
    run(ctx, c) {
      const name = need(c, 0, "name");
      const props: Record<string, string> = {};
      parseSize(c, props);
      if (c.kv.has("offset")) props.offset = c.kv.get("offset")!;
      const n = ctx.doc.addNode(ctx.parent, name, "pixels", props, parsePlacement(c) ?? { mode: "at", at: "(0,0)" });
      ctx.created.push(ctx.doc.path(n.id));
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "import", topic: "Nodes",
    syntax: "import NAME file=PATH.png [palette=extract|map] [max_colors=48] [scale=auto|N] [at=(x,y)] [fit]",
    summary: "Load a PNG as a pixels node you can inspect, lint, analyze and edit. Undoes integer upscaling (scale=auto), and either adds the image's colors as hue-named ramps sorted dark→light (palette=extract) or snaps them to the current palette (palette=map). `fit` resizes the canvas to the image.",
    keys: { file: "path to a PNG", palette: "extract (default) or map", max_colors: "cap for extracted colors (k-means in OKLab beyond it)", scale: "auto (detect upscaling), or an integer downscale factor", at: "top-left (x,y), default (0,0)", alpha: "alpha threshold 0-255 (default 128)" }, flags: ["fit"],
    example: "import ref file=refs/tree.png palette=extract fit",
    run(ctx, c) {
      const name = need(c, 0, "name");
      const file = c.kv.get("file");
      if (!file) throw new ArtError("import needs file=PATH.png");
      let bytes: Buffer;
      try { bytes = readFileSync(unquote(file)); } catch (e) { throw new ArtError(`can't read ${file}: ${(e as Error).message}`); }
      let img;
      try { img = decodePNG(bytes); } catch (e) { throw new ArtError(`${file}: ${(e as Error).message}`); }
      const pal = c.kv.get("palette") ?? "extract";
      if (pal !== "extract" && pal !== "map") throw new ArtError(`palette must be extract or map, not "${pal}"`);
      const sc = c.kv.get("scale") ?? "auto";
      if (sc !== "auto" && !/^\d+$/.test(sc)) throw new ArtError(`scale must be auto or an integer`);
      let at: [number, number] = [0, 0];
      if (c.kv.has("at")) { const m = /^\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)$/.exec(c.kv.get("at")!); if (!m) throw new ArtError("at must look like (x,y)"); at = [+m[1], +m[2]]; }
      const r = importImage(ctx.doc, img, { name, at, palette: pal, maxColors: c.kv.has("max_colors") ? +c.kv.get("max_colors")! : undefined, scale: sc === "auto" ? "auto" : +sc, alphaThreshold: c.kv.has("alpha") ? +c.kv.get("alpha")! : undefined, parent: ctx.parent });
      if (c.pos.includes("fit")) { ctx.doc.canvas = { ...ctx.doc.canvas, w: at[0] + r.w, h: at[1] + r.h }; ctx.info.push(`canvas resized to ${ctx.doc.canvas.w}x${ctx.doc.canvas.h}`); }
      else if (at[0] + r.w > ctx.doc.canvas.w || at[1] + r.h > ctx.doc.canvas.h) ctx.warnings.push(`${name} (${r.w}x${r.h}) extends past the ${ctx.doc.canvas.w}x${ctx.doc.canvas.h} canvas; add \`fit\` or resize the canvas`);
      ctx.info.push(`imported ${name}: ${r.w}x${r.h}, ${r.colors} colors${r.ramps.length ? `, ramps ${r.ramps.join(" ")}` : ""}`, ...r.info);
      ctx.created.push(ctx.doc.path(r.node.id));
      markChanged(ctx, r.node.id);
    },
  },
  {
    verb: "group", topic: "Nodes",
    syntax: "group NAME\n  ...commands...\nend",
    summary: "Create a group (or re-open an existing one) and run the enclosed commands inside it. A group's box is the union of its children; effects on a group (outline, shade) treat the parts as one form.",
    keys: { note: "free-text note", layer: "depth layer: sky | far | mid (default) | near | fore", behind: "node name: always draw just behind it", in_front_of: "node name: always draw just in front of it" },
    example: "group hero\n  shape body rect size=10x12 anchor=canvas.bottom_center+(0,-2) fill=cloth.2\nend",
    run(ctx, c) {
      const name = need(c, 0, "name");
      const existing = ctx.doc.get(ctx.parent).children.map((id) => ctx.doc.get(id)).find((n) => n.name === name);
      let g: ArtNode;
      if (existing) {
        if (existing.kind !== "group") throw new ArtError(`"${name}" exists and is a ${existing.kind}, not a group`);
        g = existing;
      } else {
        g = ctx.doc.addNode(ctx.parent, name, "group");
        ctx.created.push(ctx.doc.path(g.id));
      }
      if (c.kv.has("note")) g.note = unquote(c.kv.get("note")!);
      for (const k of ["layer", "behind", "in_front_of"]) {
        const v = c.kv.get(k);
        if (v === undefined) continue;
        if (k === "layer" && !(LAYERS as readonly string[]).includes(v)) throw new ArtError(`unknown layer "${v}"`, { suggestions: suggest(v, LAYERS) });
        g.props[k] = v;
      }
      markChanged(ctx, g.id);
      // children are executed by the executor with parent = g.id
      (c as Command & { _groupId?: number })._groupId = g.id;
    },
  },
  {
    verb: "make", topic: "Nodes",
    syntax: "make NAME tree|pine|bush|rock|cloud|cloudbank|cactus|mountains|mesa|sheep size=WxH (at=(x,y) | on=GROUND [at=fx] [sink=1]) [leaf=C] [wood=C] [stone=C] [fill=C] [lean=-1..1] [seed=N] [light=DIR]",
    summary: "Generate an organic object as a group of ordinary, editable parts: tree (flared trunk forking into branches, each carrying its own scalloped leaf clump with foliage texture; gaps between clumps read as dark pockets), pine (tiered lathe cone), bush, rock (angular facets, crag edge, rock texture), cloud (a row of puffs), cloudbank (a big cumulus mass: back row a step darker, front puffs, flat base), cactus (saguaro: ribbed column with bent arms; leaf= is its green), mountains (a range; each peak split into a lit face and a shadow face along a jagged ridge, crag edges; stone=), mesa (flat-topped butte with a lit cap, strata and a talus apron; stone=), sheep (level of detail by size: under 16 px wide just a wool blob, raised dark head, ear pixel and stick legs; 16–40 px adds a lumpy scalloped fleece, skull+snout head, bead eye, far legs a step darker; over 40 px adds wool curl marks; fill= wool, wood= face/legs; lean<0 faces left). Each seed gives a different, natural silhouette — use this instead of writing organic outlines as coordinates. on=GROUND sets the object on the ground's top surface once (at=fx along it). Rendering follows the scene style.",
    keys: { size: "WxH of the whole object", at: "(x,y) top-left; with on=, a fraction 0..1 along the ground", on: "ground node to stand on (placed once at creation)", sink: "with on=: px sunk into the ground (default 1)", leaf: "foliage ramp/color (tree, pine, bush)", wood: "trunk ramp/color", stone: "rock ramp/color (rock, mountains, mesa; use a mid step so the lit face can be one step up)", fill: "cloud color (cloudbank: a light step; its flat belly uses one step down); mountains: snow color (optional: adds snow above a ragged snowline)", lean: "-1..1 lean (tree)", seed: "variation seed (default from the name)", light: "light direction (default spec light)" },
    example: "make oak tree size=28x34 on=hill at=0.3 leaf=leaf wood=wood\nmake boulder rock size=24x14 at=(90,80) stone=rock",
    run(ctx, c) {
      const name = need(c, 0, "name");
      const kind = need(c, 1, "kind") as GeneratorKind;
      if (!(GENERATORS as readonly string[]).includes(kind)) throw new ArtError(`unknown generator "${kind}"`, { suggestions: suggest(kind, GENERATORS), hint: `generators: ${GENERATORS.join(", ")}. Anything else you draw yourself: a small thing as a map (sprite ${name} ...), a big one from shapes` });
      const sz = /^(\d+)x(\d+)$/.exec(c.kv.get("size") ?? "");
      if (!sz) throw new ArtError("make needs size=WxH");
      const w = Number(sz[1]), h = Number(sz[2]);
      if (w < 4 || h < 4 || w > 2048 || h > 2048) throw new ArtError("size must be 4..2048 per side");
      let x: number, y: number;
      const sink = Number(c.kv.get("sink") ?? 1);
      if (c.kv.has("on")) {
        const gid = ctx.doc.find(c.kv.get("on")!);
        const r = render(ctx.doc);
        const gl = r.nodes.get(gid), gb = r.layout.boxes.get(gid);
        if (!gl || !gb) throw new ArtError(`"${c.kv.get("on")}" has nothing rendered to stand on`);
        const fx = Number(c.kv.get("at") ?? 0.5);
        if (!(fx >= 0 && fx <= 1)) throw new ArtError("with on=, at= is a fraction 0..1");
        x = Math.round(gb.x + fx * (gb.w - w));
        const R = gl.raster, tops: number[] = [];
        // footprint: the trunk area for trees, the whole width otherwise
        const f0 = kind === "tree" || kind === "pine" ? x + Math.round(w * 0.4) : x, f1 = kind === "tree" || kind === "pine" ? x + Math.round(w * 0.6) : x + w - 1;
        for (let X = f0; X <= f1; X++) {
          const cx = X - R.x;
          if (cx < 0 || cx >= R.w) continue;
          for (let yy = 0; yy < R.h; yy++) if (R.data[yy * R.w + cx]) { tops.push(R.y + yy); break; }
        }
        if (!tops.length) throw new ArtError(`no ground of "${c.kv.get("on")}" under x=${f0}..${f1}`, { hint: "change at= to a spot above the ground" });
        tops.sort((a, b) => a - b);
        y = tops[tops.length >> 1] + sink - h + 1;
      } else {
        const m = /^\(\s*(-?\d+)\s*,\s*(-?\d+)\s*\)$/.exec(c.kv.get("at") ?? "");
        if (!m) throw new ArtError("make needs at=(x,y) or on=GROUND");
        x = Number(m[1]); y = Number(m[2]);
      }
      const lean = Number(c.kv.get("lean") ?? 0);
      if (!(lean >= -1 && lean <= 1)) throw new ArtError("lean must be -1..1 (sheep: <0 faces left)");
      const ramp = (k: string, d: string) => colorName(ctx.doc, c.kv.get(k) ?? (ctx.doc.palette.ramps.has(d) ? d : (() => { throw new ArtError(`make ${kind} needs ${k}= (no "${d}" ramp in the palette)`); })()));
      const needs: Record<GeneratorKind, string[]> = { tree: ["leaf", "wood"], pine: ["leaf", "wood"], bush: ["leaf"], rock: ["stone"], cloud: ["fill"], cloudbank: ["fill"], cactus: ["leaf"], mountains: ["stone"], mesa: ["stone"], sheep: ["fill", "wood"] };
      const defaults: Record<string, string> = { leaf: "leaf", wood: "wood", stone: "rock", fill: "cloud" };
      const cols: Record<string, string> = { leaf: "", wood: "", stone: "", fill: "" };
      for (const k of needs[kind]) cols[k] = ramp(k, defaults[k]);
      if (kind === "mountains" && c.kv.has("fill")) cols.fill = colorName(ctx.doc, c.kv.get("fill")!);
      const script = generate({ name, kind, x, y, w, h, seed: Number(c.kv.get("seed") ?? nameSeed(name + kind)), lean, light: c.kv.get("light") ?? String(ctx.doc.spec.light ?? "top_left"), leaf: cols.leaf, wood: cols.wood, stone: cols.stone, fill: cols.fill, step: (col, d) => { const pal = ctx.doc.palette; return pal.entry(pal.shift(pal.resolve(col), d))?.name ?? col; } });
      const parsed = parseScript(script);
      if (parsed.errors.length) throw new ArtError(`internal: generator script failed to parse: ${parsed.errors[0].format()}`);
      const parent = ctx.parent;
      const exec = (cmds: Command[], p: number) => {
        for (const cc of cmds) {
          ctx.parent = p;
          runCommand(ctx, cc);
          if (cc.verb === "group" && cc.children) exec(cc.children, (cc as Command & { _groupId?: number })._groupId!);
        }
      };
      try { exec(parsed.commands, parent); } finally { ctx.parent = parent; }
      ctx.info.push(`made ${kind} "${name}" at (${x},${y}) ${w}x${h}; parts: ${script.split("\n").filter((l) => /^\s+shape /.test(l)).map((l) => l.trim().split(/\s+/)[1]).join(", ")}`);
    },
  },
  {
    verb: "mirror", topic: "Nodes",
    syntax: "mirror NAME SOURCE [across=NODE|EXPR] [axis=vertical|horizontal]",
    summary: "Create a live mirrored copy of SOURCE (shape, pixels or group) reflected across a node's center line or a coordinate. Edit SOURCE to change both; edits on the mirror stay on the mirror.",
    keys: { across: "node (its center line) or number/expression for the axis position", axis: "vertical (left↔right, default) or horizontal (top↔bottom)" },
    example: "mirror eye_r eye_l across=head",
    run(ctx, c) {
      const name = need(c, 0, "name"), src = need(c, 1, "source node");
      ctx.doc.find(src);
      const axis = c.kv.get("axis") ?? "vertical";
      if (axis !== "vertical" && axis !== "horizontal") throw new ArtError(`axis must be vertical or horizontal`);
      const props: Record<string, string> = { source: src, axis };
      if (c.kv.has("across")) props.across = c.kv.get("across")!;
      const n = ctx.doc.addNode(ctx.parent, name, "mirror", props, null);
      ctx.created.push(ctx.doc.path(n.id));
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "copy", topic: "Nodes",
    syntax: "copy NAME SOURCE [at=(x,y) | by=(dx,dy) | cell=(col,row)] [recolor=[from=to, ...]]",
    summary: "Make an independent copy of a node (or whole group, effects and hand edits included), optionally somewhere else and in other colors: item tiers, monster variants, team colors, animation frames to edit. recolor swaps palette groups step for step (recolor=[steel=gold]). Unlike mirror, later edits to the source don't change the copy.",
    keys: { at: "(x,y): top-left of the copy", by: "(dx,dy): shift from the source", cell: "(col,row): center it in that cell of a sprite sheet", recolor: "[old=new, ...] palette ramps/colors to swap; a material preset is added by itself" },
    example: "copy sword2 sword by=(16,0) recolor=[steel=gold, leather=red]",
    run(ctx, c) {
      const name = need(c, 0, "name"), doc = ctx.doc, src = nodeArg(ctx, c, 1);
      if (["at", "by", "cell"].filter((k) => c.kv.has(k)).length > 1) throw new ArtError("copy: give one of at=, by=, cell=");
      const inside = new Set([src.id, ...descendants(doc, src.id)]);
      if (inside.has(ctx.parent)) throw new ArtError(`can't copy ${src.name} into itself`);
      const swap = c.kv.has("recolor") ? recolorMap(ctx, c.kv.get("recolor")!) : null;
      const srcPath = doc.path(src.id), box = render(doc).layout.boxes.get(src.id);
      const dup = (s: ArtNode, parent: number, nm: string): ArtNode => {
        const n = doc.addNode(parent, nm, s.kind, { ...s.props }, s.place ? { ...s.place } : null);
        n.effects = s.effects.map((e) => structuredClone(e)); n.overlay = s.overlay.clone(); n.hidden = s.hidden; n.note = s.note;
        for (const k of [...s.children]) dup(doc.get(k), n.id, doc.get(k).name);
        return n;
      };
      const n = dup(src, ctx.parent, name);
      // references by full path into the source now mean the copy's own parts
      const newPath = doc.path(n.id), re = new RegExp(`(^|[^A-Za-z0-9_.])${srcPath.replace(/\./g, "\\.")}\\.`, "g");
      if (src.kind === "group") for (const id of [n.id, ...descendants(doc, n.id)]) {
        const k = doc.get(id), fix = (o: Record<string, unknown>) => { for (const q of Object.keys(o)) if (typeof o[q] === "string") o[q] = (o[q] as string).replace(re, `$1${newPath}.`); };
        fix(k.props); if (k.place) fix(k.place as unknown as Record<string, unknown>); for (const e of k.effects) fix(e as unknown as Record<string, unknown>);
      }
      if (swap) recolorNode(ctx, n, swap);
      doc.touch();
      ctx.created.push(newPath); markChanged(ctx, n.id);
      if (c.kv.has("cell")) {
        if (!box) throw new ArtError(`${src.name} has no resolved position`);
        const [x, y, w, h] = sheetCell(ctx, c.kv.get("cell")!);
        c.kv.set("by", `(${x + Math.floor((w - box.w) / 2) - box.x},${y + Math.floor((h - box.h) / 2) - box.y})`);
      }
      if (c.kv.has("by") || c.kv.has("at")) {
        const mv: Command = { verb: "move", pos: [newPath], kv: new Map(), line: c.line, src: c.src };
        if (c.kv.has("by")) mv.kv.set("by", c.kv.get("by")!);
        else { const [x, y] = parsePixelPoint(doc, c.kv.get("at")!); mv.kv.set("by", `(${x - (box?.x ?? 0)},${y - (box?.y ?? 0)})`); }
        REGISTRY.get("move")!.run(ctx, mv);
      }
    },
  },
  {
    verb: "edit", topic: "Nodes",
    syntax: "edit NAME key=value ...",
    summary: "Change a node's size, colors, points or placement. Giving any placement key replaces the whole placement.",
    keys: { ...FEATURE_KEYS, ...SHAPE_KEYS, x: "left edge in canvas pixels (y= the top edge)", y: "top edge in canvas pixels", recolor: "[steel=gold, red=blue]: swap palette groups in this node, its children and their effects", source: "mirror source", across: "mirror axis", axis: "mirror axis direction" }, flags: ["touching"],
    example: "edit head size=11x9 fill=skin.3\nedit hat above=head gap=0 align=start",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      if (c.kv.has("recolor")) {
        recolorNode(ctx, n, recolorMap(ctx, c.kv.get("recolor")!));
        for (const id of [n.id, ...descendants(ctx.doc, n.id)]) { const q = ctx.doc.get(id); if (q.props.sculpt) resculpt(ctx, q, posedAs(q.props), undefined, true); else if (q.props.portrait) q.props = portraitProps(ctx.doc, q.props).props; }
        ctx.doc.touch(); markChanged(ctx, n.id);
        c.kv.delete("recolor");
        if (!c.kv.size) return;
      }
      if (n.kind === "sprite") {
        const lg = decodeLegend(n.props.legend), big = Math.max(n.props.rows.split("/").length, n.props.rows.indexOf("/")) >= VOLUME_FROM; let hit = false;
        for (const [k, v] of [...c.kv]) if (k.length === 1 && lg.has(k)) { lg.set(k, legendEntry(ctx, n.props.portrait ? isSmall(JSON.parse(n.props.portrait).head) ? smallRamp(ctx, v) : deepRamp(ctx, v, true, true) : n.props.sculpt ? deepRamp(ctx, v, madeLetters(JSON.parse(n.props.sculpt)).has(k)) : v, `${n.name}_${k}`, big)); c.kv.delete(k); hit = true; }
        if (hit && n.props.portrait) { n.props.legend = encodeLegend(lg); n.props = portraitProps(ctx.doc, n.props).props; }
        if (n.props.sculpt && c.kv.has("light")) { lightDir(c.kv.get("light")!); n.props.light = c.kv.get("light")!; hit = true; }
        if (hit) { n.props.legend = encodeLegend(lg); if (n.props.sculpt) resculpt(ctx, n, posedAs(n.props), undefined, true); ctx.doc.touch(); markChanged(ctx, n.id); if (!c.kv.size) return; }
        const ok = new Set([...Object.keys(PLACEMENT_KEYS), "x", "y", "light", "layer", "behind", "in_front_of", "note", "touching"]);
        for (const k of c.kv.keys()) if (!ok.has(k)) throw new ArtError(`edit: "${k}=" doesn't apply to a sprite`, { hint: `redraw it with "sprite ${n.name} ..." (letters you don't mention keep their material), or swap colors with recolor=[old=new]` });
        if (c.kv.has("light")) { lightDir(c.kv.get("light")!); n.props.light = c.kv.get("light")!; }
      }
      if (n.kind === "feature") {
        for (const k of c.kv.keys()) if (!(k in FEATURE_KEYS)) throw new ArtError(`edit: "${k}=" is not a feature key`, { suggestions: suggest(k, Object.keys(FEATURE_KEYS)), hint: `feature keys: ${Object.keys(FEATURE_KEYS).join(", ")}` });
        Object.assign(n.props, featureProps(ctx, c, n.props.feature, true));
        if (c.kv.has("at")) { parseExpr(c.kv.get("at")!); n.place = { mode: "at", at: c.kv.get("at")! }; }
        featureGrid(featureOpts(n));
        ctx.doc.touch(); markChanged(ctx, n.id); return;
      }
      // names in the new values are resolved from where the node lives
      const outer = ctx.parent;
      ctx.parent = n.parent;
      let props: Record<string, string>;
      try { props = nodeProps(ctx, c, n.kind, true); } finally { ctx.parent = outer; }
      for (const k of ["source", "across", "axis"]) if (c.kv.has(k)) props[k] = c.kv.get(k)!;
      if (c.kv.has("note")) n.note = unquote(c.kv.get("note")!);
      Object.assign(n.props, props);
      if (c.kv.has("x") || c.kv.has("y")) {
        const b = render(ctx.doc).layout.boxes.get(n.id);
        for (const k of ["x", "y"]) if (c.kv.has(k) && !Number.isInteger(Number(c.kv.get(k)))) throw new ArtError(`${k}= must be a whole pixel`, { hint: "for an expression use at=(X,Y)" });
        c.kv.set("at", `(${c.kv.get("x") ?? b?.x ?? 0},${c.kv.get("y") ?? b?.y ?? 0})`);
      }
      const place = parsePlacement(c);
      if (place !== undefined) { n.place = place; if (!c.kv.has("offset")) delete n.props.offset; }
      ctx.doc.touch();
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "move", topic: "Nodes",
    syntax: "move NAME by=(dx,dy) | move NAME at=(x,y)",
    summary: "Shift a node. For a group, the shift is applied to the children that aren't placed relative to siblings, so internal relations stay intact.",
    keys: { by: "(dx,dy) in pixels, relative", at: "(x,y): move its top-left corner there" },
    example: "move hero by=(2,0)",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      let by = c.kv.get("by");
      if (!by && c.kv.has("at")) {
        const b = render(ctx.doc).layout.boxes.get(n.id), [x, y] = parsePixelPoint(ctx.doc, c.kv.get("at")!);
        if (!b) throw new ArtError(`${n.name} has no resolved position to move from`);
        by = `(${x - b.x},${y - b.y})`;
      }
      if (!by) throw new ArtError("move needs by=(dx,dy) or at=(x,y)");
      const [dx, dy] = evalPoint(by, () => { throw new ArtError("by= must be numbers like (2,-1)"); });
      const shift = (node: ArtNode, groupMembers: Set<number> | null) => {
        if (node.kind === "group") {
          const members = new Set(descendants(ctx.doc, node.id));
          for (const ch of node.children) shift(ctx.doc.get(ch), members);
          return;
        }
        if (node.kind === "mirror") return; // follows its source and axis
        if (groupMembers && dependsOnAny(ctx.doc, node, groupMembers)) return;
        const cur = node.props.offset ? evalPoint(node.props.offset, () => 0) : [0, 0];
        node.props.offset = `(${cur[0] + dx},${cur[1] + dy})`;
        markChanged(ctx, node.id);
      };
      shift(n, null);
      ctx.doc.touch();
    },
  },
  {
    verb: "delete", topic: "Nodes",
    syntax: "delete NAME [NAME ...] [force=true]",
    summary: "Delete a node (and its children). Refuses if other nodes reference it, unless force=true.",
    keys: { force: "true to delete even if referenced" },
    example: "delete hat",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      const deps = ctx.doc.dependents(n.id).filter((d) => !descendants(ctx.doc, n.id).includes(d));
      if (deps.length && c.kv.get("force") !== "true") throw new ArtError(`${ctx.doc.path(n.id)} is referenced by ${deps.map((d) => ctx.doc.path(d)).join(", ")}`, { hint: "re-place those nodes first, or use force=true" });
      ctx.info.push(`deleted ${ctx.doc.path(n.id)}`);
      ctx.doc.removeNode(n.id);
    },
  },
  {
    verb: "order", topic: "Nodes",
    syntax: "order NAME front|back|forward|backward | order NAME above=OTHER | order NAME below=OTHER",
    summary: "Change drawing order among siblings (later = drawn on top).",
    keys: { above: "sibling to draw just above", below: "sibling to draw just below" },
    example: "order sword front",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      const p = ctx.doc.get(n.parent);
      const arr = p.children.filter((x) => x !== n.id);
      let at = p.children.indexOf(n.id);
      const sib = (key: string) => {
        const o = ctx.doc.find(c.kv.get(key)!);
        if (ctx.doc.get(o).parent !== n.parent) throw new ArtError(`order ${key}= needs a sibling of ${n.name}`);
        return arr.indexOf(o);
      };
      if (c.kv.has("above")) at = sib("above") + 1;
      else if (c.kv.has("below")) at = sib("below");
      else {
        const how = need(c, 1, "front|back|forward|backward");
        at = how === "front" ? arr.length : how === "back" ? 0 : how === "forward" ? Math.min(arr.length, at + 1) : how === "backward" ? Math.max(0, at - 1) : -1;
        if (at < 0) throw new ArtError(`unknown order "${how}"`, { suggestions: suggest(how, ["front", "back", "forward", "backward"]) });
      }
      arr.splice(at, 0, n.id);
      p.children = arr;
      ctx.doc.touch();
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "hide", topic: "Nodes", syntax: "hide NAME", summary: "Hide a node (kept, not rendered).", keys: {}, example: "hide hat",
    run(ctx, c) { const n = nodeArg(ctx, c); n.hidden = true; ctx.doc.touch(); markChanged(ctx, n.id); },
  },
  {
    verb: "show", topic: "Nodes", syntax: "show NAME", summary: "Show a hidden node.", keys: {}, example: "show hat",
    run(ctx, c) { const n = nodeArg(ctx, c); n.hidden = false; ctx.doc.touch(); markChanged(ctx, n.id); },
  },
  {
    verb: "set", topic: "Pixels",
    syntax: "set (x,y)=COLOR ... [in=NODE]",
    summary: "Set individual pixels in canvas coordinates. Each edit is stored on the node that owns that pixel (or in=NODE) and moves with it. Use . to erase. Points may be expressions: (head.center_x,head.top)=o.",
    keys: { in: "store the edits on this node instead of the pixel's owner" },
    example: "set (14,6)=s3 (15,6)=s3 (22,9)=.",
    run(ctx, c) {
      if (!c.pos.length) throw new ArtError("set needs at least one (x,y)=COLOR");
      const edits = c.pos.map((t) => {
        const m = /^(\(.*\))=(\S+)$/.exec(t);
        if (!m) throw new ArtError(`set: "${t}" should look like (x,y)=COLOR`, { hint: "no spaces inside each edit: (14,6)=s3" });
        return { pt: parsePixelPoint(ctx.doc, m[1]), color: ctx.doc.palette.resolve(m[2]) };
      });
      const w = new PixelWriter(ctx.doc, forcedTarget(ctx, c));
      for (const e of edits) w.write(e.pt[0], e.pt[1], e.color);
      finishWriter(ctx, w, c);
    },
  },
  {
    verb: "grid", topic: "Pixels",
    syntax: "grid [at=(x,y)] [in=NODE]\n  ROW\n  ...\nend",
    summary: "Write a block of pixels. Cells are SPACE-SEPARATED palette keys (. = transparent, _ = keep existing). Rows may carry `y:` labels and a column ruler exactly as inspect_region prints them, so you can copy, edit and paste back. Every row must have the same number of cells.",
    keys: { at: "(x,y) canvas position of the first cell (optional when rows have y: labels and a ruler line is present)", in: "store the edits on this node" },
    example: "grid at=(12,6)\n  o  s2 s2 o\n  s2 s3 s3 s2\nend",
    run(ctx, c) {
      const { x0, y0, cells } = gridRows(ctx, c);
      const decoded = cells.map((row) => row.map((t) => (t === "_" ? -1 : ctx.doc.palette.resolve(t))));
      const w = new PixelWriter(ctx.doc, forcedTarget(ctx, c));
      decoded.forEach((row, dy) => row.forEach((v, dx) => { if (v >= 0) w.write(x0 + dx, y0 + dy, v); }));
      finishWriter(ctx, w, c);
    },
  },
  {
    verb: "patch", topic: "Pixels",
    syntax: "patch NODE [at=(x,y)] [stage=shade|final]\n  ROW\n  ...\nend\npatch NODE off",
    summary: "Hand-draw pixels ON a node, stored in the node's own coordinates so they move with it. Unlike grid, a patch is applied inside the node's rendering (stage=shade: after lighting and texture, before outlines; final: after outlines) and its cells may be RELATIVE: +1 / -1 / +2 / -2 move the pixel underneath along its ramp, so the patch follows relighting and recolors. Cells: _ keep, . erase, +N/-N relative, else a palette color. Rows may carry y: labels and a ruler as inspect_region prints them. Patch pixels are never touched by cleanup. Use it for the last 5%: eye shapes, a nostril, a claw, a crease, fixing a stair step.",
    keys: { at: "(x,y) canvas position of the first cell (optional with y: labels + ruler)", stage: "shade (default) or final" },
    example: "patch fox.head at=(43,19)\n  _  o  o  _\n  o  shine o  o\n  -1 o  o  -1\nend",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      if (c.pos[1] === "off") {
        const k = n.effects.filter((e) => e.type === "patch").length;
        n.effects = n.effects.filter((e) => e.type !== "patch");
        ctx.info.push(`removed ${k} patch(es) from ${ctx.doc.path(n.id)}`);
        ctx.doc.touch(); markChanged(ctx, n.id); return;
      }
      if (c.pos.length > 1) throw new ArtError(`patch: unexpected "${c.pos[1]}"`, { hint: "patch NODE at=(x,y) followed by rows and end, or patch NODE off" });
      const stage = c.kv.get("stage") ?? "shade";
      if (stage !== "shade" && stage !== "final") throw new ArtError(`stage must be shade or final, got "${stage}"`);
      const { x0, y0, cells } = gridRows(ctx, c);
      const rows = cells.map((row) => row.map((t) => {
        if (t === "_") return ".";
        if (t === ".") return "x";
        if (t === "+" || t === "-") return t + "1";
        if (/^[+-][1-3]$/.test(t)) return t;
        return colorName(ctx.doc, t) === "none" ? "x" : colorName(ctx.doc, t);
      }));
      const box = render(ctx.doc).layout.boxes.get(n.id);
      if (!box) throw new ArtError(`${ctx.doc.path(n.id)} has no position yet`);
      n.effects.push({ type: "patch", at: [x0 - box.x, y0 - box.y], rows, stage });
      const set = rows.flat().filter((t) => t !== ".").length;
      ctx.info.push(`patched ${set} pixel(s) on ${ctx.doc.path(n.id)} at (${x0},${y0}), stage=${stage}`);
      ctx.pixels += set;
      ctx.doc.touch(); markChanged(ctx, n.id);
    },
  },
  {
    verb: "draw", topic: "Pixels",
    syntax: "draw line|curve|rect|box points=[(x,y),...] color=C [in=NODE]",
    summary: "Paint a pixel-perfect stroke as edits (not a node); rect fills and box outlines the rectangle between two corners. Use shapes for structure and draw for details like strands, cracks or highlights.",
    keys: { points: "[(x,y), ...]", color: "palette color", in: "store edits on this node", tension: "curve tension 0..1" },
    example: "draw curve points=[(10,4),(12,2),(15,3)] color=hair.1",
    run(ctx, c) {
      const kind = need(c, 0, "line, curve, rect or box");
      if (!["line", "curve", "rect", "box"].includes(kind)) throw new ArtError(`draw ${kind}: use line, curve, rect or box`, { hint: "round or lasting shapes: shape NAME ellipse ..." });
      const pts = splitList(c.kv.get("points") ?? "").map((s) => parsePixelPoint(ctx.doc, s) as Pt);
      if (pts.length < 2) throw new ArtError("draw needs points=[(x,y),(x,y),...] with at least 2 points");
      const col = ctx.doc.palette.resolve(c.kv.get("color") ?? (() => { throw new ArtError("draw needs color="); })());
      if (kind === "rect" || kind === "box") {
        if (pts.length !== 2) throw new ArtError(`draw ${kind} takes two opposite corners`);
        const [x0, x1] = [pts[0][0], pts[1][0]].sort((a, b) => a - b), [y0, y1] = [pts[0][1], pts[1][1]].sort((a, b) => a - b);
        const wr = new PixelWriter(ctx.doc, forcedTarget(ctx, c));
        for (let y = Math.max(y0, -1); y <= Math.min(y1, ctx.doc.canvas.h); y++) for (let x = Math.max(x0, -1); x <= Math.min(x1, ctx.doc.canvas.w); x++) if (kind === "rect" || x === x0 || x === x1 || y === y0 || y === y1) wr.write(x, y, col);
        finishWriter(ctx, wr, c); return;
      }
      const px = kind === "curve" ? curvePoints(pts, Number(c.kv.get("tension") ?? 0.5)) : polylinePoints(pts);
      const w = new PixelWriter(ctx.doc, forcedTarget(ctx, c));
      for (const [x, y] of px) w.write(x, y, col);
      finishWriter(ctx, w, c);
    },
  },
  {
    verb: "fill", topic: "Pixels",
    syntax: "fill at=(x,y) color=C [in=NODE]",
    summary: "Flood-fill the 4-connected region of identical color containing (x,y), as edits.",
    keys: { at: "(x,y) seed pixel", color: "palette color", in: "store edits on this node" },
    example: "fill at=(16,20) color=cloth.1",
    run(ctx, c) {
      const [x, y] = parsePixelPoint(ctx.doc, c.kv.get("at") ?? (() => { throw new ArtError("fill needs at=(x,y)"); })());
      const col = ctx.doc.palette.resolve(c.kv.get("color") ?? (() => { throw new ArtError("fill needs color="); })());
      const { w: W, h: H } = ctx.doc.canvas;
      if (x < 0 || y < 0 || x >= W || y >= H) throw new ArtError(`(${x},${y}) is outside the canvas`);
      const r = render(ctx.doc);
      const region = floodRegion(r.canvas.data, W, H, x, y);
      if (region.length > W * H * 0.5 && r.canvas.data[y * W + x] === 0) ctx.warnings.push(`line ${c.line}: filled ${region.length} transparent pixels (background) — was that intended?`);
      const w = new PixelWriter(ctx.doc, forcedTarget(ctx, c));
      for (const i of region) w.write(i % W, Math.floor(i / W), col);
      finishWriter(ctx, w, c);
    },
  },
  {
    verb: "clear", topic: "Pixels",
    syntax: "clear NAME [region=(x0,y0,x1,y1)]",
    summary: "Remove manual pixel edits from a node (all, or within a canvas region), revealing the procedural result again.",
    keys: { region: "(x0,y0)-(x1,y1) inclusive canvas rectangle, written as [(x0,y0),(x1,y1)]" },
    example: "clear hero.head",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      const before = n.overlay.size;
      if (c.kv.has("region")) {
        const [a, b] = splitList(c.kv.get("region")!).map((s) => parsePixelPoint(ctx.doc, s));
        const box = render(ctx.doc).layout.boxes.get(n.id)!;
        n.overlay.clearRect(Math.min(a[0], b[0]) - box.x, Math.min(a[1], b[1]) - box.y, Math.max(a[0], b[0]) - box.x, Math.max(a[1], b[1]) - box.y);
      } else n.overlay.clear();
      ctx.info.push(`cleared ${before - n.overlay.size} edits from ${ctx.doc.path(n.id)}`);
      ctx.doc.touch();
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "outline", topic: "Effects",
    syntax: "outline NAME [color=C] [mode=outer|inner|selective|tinted] [corners=false] [light=top_left] | outline NAME off",
    summary: "Attach a live outline effect. outer: 1px ring outside the form; inner: recolor the form's edge; selective: outer ring that uses a darker shade of the adjacent color on the lit side (sel-out); tinted: every edge pixel takes the darkest tone of the material it borders (soft, colorful). corners=true includes diagonal corner pixels (blockier).",
    keys: { color: "outline color (default: the palette color outline; added if missing)", mode: "outer|inner|selective|tinted (default from style: selective, else outer)", corners: "true to include diagonal corners", light: "light direction for selective mode" },
    example: "outline hero color=outline mode=selective light=top_left",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      if (c.pos[1] === "off") { n.effects = n.effects.filter((e) => e.type !== "outline"); ctx.doc.touch(); markChanged(ctx, n.id); return; }
      const color = outlineColor(ctx, c.kv.get("color"));
      const mode = (c.kv.get("mode") ?? (ctx.doc.style.outline === "selective" ? "selective" : "outer")) as "outer";
      if (!["outer", "inner", "selective", "tinted"].includes(mode)) throw new ArtError(`unknown outline mode "${mode}"`, { suggestions: suggest(mode, ["outer", "inner", "selective", "tinted"]) });
      const light = c.kv.get("light") ?? (ctx.doc.spec.light as string) ?? "top_left";
      lightDir(light);
      const e: Effect = { type: "outline", color, mode, corners: c.kv.get("corners") === "true", light };
      n.effects = [...n.effects.filter((x) => x.type !== "outline"), e];
      ctx.doc.touch();
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "shade", topic: "Effects",
    syntax: "shade NAME [form=dome|cylinder|flat] [axis=vertical|horizontal] [light=top_left] [style=cel|soft] [scope=parts|whole] [strength=1] [highlight=true] [dither=false] | shade NAME off",
    summary: "Attach a live first-pass shading effect that shifts ramp colors up/down their ramp by a form under a directional light. Pick the form per material — do NOT dome everything: dome for round soft forms (heads, fruit, cushions), cylinder for towers/trunks/masts/limbs, flat for planes, signs, buildings faces, backdrops (flat also exempts a part from its group's shading). Foliage and rock get their form from `texture` instead. Refine by hand afterwards; manual edits are never overwritten.",
    keys: { tones: "max tones (2..4; default: the style's)", form: "dome (default) | cylinder | flat", axis: "cylinder axis: vertical (default) or horizontal", light: "top_left|top|top_right|left|right|bottom_*|front or angle in degrees", style: "cel (crisper bands) or soft", scope: "on a group: parts (default; each child is its own form) or whole (the group is one form)", strength: "0.1..3 (how strongly edges turn away)", highlight: "false to skip the highlight band", dither: "true: 50% checker bands at tone transitions; only on forms ≥12px thick (dither suits large, gradual areas)" },
    example: "shade hero light=top_left style=cel",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      if (c.pos[1] === "off") { n.effects = n.effects.filter((e) => e.type !== "shade"); ctx.doc.touch(); markChanged(ctx, n.id); return; }
      const light = c.kv.get("light") ?? (ctx.doc.spec.light as string) ?? "top_left";
      lightDir(light);
      if (n.kind === "sprite") {
        if ([...c.kv.keys()].some((k) => k !== "light")) throw new ArtError(`${n.name} is a sprite: it lights itself from its map`, { hint: "shade NAME light=DIR turns its light; change a letter's finish (r=red:metal) or fix a tone (r=red.3!) for the rest" });
        n.props.light = light; ctx.doc.touch(); markChanged(ctx, n.id); return;
      }
      const style = (c.kv.get("style") ?? "cel") as "cel";
      if (style !== "cel" && style !== "soft") throw new ArtError(`style must be cel or soft`);
      const scope = (c.kv.get("scope") ?? "parts") as "parts";
      if (scope !== "parts" && scope !== "whole") throw new ArtError("scope must be parts or whole");
      const form = (c.kv.get("form") ?? "dome") as "dome";
      if (!["dome", "cylinder", "flat"].includes(form)) throw new ArtError(`unknown shade form "${form}"`, { suggestions: suggest(form, ["dome", "cylinder", "flat"]) });
      const axis = (c.kv.get("axis") ?? "vertical") as "vertical";
      if (axis !== "vertical" && axis !== "horizontal") throw new ArtError("axis must be vertical or horizontal");
      const e: Effect = { type: "shade", light, style, strength: Number(c.kv.get("strength") ?? 1), highlight: c.kv.get("highlight") !== "false", scope, ...(c.kv.get("dither") === "true" ? { dither: true } : {}), ...(form !== "dome" ? { form } : {}), ...((form as string) === "cylinder" && axis !== "vertical" ? { axis } : {}), ...(c.kv.has("tones") ? { tones: Math.max(2, Math.min(4, Number(c.kv.get("tones")))) } : {}) };
      n.effects = [...n.effects.filter((x) => x.type !== "shade"), e];
      ctx.doc.touch();
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "gradient", topic: "Effects",
    syntax: "gradient NAME [from=top] [wave=0] [dither=false|true|graded] [seam=3] [steps=LO..HI] [ease=1] | gradient NAME off",
    summary: "Attach a linear ramp across a node (skies, water, backdrops, light falloff): ramp colors become the ramp step for their position, lightest on the `from` side. Default: clean bands, like professional skies (measured: flat sky colors, interest carried by cloud masses). dither= adds a SHORT seam at each step boundary — a few pixels, never half a band (full-band dithering is what fills a picture with 1px specks; critique measures it). Use instead of shade on flat backdrops.",
    keys: { wave: "0..12 px: each band boundary wanders by its own smooth wave, so big skies/grounds read as streaks instead of ruler-straight stripes (2-4 suits a sky; 0 = straight)", seam: "with dither: seam height in px at each boundary (default 3, 1..8)", from: "side the light comes from: top|bottom|left|right|top_left|... or degrees", dither: "false (default): clean bands; true: a 50% checker seam; graded: a 75/50/25% ordered seam", steps: "limit to ramp steps LO..HI, e.g. 1..3", ease: "band spacing: 1 = equal bands (mechanical on big areas); 1.5-2.5 = bands get narrower away from `from`, like real sky falloff" },
    example: "gradient sky from=bottom dither=true ease=1.8",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      if (c.pos[1] === "off") { n.effects = n.effects.filter((e) => e.type !== "gradient"); ctx.doc.touch(); markChanged(ctx, n.id); return; }
      const from = c.kv.get("from") ?? "top";
      lightDir(from);
      let range: [number, number] | null = null;
      if (c.kv.has("steps")) { const m = /^(\d+)\.\.(\d+)$/.exec(c.kv.get("steps")!); if (!m) throw new ArtError("steps must look like 1..3"); range = [+m[1], +m[2]]; }
      const ease = Number(c.kv.get("ease") ?? 1);
      if (!(ease > 0.2 && ease < 5)) throw new ArtError("ease must be between 0.2 and 5");
      const dv = c.kv.get("dither") ?? "false";
      const seam = Number(c.kv.get("seam") ?? 3);
      if (!(seam >= 1 && seam <= 8)) throw new ArtError("seam must be 1..8 px");
      if (!["true", "false", "graded"].includes(dv)) throw new ArtError("dither must be true, graded or false");
      const wave = Number(c.kv.get("wave") ?? 0);
      if (!(wave >= 0 && wave <= 12)) throw new ArtError("wave must be 0..12 px");
      const e: Effect = { type: "gradient", from, dither: dv !== "false", range, ...(ease !== 1 ? { ease } : {}), ...(dv === "graded" ? { graded: true } : {}), ...(seam !== 3 ? { seam } : {}), ...(wave ? { wave } : {}) };
      n.effects = [...n.effects.filter((x) => x.type !== "gradient"), e];
      ctx.doc.touch();
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "aa", topic: "Effects",
    syntax: "aa NAME [edges=inner|outer|both] [against=COLOR] | aa NAME off",
    summary: "Attach manual-style anti-aliasing: one in-between tone in the notch of each stepped color edge (slopes with runs ≥2; pure 1:1 diagonals are left crisp). Uses the middle ramp step between two tones of one ramp, or the palette color nearest the mix of two materials. inner (default) smooths edges between colors inside the form; outer smooths the silhouette against a known background color (against=). Applied after outline; hand edits are never changed.",
    keys: { edges: "inner (default), outer or both", against: "background color for outer AA (sprites on unknown backgrounds should not get outer AA)" },
    example: "aa hero edges=inner",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      if (c.pos[1] === "off") { n.effects = n.effects.filter((e) => e.type !== "aa"); ctx.doc.touch(); markChanged(ctx, n.id); return; }
      const edges = (c.kv.get("edges") ?? "inner") as "inner";
      if (!["inner", "outer", "both"].includes(edges)) throw new ArtError(`edges must be inner, outer or both`);
      const against = c.kv.get("against");
      if (edges !== "inner" && !against) throw new ArtError("outer AA needs against=COLOR (the background it will be seen on)", { hint: "sprites shown on varying backgrounds usually get no outer AA" });
      const e: Effect = { type: "aa", edges, ...(against ? { against: colorName(ctx.doc, against) } : {}) };
      n.effects = [...n.effects.filter((x) => x.type !== "aa"), e];
      ctx.doc.touch();
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "texture", topic: "Effects",
    syntax: `texture NAME kind=${TEXTURE_KINDS.join("|")} [scale=N] [density=0.5] [seed=N] [light=…] [color=C] [tone=-1] [dir=horizontal|vertical] [tile=true] | texture NAME off [kind=K]`,
    summary: "Attach a material texture built from deliberate clusters (never per-pixel noise), the way pixel artists render materials. foliage: rebuilds a canopy from overlapping lit leaf clumps with a scalloped silhouette and leaf ticks (replaces shading). rock: chiseled flat planes with cracks and pits (replaces shading). bricks/planks/shingles: courses, joints and grain on walls, boards, roofs. waves: crest and trough dashes with perspective (long in front, short at the horizon). craters: maria and lit-rim craters (moons, asteroids). grain: sparse 2-3px clusters (sand, dirt, plaster). grass: tufted blades growing out of the top edge. stars: varied stars over a sky (needs color=). cobble: rounded stones with recesses between them. tile=true makes the node's box one period of a SEAMLESS surface, with whole courses and evenly spread accents: use it for game tiles and any small (8-64 px) surface. Patterns shift tones relative to the current color, so they sit on top of a gradient or shade. Several kinds can stack on one node.",
    keys: { horizon: "GROUND, FLOORS, CEILINGS seen at an angle (cobble, bricks, planks, checker): the canvas row where they would end, at eye height, above the node for a floor and below it for a ceiling. Courses get lower and joints run together toward it. Without it a floor looks like a wall", vanish: "with horizon=: the column where the joints meet (default: the middle)", tones: "max tones for this texture (default: the style's)", kind: TEXTURE_KINDS.join(" | "), scale: "feature size in px (default scales with style detail) (clump radius, facet size, course height, dash length, blade height)", density: "0..1 how much detail (default 0.5)", seed: "random seed (default from the node name)", light: "light direction (default spec light)", color: "stars: star color (a ramp color: dim stars use one step darker)", tone: "grain: step offset of the clusters (-1 darker, 1 lighter)", dir: "planks: horizontal (default) or vertical boards", tile: "true: seamless; the node's box is one period (default true on canvases up to 48 px, and when spec tileable=true and the node covers the canvas)" },
    example: "texture canopy kind=foliage scale=5\ntexture wall kind=bricks scale=4\ntexture sea kind=waves density=0.6\ntexture ground kind=cobble scale=5 tile=true",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      if (c.pos[1] === "off") {
        const k = c.kv.get("kind");
        n.effects = n.effects.filter((e) => e.type !== "texture" || (k !== undefined && e.kind !== k));
        ctx.doc.touch(); markChanged(ctx, n.id); return;
      }
      const kind = c.kv.get("kind") as TextureKind | undefined;
      if (!kind || !(TEXTURE_KINDS as readonly string[]).includes(kind)) throw new ArtError(kind ? `no texture kind "${kind}"` : "texture needs kind=", { suggestions: kind ? suggest(kind, TEXTURE_KINDS) : undefined, hint: `kinds: ${TEXTURE_KINDS.join(", ")}` });
      const scale = Number(c.kv.get("scale") ?? TEXTURE_DEFAULT_SCALE[kind]);
      const density = Number(c.kv.get("density") ?? 0.5);
      if (!(scale >= 1 && scale <= 64)) throw new ArtError("scale must be 1..64");
      if (!(density >= 0 && density <= 1)) throw new ArtError("density must be 0..1");
      const light = c.kv.get("light") ?? (ctx.doc.spec.light as string) ?? "top_left";
      lightDir(light);
      let color = c.kv.get("color");
      if (kind === "stars" && !color) { // the lightest step of the sky's own ramp
        const ramp = String(n.props.fill ?? "").split(".")[0], rp = ctx.doc.palette.ramps.get(ramp);
        if (rp && rp.indices.length > 2) color = `${ramp}.${rp.indices.length - 1}`;
      }
      if (kind === "stars" && !color) throw new ArtError("stars need color=", { hint: "a light ramp color, e.g. color=moon.3" });
      let tile = c.kv.get("tile") === "true";
      if (!c.kv.has("tile")) {
        // small canvases always get the version drawn for small surfaces; leaves and blades keep
        // growing out of a shape's edge unless the node is the whole picture
        const { w: W, h: H } = ctx.doc.canvas, b = render(ctx.doc).layout.boxes.get(n.id);
        const covers = !!b && b.x <= 0 && b.y <= 0 && b.w >= W && b.h >= H;
        tile = (covers && (!!ctx.doc.spec.tileable || (W <= 48 && H <= 48))) || (W <= 48 && H <= 48 && kind !== "grass" && kind !== "foliage");
        // a sheet of tiles: a node that fills one cell exactly is a tile
        const cs = sheetSize(ctx.doc);
        if (cs && b && b.w === cs.w && b.h === cs.h && b.x % cs.w === 0 && b.y % cs.h === 0) tile = true;
      }
      const dir = (c.kv.get("dir") ?? "horizontal") as "horizontal";
      if (dir !== "horizontal" && dir !== "vertical") throw new ArtError("dir must be horizontal or vertical");
      const tones = c.kv.has("tones") ? Number(c.kv.get("tones")) : undefined;
      if (tones !== undefined && !(tones >= 2 && tones <= 4)) throw new ArtError("tones must be 2..4");
      const floor: { horizon?: number; vanish?: number } = {}; for (const k of ["horizon", "vanish"] as const) if (c.kv.has(k)) { floor[k] = Number(c.kv.get(k)); if (Number.isNaN(floor[k])) throw new ArtError(`${k}= is a canvas ${k === "horizon" ? "row" : "column"}`); }
      if (floor.vanish !== undefined && floor.horizon === undefined) throw new ArtError("vanish= needs horizon=", { hint: "horizon=Y is the canvas row where the ground would end (eye height), vanish=X the column where its joints meet" });
      if (floor.horizon !== undefined && !FLOOR_KINDS.includes(kind)) throw new ArtError(`horizon= works with ${FLOOR_KINDS.join(", ")}`, { hint: "ground seen at an angle: its courses get lower toward that row" });
      const e: Effect = { type: "texture", kind, scale, ...(c.kv.has("scale") ? {} : { scaleAuto: true }), ...(tones ? { tones } : {}), density, seed: Number(c.kv.get("seed") ?? nameSeed(n.name + kind)), light, ...(color ? { color: colorName(ctx.doc, color) } : {}), ...(c.kv.has("tone") ? { tone: Math.max(-2, Math.min(2, Number(c.kv.get("tone")))) } : {}), ...(dir !== "horizontal" ? { dir } : {}), ...(tile || kind === "cobble" ? { tile: true } : {}), ...floor };
      n.effects = [...n.effects.filter((x) => x.type !== "texture" || x.kind !== kind), e];
      ctx.doc.touch();
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "reflect", topic: "Effects",
    syntax: "reflect NAME source=NODE|scene [exclude=[a,b]] [line=Y] [style=mirror|column|wet] [mix=0.5] [wobble=2] [gaps=0.3] [seed=N] | reflect NAME off [source=NODE]",
    summary: "Reflect another node in this node (water). mirror: a flipped copy about canvas row `line` (default: this node's top), rippled sideways and broken into lines; column: a broken column of horizontal dashes under the source, widening toward the viewer (moon, sun, lamps); wet: still water, wet stone and polished floors, in whole runs of the source's own colors, darker steps of its ramps. For the other two colors are the palette color nearest the mix of source and water, so reflections take the water's hue. Live: moving the source moves its reflection. source=scene reflects EVERY object in front of the water (except layer=sky and exclude=), each about its own waterline — where it stands in the water or on the ground it stands on — and only what is visible of it, so occlusion and layering carry into the reflection.",
    keys: { exclude: "with source=scene: [node, ...] to leave out (e.g. objects behind a sandbar)", source: "node to reflect, or scene for everything in front of the water", line: "waterline canvas row (default: top of this node)", style: "mirror (default), column or wet", mix: "0..1 share of the water color (default 0.5; more = fainter)", wobble: "max sideways ripple in px (default 2)", gaps: "0..1 share of rows that drop out (default 0.3)", seed: "random seed" },
    example: "reflect sea source=lighthouse\nreflect sea source=moon style=column mix=0.35",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      if (c.pos[1] === "off") {
        const src = c.kv.get("source");
        n.effects = n.effects.filter((e) => e.type !== "reflect" || (src !== undefined && e.source !== src));
        ctx.doc.touch(); markChanged(ctx, n.id); return;
      }
      const source = c.kv.get("source");
      if (!source) throw new ArtError("reflect needs source=NODE");
      const sid = source === "scene" ? -1 : ctx.doc.find(source);
      if (sid === n.id) throw new ArtError("a node can't reflect itself");
      const exclude = c.kv.has("exclude") ? splitList(c.kv.get("exclude")!).map((x) => ctx.doc.path(ctx.doc.find(x))) : undefined;
      if (exclude && sid !== -1) throw new ArtError("exclude= only goes with source=scene");
      const box = render(ctx.doc).layout.boxes.get(n.id);
      const line = c.kv.has("line") ? Math.round(Number(c.kv.get("line"))) : box ? box.y : 0;
      if (!Number.isFinite(line)) throw new ArtError("line must be a canvas row number");
      const style = (c.kv.get("style") ?? "mirror") as "mirror";
      if (!["mirror", "column", "wet"].includes(style)) throw new ArtError("style must be mirror, column or wet");
      const num = (k: string, d: number, lo: number, hi: number) => { const v = Number(c.kv.get(k) ?? d); if (!(v >= lo && v <= hi)) throw new ArtError(`${k} must be ${lo}..${hi}`); return v; };
      const e: Effect = { type: "reflect", source: sid === -1 ? "scene" : ctx.doc.path(sid), ...(exclude ? { exclude } : {}), line, style, mix: num("mix", 0.5, 0, 1), wobble: num("wobble", 2, 0, 16), gaps: num("gaps", 0.3, 0, 0.9), seed: Number(c.kv.get("seed") ?? nameSeed(source)) };
      n.effects = [...n.effects.filter((x) => x.type !== "reflect" || x.source !== e.source), e];
      ctx.doc.touch();
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "glow", topic: "Effects",
    syntax: "glow NAME source=NODE [mode=radial|area] [radius=R] [strength=1] [color=C] [fade=top|bottom|left|right] | glow NAME off [source=NODE]",
    summary: "Light this node's tones up around another node: moonlight in the sky around the moon, a lamp's halo, window light spilling onto a wall or the ground. Shifts ramp colors up by up to `strength` steps at the source's center, falling to 0 at `radius`, with checker bands at the steps. Apply it to the BACKDROP, not the light source. mode=area lights the backdrop inside the source's silhouette instead (beams, light pools): draw the beam as a shape, hide it, and glow the backdrop with it.",
    keys: { source: "the light source node, or SCULPT.JOINT for a lamp that is part of a sculpt (or, for mode=area, the hidden shape of the light)", mode: "radial (default): falls off with distance; area: fills the source's silhouette", radius: "reach in px from the source's center (default 2x its size)", strength: "steps of brightening at the center (default 1); with color=, the mix amount 0.2..1", color: "colored light: mix the backdrop toward this color (always landing on existing palette colors) instead of stepping its own ramp up — aurora, colored lanterns, a warm sun halo", fade: "mode=area: the light fades out toward this side of the source shape (aurora curtains: fade=top)" },
    example: "glow sky source=moon radius=50 strength=2\nglow sky source=curtain mode=area color=aurora.2 strength=0.8 fade=top",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      if (c.pos[1] === "off") {
        const src = c.kv.get("source");
        n.effects = n.effects.filter((e) => e.type !== "glow" || (src !== undefined && e.source !== src && `${e.source}.${e.joint}` !== src));
        ctx.doc.touch(); markChanged(ctx, n.id); return;
      }
      const source = c.kv.get("source");
      if (!source) throw new ArtError("glow needs source=NODE", { hint: "the light that brightens this node, e.g. glow wall source=lamp radius=8. To make a thing itself glow in a sprite use the :glow finish" });
      let joint: string | undefined; const jm = /^(.+)\.([a-z_][a-z0-9_]*)$/i.exec(source); if (jm && ctx.doc.tryFind(source) === null) { const h = ctx.doc.tryFind(jm[1]), md = typeof h === "number" ? readSculpt(ctx.doc.get(h).props) : null; if (md) { joint = jm[2].toLowerCase(); if (!md.joints.some((q) => q.name === joint || q.name === `${joint}_l`)) throw new ArtError(`${jm[1]} has no joint "${jm[2]}"`, { hint: `joints: ${md.joints.map((q) => q.name).slice(0, 20).join(", ")}` }); } }
      const sid = ctx.doc.find(joint ? jm![1] : source);
      if (sid === n.id) throw new ArtError("a node can't glow on itself; apply glow to the backdrop around it");
      const sb = render(ctx.doc).layout.boxes.get(sid);
      const radius = Number(c.kv.get("radius") ?? (joint ? 24 : sb ? Math.max(sb.w, sb.h) * 2 : 16));
      const strength = Number(c.kv.get("strength") ?? 1);
      if (!(radius >= 1 && radius <= 4096)) throw new ArtError("radius must be 1..4096");
      if (!(strength >= 0.2 && strength <= 4)) throw new ArtError("strength must be 0.2..4");
      const mode = (c.kv.get("mode") ?? "radial") as "radial";
      if (mode !== "radial" && mode !== "area") throw new ArtError("mode must be radial or area");
      const color = c.kv.has("color") ? colorName(ctx.doc, c.kv.get("color")!) : undefined;
      const fade = c.kv.get("fade") as "top" | undefined;
      if (fade && !["top", "bottom", "left", "right"].includes(fade)) throw new ArtError("fade must be top|bottom|left|right");
      if (fade && ((mode as string) !== "area" || !color)) throw new ArtError("fade= works with mode=area and color=");
      const e: Effect = { type: "glow", source: ctx.doc.path(sid), ...(joint ? { joint } : {}), radius, strength, ...(mode !== "radial" ? { mode } : {}), ...(color ? { color } : {}), ...(fade ? { fade } : {}) };
      if (mode === "radial" && !color && !joint && strength <= 1) ctx.info.push(`glow strength=${strength} only shows right beside the middle of ${source}: 2 lifts a ring by one step and its center by two`);
      n.effects = [...n.effects.filter((x) => x.type !== "glow" || x.source !== e.source || x.joint !== e.joint), e];
      ctx.doc.touch();
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "style", topic: "Document",
    syntax: "style [preset=flat|cel|rendered] [tones=2..4] [detail=N] [projection=front|three_quarter] [outline=none|dark|selective] [leaf_ticks=true] [cleanup=true] [separation=true]",
    summary: "Set the scene's rendering style so every object is drawn at the same level of rendering — the fix for a 2D bridge next to a 3D rock next to an even rounder tree. Effects take their defaults from it: shade and texture never use more than `tones` tones, texture feature sizes scale with `detail`, wraps curve only in three_quarter, outline's default mode follows `outline`. cleanup removes stray single pixels per object; separation darkens an object's edge where it overlaps something of nearly the same value. Pick the preset FIRST; `critique` then flags objects rendered outside it. With no keys, reports the current style.",
    keys: { preset: "flat (2 tones, chunky, outlined) | cel (3 tones) | rendered (4 tones, 3/4 view)", tones: "max tones per material 2..4", detail: "texture feature-size multiplier (1 = default; bigger = chunkier)", projection: "front (flat-on faces) or three_quarter (bands curve around round forms)", outline: "none | dark | selective (default outline mode)", leaf_ticks: "true/false: single-pixel leaf highlights in foliage", cleanup: "true/false: automatic stray-pixel cleanup per object", separation: "true/false: edge darkening between overlapping same-value objects" },
    example: "style preset=cel\nstyle preset=flat detail=2",
    run(ctx, c) {
      const d = ctx.doc;
      if (c.kv.size === 0) { ctx.info.push("style " + JSON.stringify(d.style)); return; }
      let st = { ...d.style };
      const p = c.kv.get("preset");
      if (p !== undefined) {
        if (!(p in STYLE_PRESETS) && p !== "default") throw new ArtError(`unknown style preset "${p}"`, { suggestions: suggest(p, Object.keys(STYLE_PRESETS)), hint: `presets: ${Object.keys(STYLE_PRESETS).join(", ")}` });
        st = { ...(p === "default" ? DEFAULT_STYLE : STYLE_PRESETS[p]) };
      }
      const bool = (k: string) => { const v = c.kv.get(k)!; if (v !== "true" && v !== "false") throw new ArtError(`${k} must be true or false`); return v === "true"; };
      if (c.kv.has("tones")) { const t = Number(c.kv.get("tones")); if (![2, 3, 4].includes(t)) throw new ArtError("tones must be 2, 3 or 4"); st.tones = t; }
      if (c.kv.has("detail")) { const v = Number(c.kv.get("detail")); if (!(v >= 0.5 && v <= 4)) throw new ArtError("detail must be 0.5..4"); st.detail = v; }
      if (c.kv.has("projection")) { const v = c.kv.get("projection")!; if (v !== "front" && v !== "three_quarter") throw new ArtError("projection must be front or three_quarter"); st.projection = v; }
      if (c.kv.has("outline")) { const v = c.kv.get("outline")!; if (!["none", "dark", "selective"].includes(v)) throw new ArtError("outline must be none, dark or selective"); st.outline = v as "none"; }
      if (c.kv.has("leaf_ticks")) st.leafTicks = bool("leaf_ticks");
      if (c.kv.has("cleanup")) st.cleanup = bool("cleanup");
      if (c.kv.has("separation")) st.separation = bool("separation");
      const overrides = [...c.kv.keys()].some((k) => k !== "preset");
      st.preset = (p ?? st.preset.replace(/\+$/, "")) + (overrides ? "+" : "");
      d.style = st;
      d.touch();
      ctx.info.push("style " + JSON.stringify(st));
    },
  },
  {
    verb: "wrap", topic: "Effects",
    syntax: "wrap NAME rows=A..B color=C [curve=N] | wrap NAME off [rows=A..B]",
    summary: "Paint a band around a shape — stripes on a lighthouse, a belt, a gallery rail, the rings of a barrel — clipped to its silhouette, rows counted from the shape's top. The band follows the outline exactly (no stray pixels at tapered edges); curve=N sags it N px at the middle for a 3/4 view (default from style projection: front 0). Shading and texture run on top, so the band is shaded with the form.",
    keys: { rows: "A..B rows from the top of the shape (inclusive)", color: "band color (a ramp color; shading shifts it)", curve: "sag in px at the middle (0 = straight)" },
    example: "wrap tower rows=8..13 color=red.2\nwrap barrel rows=2..3 color=iron.1 curve=1",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      const rr = (v: string) => { const m = /^(-?\d+)\.\.(-?\d+)$/.exec(v); if (!m) throw new ArtError("rows must be A..B, e.g. rows=8..13"); const a = Number(m[1]), b = Number(m[2]); if (b < a) throw new ArtError("rows A..B needs A <= B"); return [a, b] as [number, number]; };
      if (c.pos[1] === "off") {
        const r = c.kv.has("rows") ? rr(c.kv.get("rows")!) : null;
        n.effects = n.effects.filter((e) => e.type !== "wrap" || (r !== null && (e.rows[0] !== r[0] || e.rows[1] !== r[1])));
        ctx.doc.touch(); markChanged(ctx, n.id); return;
      }
      const rows = rr(c.kv.get("rows") ?? (() => { throw new ArtError("wrap needs rows=A..B"); })());
      const color = colorName(ctx.doc, c.kv.get("color") ?? (() => { throw new ArtError("wrap needs color="); })());
      const curve = c.kv.has("curve") ? Number(c.kv.get("curve")) : undefined;
      if (curve !== undefined && !(curve >= 0 && curve <= 64)) throw new ArtError("curve must be 0..64");
      const e: Effect = { type: "wrap", rows, color, ...(curve !== undefined ? { curve } : {}) };
      n.effects = [...n.effects.filter((x) => x.type !== "wrap" || x.rows[0] !== rows[0] || x.rows[1] !== rows[1]), e];
      ctx.doc.touch();
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "contact", topic: "Effects",
    syntax: "contact NAME on=GROUND [style=foam|shadow] [color=C] [size=2] [seed=N] | contact NAME off",
    summary: "Mark where this object meets the ground or water, under its actual visible foot: style=foam draws a broken foam line on the water (needs color=), shadow darkens the ground one step. Computed from the rendered scene, so it follows the object when it moves and never floats.",
    keys: { on: "the ground or water node", style: "foam (default when color= is given) or shadow", color: "foam color", size: "rows below the foot (default 2 for foam, 1 for shadow)", seed: "random seed for the breaks" },
    example: "contact rock on=sea color=foam.2\ncontact cottage on=beach style=shadow",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      if (c.pos[1] === "off") { n.effects = n.effects.filter((e) => e.type !== "contact"); ctx.doc.touch(); markChanged(ctx, n.id); return; }
      const on = c.kv.get("on");
      if (!on) throw new ArtError("contact needs on=GROUND");
      const gid = ctx.doc.find(on);
      if (gid === n.id) throw new ArtError("an object can't stand on itself");
      const style = (c.kv.get("style") ?? (c.kv.has("color") ? "foam" : "shadow")) as "foam";
      if (style !== "foam" && style !== "shadow") throw new ArtError("style must be foam or shadow");
      if (style === "foam" && !c.kv.has("color")) throw new ArtError("foam needs color=");
      const size = Number(c.kv.get("size") ?? (style === "foam" ? 2 : 1));
      if (!(size >= 1 && size <= 16)) throw new ArtError("size must be 1..16");
      const e: Effect = { type: "contact", on: ctx.doc.path(gid), style, ...(c.kv.has("color") ? { color: colorName(ctx.doc, c.kv.get("color")!) } : {}), size, seed: Number(c.kv.get("seed") ?? nameSeed(n.name + "contact")) };
      n.effects = [...n.effects.filter((x) => x.type !== "contact" || x.on !== e.on), e];
      ctx.doc.touch();
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "haze", topic: "Effects",
    syntax: "haze LAYER amount=0.4 color=C | haze LAYER off",
    summary: "Atmospheric perspective for a depth layer (far, mid, ...): every pixel of objects on that layer mixes toward `color` (usually a light sky tone near the horizon) by `amount`, landing on existing palette colors. Far things get lighter, cooler and lower in contrast, which is what makes them read as distant. Typical: haze far amount=0.45, haze mid amount=0.15.",
    keys: { amount: "0.05..0.9 how far colors move toward the haze color", color: "the haze color (a sky step near the horizon)" },
    example: "haze far amount=0.45 color=sky.3",
    run(ctx, c) {
      const layer = need(c, 0, "layer");
      if (!(LAYERS as readonly string[]).includes(layer)) throw new ArtError(`unknown layer "${layer}"`, { suggestions: suggest(layer, [...LAYERS]) });
      const d = ctx.doc;
      if (c.pos[1] === "off") { d.haze = d.haze.filter((h) => h.layer !== layer); d.touch(); return; }
      const amount = Number(c.kv.get("amount") ?? 0.4);
      if (!(amount >= 0.05 && amount <= 0.9)) throw new ArtError("amount must be 0.05..0.9");
      const color = colorName(d, c.kv.get("color") ?? (() => { throw new ArtError("haze needs color= (a sky tone near the horizon)", { hint: `e.g. haze ${layer} amount=0.4 color=sky.3` }); })());
      d.haze = [...d.haze.filter((h) => h.layer !== layer), { layer, amount, color }];
      d.touch();
    },
  },
  {
    verb: "light", topic: "Effects",
    syntax: "light NAME sun dir=right [elevation=low|mid|high] [color=C] [rim=auto] [sky=1] [strength=0.6] [shadow=1 ground=[a,b]] [backlit=0] [exclude=[...]] | light NAME point source=NODE [radius=48] [color=C] [rim=1] [strength=0.7] | light NAME off",
    summary: "A SCENE light: it lights every object at once, so the light tells one story. Objects get a rim of the light's color on the edges that face it (on the lit side the dark outline turns into a lit tone, like a selective outline). sun: elevation=low is sunset/sunrise light — it rims vertical faces and casts long shadows across the ground= nodes; backlit=1 darkens everything outside the rim (sun behind the subject, near-silhouettes). point: a candle, lamp or fire node lights the edges facing it, fading out at radius. Backdrops (over 35% of the canvas) and grounds aren't rimmed. Without a scene light, objects facing a sunset look lit at noon.",
    keys: { sky: "sun: steps of skylight kept on top-facing surfaces (default 1 when backlit): the tops of mesas, roofs and rocks stay lighter than their backlit faces, which keeps the form", rim: "rim width in px, or auto (default: 1px on small objects up to 3px on big ones)", dir: "sun: where the light comes FROM (left, right, top_left, top_right, top)", elevation: "sun: low (long shadows, side rims) | mid | high", source: "point: the light node", radius: "point: reach in px (default 48)", color: "rim color (default: a ramp step lighter)", strength: "0..1 share of the light color in the rim (default 0.6)", shadow: "sun: steps darker in cast shadows (default 1 when ground= is given)", ground: "[node, ...] that receive cast shadows", backlit: "steps darker outside the rim (0..2)", exclude: "[node, ...] not lit" },
    example: "light sunset sun dir=right elevation=low color=sun.1 ground=[desert] backlit=1\nlight candle point source=candle.flame radius=70 color=flame.2",
    run(ctx, c) {
      const name = need(c, 0, "name");
      const d = ctx.doc;
      if (c.pos[1] === "off") { d.lights = d.lights.filter((l) => l.name !== name); d.touch(); return; }
      const kind = c.pos[1] as "sun" | "point";
      if (kind !== "sun" && kind !== "point") throw new ArtError("light NAME sun|point ...", { hint: "e.g. light sunset sun dir=right elevation=low" });
      const num = (k: string, def: number, lo: number, hi: number) => { const v = Number(c.kv.get(k) ?? def); if (!(v >= lo && v <= hi)) throw new ArtError(`${k} must be ${lo}..${hi}`); return v; };
      const list = (k: string) => c.kv.has(k) ? splitList(c.kv.get(k)!).map((x) => d.path(d.find(x))) : undefined;
      const lt: import("../core/document.js").SceneLight = { name, kind, rim: c.kv.get("rim") === "auto" || !c.kv.has("rim") ? 0 : num("rim", 1, 1, 4), strength: num("strength", kind === "point" ? 0.7 : 0.6, 0, 1), shadow: 0, backlit: num("backlit", 0, 0, 2) };
      if (c.kv.has("color")) lt.color = colorName(d, c.kv.get("color")!);
      const ex = list("exclude"); if (ex) lt.exclude = ex;
      if (kind === "sun") {
        lt.dir = c.kv.get("dir") ?? String(d.spec.light ?? "top_left");
        if (!["left", "right", "top", "top_left", "top_right"].includes(lt.dir)) throw new ArtError("sun dir must be left, right, top, top_left or top_right");
        const el = c.kv.get("elevation") ?? "mid";
        if (!["low", "mid", "high"].includes(el)) throw new ArtError("elevation must be low, mid or high");
        lt.elevation = el as "low";
        const g = list("ground"); if (g) { lt.ground = g; lt.shadow = num("shadow", 1, 0, 3); }
        const sky = num("sky", lt.backlit > 0 ? 1 : 0, 0, 2); if (sky) lt.sky = sky;
      } else {
        const src = c.kv.get("source");
        if (!src) throw new ArtError("a point light needs source=NODE (the flame, lamp or fire)");
        lt.source = d.path(d.find(src));
        lt.radius = num("radius", 48, 2, 4096);
      }
      d.lights = [...d.lights.filter((l) => l.name !== name), lt];
      d.touch();
      ctx.info.push(`light ${name}: ${kind}`);
    },
  },
  {
    verb: "marks", topic: "Effects",
    syntax: `marks NAME glyph=${MARK_GLYPHS.join("|")} [density=0.5] [size=3] [flow=along|across|down|(dx,dy)] [zone=terminator|shadow|light|even] [jitter=0.5] [tone=-1|color=C] [tufts=true] [seed=] | marks NAME off`,
    summary: "Distribute marks over a node the way a pixel artist places them: fur strokes, feather chevrons, scales, spots, cracks, stipple, stripes. Never on a grid (Poisson-disk spacing, jittered size and angle), oriented by a flow (along the silhouette, across it, or a direction), and gathered where the light turns (zone=terminator, the default), thinner in the highlight. Marks are one ramp step darker than the pixel under them (tone=-1) so they follow shading. tufts=true notches the silhouette on the shadow side (fur, feathers). Several marks effects may stack.",
    keys: { glyph: MARK_GLYPHS.join(" | "), density: "0..1 (default 0.5)", size: "glyph size in px (default 3)", flow: "along (default: lying along the form), across, down, up, left, right, down_left, down_right or (dx,dy)", zone: "terminator (default) | shadow | light | even", jitter: "0..1 variation of spacing and angle (default 0.5)", tone: "ramp steps relative to the pixel under each mark (default -1)", color: "absolute palette color instead of a relative tone", tufts: "true: notch the silhouette on the shadow side", light: "where the light comes from (default: spec light, else top_left)", seed: "random seed (default from the name)" },
    example: "marks owl.chest glyph=feather size=3 density=0.6 zone=even\nmarks fox.tail glyph=fur size=2 tufts=true",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      if (c.pos[1] === "off") { n.effects = n.effects.filter((e) => e.type !== "marks"); ctx.doc.touch(); markChanged(ctx, n.id); return; }
      const glyph = c.kv.get("glyph") ?? (() => { throw new ArtError(`marks needs glyph= (${MARK_GLYPHS.join(", ")})`); })();
      if (!(MARK_GLYPHS as readonly string[]).includes(glyph)) throw new ArtError(`unknown glyph "${glyph}"`, { suggestions: suggest(glyph, MARK_GLYPHS), hint: `glyphs: ${MARK_GLYPHS.join(", ")}` });
      const zone = c.kv.get("zone") ?? "terminator";
      if (!(MARK_ZONES as readonly string[]).includes(zone)) throw new ArtError(`unknown zone "${zone}"`, { suggestions: suggest(zone, MARK_ZONES) });
      const num = (k: string, d: number, lo: number, hi: number) => { const v = Number(c.kv.get(k) ?? d); if (!(v >= lo && v <= hi)) throw new ArtError(`${k} must be ${lo}..${hi}`); return v; };
      const flow = c.kv.get("flow") ?? "along";
      parseFlow(flow);
      const light = c.kv.get("light") ?? ctx.doc.spec.light ?? "top_left";
      lightDir(light);
      const e: Effect = { type: "marks", glyph, density: num("density", 0.5, 0, 1), size: num("size", 3, 1, 12), flow, zone, jitter: num("jitter", 0.5, 0, 1), seed: num("seed", nameSeed(n.name + glyph), 0, 2 ** 31), tone: num("tone", -1, -3, 3), light, tufts: c.kv.get("tufts") === "true" };
      if (c.kv.has("color")) e.color = colorName(ctx.doc, c.kv.get("color")!);
      n.effects.push(e);
      ctx.doc.touch(); markChanged(ctx, n.id);
    },
  },
  {
    verb: "figure", topic: "Effects",
    syntax: "figure GROUP [light=top_left] [tones=] [shadow=1] [occlusion=true] [contact=auto|none|outline] [unit=3] | figure GROUP off",
    summary: "Light a group as ONE body with volume, instead of shading each part as its own ball: parts are inflated from their silhouettes and raised by their depth= (steps toward the viewer), so the light follows anatomy; higher parts cast shadow on what is behind them (the head on the chest); where a nearer part meets a farther one the farther one darkens and gets a 1 px contact line, open on the lit side (this separates a near leg from a far leg). Parts with clip= or decal=true are markings that ride on the part under them. Replaces per-part `shade` on the group; parts with their own shade or foliage/rock texture keep it.",
    keys: { light: "where the light comes from (default: spec light, else top_left)", tones: "tones per material (default: the style's)", shadow: "steps darker in cast shadow (0 = none, default 1)", occlusion: "true (default): farther parts darken where nearer parts meet them", contact: "auto (default): contact lines a few steps darker on the farther part; outline: in the outline color; none", outline: "color for contact=outline (default: the palette color named outline)", unit: "px per depth step (default 3)" },
    example: "edit fox.leg depth=2\nedit fox.leg_far depth=-2\nedit fox.head depth=1\nfigure fox light=top_left",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      if (n.kind !== "group") throw new ArtError("figure works on a group: its children are the body's parts");
      n.effects = n.effects.filter((e) => e.type !== "figure");
      if (c.pos[1] === "off") { ctx.doc.touch(); markChanged(ctx, n.id); return; }
      const light = c.kv.get("light") ?? ctx.doc.spec.light ?? "top_left";
      lightDir(light);
      const contact = c.kv.get("contact") ?? "auto";
      if (!["auto", "none", "outline"].includes(contact)) throw new ArtError("contact must be auto, none or outline");
      const num = (k: string, d: number, lo: number, hi: number) => { const v = Number(c.kv.get(k) ?? d); if (!(v >= lo && v <= hi)) throw new ArtError(`${k} must be ${lo}..${hi}`); return v; };
      const e: Effect = { type: "figure", light, shadow: num("shadow", 1, 0, 2), occlusion: (c.kv.get("occlusion") ?? "true") !== "false", contact: contact as "auto", unit: num("unit", 3, 1, 12) };
      if (c.kv.has("tones")) e.tones = num("tones", 3, 2, 4);
      if (c.kv.has("outline")) e.outline = colorName(ctx.doc, c.kv.get("outline")!);
      n.effects.push(e);
      // a group-level per-part shade would light the parts a second time
      const had = n.effects.some((x) => x.type === "shade");
      n.effects = n.effects.filter((x) => x.type !== "shade");
      if (had) ctx.info.push(`removed the group's shade effect: the figure lights ${ctx.doc.path(n.id)} now`);
      ctx.doc.touch(); markChanged(ctx, n.id);
    },
  },
  {
    verb: "glass", topic: "Effects",
    syntax: "glass NAME [level=0.6] [color=C] [shine=C] [clear=0.35] [bubbles=0.5] [light=DIR] | glass NAME off",
    summary: "Render a shape as a glass vessel holding liquid (potions, bottles, jars, lanterns). The shape's fill is the LIQUID: above `level` (share filled from the bottom) the empty glass is see-through — it shows the wall behind it, tinted toward `color` — with thin light edges and a shine line up the lit side of the neck; the liquid's surface gets a lighter meniscus; bubbles dot the liquid; a sharp 2-3 px highlight (`shine`) sits on the lit shoulder of the widest part; reflected light brightens the far lower edge. Labels (other ramps, e.g. wraps) are left alone. Shade the bottle with form=dome first for a round bulb.",
    keys: { level: "0..1 share of the vessel filled with liquid (default 0.6)", clear: "0..1: the empty glass shows what is behind it, mixed this far toward `color` (default 0.35); 0 = opaque dark glass", color: "empty-glass tint (a dark, cool color)", shine: "specular color (the lightest color you have)", bubbles: "0..1 how many bubbles in the liquid (default 0.5)", light: "light direction (default spec light)" },
    example: "glass bottles.flask level=0.55 color=glass.0 shine=white",
    run(ctx, c) {
      const n = nodeArg(ctx, c);
      if (c.pos[1] === "off") { n.effects = n.effects.filter((e) => e.type !== "glass"); ctx.doc.touch(); markChanged(ctx, n.id); return; }
      if (!n.props.fill) throw new ArtError(`${n.name} needs a fill (the liquid color) for glass`);
      const level = Number(c.kv.get("level") ?? 0.6);
      if (!(level >= 0 && level <= 1)) throw new ArtError("level must be 0..1");
      const color = colorName(ctx.doc, c.kv.get("color") ?? materialColor(ctx, "glass.1"));
      const shine = colorName(ctx.doc, c.kv.get("shine") ?? materialColor(ctx, "white.3"));
      const bubbles = Number(c.kv.get("bubbles") ?? 0.5);
      if (!(bubbles >= 0 && bubbles <= 1)) throw new ArtError("bubbles must be 0..1");
      const light = c.kv.get("light") ?? String(ctx.doc.spec.light ?? "top_left");
      lightDir(light);
      const clear = Number(c.kv.get("clear") ?? 0.35);
      if (!(clear >= 0 && clear <= 1)) throw new ArtError("clear must be 0..1");
      const e: Effect = { type: "glass", level, color, shine, bubbles, light, seed: nameSeed(n.name + "glass"), ...(clear ? { clear } : {}) };
      n.effects = [...n.effects.filter((x) => x.type !== "glass"), e];
      ctx.doc.touch();
      markChanged(ctx, n.id);
    },
  },
  {
    verb: "spec", topic: "Document",
    syntax: "spec key=value ...",
    summary: "Record the brief and your plan (help design): idea, shape, focus, values; view kind=read holds the picture against them. critique checks subject, size, palette_max, light, style, parts=[a,b,...], must_read_at.",
    keys: { subject: "what this is", idea: "one sentence: what makes it this one and no other", shape: "its family of shapes", focus: "the one place to look at first", values: "which area is dark, middle, light", variant_of: "NAME of the creature this is meant to be a recolor of", size: "WxH target", palette_max: "maximum colors used", light: "light direction", style: "style notes", parts: "[part, part, ...] node names that must exist", must_read_at: "e.g. 1x", cell: "WxH of one cell when the canvas is a sprite sheet (default 16x16)", tileable: "true for a tile: edges are checked for seams", background: "expected background (for contrast checks)" },
    example: 'spec subject="knight, idle, facing right" palette_max=16 light=top_left parts=[helmet,sword,shield]',
    run(ctx, c) {
      for (const [k, v] of c.kv) {
        if (k === "parts") ctx.doc.spec.parts = splitList(v).map(unquote);
        else if (k === "palette_max") ctx.doc.spec.palette_max = Number(v);
        else if (k === "tileable") { if (v === "true") ctx.doc.spec.tileable = true; else delete ctx.doc.spec.tileable; }
        else ctx.doc.spec[k] = unquote(v);
      }
      if (ctx.doc.spec.light) lightDir(String(ctx.doc.spec.light));
      ctx.doc.touch();
      ctx.info.push("spec updated");
    },
  },
  {
    verb: "plan", topic: "Document",
    syntax: "plan NAME [metre=UNITS] [wall=N] [high=N] [player=WxHxS]\n  room NAME size=WIDTHxDEPTH [at=(x,z)] | beside=ROOM side=SIDE [shift=N]\n  door NAME in=ROOM side=SIDE [at=N] [wide=N] [high=N] [swing=in|out|none] [hinge=left|right] [model=SCULPT]\n  window NAME in=ROOM side=SIDE [at=N] [wide=N] [high=N] [sill=N]\n  thing NAME model=SCULPT [high=N] | size=WIDTHxDEPTHxHEIGHT [round] [flat]\n  put THING [as=NAME] in=ROOM against=SIDE|any | corner=SIDE,SIDE | at=(x,z) | around=NAME n=N | beside=NAME | before=NAME | on=NAME ...\nend",
    summary: "An interior: rooms with doors and windows, and your own models in them, placed by relations instead of numbers. The engine finds the places, keeps doors and windows free, walks through as the player and names what is wrong. view kind=plan draws it, view kind=room shows it furnished from inside, export target=plan writes the places for the game. Read help interiors first. A plan with no lines (plan NAME, end) is dropped.",
    keys: { metre: "units in a metre (default 32); all numbers of a plan are units of your sculpts", wall: "how thick walls are (default 0.2 metres)", high: "how high the rooms are (default 2.7 metres)", player: "WIDTHxHEIGHT[xSTEP] of the player's body in units" },
    example: "plan inside player=20x56x10\n  room a size=150x120\n  room b size=90x120 beside=a side=left\n  door way in=a side=left\n  door out in=a side=front\n  thing t size=40x30x24\n  thing s size=12x12x14\n  put t in=a against=back\n  put s around=t n=2 sides=[front]\nend",
    run(ctx, c) {
      const name = need(c, 0, "name").toLowerCase(); if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new ArtError(`"${name}" can't be the name of a plan`, { hint: "letters, digits and _" }); const all = { ...plansOf(ctx.doc) }; if (!c.rows?.length) { if (!all[name]) throw new ArtError("a plan starts with a room", { hint: "help interiors" }); delete all[name]; ctx.info.push(`plan ${name} dropped`); }
      else { const P = solve(ctx.doc, name, Object.fromEntries(c.kv), c.rows), shell = shellOf(ctx.doc, P)?.name; if (shell && all[name]) { let was = ""; try { was = shellText(solvePlan(ctx.doc, name)); } catch { /* it no longer worked */ } if (was !== shellText(P)) ctx.warnings.push(`rooms or openings of ${name} changed: ${shell} still has the walls of the old plan, send that sculpt again`); } all[name] = { head: Object.fromEntries(c.kv), rows: c.rows }; ctx.info.push(describePlan(P)); (ctx.advice ??= new Map()).set(name, P.faults); }
      ctx.doc.spec.plans = all; if (!Object.keys(all).length) delete ctx.doc.spec.plans; ctx.doc.touch();
    },
  },
  {
    verb: "expect", topic: "Document",
    syntax: "expect PART RELATION [than PART] [by N]    ·    expect PART share|width|height LO..HI    ·    expect drop N    ·    expect clear",
    summary: `Say what has to be true in the finished picture; it is measured on the pixels after every change and the receipt names what is not so. Write three to six of these BEFORE you draw: the relations that make the subject what it is, where one looks first, what is lightest. PART is a node, NODE/LETTER of a map or portrait, NODE/PART of a sculpt, or face, eyes, hair, hat, clothes of a portrait; the last word is enough when it is clear. Relations: ${EXPECT_WORDS.join(", ")}; "not" turns one round. by= is a factor for wider, narrower, taller, shorter, larger, smaller, same_size; pixels for above, below, left_of, right_of, apart, centered_on, level_with; lightness (0 to 1) for lighter, darker, lightest, darkest. share is percent of the drawing. lit: its light side faces the lamp.`,
    keys: {}, example: "expect hat wider than head by 1.2\nexpect hair darker than face by 0.15\nexpect eyes share 2..6\nexpect lamp lightest\nexpect sword not touches face",
    run(ctx, c) {
      const list = (ctx.doc.spec.expect as string[] | undefined) ?? [], words = [...c.pos.map(unquote), ...[...c.kv].map(([k, v]) => `${k} ${v}`)], w0 = words[0]?.toLowerCase();
      if (w0 === "clear") { delete ctx.doc.spec.expect; ctx.info.push(`${list.length} expectations dropped`); }
      else if (w0 === "drop") { const n = Number(words[1]); if (!(n >= 1 && n <= list.length)) throw new ArtError(`there is no expectation ${words[1] ?? ""}`, { hint: list.map((e, i) => `${i + 1} ${e}`).join(" · ") || "none are set" }); const gone = list[n - 1], rest = list.filter((_, i) => i !== n - 1); if (rest.length) ctx.doc.spec.expect = rest; else delete ctx.doc.spec.expect; ctx.info.push(`dropped: ${gone}`); }
      else { parseExpect(words); const line = words.join(" "); if (list.length >= 24) throw new ArtError("24 expectations are enough", { hint: "keep those that make the subject what it is" }); if (!list.includes(line)) ctx.doc.spec.expect = [...list, line]; }
      ctx.doc.touch();
    },
  },
  {
    verb: "note", topic: "Document", syntax: 'note NAME "text"', summary: "Attach a note to a node (shown in describe; useful memory across turns).", keys: {}, example: 'note hero.plume "tried darker red: too low contrast"',
    run(ctx, c) { const n = nodeArg(ctx, c); n.note = unquote(c.pos.slice(1).join(" ")); ctx.doc.touch(); },
  },
];

/** A picture without joints moves as a whole: a coin rises, a cloud drifts, a panel slides in. */
function moveNode(ctx: ExecCtx, c: Command, n: ArtNode): void {
  const name = need(c, 1, "animation name").toLowerCase(), all: Record<string, Anim> = JSON.parse(n.props.anims ?? "{}"), old = all[name]; if (n.kind === "group") throw new ArtError(`${n.name} is a group of the picture: animate the things in it`, { suggestions: ctx.doc.get(n.id).children.map((k) => ctx.doc.get(k).name) });
  const num = (k: "frames" | "fps", d: number, lo: number, hi: number) => { const v = Number(c.kv.get(k) ?? old?.[k] ?? d); if (!(v >= lo && v <= hi)) throw new ArtError(`${k} must be a number from ${lo} to ${hi}`); return v; }, mode = (c.kv.get("mode") ?? old?.mode ?? "loop") as Anim["mode"]; if (!["loop", "once", "pingpong"].includes(mode)) throw new ArtError(`mode must be loop, once or pingpong, not "${mode}"`);
  if (!c.rows?.length) { if (!old) throw new ArtError(`${n.name} has no animation "${name}" and this one is empty`); delete all[name]; } else {
    const a: Anim = { frames: Math.round(num("frames", 8, 2, 64)), fps: num("fps", 10, 1, 50), mode, keys: [], waves: [], lags: [], tweens: [] };
    for (const r of c.rows) { const w = toCommand(tokenize(r.text), r.line, r.text); if (w.verb !== "tween") throw new ArtError(`line ${r.line}: ${n.name} has no joints or bones: it can only move as a whole`, { hint: "tween whole move=(dx,dy) [ease=] [start=] [for=] [yoyo]" }); a.tweens!.push(...parseTween(w, r.line, a.frames, a.fps, a.tweens!, (q) => { throw new ArtError(`line ${r.line}: ${n.name} has no "${q}"`, { hint: "tween whole move=(dx,dy)" }); }, true)); if (a.tweens!.some((q) => q.joints[0] !== WHOLE)) throw new ArtError(`line ${r.line}: ${n.name} has no camera and no lamp: tween whole move=(dx,dy)`); }
    if (mode === "loop") ctx.warnings.push(...openEnds(a.tweens!, a.frames).map((q) => `${n.name} ${name}: ${q}`)); all[name] = a; }
  if (Object.keys(all).length) n.props.anims = JSON.stringify(all); else delete n.props.anims; ctx.doc.touch(); markChanged(ctx, n.id); ctx.info.push(all[name] ? `${n.name}: animation ${name}, ${all[name].frames} frames at ${all[name].fps} fps (${mode}); look at it with view kind=anim anim=${name}` : `${n.name}: animation ${name} deleted`);
}

export const REGISTRY = new Map(defs.map((d) => [d.verb, d]));

function descendants(doc: ArtDocument, id: number): number[] {
  const out: number[] = [];
  const walk = (i: number) => { for (const c of doc.get(i).children) { out.push(c); walk(c); } };
  walk(id);
  return out;
}

function dependsOnAny(doc: ArtDocument, n: ArtNode, ids: Set<number>): boolean {
  const refs: string[] = [];
  const p = n.place;
  if (p?.mode === "rel" || p?.mode === "inside") refs.push(p.ref);
  if (p?.mode === "anchor") refs.push(p.target);
  if (p?.mode === "at") refs.push(p.at);
  if (n.props.points) refs.push(n.props.points);
  if (n.props.from) refs.push(n.props.from);
  for (const r of refs) {
    for (const m of r.matchAll(/[a-z_][a-z0-9_]*(\.[a-z0-9_]+)*/g)) {
      try { const { id } = doc.splitRef(m[0]); if (id !== "canvas" && ids.has(id)) return true; } catch { /* not a ref */ }
    }
  }
  return false;
}

export function runCommand(ctx: ExecCtx, src: Command) {
  const nz = normalize(ctx.doc, src, ctx.parent, (v) => REGISTRY.get(v));
  const c = nz.cmd;
  const def = REGISTRY.get(c.verb);
  if (!def) throw new ArtError(`unknown command "${c.verb}"`, { suggestions: suggest(c.verb, REGISTRY.keys()), hint: "call help for the command list" });
  checkKeys(c, def);
  for (const p of c.pos) if (p === "touching" && !def.flags?.includes("touching")) throw new ArtError(`"touching" doesn't apply to ${c.verb}`);
  const outer = ctx.parent, info = ctx.info.length, warns = ctx.warnings.length, had = new Set(ctx.doc.palette.groupNames());
  if (nz.note) ctx.info.push(nz.note);
  ctx.parent = nz.parent;
  try {
    for (const col of c.verb === "palette" ? [] : presetColors(c)) materialColor(ctx, col);
    // delete a b c / hide a b c: the same command for each name
    if ((c.verb === "delete" || c.verb === "hide" || c.verb === "show") && c.pos.length > 1) {
      for (const p of c.pos) ctx.doc.find(p); // all or nothing
      for (const p of c.pos) if (ctx.doc.tryFind(p) !== null) def.run(ctx, { ...c, pos: [p] });
    } else def.run(ctx, c);
  } catch (e) {
    // a failed line leaves nothing behind: take back colors it added on the way
    for (const g of ctx.doc.palette.groupNames()) if (!had.has(g)) ctx.doc.palette.remove(g);
    ctx.info.length = nz.note ? info + 1 : info; ctx.warnings.length = warns;
    throw e;
  } finally { ctx.parent = outer; }
  (src as Command & { _groupId?: number })._groupId = (c as Command & { _groupId?: number })._groupId;
}

export { ROOT };
