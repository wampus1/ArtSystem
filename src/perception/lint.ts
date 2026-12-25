// Pixel-art lint: best practice turned into machine-checkable rules with locations and fixes.
// All rules are O(W*H) (plus small per-chain work) over the composited canvas.
//
// Finding ids are deterministic ("orphan_pixel@22,9") so they can be referenced by apply_fixes
// and waived with a reason across turns.

import { gridOf, toneBlocks } from "./mixels.js";
import { ArtDocument } from "../core/document.js";
import { render, Rendered, opaqueCount, visibleCounts } from "../core/render.js";
import { deltaE, lightness } from "../core/color.js";
import { PaletteEntry } from "../core/palette.js";
import { distanceInside } from "../core/raster.js";
import { lightDir, Layered } from "../core/effects.js";

export type Severity = "error" | "warn" | "info";

export interface Finding {
  id: string;
  rule: string;
  severity: Severity;
  x?: number;
  y?: number;
  node?: string;
  msg: string;
  fix?: string; // ArtScript that resolves it
}

export const RULES: Record<string, string> = {
  layout: "a node failed to resolve (bad reference, cycle, missing size) or resolved with a warning",
  orphan_pixel: "a pixel whose color matches none of its 8 neighbors (noise); isolated dots on transparency are info only",
  doubles: "an L-shaped corner in a 1px line (the corner pixel is redundant and makes the line look thick)",
  jaggies: "uneven step lengths in a line or curve (e.g. 3-1-3), which read as bumps; steps should be constant or change gradually",
  pillow_shading: "shading that follows the outline inward instead of a light direction",
  color_count: "more colors in use than the spec allows",
  near_duplicate_colors: "two colors in use that are nearly indistinguishable; merge them",
  ramp_contrast: "adjacent steps of a ramp too close in lightness to read as separate tones",
  off_canvas: "a node extends beyond the canvas",
  hidden_part: "a node is drawn but fully covered by others",
  sliver: "a node is mostly covered and only a 1px-thin strip of it shows (reads as noise; hide it, move it, or reorder)",
  banding: "a strip of one tone, 1px wide, running between a darker and a lighter tone of the same ramp (tones stacked parallel to an edge read as lines, not form)",
  mixels: "pixels of two sizes in one picture: enlarged art beside art that is not, or shading in 2x2 to 4x4 rectangles within lines 1px wide",
  pure_black: "pure black (or near-black, untinted) in use; most pixel artists tint their darkest color toward the shadow hue (info: some styles use black deliberately)",
};

