// Layout: resolves every node's expressions and placement relation into an integer box.
// Depth-first with memoization; a "visiting" set turns reference cycles into a clear error.
//
// Coordinate conventions (documented in docs/artscript.md):
//  * Boxes use EDGE coordinates: a node at x=3 with w=4 covers pixel columns 3..6, and its
//    `right` edge is 7. Placement (anchor/above/inside/...) works in edge space.
//  * Stroke point lists (line/curve/polygon) are PIXEL coordinates. When they reference a node
//    point, the inclusive pixel version is used: head.right = last pixel column, head.center =
//    the center pixel (rounded toward top-left for even sizes).

import { ArtDocument, ArtNode, Placement, PointName, POINT_NAMES, NUMBER_PROPS, ROOT } from "./document.js";
import { ArtError } from "./errors.js";
import { Val, evalNumber, evalPoint, parseExpr, evalExpr } from "./expr.js";
import { Pt } from "./raster.js";
import { intrinsicSize, maxSweepWidth, shapeMask, AREA_KINDS } from "./shapes.js";
import { nameSeed } from "./texture.js";

export interface Box { x: number; y: number; w: number; h: number }

export interface LayoutResult {
  boxes: Map<number, Box>;
  /** Resolved stroke points (canvas pixel coords) for line/polygon/curve nodes. */
  points: Map<number, Pt[]>;
  /** Mirror axis per mirror node: doubled axis coordinate (always an integer). */
  mirrorAxis: Map<number, { axis: "vertical" | "horizontal"; a2: number }>;
  warnings: { node: number; msg: string }[];
  errors: { node: number; msg: string }[];
  /** Top surface (first filled row per canvas column) of nodes used as on=/embedded= grounds. */
  surfaces: Map<number, { x0: number; tops: Int32Array }>;
}

const PIN_FRAC: Record<PointName, [number, number]> = {
  top_left: [0, 0], top_center: [0.5, 0], top_right: [1, 0],
  center_left: [0, 0.5], center: [0.5, 0.5], center_right: [1, 0.5],
  bottom_left: [0, 1], bottom_center: [0.5, 1], bottom_right: [1, 1],
};

export function boxProp(b: Box, prop: string, inclusive: boolean): Val {
  const r = inclusive ? b.x + b.w - 1 : b.x + b.w;
  const bt = inclusive ? b.y + b.h - 1 : b.y + b.h;
  const cx = inclusive ? b.x + Math.floor((b.w - 1) / 2) : b.x + b.w / 2;
  const cy = inclusive ? b.y + Math.floor((b.h - 1) / 2) : b.y + b.h / 2;
  switch (prop) {
    case "x": case "left": return b.x;
    case "y": case "top": return b.y;
    case "w": return b.w;
    case "h": return b.h;
    case "right": return r;
    case "bottom": return bt;
    case "center_x": return cx;
    case "center_y": return cy;
    case "top_left": return [b.x, b.y];
    case "top_center": return [cx, b.y];
    case "top_right": return [r, b.y];
    case "center_left": return [b.x, cy];
    case "center": return [cx, cy];
    case "center_right": return [r, cy];
    case "bottom_left": return [b.x, bt];
    case "bottom_center": return [cx, bt];
    case "bottom_right": return [r, bt];
  }
  throw new ArtError(`unknown property "${prop}"`, { hint: `numbers: ${NUMBER_PROPS.join(", ")}; points: ${POINT_NAMES.join(", ")}` });
}

