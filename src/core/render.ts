// Rendering: layout -> per-node rasters -> composite. Each node renders into a tight raster
// (not a canvas-sized buffer), carrying an `owner` map (which node is responsible for each
// pixel, i.e. whose overlay an edit there should go to) and a `lock` map (pixels set by manual
// edits, which effects must not touch). Results are memoized per document version.
//
// Per-node pipeline:  base raster (shape / children / mirrored source)
//                     -> shade effects -> outline effects -> overlay (manual edits, final)

import { ArtDocument, ArtNode, ROOT, unpackOverlay } from "./document.js";
import { resolveLayout, LayoutResult } from "./layout.js";
import { Raster, ellipseMask, polygonMask, polylinePoints, curvePoints, innerBoundary, flipRaster, Pt } from "./raster.js";
import { Layered, applyShade, applyOutline, cleanupToneOrphans } from "./effects.js";
import { ArtError } from "./errors.js";

export interface Rendered {
  version: number;
  canvas: Raster; // full canvas, palette indices
  owner: Uint16Array; // canvas-sized: node id responsible for each pixel (0 = none)
  layout: LayoutResult;
  nodes: Map<number, Layered>;
  errors: { node: number; msg: string }[];
  warnings: { node: number; msg: string }[];
}

const cache = new WeakMap<ArtDocument, Rendered>();
/** Per-node results across renders, keyed by a content signature: editing one node re-renders
 *  only that node and its ancestors (and mirrors of it), not every part. */
const nodeCache = new WeakMap<ArtDocument, Map<number, { key: string; l: Layered }>>();