const N8: [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

export interface LintOptions {
  rules?: string[];
  waived?: Set<string>;
  /** Another document whose cached lint may seed an incremental pass (e.g. the pre-transaction doc). */
  base?: ArtDocument;
}

/** Inclusive-exclusive canvas window [x0,x1) x [y0,y1). */
interface Win { x0: number; y0: number; x1: number; y1: number }

/** Rules whose findings depend only on nearby pixels (re-checked inside a dirty window). */
const LOCAL = new Set(["orphan_pixel", "doubles", "jaggies", "banding"]);

interface LintState { version: number; ctx: string; r: Rendered; all: Finding[]; band?: Uint8Array }
/** Per document, one entry per context (rule subset/spec/palette...), so a filtered lint call
 *  doesn't evict the full-rule state that apply receipts update incrementally. */
const lintCache = new WeakMap<ArtDocument, Map<string, { wkey: string; out: Finding[]; st: LintState }>>();
export const lintStats = { full: 0, incremental: 0, lastDirty: 0 };

/** Everything besides pixels that findings depend on. If it changed, an incremental pass is unsafe. */
function contextKey(doc: ArtDocument, rules: string[] | undefined): string {
  let paths = "";
  for (const n of doc.nodes.values()) paths += `${n.id}:${n.name}:${n.parent}:${n.kind}:${n.hidden ? 1 : 0};`;
  return `${rules?.join(",") ?? "*"}|${JSON.stringify(doc.spec)}|${JSON.stringify(doc.palette.toJSON())}|${doc.canvas.w}x${doc.canvas.h}|${hash(paths)}${paths.length}`;
}

export function lint(doc: ArtDocument, opt: LintOptions = {}): Finding[] {
  const wkey = opt.waived ? [...opt.waived].sort().join(",") : "";
  const ctx = contextKey(doc, opt.rules);
  let m = lintCache.get(doc);
  if (!m) { m = new Map(); lintCache.set(doc, m); }
  const hit = m.get(ctx);
  if (hit && hit.st.version === doc.version && hit.wkey === wkey) return hit.out;
  const prev = hit?.st ?? (opt.base ? lintCache.get(opt.base)?.get(ctx)?.st : undefined);
  let st: LintState;
  if (prev && prev.version === doc.version) st = prev; // only waivers changed
  else st = (prev && incremental(doc, opt, prev, ctx)) || full(doc, opt, ctx);
  const out = opt.waived?.size ? st.all.filter((f) => !opt.waived!.has(f.id)) : st.all;
  if (m.size > 6 && !m.has(ctx)) m.delete(m.keys().next().value!);
  m.set(ctx, { wkey, out, st });
  return out;
}

const rank: Record<Severity, number> = { error: 0, warn: 1, info: 2 };
function sortFindings(out: Finding[]) {
  out.sort((a, b) => rank[a.severity] - rank[b.severity] || a.rule.localeCompare(b.rule) || (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0));
}

function collector(out: Finding[]): Add {
  return (f) => {
    const id = f.id ?? `${f.rule}@${f.x ?? ""},${f.y ?? ""}${f.node && f.x === undefined ? f.node : ""}`;
    out.push({ ...f, id });
  };
}

function full(doc: ArtDocument, opt: LintOptions, ctx: string): LintState {
  lintStats.full++;
  const r = render(doc);
  const on = (rule: string) => !opt.rules || opt.rules.includes(rule);
  const all: Finding[] = [];
  const add = collector(all);
  const W: Win = { x0: 0, y0: 0, x1: doc.canvas.w, y1: doc.canvas.h };
  global(doc, r, add, on);
  if (on("orphan_pixel")) orphans(doc, r, add, W);
  if (on("doubles")) doubles(doc, r, add, W);
  if (on("jaggies")) jaggies(doc, r, add, W, null);
  const band = on("banding") ? banding(doc, r, add, null, null) : undefined;
  sortFindings(all);
  return { version: doc.version, ctx, r, all, band };
}

/** Non-local rules: cheap (cached per node raster) or O(colors), so always recomputed. */
function global(doc: ArtDocument, r: Rendered, add: Add, on: (rule: string) => boolean) {
  if (on("layout")) {
    for (const e of r.errors) add({ rule: "layout", severity: "error", node: doc.path(e.node), msg: e.msg, id: `layout@${doc.path(e.node)}` });
    for (const w of r.warnings) add({ rule: "layout", severity: "info", node: doc.path(w.node), msg: w.msg, id: `layout_note@${doc.path(w.node)}:${hash(w.msg)}` });
  }
  if (on("pillow_shading")) pillow(doc, r, add);
  if (on("pure_black")) pureBlack(doc, r, add);
  if (on("mixels")) mixels(doc, r, add);
  if (on("color_count") || on("near_duplicate_colors") || on("ramp_contrast")) colors(doc, r, add, on);
  if (on("off_canvas") || on("hidden_part") || on("sliver")) nodeChecks(doc, r, add, on);
}

/**
 * Re-check local rules only where pixels (or owners) changed since `prev`. Orphans need a 1px
 * margin, doubles a few px (arm length + flag order); jaggies re-trace every 1px chain that
 * touches the window to its true ends, so results match a full pass. Falls back (returns null)
 * when the change is large, where a full pass is as cheap.
 */
function incremental(doc: ArtDocument, opt: LintOptions, prev: LintState, ctx: string): LintState | null {
  const r = render(doc);
  const a = prev.r, W = doc.canvas.w, H = doc.canvas.h;
  if (a.canvas.w !== W || a.canvas.h !== H) return null;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  const ad = a.canvas.data, bd = r.canvas.data, ao = a.owner, bo = r.owner, al = a.lock, bl = r.lock;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      if (ad[i] !== bd[i] || ao[i] !== bo[i] || al[i] !== bl[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  const on = (rule: string) => !opt.rules || opt.rules.includes(rule);
  const all: Finding[] = [];
  const add = collector(all);
  global(doc, r, add, on);
  if (x1 < 0) { // no pixel changed: keep local findings as they were
    for (const f of prev.all) if (LOCAL.has(f.rule)) all.push(f);
    sortFindings(all);
    lintStats.incremental++; lintStats.lastDirty = 0;
    return { version: doc.version, ctx, r, all, band: prev.band };
  }
  const area = (x1 - x0 + 1) * (y1 - y0 + 1);
  if (area > W * H * 0.3) return null;
  lintStats.incremental++; lintStats.lastDirty = area;
  const clip = (m: number): Win => ({ x0: Math.max(0, x0 - m), y0: Math.max(0, y0 - m), x1: Math.min(W, x1 + 1 + m), y1: Math.min(H, y1 + 1 + m) });
  const inWin = (f: Finding, w: Win) => f.x !== undefined && f.y !== undefined && f.x >= w.x0 && f.x < w.x1 && f.y >= w.y0 && f.y < w.y1;
  const oWin = clip(1), dKeep = clip(6), dRun = clip(14); // doubles: arms (2) + staircase radius (3) + dedupe warm-up
  const touched = new Uint8Array(W * H); // pixels on any re-traced chain
  if (on("orphan_pixel")) orphans(doc, r, add, oWin);
  if (on("doubles")) { const tmp: Finding[] = []; doubles(doc, r, collector(tmp), dRun); for (const f of tmp) if (inWin(f, dKeep)) all.push(f); }
  // a changed pixel can turn its neighbor into a junction, which ends the chain one pixel further on
  if (on("jaggies")) jaggies(doc, r, add, clip(2), touched);
  let band: Uint8Array | undefined, flooded: Uint8Array | null = null;
  if (on("banding")) {
    if (!prev.band) return null;
    band = prev.band.slice();
    flooded = new Uint8Array(W * H);
    banding(doc, r, add, { band, win: clip(1), seeds: clip(2) }, flooded);
  }
  for (const f of prev.all) {
    if (!LOCAL.has(f.rule)) continue;
    if (f.rule === "orphan_pixel" && inWin(f, oWin)) continue;
    if (f.rule === "doubles" && inWin(f, dKeep)) continue;
    if (f.rule === "jaggies" && (inWin(f, clip(2)) || touched[f.y! * W + f.x!])) continue;
    if (f.rule === "banding" && (inWin(f, clip(2)) || flooded![f.y! * W + f.x!])) continue;
    all.push(f);
  }
  // a chain re-traced in this pass may also have been kept from prev (finding outside the window
  // on an untouched pixel): dedupe by id
  const seen = new Set<string>();
  const dedup = all.filter((f) => (seen.has(f.id) ? false : (seen.add(f.id), true)));
  sortFindings(dedup);
  return { version: doc.version, ctx, r, all: dedup, band };
}

function hash(s: string): string {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return (h >>> 0).toString(36).slice(0, 5);
}

type Add = (f: Omit<Finding, "id"> & { id?: string }) => void;

function ownerPath(doc: ArtDocument, r: Rendered, x: number, y: number): string | undefined {
  const id = r.owner[y * doc.canvas.w + x];
  return id ? doc.path(id) : undefined;
}

function key(doc: ArtDocument, idx: number): string {
  return idx === 0 ? "." : doc.palette.entry(idx)?.key ?? `#${idx}`;
}

function orphans(doc: ArtDocument, r: Rendered, add: Add, win: Win) {
  const { w, h } = doc.canvas, d = r.canvas.data;
  for (let y = win.y0; y < win.y1; y++) for (let x = win.x0; x < win.x1; x++) {
    const c = d[y * w + x];
    if (!c) continue;
    // fast path: any same-colored neighbor means not an orphan (no allocation)
    let same = false;
    for (let k = 0; k < 8 && !same; k++) {
      const xx = x + N8[k][0], yy = y + N8[k][1];
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && d[yy * w + xx] === c) same = true;
    }
    if (same) continue;
    let opaque = 0;
    const counts = new Map<number, number>();
    for (const [dx, dy] of N8) {
      const xx = x + dx, yy = y + dy;
      const v = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : d[yy * w + xx];
      if (v) { opaque++; counts.set(v, (counts.get(v) ?? 0) + 1); }
    }
    // deliberate single-pixel details: a node that is itself tiny (an eye, a stud)
    const oid = r.owner[y * w + x];
    if (oid && textured(doc, oid)) { add({ rule: "orphan_pixel", severity: "info", x, y, node: ownerPath(doc, r, x, y), msg: `texture detail (${key(doc, c)}) from a texture/reflect effect` }); continue; }
    if (oid && dithered(doc, oid)) {
      let far = 0; // same color 2px away in a dither lattice
      for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2], [2, -2], [-2, 2]]) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h && d[yy * w + xx] === c) far++; }
      if (far >= 2) { add({ rule: "orphan_pixel", severity: "info", x, y, node: ownerPath(doc, r, x, y), msg: `dither dot (${key(doc, c)}) at the edge of a dithered transition` }); continue; }
    }
    if (oid) {
      const n = doc.get(oid);
      const b = r.layout.boxes.get(oid);
      if (n.kind !== "pixels" && b && b.w * b.h <= 4 && n.overlay.size === 0) continue;
      if (n.kind === "feature" || n.kind === "sprite" || n.props.keep === "true") continue; // features, sprite maps and kept nodes are drawn pixel by pixel on purpose
      if (n.kind === "mirror") {
        const sb = r.layout.boxes.get(doc.tryFind(n.props.source) ?? -1);
        if (sb && sb.w * sb.h <= 4) continue;
      }
    }
    if (!opaque) { add({ rule: "orphan_pixel", severity: "info", x, y, node: ownerPath(doc, r, x, y), msg: `isolated ${key(doc, c)} pixel on transparency (fine if it's a sparkle/star)` }); continue; }
    let best = 0, bc = 0;
    for (const [v, n] of counts) if (n > bc) { bc = n; best = v; }
    // Calibrated on professional art: hand-placed single pixels are mostly deliberate in-between
    // tones (manual AA / transitions) or specular highlights. Procedural pixels are never
    // deliberate, so only hand-placed ones get the benefit of the doubt.
    if (r.lock[y * w + x]) {
      const why = deliberateSingle(doc, c, counts);
      if (why) { add({ rule: "orphan_pixel", severity: "info", x, y, node: ownerPath(doc, r, x, y), msg: `single ${key(doc, c)} pixel reads as ${why} (fine if intended)`, fix: `set (${x},${y})=${key(doc, best)}` }); continue; }
    }
    add({ rule: "orphan_pixel", severity: "warn", x, y, node: ownerPath(doc, r, x, y), msg: `single ${key(doc, c)} pixel surrounded by other colors`, fix: `set (${x},${y})=${key(doc, best)}` });
  }
}

