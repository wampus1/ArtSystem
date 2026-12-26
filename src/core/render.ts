// Rendering: layout -> per-node rasters -> composite. Each node renders into a tight raster
// (not a canvas-sized buffer), carrying an `owner` map (which node is responsible for each
// pixel, i.e. whose overlay an edit there should go to) and a `lock` map (pixels set by manual
// edits, which effects must not touch). Results are memoized per document version.
//
// Per-node pipeline:  base raster (shape / children / mirrored source)
//                     -> shade effects -> outline effects -> overlay (manual edits, final)

import { posedAs, sculptProps } from "./sculptnode.js";
import { compose, readPose, readRig, restOf } from "./rig.js";
import { paintSprite, decodeLegend } from "./sprite.js";
import { ArtDocument, ArtNode, ROOT, ShadeEffect, PatchEffect, FigureEffect } from "./document.js";
import { surfaceOf } from "./materials.js";
import { lightFigure, FigurePart } from "./figure.js";
import { applyMarks, parseFlow, MarkGlyph, MarksOpts } from "./marks.js";
import { shapeMask, AREA_KINDS } from "./shapes.js";
import { orderedChildren, scenePasses, cleanupObject, deliberateOwners } from "./scene.js";

/** Nodes up to this many pixels get a warning when a cleanup pass changes them. */
const SMALL_NODE_PX = 24;
import { resolveLayout, LayoutResult } from "./layout.js";
import { Raster, blobMask, ellipseMask, polygonMask, polylinePoints, curvePoints, innerBoundary, flipRaster, Pt } from "./raster.js";
import { Layered, applyGlass, lightDir, applyShade, applyCylinder, applyOutline, applyAA, applyGradient, cleanupToneOrphans } from "./effects.js";
import { applyTexture, applyReflect, applyGlow, nameSeed, TEXTURE_DEFAULT_SCALE } from "./texture.js";
import { ArtError } from "./errors.js";
import { paintFeature } from "./features.js";

/** One pixel of light where a joint of a posed sculpt is. */
function lampAt(doc: ArtDocument, id: number, joint: string, whole: Layered): Layered {
  const n = doc.get(id); if (!n.props.sculpt) return whole; const j = sculptProps(doc, n.props, posedAs(n.props)).r.joints.find((q) => q.name === joint || q.name === `${joint}_l`); if (!j) return whole;
  return { raster: { x: whole.raster.x + Math.round(j.x), y: whole.raster.y + Math.round(j.y), w: 1, h: 1, data: new Uint8Array([1]) }, owner: new Uint16Array([id]), lock: new Uint8Array(1) };
}
export interface Rendered {
  version: number;
  canvas: Raster; // full canvas, palette indices
  owner: Uint16Array; // canvas-sized: node id responsible for each pixel (0 = none)
  lock: Uint8Array; // canvas-sized: 1 where the pixel was set by hand (overlay edits, imports)
  layout: LayoutResult;
  nodes: Map<number, Layered>;
  errors: { node: number; msg: string }[];
  warnings: { node: number; msg: string }[];
}

const cache = new WeakMap<ArtDocument, Rendered>();
/** Per-node results across renders, keyed by a content signature: editing one node re-renders
 *  only that node and its ancestors (and mirrors of it), not every part. */
const nodeCache = new WeakMap<ArtDocument, Map<number, { key: string; l: Layered }>>();
/** Per-part shading results (a child shaded by its group's `shade scope=parts`), same keying. */
/** Shape nodes before their hand edits: effects never depend on the overlay (it is applied last),
 *  so a pixel edit on a heavily textured node only re-applies the overlay. */
const preOverlayCache = new WeakMap<ArtDocument, Map<number, { key: string; l: Layered }>>();
const partShadeCache = new WeakMap<ArtDocument, Map<number, { key: string; l: Layered }>>();
/** Per group: its children's layers and composite from the last render, so changing one part of a
 *  large group re-composites only the changed rectangle instead of every child. */
interface GroupMemo { kids: Layered[]; base: Layered; cleaned: Layered | null; palSig: string }
const groupCache = new WeakMap<ArtDocument, Map<number, GroupMemo>>();

export function render(doc: ArtDocument): Rendered {
  const hit = cache.get(doc);
  if (hit && hit.version === doc.version) return hit;
  const r = renderUncached(doc);
  cache.set(doc, r);
  return r;
}

function empty(x: number, y: number, w: number, h: number): Layered {
  const n = Math.max(0, w) * Math.max(0, h);
  return { raster: { x, y, w: Math.max(0, w), h: Math.max(0, h), data: new Uint8Array(n) }, owner: new Uint16Array(n), lock: new Uint8Array(n) };
}