/** Parse "[(1,2), a.center, (3,4)]" into expression strings (top-level comma split). */
export function splitList(src: string): string[] {
  let s = src.trim();
  if (s.startsWith("[")) s = s.slice(1, s.endsWith("]") ? -1 : undefined);
  const out: string[] = [];
  let depth = 0, cur = "";
  for (const c of s) {
    if (c === "(" || c === "[") depth++;
    if (c === ")" || c === "]") depth--;
    if (c === "," && depth === 0) { if (cur.trim()) out.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function resolveLayout(doc: ArtDocument): LayoutResult {
  const res: LayoutResult = { boxes: new Map(), points: new Map(), mirrorAxis: new Map(), warnings: [], errors: [], surfaces: new Map() };
  const visiting = new Set<number>();
  const failed = new Set<number>();
  const canvasBox: Box = { x: 0, y: 0, w: doc.canvas.w, h: doc.canvas.h };

  const refFn = (self: ArtNode, inclusive: boolean) => (name: string): Val => {
    const { id, prop } = doc.splitRef(name, self.id);
    if (!prop) throw new ArtError(`"${name}" is a node; add a property like ${name}.center or ${name}.w`);
    if (id === "canvas") return boxProp(canvasBox, prop, inclusive);
    if (id === self.id) throw new ArtError(`${doc.path(self.id)} refers to itself`);
    return boxProp(box(id), prop, inclusive);
  };

  function box(id: number): Box {
    const hit = res.boxes.get(id);
    if (hit) return hit;
    const n = doc.get(id);
    if (failed.has(id)) throw new ArtError(`depends on ${doc.path(id)}, which has an error`);
    if (visiting.has(id)) {
      const cycle = [...visiting].map((v) => doc.path(v)).concat(doc.path(id));
      throw new ArtError(`reference cycle: ${cycle.join(" → ")}`, { hint: "a group's box is the union of its children, so a child can't be placed relative to its own group; place it relative to a sibling or the canvas" });
    }
    visiting.add(id);
    try {
      let b = compute(n);
      if (n.props.offset && n.kind !== "group" && n.kind !== "mirror") {
        const [ox, oy] = evalPoint(n.props.offset, refFn(n, false)).map(Math.round);
        if (ox || oy) {
          b = { ...b, x: b.x + ox, y: b.y + oy };
          const pts = res.points.get(id);
          if (pts) res.points.set(id, pts.map(([x, y]) => [x + ox, y + oy] as Pt));
        }
      }
      res.boxes.set(id, b);
      return b;
    } catch (e) {
      failed.add(id);
      throw e;
    } finally {
      visiting.delete(id);
    }
  }

  function num(n: ArtNode, key: string, def?: number): number {
    const src = n.props[key];
    if (src === undefined) {
      if (def !== undefined) return def;
      throw new ArtError(`${doc.path(n.id)} (${n.kind}) needs ${key}=`, { hint: n.kind === "rect" || n.kind === "ellipse" || n.kind === "pixels" ? "e.g. w=10 h=8 or size=10x8" : undefined });
    }
    return evalNumber(src, refFn(n, false));
  }

  function compute(n: ArtNode): Box {
    if (n.kind === "group") {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const c of n.children) {
        const cn = doc.get(c);
        if (cn.hidden) continue;
        let b: Box;
        try { b = box(c); } catch (e) { recordError(c, e); continue; }
        if (b.w === 0 || b.h === 0) continue;
        x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
      }
      return x0 === Infinity ? { x: 0, y: 0, w: 0, h: 0 } : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    if (n.kind === "mirror") {
      const src = doc.find(n.props.source);
      const sb = box(src);
      const axis = (n.props.axis ?? "vertical") as "vertical" | "horizontal";
      const acrossSrc = n.props.across ?? (axis === "vertical" ? "canvas.center_x" : "canvas.center_y");
      let a: number;
      const v = evalExpr(parseExpr(acrossSrc), (name) => {
        const { id, prop } = doc.splitRef(name);
        const bb = id === "canvas" ? canvasBox : box(id);
        return boxProp(bb, prop || (axis === "vertical" ? "center_x" : "center_y"), false);
      });
      if (typeof v !== "number") a = axis === "vertical" ? v[0] : v[1]; else a = v;
      const a2 = Math.round(a * 2);
      if (Math.abs(a2 - a * 2) > 1e-9) res.warnings.push({ node: n.id, msg: `mirror axis ${a} rounded to ${a2 / 2}` });
      res.mirrorAxis.set(n.id, { axis, a2 });
      return axis === "vertical" ? { x: a2 - (sb.x + sb.w), y: sb.y, w: sb.w, h: sb.h } : { x: sb.x, y: a2 - (sb.y + sb.h), w: sb.w, h: sb.h };
    }
    if (n.kind === "line" || n.kind === "polygon" || n.kind === "curve" || n.kind === "sweep") {
      const list = n.props.points ?? (n.props.from && n.props.to ? `[${n.props.from}, ${n.props.to}]` : undefined);
      if (!list) throw new ArtError(`${doc.path(n.id)} needs points=[(x,y), ...]` + (n.kind === "line" ? " or from=(x,y) to=(x,y)" : ""));
      const raw = splitList(list).map((s) => evalPoint(s, refFn(n, true)).map(Math.round) as Pt);
      if (raw.length < 2 && n.kind !== "sweep") throw new ArtError(`${doc.path(n.id)} needs at least 2 points`);
      let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
      for (const [x, y] of raw) { minx = Math.min(minx, x); miny = Math.min(miny, y); maxx = Math.max(maxx, x); maxy = Math.max(maxy, y); }
      if (n.kind === "sweep") { const pad = Math.ceil(maxSweepWidth(n) / 2) + 1; minx -= pad; miny -= pad; maxx += pad; maxy += pad; }
      const w = maxx - minx + 1, h = maxy - miny + 1;
      if (n.place) {
        // points are local to the node; placement positions the bounding box
        const at = place(n, n.place, w, h);
        const pts = raw.map(([x, y]) => [x - minx + at.x, y - miny + at.y] as Pt);
        res.points.set(n.id, pts);
        return { x: at.x, y: at.y, w, h };
      }
      res.points.set(n.id, raw);
      return { x: minx, y: miny, w, h };
    }
    // rect / ellipse / blob / lathe / sketch / pixels
    const own = intrinsicSize(n);
    const w = own ? own[0] : Math.round(num(n, "w")), h = own ? own[1] : Math.round(num(n, "h"));
    if (w <= 0 || h <= 0) throw new ArtError(`${doc.path(n.id)} has size ${w}x${h}; sizes must be at least 1`);
    if (!n.place) {
      res.warnings.push({ node: n.id, msg: "no placement given; placed at (0,0)" });
      return { x: 0, y: 0, w, h };
    }
    const at = place(n, n.place, w, h);
    // a feature's at= is its CENTER (an eye is placed where it looks out from, not by its corner)
    if (n.kind === "feature" && n.place.mode === "at") return { x: at.x - Math.floor((w - 1) / 2), y: at.y - Math.floor((h - 1) / 2), w, h };
    return { x: at.x, y: at.y, w, h };
  }

  function place(n: ArtNode, p: Placement, w: number, h: number): { x: number; y: number } {
    const ref = refFn(n, false);
    const half = (v: number, what: string) => {
      const frac = v - Math.floor(v);
      if (Math.abs(frac - 0.5) < 1e-9) {
        const f = Math.floor(v);
        res.warnings.push({ node: n.id, msg: `${what} lands on a half pixel; shifted 0.5px toward top-left (${v} → ${f}). Change the size by 1 to center exactly.` });
        return f;
      }
      return Math.round(v);
    };
    switch (p.mode) {
      case "at": {
        const [x, y] = evalPoint(p.at, ref);
        return { x: Math.round(x), y: Math.round(y) };
      }
      case "anchor": {
        const [tx, ty] = evalPoint(p.target, ref);
        const [fx, fy] = PIN_FRAC[p.pin];
        return { x: half(tx - fx * w, "horizontal anchor"), y: half(ty - fy * h, "vertical anchor") };
      }
      case "rel": {
        const rid = doc.splitRef(p.ref, n.id);
        if (rid.prop) throw new ArtError(`${p.dir}= takes a node name, got "${p.ref}"`);
        const rb = rid.id === "canvas" ? canvasBox : box(rid.id);
        const gap = evalNumber(p.gap, ref);
        const [ox, oy] = evalPoint(p.offset, ref);
        const alignX = () => (p.align === "start" ? rb.x : p.align === "end" ? rb.x + rb.w - w : half(rb.x + (rb.w - w) / 2, "center alignment"));
        const alignY = () => (p.align === "start" ? rb.y : p.align === "end" ? rb.y + rb.h - h : half(rb.y + (rb.h - h) / 2, "center alignment"));
        switch (p.dir) {
          case "above": return { x: alignX() + ox, y: rb.y - gap - h + oy };
          case "below": return { x: alignX() + ox, y: rb.y + rb.h + gap + oy };
          case "left_of": return { x: rb.x - gap - w + ox, y: alignY() + oy };
          case "right_of": return { x: rb.x + rb.w + gap + ox, y: alignY() + oy };
        }
        break;
      }
      case "on": {
        // stand on (or sit in) another node's top surface under this node's footprint
        const rid = doc.splitRef(p.ref, n.id);
        if (rid.prop || rid.id === "canvas") throw new ArtError(`${p.embed ? "embedded" : "on"}= takes a node name, got "${p.ref}"`);
        const rb = box(rid.id);
        const sf = surface(rid.id);
        const x = rb.x + half(p.fx * (rb.w - w), "on x");
        const tops: number[] = [];
        for (let c = x; c < x + w; c++) { const k = c - sf.x0; if (k >= 0 && k < sf.tops.length && sf.tops[k] >= 0) tops.push(sf.tops[k]); }
        if (!tops.length) throw new ArtError(`${doc.path(n.id)} is not over ${p.ref}: nothing to stand on`, { hint: `move it with at=(fx) along ${p.ref} (0..1)` });
        tops.sort((a, b) => a - b);
        // on: rest on the median height (1px sunk in, so it reads as touching); embedded: sink to
        // the lowest point under it, the ground's front edge hides the base
        const base = p.embed ? tops[tops.length - 1] + p.sink : tops[Math.floor(tops.length / 2)] + p.sink;
        return { x, y: base - h + 1 };
      }
      case "inside": {
        const rid = doc.splitRef(p.ref, n.id);
        if (rid.prop) throw new ArtError(`inside= takes a node name, got "${p.ref}"`);
        const rb = rid.id === "canvas" ? canvasBox : box(rid.id);
        if (w > rb.w || h > rb.h) res.warnings.push({ node: n.id, msg: `${w}x${h} doesn't fit inside ${p.ref} (${rb.w}x${rb.h})` });
        const fx = p.fx * (rb.w - w), fy = p.fy * (rb.h - h);
        return { x: rb.x + half(fx, "inside x"), y: rb.y + half(fy, "inside y") };
      }
    }
    throw new ArtError("unknown placement");
  }

  function nodeMask(id: number): { b: Box; m: Uint8Array } {
    const n = doc.get(id), b = box(id);
    const m = new Uint8Array(Math.max(0, b.w * b.h));
    if (n.kind === "group") {
      for (const c of n.children) {
        if (doc.get(c).hidden) continue;
        let cm: { b: Box; m: Uint8Array };
        try { cm = nodeMask(c); } catch { continue; }
        for (let y = 0; y < cm.b.h; y++) for (let x = 0; x < cm.b.w; x++) if (cm.m[y * cm.b.w + x]) { const X = cm.b.x + x - b.x, Y = cm.b.y + y - b.y; if (X >= 0 && Y >= 0 && X < b.w && Y < b.h) m[Y * b.w + X] = 1; }
      }
    } else if (AREA_KINDS.has(n.kind)) {
      return { b, m: shapeMask(n, b.x, b.y, b.w, b.h, res.points.get(id), nameSeed(n.name)) };
    } else m.fill(1);
    return { b, m };
  }

  function surface(id: number): { x0: number; tops: Int32Array } {
    const hit = res.surfaces.get(id);
    if (hit) return hit;
    const { b, m } = nodeMask(id);
    const tops = new Int32Array(b.w).fill(-1);
    for (let x = 0; x < b.w; x++) for (let y = 0; y < b.h; y++) if (m[y * b.w + x]) { tops[x] = b.y + y; break; }
    const sf = { x0: b.x, tops };
    res.surfaces.set(id, sf);
    return sf;
  }

  function recordError(id: number, e: unknown) {
    const msg = e instanceof ArtError ? e.format() : String(e);
    if (!res.errors.some((x) => x.node === id)) res.errors.push({ node: id, msg });
  }

  for (const id of doc.nodes.keys()) {
    if (id === ROOT) continue;
    try { box(id); } catch (e) { recordError(id, e); }
  }
  res.boxes.set(ROOT, canvasBox);
  return res;
}