/** Does this node or any descendant use a non-dome rendering (cylinder, flat, texture)? */
function deliberateForm(doc: ArtDocument, id: number): boolean {
  const stack = [id];
  while (stack.length) {
    const n = doc.get(stack.pop()!);
    if (n.kind === "sprite") return true; // each of its forms is lit by the engine
    if (n.effects.some((e) => e.type === "texture" || (e.type === "shade" && (e.form ?? "dome") !== "dome"))) return true;
    stack.push(...n.children);
  }
  return false;
}

/** Is this node (or an ancestor) carrying a deliberate cluster texture or reflection? */
function textured(doc: ArtDocument, id: number): boolean {
  for (let n = doc.nodes.get(id); n; n = doc.nodes.get(n.parent)) if (n.effects.some((e) => e.type === "texture" || e.type === "reflect" || e.type === "marks")) return true;
  return false;
}

/** Is this node (or an ancestor) shaded with ordered dithering? */
function dithered(doc: ArtDocument, id: number): boolean {
  for (let n = doc.nodes.get(id); n; n = doc.nodes.get(n.parent)) if (n.effects.some((e) => (e.type === "shade" && e.dither) || (e.type === "gradient" && e.dither) || e.type === "glow")) return true;
  return false;
}

/** Does a lone hand-placed pixel look like deliberate AA or a highlight? Returns the reading or null. */
function deliberateSingle(doc: ArtDocument, c: number, neighbors: Map<number, number>): string | null {
  const pal = doc.palette, ramp = pal.rampOf(c), L = pal.lightnessTable();
  const ns = [...neighbors.keys()];
  const sameRamp = ramp ? ns.some((v) => pal.rampOf(v) === ramp) : false;
  const ls = ns.map((v) => L[v]), lc = L[c], lo = Math.min(...ls), hi = Math.max(...ls);
  if (lc > lo + 0.01 && lc < hi - 0.01 && (sameRamp || ns.length >= 2)) return "an in-between tone (manual anti-aliasing / transition)";
  if (lc > hi + 0.01 && (sameRamp || lc > hi + 0.2)) return "a highlight / light point";
  return null;
}