function renderUncached(doc: ArtDocument): Rendered {
  const layout = resolveLayout(doc);
  const out = new Map<number, Layered>();
  const errors = [...layout.errors];
  const warnings = [...layout.warnings];
  const visiting = new Set<number>();
  let nc = nodeCache.get(doc);
  if (!nc) { nc = new Map(); nodeCache.set(doc, nc); }
  let poc = preOverlayCache.get(doc);
  if (!poc) { poc = new Map(); preOverlayCache.set(doc, poc); }
  let psc = partShadeCache.get(doc);
  if (!psc) { psc = new Map(); partShadeCache.set(doc, psc); }
  let gcm = groupCache.get(doc);
  if (!gcm) { gcm = new Map(); groupCache.set(doc, gcm); }
  // the palette and the scene style change every node's rendering
  const palSig = JSON.stringify(doc.palette.toJSON().ramps.map((r) => r.colors)) + JSON.stringify(doc.palette.toJSON().colors.map((c) => c.color)) + JSON.stringify(doc.style) + JSON.stringify(doc.lights) + JSON.stringify(doc.haze);
  const st = doc.style;
  /** Nodes whose rendering a node reads besides its children (reflect/glow sources, carve, clip, the ground it is embedded in). */
  const depsOf = (n: ArtNode): number[] => {
    const out: number[] = [];
    const add = (name: string | undefined) => { if (!name || name === "scene") return; const id = doc.tryFind(name, n.id); if (id !== null && id !== n.id) out.push(id); };
    for (const e of n.effects) if (e.type === "reflect" || e.type === "glow") add(e.source);
    if (n.props.carve) for (const c of n.props.carve.replace(/^\[|\]$/g, "").split(",")) add(c.trim());
    add(n.props.clip);
    if (n.place?.mode === "on" && n.place.embed) add(n.place.ref);
    return out;
  };
  const keys = new Map<number, string>();
  const keyOf = (id: number): string => {
    const k = keys.get(id);
    if (k !== undefined) return k;
    const n = doc.get(id);
    const b = layout.boxes.get(id);
    let key = `${n.kind}|${b ? `${b.x},${b.y},${b.w},${b.h}` : "-"}|${JSON.stringify(n.props)}|${JSON.stringify(n.effects)}|${n.overlay.sig}|${n.hidden}`;
    const pts = layout.points.get(id);
    if (pts) key += `|${pts.join(";")}`;
    if (n.kind === "group") key += `|[${n.children.map(keyOf).join("][")}]`;
    for (const d of depsOf(n)) key += `|dep:${keyOf(d)}`;
    key += `|${n.place ? JSON.stringify(n.place) : ""}`;
    if (n.kind === "mirror") { const src = doc.tryFind(n.props.source); const ax = layout.mirrorAxis.get(id); key += `|${src !== null ? keyOf(src) : "?"}|${ax?.axis}${ax?.a2}`; }
    keys.set(id, key);
    return key;
  };
  const color = (n: ArtNode, key: string): number | null => {
    const tok = n.props[key];
    if (tok === undefined || tok === "none") return null;
    return doc.palette.resolve(tok);
  };

  function node(id: number): Layered {
    const hit = out.get(id);
    if (hit) return hit;
    if (visiting.has(id)) throw new ArtError(`mirror cycle at ${doc.path(id)}`);
    visiting.add(id);
    let l: Layered;
    const sig = palSig + keyOf(id);
    const prev = nc!.get(id);
    if (prev && prev.key === sig && !errors.some((x) => x.node === id)) {
      visiting.delete(id); out.set(id, prev.l);
      // a cached group's key covers its descendants, so their cached rasters are current too;
      // expose them (lint and measure read per-node rasters from `nodes`)
      const stack = [...doc.get(id).children];
      while (stack.length) { const c = stack.pop()!; const e = nc!.get(c); if (e && !out.has(c)) { out.set(c, e.l); stack.push(...doc.get(c).children); } }
      return prev.l;
    }
    try { l = renderNode(doc.get(id)); nc!.set(id, { key: sig, l }); }
    catch (e) {
      if (!errors.some((x) => x.node === id)) errors.push({ node: id, msg: e instanceof ArtError ? e.format() : String(e) });
      l = empty(0, 0, 0, 0);
    }
    visiting.delete(id);
    out.set(id, l);
    return l;
  }

  function renderNode(n: ArtNode): Layered {
    const box = layout.boxes.get(n.id);
    if (!box) return empty(0, 0, 0, 0);
    if (n.kind !== "group" && n.kind !== "mirror") {
      // everything but the overlay; sources of reflect/glow effects are covered by their keys
      let pk = `${palSig}|${n.kind}|${box.x},${box.y},${box.w},${box.h}|${JSON.stringify(n.props)}|${JSON.stringify(n.effects)}|${layout.points.get(n.id)?.join(";") ?? ""}`;
      for (const d of depsOf(n)) pk += `|${keyOf(d)}`;
      pk += `|${n.place ? JSON.stringify(n.place) : ""}|${n.parent === ROOT}`;
      const hit = poc!.get(n.id);
      let base: Layered;
      if (hit && hit.key === pk) base = hit.l;
      else { base = renderEffects(n, box); poc!.set(n.id, { key: pk, l: base }); }
      if (!n.overlay.size) return base;
      return applyOverlay(copyLayered(base), n, box.x, box.y);
    }
    let l = renderEffects(n, box);
    if (n.overlay.size) l = applyOverlay(l, n, box.x, box.y);
    return l;
  }

  function renderEffects(n: ArtNode, box: { x: number; y: number; w: number; h: number }): Layered {
    let l: Layered;
    switch (n.kind) {
      case "group": l = renderGroup(n); break;
      case "mirror": {
        const src = node(doc.find(n.props.source));
        const ax = layout.mirrorAxis.get(n.id)!;
        const vertical = ax.axis === "vertical";
        const fr = flipRaster(src.raster, vertical);
        const flip16 = (a: Uint16Array | Uint8Array) => {
          const o = new (a.constructor as any)(a.length);
          const { w, h } = src.raster;
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = a[vertical ? y * w + (w - 1 - x) : (h - 1 - y) * w + x];
          return o;
        };
        if (vertical) fr.x = ax.a2 - (src.raster.x + src.raster.w); else fr.y = ax.a2 - (src.raster.y + src.raster.h);
        const owner = new Uint16Array(fr.w * fr.h);
        for (let i = 0; i < owner.length; i++) if (fr.data[i]) owner[i] = n.id;
        l = { raster: fr, owner, lock: flip16(src.lock) };
        break;
      }
      default: l = renderShape(n, box.x, box.y, box.w, box.h);
    }
    for (const e of n.effects) if (e.type === "wrap") applyWrap(l, e.rows, doc.palette.resolve(e.color), e.curve ?? (st.projection === "three_quarter" ? Math.max(1, Math.round(l.raster.w / 10)) : 0));
    for (const e of n.effects) if (e.type === "gradient") applyGradient(l, doc.palette, e.from, e.dither, e.range, e.ease ?? 1, !!e.graded, e.seam ?? 3, e.wave ?? 0);
    // effects: shading before outlines so outlines aren't shaded
    for (const e of n.effects) if (e.type === "shade" && !(n.kind === "group" && (e.scope ?? "parts") === "parts")) shadeWith(l, e);
    for (const e of n.effects) if (e.type === "glow") { const s = doc.tryFind(e.source); if (s !== null && s !== n.id) applyGlow(l, doc.palette, e.joint ? lampAt(doc, s, e.joint, node(s)) : node(s), e.radius, e.strength, e.mode ?? "radial", e.color ? doc.palette.resolve(e.color) : 0, e.fade); }
    for (const e of n.effects) if (e.type === "texture") {
      const scale = e.scaleAuto ? Math.max(1, Math.round(TEXTURE_DEFAULT_SCALE[e.kind] * st.detail)) : e.scale;
      l = applyTexture(l, doc.palette, { kind: e.kind, scale, density: e.density, seed: e.seed, light: e.light, color: e.color ? doc.palette.resolve(e.color) : null, tone: e.tone ?? -1, dir: e.dir ?? "horizontal", tones: e.tones ?? st.tones, leafTicks: st.leafTicks, tile: e.tile, auto: e.scaleAuto, horizon: e.horizon, vanish: e.vanish }, n.id);
    }
    for (const e of n.effects) if (e.type === "marks") l = applyMarks(l, doc.palette, { glyph: e.glyph as MarkGlyph, density: e.density, size: e.size, flow: parseFlow(e.flow), zone: e.zone as MarksOpts["zone"], jitter: e.jitter, seed: e.seed, tone: e.tone, color: e.color ? doc.palette.resolve(e.color) : 0, light: lightDir(e.light), tufts: e.tufts });
    for (const e of n.effects) if (e.type === "glass" && n.props.fill) applyGlass(l, doc.palette, { level: e.level, glass: doc.palette.resolve(e.color), shine: doc.palette.resolve(e.shine), fillRamp: doc.palette.resolve(n.props.fill), light: lightDir(e.light), bubbles: e.bubbles, seed: e.seed, clear: e.clear ?? 0 });
    for (const e of n.effects) if (e.type === "reflect") { const s = doc.tryFind(e.source); if (s !== null && s !== n.id) applyReflect(l, doc.palette, node(s), e); }
    for (const e of n.effects) if (e.type === "patch" && e.stage === "shade") l = applyPatch(l, n, e, box);
    for (const e of n.effects) if (e.type === "outline") l = applyOutline(l, doc.palette, doc.palette.resolve(e.color), e.mode, e.corners, e.light, n.id);
    for (const e of n.effects) if (e.type === "aa") l = applyAA(l, doc.palette, e.edges, e.against ? doc.palette.resolve(e.against) : null, n.id);
    if (n.props.ground) { // the shadow a sculpt casts on the ground: under the outline, never outlined itself
      const [c, list] = n.props.ground.split("|"), v = doc.palette.resolve(c), sw = n.props.rows.indexOf("/");
      for (const t of list.split(",")) { const i = +t, X = box.x + (i % sw) - l.raster.x, Y = box.y + Math.floor(i / sw) - l.raster.y, k = Y * l.raster.w + X; if (X >= 0 && Y >= 0 && X < l.raster.w && Y < l.raster.h && !l.raster.data[k]) { l.raster.data[k] = v; l.owner[k] = n.id; l.lock[k] = 3; } }
    }
    for (const e of n.effects) if (e.type === "patch" && e.stage === "final") l = applyPatch(l, n, e, box);
    if (n.props.clip) { const c = doc.tryFind(n.props.clip, n.id); if (c !== null && c !== n.id) clipTo(l, node(c)); }
    if (n.place?.mode === "on" && n.place.embed) { const g = doc.tryFind(n.place.ref, n.id); if (g !== null) embedIn(l, node(g), Number(n.props.lip ?? 1)); }
    if (st.cleanup && n.parent === ROOT) {
      const rep = cleanupObject(l, doc.palette, deliberateOwners(doc, layout.boxes));
      // silent loss of intended detail is the worst failure at small scale: say so for small nodes
      for (const [o, e] of rep) if (e.total <= SMALL_NODE_PX && doc.nodes.has(o)) warnings.push({ node: o, msg: `style cleanup recolored ${e.changed} of ${e.total} pixels of ${doc.path(o)} as stray noise; if they are intended, edit ${doc.path(o)} keep=true` });
    }
    if (n.id === ROOT) scenePasses(doc, l, layout, (id) => node(id), orderedChildren(doc, doc.root()));
    return l;
  }

  /** Recolor rows a..b (node-local, optionally sagging into an arc of `curve` px at the center, as
   *  a band around a cylinder seen from slightly above) before shading, so the band is shaded like the form. */
  function applyWrap(l: Layered, rows: [number, number], color: number, curve: number) {
    const { w, h, data } = l.raster;
    for (let y = 0; y < h; y++) {
      let x0 = -1, x1 = -1;
      for (let x = 0; x < w; x++) if (data[y * w + x]) { if (x0 < 0) x0 = x; x1 = x; }
      if (x0 < 0) continue;
      for (let x = x0; x <= x1; x++) {
        const u = x1 > x0 ? (2 * (x - x0 + 0.5)) / (x1 - x0 + 1) - 1 : 0;
        const sag = Math.round(curve * Math.sqrt(Math.max(0, 1 - u * u)));
        const i = y * w + x;
        if (data[i] && !(l.lock[i] & 1) && y - sag >= rows[0] && y - sag <= rows[1]) data[i] = color;
      }
    }
  }

  function clipTo(l: Layered, c: Layered) {
    const { x: ox, y: oy, w, h, data } = l.raster, cr = c.raster;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!data[i]) continue;
      const cx = ox + x - cr.x, cy = oy + y - cr.y;
      if (cx < 0 || cy < 0 || cx >= cr.w || cy >= cr.h || !cr.data[cy * cr.w + cx]) { data[i] = 0; l.owner[i] = 0; l.lock[i] = 0; }
    }
  }

  /** Hide the part of this node below the ground's top surface (+lip rows): it sits IN the ground. */
  function embedIn(l: Layered, g: Layered, lip: number) {
    const gr = g.raster, { x: ox, y: oy, w, h, data } = l.raster;
    for (let x = 0; x < w; x++) {
      const gx = ox + x - gr.x;
      if (gx < 0 || gx >= gr.w) continue;
      let top = -1;
      for (let y = 0; y < gr.h; y++) if (gr.data[y * gr.w + gx]) { top = gr.y + y; break; }
      if (top < 0) continue;
      for (let y = 0; y < h; y++) if (oy + y >= top + lip) { const i = y * w + x; data[i] = 0; l.owner[i] = 0; l.lock[i] = 0; }
    }
  }

  function shadeWith(l: Layered, e: ShadeEffect) {
    const form = e.form ?? "dome";
    if (form === "flat") return;
    if (form === "cylinder") applyCylinder(l, doc.palette, e.light, e.highlight, e.axis ?? "vertical", e.tones ?? st.tones);
    else applyShade(l, doc.palette, e.light, e.strength, e.highlight, e.style, e.dither, e.tones ?? st.tones);
  }

  function renderShape(n: ArtNode, x: number, y: number, w: number, h: number): Layered {
    const l = empty(x, y, w, h);
    const d = l.raster.data;
    const fill = color(n, "fill");
    const stroke = color(n, "stroke");
    let mask: Uint8Array | null = null;
    if (AREA_KINDS.has(n.kind)) {
      mask = shapeMask(n, x, y, w, h, layout.points.get(n.id), nameSeed(n.name));
      if (n.props.carve) for (const c of n.props.carve.replace(/^\[|\]$/g, "").split(",")) {
        const id = doc.tryFind(c.trim(), n.id);
        if (id === null || id === n.id) continue;
        const cr = node(id).raster;
        for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
          const cx = x + xx - cr.x, cy = y + yy - cr.y;
          if (cx >= 0 && cy >= 0 && cx < cr.w && cy < cr.h && cr.data[cy * cr.w + cx]) mask[yy * w + xx] = 0;
        }
      }
    }
    switch (n.kind) {
      case "line": case "curve": {
        const c = color(n, "color") ?? stroke ?? fill;
        if (c === null) throw new ArtError(`${doc.path(n.id)} needs color=`);
        const pts = layout.points.get(n.id)!;
        const closed = n.props.closed === "true";
        const px = n.kind === "curve" ? curvePoints(pts, n.props.tension !== undefined ? Number(n.props.tension) : 0.5) : polylinePoints(pts, closed);
        for (const [ax, ay] of px) { const lx = ax - x, ly = ay - y; if (lx >= 0 && ly >= 0 && lx < w && ly < h) { d[ly * w + lx] = c; l.owner[ly * w + lx] = n.id; } }
        return l;
      }
      case "pixels": return l;
      case "sprite": {
        const rig = readRig(n.props);
        const p = paintSprite(doc.palette, { rig: rig ? { now: compose(rig, readPose(n.props)), rest: restOf(rig) } : undefined, rows: n.props.rows.split("/"), legend: decodeLegend(n.props.legend), light: n.props.light ?? "top_left", shading: n.props.shading, tones: n.props.tones, joins: n.props.joins ? n.props.joins.split(";").map((q) => q.split(",").map(Number)) : undefined });
        for (let i = 0; i < p.data.length; i++) if (p.data[i]) { d[i] = p.data[i]; l.owner[i] = n.id; l.lock[i] = p.fixed[i] ? 3 : 2; }
        if (n.props.veil && n.props.tones) { const L = n.props.rows.replace(/\//g, ""), sw = n.props.rows.indexOf("/"), lg = decodeLegend(n.props.legend), v = { at: [] as number[], share: [] as number[] }; if (sw === w && L.length === d.length) for (let i = 0; i < L.length; i++) if (d[i] && n.props.veil.includes(L[i])) { const e = lg.get(L[i])!, t = +n.props.tones[i] - (doc.palette.entry(doc.palette.resolve(e.color))?.step ?? 0), a = t <= -2 ? 0.72 : t === -1 ? 0.6 : t === 0 ? 0.42 : t === 1 ? 0.18 : 0; if (a) { v.at.push((y + ((i / w) | 0)) * 8192 + x + (i % w)); v.share.push(a); } } l.veil = v; }
        return l;
      }
      case "feature": paintFeature(doc, n, x, y, () => 0, (cx, cy, v) => { const i = (cy - y) * w + (cx - x); d[i] = v; l.owner[i] = n.id; l.lock[i] = 1; }); return l;
    }
    if (mask) {
      if (fill !== null) for (let i = 0; i < mask.length; i++) if (mask[i]) d[i] = fill;
      if (stroke !== null) { const b = innerBoundary(mask, w, h); for (let i = 0; i < b.length; i++) if (b[i]) d[i] = stroke; }
      for (let i = 0; i < d.length; i++) if (d[i]) l.owner[i] = n.id;
    }
    return l;
  }

  function renderGroup(n: ArtNode): Layered {
    const fig = n.effects.find((e) => e.type === "figure") as FigureEffect | undefined;
    const partShade = fig ? undefined : n.effects.find((e) => e.type === "shade" && (e.scope ?? "parts") === "parts");
    const allIds = orderedChildren(doc, n);
    // features (and nodes marked detail=true) are a detail layer: drawn after the group is
    // composited and shaded, reading the finished pixels under them for their relative roles
    const isDetail = (id: number) => { const c = doc.get(id); return c.kind === "feature" || c.props.detail === "true"; };
    const ids = allIds.filter((c) => !isDetail(c));
    const detailIds = allIds.filter(isDetail);
    let kids = ids.map((c) => node(c));
    // per-part shading: each child is its own form, lit by the same light (cached per child, so
    // editing one part of a 400-part group reshades one part, not 400)
    if (partShade && partShade.type === "shade") {
      const sk = `${partShade.light}|${partShade.strength}|${partShade.highlight}|${partShade.style}|${partShade.dither}|${partShade.form}|${partShade.axis}|${palSig}`;
      kids = kids.map((k, j) => {
        if (!k.raster.w || !k.raster.h) return k;
        if (selfLit(doc.get(ids[j]))) return k; // the part has its own rendering (shade form, foliage, rock)
        const key = sk + keyOf(ids[j]);
        const hit = psc!.get(ids[j]);
        if (hit && hit.key === key) return hit.l;
        const c: Layered = { raster: { ...k.raster, data: k.raster.data.slice() }, owner: k.owner, lock: k.lock };
        shadeWith(c, partShade);
        psc!.set(ids[j], { key, l: c });
        return c;
      });
    }
    const pairs = ids.map((id, j) => ({ id, l: kids[j] })).filter((p) => p.l.raster.w && p.l.raster.h);
    kids = kids.filter((k) => k.raster.w && k.raster.h);
    if (!kids.length && !detailIds.length) { gcm!.delete(n.id); return empty(0, 0, 0, 0); }
    if (!kids.length) return withDetails(empty(0, 0, 0, 0), detailIds);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const k of kids) { x0 = Math.min(x0, k.raster.x); y0 = Math.min(y0, k.raster.y); x1 = Math.max(x1, k.raster.x + k.raster.w); y1 = Math.max(y1, k.raster.y + k.raster.h); }
    const prev = gcm!.get(n.id);
    let g: Layered, dirty: [number, number, number, number] | null = null;
    const pb = prev?.base.raster;
    if (!fig && prev && pb && prev.palSig === palSig && !!prev.cleaned === !!partShade && prev.kids.length === kids.length && pb.x === x0 && pb.y === y0 && pb.w === x1 - x0 && pb.h === y1 - y0) {
      // same frame and child count: only children whose layer object changed are dirty
      let dx0 = Infinity, dy0 = Infinity, dx1 = -Infinity, dy1 = -Infinity;
      for (let j = 0; j < kids.length; j++) {
        if (prev.kids[j] === kids[j]) continue;
        for (const r of [prev.kids[j].raster, kids[j].raster]) { dx0 = Math.min(dx0, r.x); dy0 = Math.min(dy0, r.y); dx1 = Math.max(dx1, r.x + r.w); dy1 = Math.max(dy1, r.y + r.h); }
      }
      if (dx0 === Infinity) dirty = [x0, y0, x0, y0];
      else if ((dx1 - dx0) * (dy1 - dy0) < 0.5 * (x1 - x0) * (y1 - y0)) dirty = [dx0, dy0, dx1, dy1];
    }
    if (dirty && prev) {
      g = copyLayered(prev.base);
      clearRect(g, dirty);
      for (const k of kids) blit(g, k, false, dirty);
    } else {
      g = empty(x0, y0, x1 - x0, y1 - y0);
      for (const k of kids) blit(g, k);
    }
    let result = g;
    if (partShade) {
      // seams between separately shaded parts. The cleanup reads a 3x3 neighborhood, so outside
      // dirty+1 the previous cleaned result is still exact.
      if (dirty && prev?.cleaned) {
        result = copyLayered(prev.cleaned);
        const win: [number, number, number, number] = [dirty[0] - 1, dirty[1] - 1, dirty[2] + 1, dirty[3] + 1];
        const tmp = copyLayered(g);
        cleanupToneOrphans(tmp, doc.palette, toLocal(g, win));
        blit(result, tmp, true, win);
      } else { result = copyLayered(g); cleanupToneOrphans(result, doc.palette); }
    }
    if (fig) {
      result = copyLayered(g);
      const parts: FigurePart[] = pairs.map((p) => {
        const c = doc.get(p.id);
        return { id: p.id, l: p.l, depth: Number(c.props.depth ?? 0), decal: !!c.props.clip || c.props.decal === "true", lit: !selfLit(c) && c.props.lit !== "false", relief: (c.props.relief ?? "round") as FigurePart["relief"], ...surfaceOf(c.props.surface) };
      });
      lightFigure(result, parts, doc.palette, { light: lightDir(fig.light), tones: fig.tones ?? st.tones, shadow: fig.shadow, occlusion: fig.occlusion, contact: fig.contact, outline: fig.outline ? doc.palette.resolve(fig.outline) : 0, unit: fig.unit });
    }
    gcm!.set(n.id, { kids, base: g, cleaned: partShade ? result : null, palSig });
    const done = partShade || fig ? copyLayered(result) : copyLayered(g); // callers' effects mutate in place
    return detailIds.length ? withDetails(done, detailIds) : done;
  }

  /** Draw detail children (features, detail=true nodes) over a finished group layer. */
  function withDetails(base: Layered, detailIds: number[]): Layered {
    let g = base;
    for (const id of detailIds) {
      const c = doc.get(id);
      if (c.hidden) continue;
      const box = layout.boxes.get(id);
      if (!box) continue;
      let l: Layered;
      try {
        if (c.kind === "feature") {
          l = empty(box.x, box.y, box.w, box.h);
          const under = g, U = under.raster;
          paintFeature(doc, c, box.x, box.y, (x, y) => { const lx = x - U.x, ly = y - U.y; return lx >= 0 && ly >= 0 && lx < U.w && ly < U.h ? U.data[ly * U.w + lx] : 0; },
            (x, y, v) => { const i = (y - box.y) * box.w + (x - box.x); l.raster.data[i] = v; l.owner[i] = id; l.lock[i] = 1; });
          if (c.overlay.size) l = applyOverlay(l, c, box.x, box.y);
        } else l = node(id);
      } catch (e) {
        if (!errors.some((x) => x.node === id)) errors.push({ node: id, msg: e instanceof ArtError ? e.format() : String(e) });
        continue;
      }
      out.set(id, l);
      nc!.set(id, { key: palSig + keyOf(id), l });
      if (!l.raster.w) continue;
      const R = g.raster, L = l.raster;
      if (L.x < R.x || L.y < R.y || L.x + L.w > R.x + R.w || L.y + L.h > R.y + R.h) {
        const x0 = Math.min(R.x, L.x), y0 = Math.min(R.y, L.y);
        const e2 = empty(x0, y0, Math.max(R.x + R.w, L.x + L.w) - x0, Math.max(R.y + R.h, L.y + L.h) - y0);
        if (R.w) blit(e2, g, true);
        g = e2;
      }
      blit(g, l);
    }
    return g;
  }

  /** Hand-drawn pixels; relative cells read the pixel under them at this stage. Patch pixels are
   *  locked like manual edits, so later passes (cleanup, outline recoloring, scene light) keep them. */
  function applyPatch(l: Layered, n: ArtNode, e: PatchEffect, box: { x: number; y: number }): Layered {
    const px = box.x + e.at[0], py = box.y + e.at[1];
    const ph = e.rows.length, pw = Math.max(...e.rows.map((r) => r.length));
    const R = l.raster;
    if (px < R.x || py < R.y || px + pw > R.x + R.w || py + ph > R.y + R.h) {
      const x0 = Math.min(R.x, px), y0 = Math.min(R.y, py);
      const g = empty(x0, y0, Math.max(R.x + R.w, px + pw) - x0, Math.max(R.y + R.h, py + ph) - y0);
      blit(g, l, true);
      l = g;
    } else l = copyLayered(l);
    const { w, data } = l.raster;
    for (let j = 0; j < ph; j++) for (let i = 0; i < e.rows[j].length; i++) {
      const t = e.rows[j][i];
      if (t === "." || t === "=") continue;
      const k = (py + j - l.raster.y) * w + (px + i - l.raster.x);
      if (t === "x") { data[k] = 0; l.owner[k] = 0; l.lock[k] = 1; continue; }
      let v: number;
      if (/^[+-]\d$/.test(t)) { if (!data[k]) continue; v = doc.palette.shift(data[k], Number(t)); }
      else v = doc.palette.resolve(t);
      data[k] = v; l.lock[k] = 1;
      if (v) l.owner[k] = n.id; else l.owner[k] = 0;
    }
    return l;
  }

  function applyOverlay(l: Layered, n: ArtNode, bx: number, by: number): Layered {
    const ob = n.overlay.bounds()!;
    const x0 = Math.min(l.raster.x, bx + ob[0]), y0 = Math.min(l.raster.y, by + ob[1]);
    const x1 = Math.max(l.raster.x + l.raster.w, bx + ob[2]), y1 = Math.max(l.raster.y + l.raster.h, by + ob[3]);
    if (x0 !== l.raster.x || y0 !== l.raster.y || x1 !== l.raster.x + l.raster.w || y1 !== l.raster.y + l.raster.h) {
      const g = empty(x0, y0, x1 - x0, y1 - y0);
      blit(g, l, true);
      l = g;
    }
    const { owner, lock } = l, id = n.id;
    n.overlay.paint(l.raster.data, l.raster.w, l.raster.h, l.raster.x - bx, l.raster.y - by, (i, v) => { owner[i] = v ? id : 0; lock[i] = 1; });
    return l;
  }

  const root = node(ROOT);
  const W = doc.canvas.w, H = doc.canvas.h;
  const canvas = empty(0, 0, W, H);
  blit(canvas, root);
  return { version: doc.version, canvas: canvas.raster, owner: canvas.owner, lock: canvas.lock, layout, nodes: out, errors, warnings };
}