function overlaySig(m: Map<number, number>): string {
  let h1 = 0, h2 = m.size;
  for (const [k, v] of m) { h1 = (h1 + Math.imul(k ^ (v << 7), 2654435761)) | 0; h2 = (h2 ^ Math.imul(k + v, 40503)) | 0; }
  return `${m.size}:${h1}:${h2}`;
}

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
  const palSig = JSON.stringify(doc.palette.toJSON().ramps.map((r) => r.colors)) + JSON.stringify(doc.palette.toJSON().colors.map((c) => c.color));
  const keys = new Map<number, string>();
  const keyOf = (id: number): string => {
    const k = keys.get(id);
    if (k !== undefined) return k;
    const n = doc.get(id);
    const b = layout.boxes.get(id);
    let key = `${n.kind}|${b ? `${b.x},${b.y},${b.w},${b.h}` : "-"}|${JSON.stringify(n.props)}|${JSON.stringify(n.effects)}|${overlaySig(n.overlay)}|${n.hidden}`;
    const pts = layout.points.get(id);
    if (pts) key += `|${pts.join(";")}`;
    if (n.kind === "group") key += `|[${n.children.map(keyOf).join("][")}]`;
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
    if (prev && prev.key === sig && !errors.some((x) => x.node === id)) { visiting.delete(id); out.set(id, prev.l); return prev.l; }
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
    // effects: shading before outlines so outlines aren't shaded
    for (const e of n.effects) if (e.type === "shade" && !(n.kind === "group" && (e.scope ?? "parts") === "parts")) applyShade(l, doc.palette, e.light, e.strength, e.highlight, e.style);
    for (const e of n.effects) if (e.type === "outline") l = applyOutline(l, doc.palette, doc.palette.resolve(e.color), e.mode, e.corners, e.light, n.id);
    if (n.overlay.size) l = applyOverlay(l, n, box.x, box.y);
    return l;
  }

  function renderShape(n: ArtNode, x: number, y: number, w: number, h: number): Layered {
    const l = empty(x, y, w, h);
    const d = l.raster.data;
    const fill = color(n, "fill");
    const stroke = color(n, "stroke");
    let mask: Uint8Array | null = null;
    switch (n.kind) {
      case "rect": mask = new Uint8Array(w * h).fill(1); break;
      case "ellipse": mask = ellipseMask(w, h); break;
      case "polygon": {
        const pts = layout.points.get(n.id)!.map(([px, py]) => [px - x + 0.5, py - y + 0.5] as Pt);
        mask = polygonMask(pts, w, h);
        break;
      }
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
    }
    if (mask) {
      if (fill !== null) for (let i = 0; i < mask.length; i++) if (mask[i]) d[i] = fill;
      if (stroke !== null) { const b = innerBoundary(mask, w, h); for (let i = 0; i < b.length; i++) if (b[i]) d[i] = stroke; }
      for (let i = 0; i < d.length; i++) if (d[i]) l.owner[i] = n.id;
    }
    return l;
  }

  function renderGroup(n: ArtNode): Layered {
    const partShade = n.effects.find((e) => e.type === "shade" && (e.scope ?? "parts") === "parts");
    let kids = n.children.filter((c) => !doc.get(c).hidden).map((c) => node(c)).filter((k) => k.raster.w && k.raster.h);
    // per-part shading: each child is its own form, lit by the same light
    if (partShade && partShade.type === "shade") {
      kids = kids.map((k) => {
        const c: Layered = { raster: { ...k.raster, data: k.raster.data.slice() }, owner: k.owner, lock: k.lock };
        applyShade(c, doc.palette, partShade.light, partShade.strength, partShade.highlight, partShade.style);
        return c;
      });
    }
    if (!kids.length) return empty(0, 0, 0, 0);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const k of kids) { x0 = Math.min(x0, k.raster.x); y0 = Math.min(y0, k.raster.y); x1 = Math.max(x1, k.raster.x + k.raster.w); y1 = Math.max(y1, k.raster.y + k.raster.h); }
    const g = empty(x0, y0, x1 - x0, y1 - y0);
    for (const k of kids) blit(g, k);
    if (partShade) cleanupToneOrphans(g, doc.palette); // seams between separately shaded parts
    return g;
  }

  function applyOverlay(l: Layered, n: ArtNode, bx: number, by: number): Layered {
    let x0 = l.raster.x, y0 = l.raster.y, x1 = x0 + l.raster.w, y1 = y0 + l.raster.h;
    for (const k of n.overlay.keys()) {
      const [lx, ly] = unpackOverlay(k);
      const cx = bx + lx, cy = by + ly;
      x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx + 1); y1 = Math.max(y1, cy + 1);
    }
    if (x0 !== l.raster.x || y0 !== l.raster.y || x1 !== l.raster.x + l.raster.w || y1 !== l.raster.y + l.raster.h) {
      const g = empty(x0, y0, x1 - x0, y1 - y0);
      blit(g, l, true);
      l = g;
    }
    const { w } = l.raster;
    for (const [k, v] of n.overlay) {
      const [lx, ly] = unpackOverlay(k);
      const i = (by + ly - l.raster.y) * w + (bx + lx - l.raster.x);
      l.raster.data[i] = v;
      l.owner[i] = v ? n.id : 0;
      l.lock[i] = 1;
    }
    return l;
  }

  const root = node(ROOT);
  const W = doc.canvas.w, H = doc.canvas.h;
  const canvas = empty(0, 0, W, H);
  blit(canvas, root);
  return { version: doc.version, canvas: canvas.raster, owner: canvas.owner, layout, nodes: out, errors, warnings };
}

/** Composite src over dst (clipped). `all` copies transparent pixels too (used for re-framing). */
function blit(dst: Layered, src: Layered, all = false) {
  const d = dst.raster, s = src.raster;
  const x0 = Math.max(d.x, s.x), y0 = Math.max(d.y, s.y);
  const x1 = Math.min(d.x + d.w, s.x + s.w), y1 = Math.min(d.y + d.h, s.y + s.h);
  for (let y = y0; y < y1; y++) {
    let si = (y - s.y) * s.w + (x0 - s.x), di = (y - d.y) * d.w + (x0 - d.x);
    for (let x = x0; x < x1; x++, si++, di++) {
      const v = s.data[si];
      if (v || all) { d.data[di] = v; dst.owner[di] = src.owner[si]; dst.lock[di] = src.lock[si]; }
      else if (src.lock[si]) dst.lock[di] = 1;
    }
  }
}