function doubles(doc: ArtDocument, r: Rendered, add: Add, win: Win) {
  const { w, h } = doc.canvas, d = r.canvas.data;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  // only "is the arm longer than 1?" matters, so arms are measured up to 2 (keeps the rule local)
  const arm = (x: number, y: number, dx: number, dy: number, c: number) => { let n = 0; while (n < 2 && at(x + dx * (n + 1), y + dy * (n + 1)) === c) n++; return n; };
  const flagged = new Set<number>(); // one report per L: either pixel fixes it, fixing both breaks the line
  const cands: { x: number; y: number; c: number; best: number }[] = [];
  for (let y = win.y0; y < win.y1; y++) for (let x = win.x0; x < win.x1; x++) {
    const c = d[y * w + x];
    if (!c) continue;
    // exactly two same-color 4-neighbors, perpendicular to each other
    const n4: [number, number][] = [];
    for (const v of [[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]) if (at(x + v[0], y + v[1]) === c) n4.push(v);
    if (n4.length !== 2) continue;
    const [a, b] = n4;
    if (a[0] === -b[0] && a[1] === -b[1]) continue; // straight, not a corner
    // removing p must keep everything connected: other same-color diagonals must touch a or b
    let redundant = true;
    for (const [dx, dy] of N8) {
      if (dx === 0 || dy === 0) continue;
      if (at(x + dx, y + dy) !== c) continue;
      const touchA = Math.abs(dx - a[0]) + Math.abs(dy - a[1]) === 1, touchB = Math.abs(dx - b[0]) + Math.abs(dy - b[1]) === 1;
      if (!touchA && !touchB) { redundant = false; break; }
    }
    if (!redundant) continue;
    if (["feature", "sprite"].includes(doc.nodes.get(r.owner[y * w + x])?.kind ?? "")) continue; // drawn pixel by pixel on purpose
    if (at(x + a[0] + b[0], y + a[1] + b[1]) === c) continue; // filled corner, not a line
    if (Math.min(arm(x, y, a[0], a[1], c), arm(x, y, b[0], b[1], c)) > 1) continue; // deliberate square corner
    const ramp = doc.palette.rampOf(c);
    if (ramp) {
      // a stroke is a line against OTHER materials; if this pixel touches another tone of its own
      // ramp (even diagonally) it is part of a shading cluster, whose shape isn't a "double"
      let bandEdge = false;
      for (const [dx, dy] of N8) { const v = at(x + dx, y + dy); if (v && v !== c && doc.palette.rampOf(v) === ramp) { bandEdge = true; break; } }
      if (bandEdge) continue;
    }
    const counts = new Map<number, number>();
    for (const [dx, dy] of N8) { const v = at(x + dx, y + dy); if (v !== c) counts.set(v, (counts.get(v) ?? 0) + 1); }
    let best = 0, bc = -1;
    for (const [v, n] of counts) if (n > bc) { bc = n; best = v; }
    if (flagged.has((y - 1) * w + x) || flagged.has(y * w + x - 1)) continue;
    flagged.add(y * w + x);
    cands.push({ x, y, c, best });
  }
  // A lone L in an otherwise clean line is the classic mistake. When the Ls repeat along the line
  // (every step overlaps: a 4-connected "staircase"), it is a deliberate bolder line style that
  // professionals use on contours, so it is reported as info.
  const at2 = new Map<number, number>();
  for (const k of cands) at2.set(k.y * w + k.x, k.c);
  for (const k of cands) {
    let near = 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 2) continue;
      if (at2.get((k.y + dy) * w + k.x + dx) === k.c) near++;
    }
    const oid = r.owner[k.y * w + k.x];
    if (oid && textured(doc, oid)) { add({ rule: "doubles", severity: "info", x: k.x, y: k.y, node: ownerPath(doc, r, k.x, k.y), msg: `L-corner in ${key(doc, k.c)} texture/reflection strokes (deliberate)` }); continue; }
    if (near) add({ rule: "doubles", severity: "info", x: k.x, y: k.y, node: ownerPath(doc, r, k.x, k.y), msg: `stepped (4-connected) ${key(doc, k.c)} line: reads bolder; fine as a deliberate contour style, use pixel-perfect diagonals for thin lines`, fix: `set (${k.x},${k.y})=${key(doc, k.best)}` });
    else add({ rule: "doubles", severity: "warn", x: k.x, y: k.y, node: ownerPath(doc, r, k.x, k.y), msg: `L-corner in a 1px ${key(doc, k.c)} line makes it look doubled`, fix: `set (${k.x},${k.y})=${key(doc, k.best)}` });
  }
}

