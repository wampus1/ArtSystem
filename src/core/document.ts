// The document: the single source of truth. Exports (PNG/SVG/...) are derived and never edited.
//
// Key ideas:
//  * Nodes are addressed by NAME (dotted path or unique leaf name), never by coordinates.
//  * Geometry is stored as unresolved expressions + a placement relation; the layout pass
//    resolves them every render, so moving a parent/reference moves everything that depends on it.
//  * Manual pixel edits are stored per node in node-local coordinates ("overlay") and applied
//    LAST, after the shape raster and all effects. Edits travel with their node and are never
//    silently overwritten by procedural effects.

import { Palette } from "./palette.js";
import { ArtError, suggest } from "./errors.js";
import { Overlay } from "./overlay.js";
import type { TextureKind } from "./texture.js";
export { Overlay } from "./overlay.js";

export type NodeKind = "group" | "feature" | "sprite" | "rect" | "ellipse" | "blob" | "blobs" | "lathe" | "sweep" | "sketch" | "line" | "polygon" | "curve" | "pixels" | "mirror";
export const SHAPE_KINDS: NodeKind[] = ["rect", "ellipse", "blob", "blobs", "lathe", "sweep", "sketch", "line", "polygon", "curve", "pixels"];

export type PointName =
  | "top_left" | "top_center" | "top_right"
  | "center_left" | "center" | "center_right"
  | "bottom_left" | "bottom_center" | "bottom_right";
export const POINT_NAMES: PointName[] = ["top_left", "top_center", "top_right", "center_left", "center", "center_right", "bottom_left", "bottom_center", "bottom_right"];
export const NUMBER_PROPS = ["x", "y", "w", "h", "left", "right", "top", "bottom", "center_x", "center_y"];
export const RESERVED_NAMES = new Set<string>(["canvas", "paint_root", ...POINT_NAMES, ...NUMBER_PROPS, "base", "darkest", "lightest"]);

export type Placement =
  | { mode: "at"; at: string } // point expr: top-left
  | { mode: "anchor"; target: string; pin: PointName } // own `pin` point goes to target point
  | { mode: "rel"; dir: "above" | "below" | "left_of" | "right_of"; ref: string; gap: string; align: "start" | "center" | "end"; offset: string }
  | { mode: "inside"; ref: string; fx: number; fy: number }
  | { mode: "on"; ref: string; fx: number; sink: number; embed: boolean };

export interface OutlineEffect { type: "outline"; color: string; mode: "outer" | "inner" | "selective" | "tinted"; corners: boolean; light: string }
export interface ShadeEffect { type: "shade"; light: string; style: "cel" | "soft"; strength: number; highlight: boolean; scope?: "parts" | "whole"; dither?: boolean;
  /** dome (default): inflated silhouette; cylinder: bands along an axis; flat: deliberately unshaded (also exempts the node from a parent group's per-part shading). */
  form?: "dome" | "cylinder" | "flat"; axis?: "vertical" | "horizontal"; tones?: number }
/** Manual-style anti-aliasing: in-between tones in the notches of stepped color edges. */
export interface AAEffect { type: "aa"; against?: string; edges: "inner" | "outer" | "both" }
/** Linear ramp across the node's box (skies, water, backdrops): steps follow position, not form. */
export interface GradientEffect { type: "gradient"; from: string; dither: boolean; range: [number, number] | null; ease?: number; graded?: boolean; seam?: number; wave?: number }
/** Material texture built from clusters (see core/texture.ts). Several kinds may stack on one node. */
export interface TextureEffect { type: "texture"; kind: TextureKind; scale: number; scaleAuto?: boolean; tones?: number; density: number; seed: number; light: string; color?: string; tone?: number; dir?: "horizontal" | "vertical"; tile?: boolean; /** ground: the canvas row where it would end, and where its joints meet */ horizon?: number; vanish?: number }
/** Reflection of another node in this node's pixels (water), below canvas row `line`. */
export interface ReflectEffect { type: "reflect"; source: string; line: number; style: "mirror" | "column"; mix: number; wobble: number; gaps: number; seed: number; /** source="scene": nodes left out of the reflection */ exclude?: string[] }
/** Brightens this node's tones around another node (moonlight on sky, lamp halo, light spill). */
export interface GlowEffect { type: "glow"; source: string; /** the light sits at this joint of the source, a sculpt */ joint?: string; radius: number; strength: number; mode?: "radial" | "area"; color?: string; fade?: "top" | "bottom" | "left" | "right" }
/** A band painted around a form (stripes on a lighthouse, a belt, a ring on a vase): clipped to the
 *  node's silhouette and applied BEFORE shading, so it is shaded exactly like the form under it. */