const opaqueCache = new WeakMap<Layered, number>();
/** Number of non-transparent pixels in a node's layer (cached per layer object). */
export function opaqueCount(l: Layered): number {
  let n = opaqueCache.get(l);
  if (n === undefined) { n = 0; const d = l.raster.data; for (let i = 0; i < d.length; i++) if (d[i]) n++; opaqueCache.set(l, n); }
  return n;
}

/** Visible pixel count per node id (owner histogram), cached per render. */
const visCache = new WeakMap<Rendered, Uint32Array>();
export function visibleCounts(r: Rendered): Uint32Array {
  let v = visCache.get(r);
  if (!v) { v = new Uint32Array(65536); const o = r.owner; for (let i = 0; i < o.length; i++) v[o[i]]++; visCache.set(r, v); }
  return v;
}

function copyLayered(l: Layered): Layered {
  return { raster: { ...l.raster, data: l.raster.data.slice() }, owner: l.owner.slice(), lock: l.lock.slice() };
}

/** Canvas rect -> raster-local [x0,y0,x1) rect, clipped. */
function toLocal(l: Layered, r: [number, number, number, number]): [number, number, number, number] {
  const R = l.raster;
  return [Math.max(0, r[0] - R.x), Math.max(0, r[1] - R.y), Math.min(R.w, r[2] - R.x), Math.min(R.h, r[3] - R.y)];
}