/**
 * Trace 1px chains per color and check run-length regularity on monotone stretches.
 * Seeds are line pixels inside `win`; each chain is walked to BOTH ends (even outside the window)
 * and traced from its lower-index end, so a windowed pass finds exactly what a full pass would
 * for every chain touching the window. `touched` (if given) receives every traced pixel.
 */
function jaggies(doc: ArtDocument, r: Rendered, add: Add, win: Win, touched: Uint8Array | null) {
  const { w, h } = doc.canvas, d = r.canvas.data;
  const deg = new Int8Array(w * h).fill(-1); // lazily computed same-color 8-neighbor count
  const degAt = (i: number): number => {
    let n = deg[i];
    if (n >= 0) return n;
    const c = d[i];
    n = 0;
    if (c) {
      const x = i % w, y = (i - x) / w;
      for (let k = 0; k < 8; k++) {
        const xx = x + N8[k][0], yy = y + N8[k][1];
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && d[yy * w + xx] === c) n++;
      }
    }
    deg[i] = n;
    return n;
  };
  const isLine = (i: number) => { const g = degAt(i); return g >= 1 && g <= 2; };
  const STEP = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;
  const nextOf = (cur: number, prev: number, seen: Uint8Array | Set<number>, c: number): number => {
    const cx = cur % w, cy = (cur - cx) / w;
    // prefer 4-neighbors so we walk the line in order
    for (const [dx, dy] of STEP) {
      const xx = cx + dx, yy = cy + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const j = yy * w + xx;
      const was = seen instanceof Set ? seen.has(j) : seen[j];
      if (j !== prev && !was && d[j] === c) return j;
    }
    return -1;
  };
  const seen = new Uint8Array(w * h);
  const reported = new Set<string>();
  const trace = (start: number) => {
    const c = d[start];
    const chain: [number, number][] = [];
    let cur = start, prev = -1;
    while (cur >= 0 && !seen[cur] && isLine(cur)) {
      seen[cur] = 1;
      if (touched) touched[cur] = 1;
      const cx = cur % w;
      chain.push([cx, (cur - cx) / w]);
      const next = nextOf(cur, prev, seen, c);
      prev = cur; cur = next;
    }
    return chain;
  };
  const full = win.x0 === 0 && win.y0 === 0 && win.x1 === w && win.y1 === h;
  if (full) {
    for (let start = 0; start < w * h; start++) {
      if (seen[start] || !isLine(start) || degAt(start) !== 1) continue; // start from endpoints
      process(trace(start));
    }
  } else {
    // A line pixel has at most 2 same-color neighbors, so each chain is a simple path: walk both
    // ways to its ends. A full pass traces each chain from its lowest-index degree-1 end (chains
    // with no such end, e.g. loops or junction-to-junction runs, are never traced), so do the same.
    const neigh = (i: number): number[] => {
      const out: number[] = [], c = d[i], x = i % w, y = (i - x) / w;
      for (const [dx, dy] of STEP) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && d[yy * w + xx] === c) out.push(yy * w + xx);
      }
      return out;
    };
    const walk = (from: number, first: number, path: number[]): number => { // returns end, or -1 for a loop
      let prev = from, cur = first;
      for (;;) {
        if (cur === from) return -1;
        if (!isLine(cur)) return prev;
        path.push(cur);
        const ns = neigh(cur).filter((j) => j !== prev);
        if (!ns.length) return cur;
        prev = cur; cur = ns[0];
      }
    };
    for (let y = win.y0; y < win.y1; y++) for (let x = win.x0; x < win.x1; x++) {
      const i = y * w + x;
      if (seen[i] || !isLine(i)) continue;
      const path = [i], ns = neigh(i);
      const e1 = ns.length === 1 ? i : walk(i, ns[0], path);
      const e2 = e1 < 0 ? -1 : walk(i, ns.length === 1 ? ns[0] : ns[1], path);
      const starts = e1 < 0 || e2 < 0 ? [] : [e1, e2].filter((e) => degAt(e) === 1);
      if (!starts.length) { for (const p of path) seen[p] = 1; continue; }
      process(trace(Math.min(...starts)));
    }
  }

  function process(chain: [number, number][]) {
    if (chain.length < 6) return;
    // split into stretches monotone in both axes
    let s = 0;
    while (s < chain.length - 1) {
      let sx = 0, sy = 0, e = s + 1;
      for (; e < chain.length; e++) {
        const dx = Math.sign(chain[e][0] - chain[e - 1][0]), dy = Math.sign(chain[e][1] - chain[e - 1][1]);
        if ((dx && sx && dx !== sx) || (dy && sy && dy !== sy)) break;
        if (dx) sx = dx; if (dy) sy = dy;
      }
      checkStretch(chain.slice(s, e));
      s = e - 1;
    }
  }
  function checkStretch(pts: [number, number][]) {
    if (pts.length < 6) return;
    const spanX = Math.abs(pts[pts.length - 1][0] - pts[0][0]), spanY = Math.abs(pts[pts.length - 1][1] - pts[0][1]);
    if (!spanX || !spanY) return; // straight horizontal/vertical
    const major = spanX >= spanY ? 0 : 1, minor = 1 - major;
    const runs: { len: number; at: [number, number] }[] = [];
    for (const p of pts) {
      const last = runs[runs.length - 1];
      if (last && last.at[minor] === p[minor]) last.len++;
      else runs.push({ len: 1, at: p });
    }
    if (runs.length < 4) return;
    for (let i = 1; i < runs.length - 1; i++) {
      // the end runs may be truncated (only ever longer in reality), so next to an end
      // only a dip is certain; a peak needs two complete neighbors
      const nearEnd = i === 1 || i === runs.length - 2;
      const a = runs[i - 1].len, b = runs[i].len, cc = runs[i + 1].len;
      const dip = b <= Math.min(a, cc) - 2, peak = b >= Math.max(a, cc) + 2;
      const bump = dip || (peak && !nearEnd);
      if (!bump) continue;
      const [x, y] = runs[i].at;
      const id = `jaggies@${x},${y}`;
      if (reported.has(id)) continue;
      reported.add(id);
      add({ rule: "jaggies", severity: "warn", x, y, node: ownerPath(doc, r, x, y), msg: `step lengths ${a}-${b}-${cc} along this line form a bump; aim for constant or gradually changing steps (e.g. 3-3-2-2-1)`, id });
    }
  }
}