export interface WrapEffect { type: "wrap"; rows: [number, number]; color: string; curve?: number }
/** Where this object meets another node (ground, water): foam or a contact shadow. */
export interface ContactEffect { type: "contact"; on: string; style: "foam" | "shadow"; color?: string; size: number; seed: number }
/** Glass with liquid: dark empty glass above `level`, meniscus, bubbles, specular, reflected light. */
export interface GlassEffect { type: "glass"; level: number; color: string; shine: string; bubbles: number; light: string; seed: number; clear?: number }
/** Hand-drawn pixels on a node, in node-local coordinates (`at` is relative to the node's box).
 *  Cells: "." leaves the pixel, "x" erases it, "+N"/"-N" move the pixel underneath N ramp steps
 *  (so the patch follows relighting and recolors), anything else is a palette color name.
 *  stage "shade": after lighting and texture, before outlines; "final": after outlines and AA. */
export interface PatchEffect { type: "patch"; at: [number, number]; rows: string[][]; stage: "shade" | "final" }
/** A group lit as one body with volume (see core/figure.ts): parts get depth=, decals ride on them. */
export interface FigureEffect { type: "figure"; light: string; tones?: number; shadow: number; occlusion: boolean; contact: "auto" | "none" | "outline"; outline?: string; unit: number }
/** Marks distributed over a node (see core/marks.ts). */
export interface MarksEffect { type: "marks"; glyph: string; density: number; size: number; flow: string; zone: string; jitter: number; seed: number; tone: number; color?: string; light: string; tufts: boolean }
export type Effect = MarksEffect | FigureEffect | PatchEffect | GlassEffect | OutlineEffect | ShadeEffect | AAEffect | GradientEffect | TextureEffect | ReflectEffect | GlowEffect | WrapEffect | ContactEffect;

/** A scene light: lights every object, not one. sun: a direction (low = sunset/sunrise light that
 *  rims vertical faces and casts long shadows); point: a lamp/candle/fire node with a reach. */
export interface SceneLight {
  name: string;
  kind: "sun" | "point";
  dir?: string; // sun: where the light comes FROM (left, right, top_right, ...)
  elevation?: "low" | "mid" | "high";
  source?: string; // point: the light node
  radius?: number; // point: reach in px
  color?: string; // rim color (default: one ramp step lighter)
  rim: number; // rim width in px; 0 = auto (scales with each object's height, 1..3)
  sky?: number; // steps of skylight on top-facing surfaces (they stay lighter in a backlit scene)
  strength: number; // 0..1 share of the light color in rim pixels
  shadow: number; // sun: cast shadow steps darker on the grounds (0 = none)
  ground?: string[]; // sun: nodes that receive cast shadows
  backlit: number; // steps darker for everything not in the rim (light behind the subject)
  exclude?: string[];
}

/** Scene-wide rendering style. Effects take their defaults from it, so every material is drawn at
 *  the same level of rendering; critique measures each object against the scene. */