function clearRect(l: Layered, r: [number, number, number, number]) {
  const [x0, y0, x1, y1] = toLocal(l, r), w = l.raster.w;
  for (let y = y0; y < y1; y++) { const a = y * w + x0, b = y * w + x1; l.raster.data.fill(0, a, b); l.owner.fill(0, a, b); l.lock.fill(0, a, b); }
}

/** Composite src over dst (clipped, optionally to a canvas rect). `all` copies transparent pixels too. */
function blit(dst: Layered, src: Layered, all = false, clip?: [number, number, number, number]) {
  const d = dst.raster, s = src.raster;
  let x0 = Math.max(d.x, s.x), y0 = Math.max(d.y, s.y);
  let x1 = Math.min(d.x + d.w, s.x + s.w), y1 = Math.min(d.y + d.h, s.y + s.h);
  if (clip) { x0 = Math.max(x0, clip[0]); y0 = Math.max(y0, clip[1]); x1 = Math.min(x1, clip[2]); y1 = Math.min(y1, clip[3]); }
  for (let y = y0; y < y1; y++) {
    let si = (y - s.y) * s.w + (x0 - s.x), di = (y - d.y) * d.w + (x0 - d.x);
    for (let x = x0; x < x1; x++, si++, di++) {
      const v = s.data[si];
      if (v || all) { d.data[di] = v; dst.owner[di] = src.owner[si]; dst.lock[di] = src.lock[si]; }
      else if (src.lock[si]) dst.lock[di] = 1;
    }
  }
}

/** A node that brings its own form rendering is not reshaded by a parent group's per-part shade. */
function selfLit(n: ArtNode): boolean {
  return n.effects.some((e) => e.type === "shade" || (e.type === "texture" && (e.kind === "foliage" || e.kind === "rock")));
}