/** Compare how tone correlates with distance-to-edge vs. with the light direction, per top-level form. */
function pillow(doc: ArtDocument, r: Rendered, add: Add) {
  const pal = doc.palette;
  const light = lightDir(String(doc.spec.light ?? "top_left"));
  for (const id of doc.root().children) {
    const l = r.nodes.get(id);
    if (!l || !l.raster.w) continue;
    // tone that follows the edge is deliberate under these renderings: cylinders (bands parallel to
    // the sides), material textures (courses, facets, clumps), flat planes with outlines
    if (deliberateForm(doc, id)) continue;
    // node rasters are reused across renders while unchanged, so cache the verdict per raster
    const ck = `${light[0]},${light[1]}|${doc.palette.size}`;
    let pc = pillowCache.get(l);
    if (!pc || pc.k !== ck) { pc = { k: ck, v: pillowStats(l) }; pillowCache.set(l, pc); }
    const v = pc.v;
    if (!v) continue;
    const { cd, cp } = v;
    if (cd > 0.55 && Math.abs(cp) < 0.2) {
      add({ rule: "pillow_shading", severity: "warn", node: doc.path(id), msg: `tone follows distance from the edge (r=${cd.toFixed(2)}) but not the light direction (r=${cp.toFixed(2)}): pillow shading. Light it from one side (spec light=${doc.spec.light ?? "top_left"}) with the form that fits the material: shade form=dome (round), form=cylinder, a texture (rock, foliage), or flat planes` });
    }
  }
  function pillowStats(l: Layered): { cd: number; cp: number } | null {
    // a correlation over >1M pixels is just as decisive on a nearest-neighbor subsample
    const S = Math.max(1, Math.ceil(Math.sqrt((l.raster.w * l.raster.h) / (1 << 20))));
    const w = Math.ceil(l.raster.w / S), h = Math.ceil(l.raster.h / S);
    let data = l.raster.data;
    if (S > 1) {
      const src = data, W0 = l.raster.w;
      data = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = src[y * S * W0 + x * S];
    }
    const { rampId, stepNorm } = pal.tables();
    const mask = new Uint8Array(w * h);
    let n = 0, cx = 0, cy = 0;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (data[i] && rampId[data[i]]) { mask[i] = 1; n++; cx += x; cy += y; }
    if (n < 30) return null;
    cx /= n; cy /= n;
    const dist = distanceInside(mask, w, h);
    // streaming Pearson sums (tone vs. capped edge distance, tone vs. position along the light);
    // tone is the per-ramp normalized step so mixed materials compare fairly
    let sx = 0, sd = 0, sp = 0, sxx = 0, sdd = 0, spp = 0, sxd = 0, sxp = 0;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      if (!mask[i]) continue;
      const t = stepNorm[data[i]], dd = Math.min(dist[i] * S, 4), pp = -((x - cx) * light[0] + (y - cy) * light[1]);
      sx += t; sd += dd; sp += pp; sxx += t * t; sdd += dd * dd; spp += pp * pp; sxd += t * dd; sxp += t * pp;
    }
    const r = (sab: number, sa: number, sb: number, saa: number, sbb: number) => {
      const cov = sab - (sa * sb) / n, va = saa - (sa * sa) / n, vb = sbb - (sb * sb) / n;
      return va > 1e-9 && vb > 1e-9 ? cov / Math.sqrt(va * vb) : 0;
    };
    return { cd: r(sxd, sx, sd, sxx, sdd), cp: r(sxp, sx, sp, sxx, spp) };
  }

}

const pillowCache = new WeakMap<Layered, { k: string; v: { cd: number; cp: number } | null }>();