export interface StyleProfile {
  preset: string;
  tones: number; // max shading tones per material (2..4)
  detail: number; // texture feature-size multiplier (bigger = chunkier, less detail)
  leafTicks: boolean;
  projection: "front" | "three_quarter";
  outline: "none" | "dark" | "selective";
  cleanup: boolean; // automatic per-object cleanup of stray pixels
  separation: boolean; // darken edges where overlapping objects have similar values
}
export const STYLE_PRESETS: Record<string, StyleProfile> = {
  flat: { preset: "flat", tones: 2, detail: 1.6, leafTicks: false, projection: "front", outline: "dark", cleanup: true, separation: true },
  cel: { preset: "cel", tones: 3, detail: 1.25, leafTicks: false, projection: "front", outline: "selective", cleanup: true, separation: true },
  rendered: { preset: "rendered", tones: 4, detail: 1, leafTicks: true, projection: "three_quarter", outline: "selective", cleanup: true, separation: true },
};
export const DEFAULT_STYLE: StyleProfile = { preset: "default", tones: 4, detail: 1, leafTicks: true, projection: "front", outline: "selective", cleanup: false, separation: false };

export interface ArtNode {
  id: number;
  name: string;
  kind: NodeKind;
  parent: number; // -1 for root
  children: number[];
  props: Record<string, string>; // raw expressions / color tokens, e.g. w:"10", fill:"skin.2", points:"[(0,0),(4,2)]"
  place: Placement | null;
  effects: Effect[];
  overlay: Overlay; // node-local (lx,ly) -> palette index (0 = erase); tiled, copy-on-write
  hidden: boolean;
  note?: string;
}

export interface CanvasInfo { mode: "pixel" | "vector"; w: number; h: number; bg: string }

export interface Spec {
  subject?: string;
  size?: string;
  palette_max?: number;
  light?: string;
  style?: string;
  parts?: string[];
  must_read_at?: string;
  [k: string]: unknown;
}


export const ROOT = 0;
const NAME_RE = /^[a-z_][a-z0-9_]*$/;

export class ArtDocument {
  canvas: CanvasInfo = { mode: "pixel", w: 32, h: 32, bg: "transparent" };
  palette = new Palette();
  nodes = new Map<number, ArtNode>();
  spec: Spec = {};
  style: StyleProfile = { ...DEFAULT_STYLE };
  lights: SceneLight[] = [];
  /** atmospheric perspective per depth layer: pixels of that layer mix toward `color` */
  haze: { layer: string; amount: number; color: string }[] = [];
  nextId = 1;
  /** Bumped on every mutation; renders and lints are cached against it. */
  version = 0;
  private pathCache: { version: number; byPath: Map<string, number>; byLeaf: Map<string, number[]> } | null = null;

  constructor() {
    this.nodes.set(ROOT, { id: ROOT, name: "", kind: "group", parent: -1, children: [], props: {}, place: null, effects: [], overlay: new Overlay(), hidden: false });
  }

  touch() { this.version++; }

  root(): ArtNode { return this.nodes.get(ROOT)!; }

  get(id: number): ArtNode {
    const n = this.nodes.get(id);
    if (!n) throw new ArtError(`internal: no node id ${id}`);
    return n;
  }

  path(id: number): string {
    const parts: string[] = [];
    let n = this.nodes.get(id);
    while (n && n.id !== ROOT) { parts.unshift(n.name); n = this.nodes.get(n.parent); }
    return parts.join(".");
  }

  private index() {
    if (this.pathCache && this.pathCache.version === this.version) return this.pathCache;
    const byPath = new Map<string, number>(), byLeaf = new Map<string, number[]>();
    for (const n of this.nodes.values()) {
      if (n.id === ROOT) continue;
      byPath.set(this.path(n.id), n.id);
      const l = byLeaf.get(n.name) ?? []; l.push(n.id); byLeaf.set(n.name, l);
    }
    this.pathCache = { version: this.version, byPath, byLeaf };
    return this.pathCache;
  }

  /** Find a node by full path, unique leaf name, or unique path suffix. Returns null if absent. */
  /** Find a name as seen from inside group `scope` (nearest enclosing match wins). */
  findIn(ref: string, scope: number): number {
    const id = this.lookup(ref, scope);
    if (id === null) throw new ArtError(`no node named "${ref}"`, { suggestions: suggest(ref, this.allNames()) });
    return id;
  }

  /** Find by path, unique leaf or suffix; `from` (a node) scopes ambiguous names to it. */
  tryFind(ref: string, from?: number): number | null {
    return this.lookup(ref, from !== undefined ? this.nodes.get(from)?.parent : undefined);
  }