function colors(doc: ArtDocument, r: Rendered, add: Add, on: (r: string) => boolean) {
  const hist = new Uint32Array(256);
  const cd = r.canvas.data;
  for (let i = 0; i < cd.length; i++) hist[cd[i]]++;
  const used = new Map<number, number>();
  for (let v = 1; v < 256; v++) if (hist[v]) used.set(v, hist[v]);
  const pal = doc.palette;
  const small = !!doc.spec.cell || (doc.canvas.w <= 48 && doc.canvas.h <= 48); // two ramps meeting in the dark is normal in a sprite
  const max = doc.spec.palette_max;
  if (on("color_count") && max && used.size > max) {
    const least = [...used].sort((a, b) => a[1] - b[1]).slice(0, used.size - max).map(([i, n]) => `${pal.entry(i)!.key}(${n}px)`);
    add({ rule: "color_count", severity: "warn", msg: `${used.size} colors in use; spec allows ${max}. Least used: ${least.join(", ")}`, id: "color_count" });
  }
  if (on("near_duplicate_colors")) {
    const ids = [...used.keys()];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = pal.entry(ids[i])!, b = pal.entry(ids[j])!;
      const de = deltaE(a.rgb, b.rgb);
      if (/_(lit\d*|grade)_|_in\d+(\.|$)/.test(`${a.name} ${b.name}`.replace(/ /g, "_ "))) continue; // colored light and jelly: the engine made them so
      if (de < 0.035) add({ rule: "near_duplicate_colors", severity: small || (a.group === "outline") !== (b.group === "outline") ? "info" : "warn", msg: `${a.name} and ${b.name} are nearly identical (ΔE=${de.toFixed(3)}); use one`, id: `near_duplicate_colors@${a.name}~${b.name}` });
    }
  }
  if (on("ramp_contrast")) {
    for (const ramp of pal.ramps.values()) {
      if (!ramp.indices.some((i) => used.has(i))) continue;
      for (let s = 1; s < ramp.indices.length; s++) {
        const a = pal.entry(ramp.indices[s - 1])!, b = pal.entry(ramp.indices[s])!;
        const dl = Math.abs(lightnessOf(b) - lightnessOf(a));
        if (dl < 0.045) add({ rule: "ramp_contrast", severity: "warn", msg: `${a.name}→${b.name} lightness differs by only ${dl.toFixed(3)}; tones will merge (aim ≥ 0.06)`, id: `ramp_contrast@${a.name}` });
      }
    }
  }
}

const lightnessOf = (e: PaletteEntry) => lightness(e.rgb);

function nodeChecks(doc: ArtDocument, r: Rendered, add: Add, on: (r: string) => boolean) {
  const { w, h } = doc.canvas;
  const vis16 = visibleCounts(r);
  const visible = { get: (id: number) => vis16[id] };
  const underHidden = (id: number): boolean => { for (let a = doc.nodes.get(id); a && a.id !== 0; a = doc.nodes.get(a.parent)) if (a.hidden) return true; return false; };
  for (const n of doc.nodes.values()) {
    if (n.id === 0 || underHidden(n.id)) continue; // hidden on purpose (a glow source, a carve shape)
    const b = r.layout.boxes.get(n.id);
    if (!b) continue;
    if (on("off_canvas") && n.kind !== "group" && n.name !== "paint" && (b.x < 0 || b.y < 0 || b.x + b.w > w || b.y + b.h > h)) {
      add({ rule: "off_canvas", severity: "warn", node: doc.path(n.id), msg: `box (${b.x},${b.y}) ${b.w}x${b.h} extends beyond the ${w}x${h} canvas`, id: `off_canvas@${doc.path(n.id)}` });
    }
    if (on("hidden_part") && n.kind !== "group" && n.name !== "paint") {
      const l = r.nodes.get(n.id);
      const drawn = l ? opaqueCount(l) : 0;
      const vis = visible.get(n.id) ?? 0;
      if (on("sliver") && vis > 0 && vis < drawn * 0.5) {
        // is every visible pixel on the edge of the visible region (no visible pixel with 4 visible neighbors)?
        let thick = false;
        const own = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && r.owner[y * w + x] === n.id;
        const lr = l!.raster; // only the node's own raster can hold its pixels
        const ya = Math.max(0, lr.y), yb = Math.min(h, lr.y + lr.h), xa = Math.max(0, lr.x), xb = Math.min(w, lr.x + lr.w);
        for (let y = ya; y < yb && !thick; y++) for (let x = xa; x < xb; x++) if (own(x, y) && own(x + 1, y) && own(x - 1, y) && own(x, y + 1) && own(x, y - 1)) { thick = true; break; }
        if (!thick) add({ rule: "sliver", severity: "warn", node: doc.path(n.id), msg: `only ${vis} of ${drawn} pixels show, as a thin strip — hide, move or reorder ${n.name}`, id: `sliver@${doc.path(n.id)}` });
      }
      if (drawn > 0 && !vis) add({ rule: "hidden_part", severity: "warn", node: doc.path(n.id), msg: `${drawn} pixels drawn but none visible (covered by later nodes); reorder with "order ${n.name} front"?`, id: `hidden_part@${doc.path(n.id)}` });
    }
  }
}

export function formatFindings(fs: Finding[], showInfo: boolean, limit = 40): string {
  const shown = fs.filter((f) => showInfo || f.severity !== "info");
  const counts = new Map<string, number>();
  for (const f of shown) counts.set(`${f.severity} ${f.rule}`, (counts.get(`${f.severity} ${f.rule}`) ?? 0) + 1);
  const head = shown.length ? `${shown.length} findings: ${[...counts].map(([k, n]) => `${n} ${k}`).join(", ")}` : "lint clean ✓";
  const lines = shown.slice(0, limit).map((f) => `${f.id} [${f.severity}]${f.node ? ` ${f.node}` : ""}: ${f.msg}${f.fix ? `  → fix: ${f.fix}` : ""}`);
  if (shown.length > limit) lines.push(`… ${shown.length - limit} more (filter with rules=[...])`);
  const info = fs.length - shown.length;
  if (info) lines.push(`(${info} info findings hidden; show_info=true to list)`);
  return [head, ...lines].join("\n");
}

/**
 * 1px tonal bands: pixels whose tone sits strictly between the tones on opposite sides (left/right
 * or up/down), all of one ramp. Reported per connected strip of ≥ 6 such pixels (short ones are
 * normal transitions; professional references have ~0.4-1.3% band pixels, mostly in short strips).
 */