  private lookup(ref: string, scope?: number): number | null {
    const ix = this.index();
    const exact = ix.byPath.get(ref);
    if (exact !== undefined) return exact;
    const hits = !ref.includes(".") ? ix.byLeaf.get(ref) ?? [] : [...ix.byPath.entries()].filter(([p]) => p.endsWith("." + ref)).map(([, id]) => id);
    if (hits.length > 1) {
      // names are scoped: from inside a group, "wall" means the nearest "wall" (a sibling first,
      // then one in an enclosing group) — two cabins can each have their own wall
      const near = scope !== undefined && scope >= 0 ? this.nearest(hits, scope) : null;
      if (near !== null) return near;
      throw new ArtError(`"${ref}" is ambiguous`, { suggestions: hits.map((i) => this.path(i)), hint: "use the full dotted path" });
    }
    return hits.length ? hits[0] : null;
  }

  /** The candidate whose parent is the closest enclosing scope (null on a tie or none). */
  private nearest(cands: number[], scope: number): number | null {
    const depthOf = new Map<number, number>();
    let d = 0;
    for (let a: number = scope; a >= 0; a = this.nodes.get(a)?.parent ?? -1) depthOf.set(a, d++);
    let best: number | null = null, bd = Infinity, tie = false;
    for (const c of cands) {
      let x = this.get(c).parent, extra = 0, hit: number | undefined;
      // walk up from the candidate until we meet an ancestor of `from`
      while (x >= 0 && (hit = depthOf.get(x)) === undefined) { x = this.nodes.get(x)?.parent ?? -1; extra++; }
      if (hit === undefined || extra > 0) continue; // only names directly in an enclosing scope
      if (hit < bd) { bd = hit; best = c; tie = false; } else if (hit === bd) tie = true;
    }
    return tie ? null : best;
  }

  find(ref: string): number {
    const id = this.tryFind(ref);
    if (id === null) throw new ArtError(`no node named "${ref}"`, { suggestions: suggest(ref, this.allNames()) });
    return id;
  }

  allNames(): string[] {
    const ix = this.index();
    return [...ix.byPath.keys(), ...ix.byLeaf.keys()];
  }

  /**
   * Split "hero.head.top" into a node and a trailing property, preferring the longest node path.
   * Returns prop = "" when the whole string is a node.
   */
  splitRef(ref: string, from?: number): { id: number | "canvas"; prop: string } {
    const segs = ref.split(".");
    if (segs[0] === "canvas") return { id: "canvas", prop: segs.slice(1).join(".") };
    for (let k = segs.length; k >= 1; k--) {
      const id = this.tryFind(segs.slice(0, k).join("."), from);
      if (id !== null) {
        const rest = segs.slice(k);
        if (rest.length > 1) throw new ArtError(`"${ref}": "${rest.join(".")}" is not a property of ${this.path(id)}`);
        return { id, prop: rest[0] ?? "" };
      }
    }
    throw new ArtError(`no node named "${segs[0]}" (in "${ref}")`, { suggestions: suggest(segs[0], [...this.allNames(), "canvas"]) });
  }

  addNode(parent: number, name: string, kind: NodeKind, props: Record<string, string> = {}, place: Placement | null = null): ArtNode {
    if (!NAME_RE.test(name)) throw new ArtError(`invalid node name "${name}"`, { hint: "use lowercase letters, digits and _, starting with a letter" });
    if (RESERVED_NAMES.has(name)) throw new ArtError(`"${name}" is reserved (it is a property/point name)`, { hint: `try "${name}_part"` });
    const p = this.get(parent);
    if (p.kind !== "group") throw new ArtError(`can't add "${name}" inside ${this.path(parent)}: only groups have children`);
    if (p.children.some((c) => this.get(c).name === name)) throw new ArtError(`${p.id === ROOT ? "canvas" : this.path(parent)} already has a child named "${name}"`, { hint: `use "edit ${name} ..." to change it, or pick another name` });
    const n: ArtNode = { id: this.nextId++, name, kind, parent, children: [], props, place, effects: [], overlay: new Overlay(), hidden: false };
    this.nodes.set(n.id, n);
    p.children.push(n.id);
    this.touch();
    return n;
  }

  removeNode(id: number) {
    const n = this.get(id);
    for (const c of [...n.children]) this.removeNode(c);
    const p = this.nodes.get(n.parent);
    if (p) p.children = p.children.filter((c) => c !== id);
    this.nodes.delete(id);
    this.touch();
  }

  /** Nodes that reference `id` by name (in props, placement, mirror source). */
  dependents(id: number): number[] {
    const out: number[] = [];
    const path = this.path(id), leaf = this.get(id).name;
    const mentions = (s: string) => new RegExp(`(^|[^A-Za-z0-9_.])(${escapeRe(path)}|${escapeRe(leaf)})(\\.|$|[^A-Za-z0-9_])`).test(s);
    for (const n of this.nodes.values()) {
      if (n.id === id) continue;
      const strs = [...Object.values(n.props), ...(n.place ? Object.values(n.place).map(String) : [])];
      if (strs.some(mentions)) out.push(n.id);
    }
    return out;
  }

  /** Root-level pixel layer for edits that don't belong to any node. Created on demand, kept on top. */
  paintLayer(): ArtNode {
    const id = this.tryFind("paint");
    if (id !== null) return this.get(id);
    const n = this.addNode(ROOT, "paint", "pixels", { w: "canvas.w", h: "canvas.h" }, { mode: "at", at: "(0,0)" });
    n.note = "auto-created layer for pixels not attached to any node";
    return n;
  }

  // ---------- serialization ----------

  toJSON() {
    const nodes = [...this.nodes.values()].map((n) => ({
      id: n.id, name: n.name, kind: n.kind, parent: n.parent, children: n.children, props: n.props, place: n.place, effects: n.effects,
      overlay: n.overlay.toJSON(),
      hidden: n.hidden || undefined, note: n.note,
    }));
    return { format: "artsystem", version: 1, canvas: this.canvas, palette: this.palette.toJSON(), spec: this.spec, style: this.style, ...(this.lights.length ? { lights: this.lights } : {}), ...(this.haze.length ? { haze: this.haze } : {}), nextId: this.nextId, nodes };
  }

  static fromJSON(j: any): ArtDocument {
    if (j?.format !== "artsystem") throw new ArtError("not an AI Game Toolkit project file");
    const d = new ArtDocument();
    d.canvas = j.canvas;
    d.palette = Palette.fromJSON(j.palette);
    d.spec = j.spec ?? {};
    d.style = { ...DEFAULT_STYLE, ...(j.style ?? {}) };
    d.lights = (j.lights ?? []).map((x: SceneLight) => ({ ...x }));
    d.haze = (j.haze ?? []).map((x: ArtDocument["haze"][number]) => ({ ...x }));
    d.nextId = j.nextId;
    d.nodes.clear();
    for (const n of j.nodes) {
      const ov = Overlay.fromJSON(n.overlay);
      d.nodes.set(n.id, { id: n.id, name: n.name, kind: n.kind, parent: n.parent, children: n.children, props: n.props, place: n.place, effects: n.effects ?? [], overlay: ov, hidden: !!n.hidden, note: n.note });
    }
    return d;
  }

  /** Deep copy (used for history snapshots and dry runs). structuredClone handles Maps/typed arrays. */
  clone(): ArtDocument {
    const d = new ArtDocument();
    d.canvas = { ...this.canvas };
    d.palette = this.palette.clone();
    d.spec = structuredClone(this.spec);
    d.style = { ...this.style };
    d.lights = this.lights.map((x) => ({ ...x }));
    d.haze = this.haze.map((x) => ({ ...x }));
    d.nextId = this.nextId;
    d.version = this.version;
    d.nodes = new Map([...this.nodes].map(([k, n]) => [k, { ...n, children: [...n.children], props: { ...n.props }, place: n.place ? { ...n.place } : null, effects: n.effects.map((e) => ({ ...e })), overlay: n.overlay.clone() }]));
    return d;
  }
}

function escapeRe(s: string) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