function banding(doc: ArtDocument, r: Rendered, add: Add, inc: { band: Uint8Array; win: Win; seeds: Win } | null, flooded: Uint8Array | null): Uint8Array {
  const { w, h } = doc.canvas, d = r.canvas.data, pal = doc.palette;
  const { rampId } = pal.tables();
  const step = new Int16Array(256).fill(-1);
  for (let i = 1; i < 256; i++) { const e = pal.entry(i); if (e && e.step >= 0) step[i] = e.step; }
  const band = inc ? inc.band : new Uint8Array(w * h);
  const win = inc ? inc.win : { x0: 0, y0: 0, x1: w, y1: h };
  for (let y = Math.max(1, win.y0); y < Math.min(h - 1, win.y1); y++) for (let x = Math.max(1, win.x0); x < Math.min(w - 1, win.x1); x++) {
    const i = y * w + x, c = d[i], rc = rampId[c];
    band[i] = 0;
    if (!rc) continue;
    for (const [a, b] of [[i - 1, i + 1], [i - w, i + w]]) {
      const ca = d[a], cb = d[b];
      if (rampId[ca] !== rc || rampId[cb] !== rc) continue;
      if ((step[ca] - step[c]) * (step[cb] - step[c]) < 0) { band[i] = 1; break; }
    }
  }
  // strips = 8-connected components of band pixels; incremental passes flood only from seeds
  const seen = flooded ?? new Uint8Array(w * h);
  const sw = inc ? inc.seeds : win;
  for (let y = sw.y0; y < sw.y1; y++) for (let x = sw.x0; x < sw.x1; x++) {
    const i = y * w + x;
    if (!band[i] || seen[i]) continue;
    const st = [i]; seen[i] = 1; let n = 0, first = i;
    while (st.length) {
      const j = st.pop()!; n++; if (j < first) first = j;
      const jx = j % w, jy = (j - jx) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = jx + dx, yy = jy + dy, k = yy * w + xx;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && band[k] && !seen[k]) { seen[k] = 1; st.push(k); }
      }
    }
    if (n < 6) continue;
    const fx = first % w, fy = (first - fx) / w;
    const on = doc.nodes.get(r.owner[first]); // lit brick edges and the forms of a sprite map are 1 px wide by design
    const small = !!on && (on.kind === "sprite" || on.effects.some((e) => e.type === "texture" && e.tile));
    add({ rule: "banding", severity: small ? "info" : "warn", x: fx, y: fy, node: ownerPath(doc, r, fx, fy), msg: `a ${n}px strip of ${key(doc, d[first])}, 1px wide, runs between a darker and a lighter tone: banding. Widen it to 2px+ in places, merge it into a neighbor tone, or vary the strip so it doesn't trace the edge`, id: `banding@${fx},${fy}` });
  }
  return band;
}

function mixels(doc: ArtDocument, r: Rendered, add: Add) {
  const pal = doc.palette, ids = new Map<string, number>(), ramp = new Uint16Array(256), grids: { id: number; k: number }[] = [];
  for (let i = 1; i < 256; i++) { const e = pal.entry(i); if (e && e.step >= 0) { if (!ids.has(e.group)) ids.set(e.group, ids.size + 1); ramp[i] = ids.get(e.group)!; } }
  for (const n of doc.nodes.values()) {
    const l = n.id === 0 || n.kind === "group" || n.hidden ? undefined : r.nodes.get(n.id), q = l?.raster; if (!q || q.w < 8 || q.h < 8 || q.w > 512 || q.h > 512) continue;
    const k = gridOf(q); grids.push({ id: n.id, k }); if (k > 1 || q.w > 72 || q.h > 72 || n.effects.some((e) => e.type === "texture")) continue;
    const b = toneBlocks(q, (c) => ramp[c]);
    if (b.n >= 2 && b.share >= 0.03) add({ rule: "mixels", severity: "warn", node: doc.path(n.id), msg: `${b.n} patches of tone are plain rectangles of 2x2 to 4x4 px (first at ${b.at.join(",")}). Beside lines 1px wide they look like larger pixels. Let light and shade follow the outline and taper to 1px, draw folds and strands as single lines of unequal length, and take a corner off what is left`, id: `mixels@${doc.path(n.id)}` });
  }
  if (grids.some((g) => g.k === 1)) for (const g of grids) if (g.k > 1) add({ rule: "mixels", severity: "warn", node: doc.path(g.id), msg: `this is drawn on a grid of ${g.k}x${g.k} px while the rest of the picture uses single pixels. Draw it at the size it is shown at; enlarge only the finished picture, all of it, on export`, id: `mixels@${doc.path(g.id)}:grid` });
}

function pureBlack(doc: ArtDocument, r: Rendered, add: Add) {
  const pal = doc.palette;
  const hist = new Uint32Array(256), d = r.canvas.data;
  for (let i = 0; i < d.length; i++) hist[d[i]]++;
  for (let c = 1; c < 256; c++) {
    if (!hist[c]) continue;
    const e = pal.entry(c)!;
    if (Math.max(e.rgb.r, e.rgb.g, e.rgb.b) <= 12) add({ rule: "pure_black", severity: "info", msg: `${e.name} (${hist[c]}px) is pure black; a dark tinted toward the shadow hue (e.g. deep blue-violet) usually reads richer`, id: `pure_black@${e.name}` });
  }
}
