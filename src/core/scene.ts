// Scene-level structure: drawing order from depth layers and relations, and passes that need the
// whole composited scene (they can't be done per node because they depend on what is in front of
// what): contact foam/shadows, scene reflections in water, and separation lines between
// overlapping objects of similar value. Plus per-object cleanup of stray pixels.

import { ArtDocument, ArtNode, ROOT } from "./document.js";
import { Palette } from "./palette.js";
import { Layered } from "./effects.js";
import { LayoutResult } from "./layout.js";
import { mixNearest, hash2 } from "./texture.js";

export const LAYERS = ["sky", "far", "mid", "near", "fore"] as const;
const LAYER_RANK: Record<string, number> = { sky: 0, far: 1, mid: 2, near: 3, fore: 4 };

/**
 * Children in drawing order (back to front): sorted by depth layer (layer=sky|far|mid|near|fore,
 * default mid; stable, so declaration order breaks ties), then live relations: behind=X /
 * in_front_of=X, and on=/embedded= grounds are drawn before what stands on them.
 */
export function orderedChildren(doc: ArtDocument, g: ArtNode): number[] {
  const ids = g.children.filter((c) => !doc.get(c).hidden);
  const rank = (id: number) => LAYER_RANK[doc.get(id).props.layer ?? "mid"] ?? 2;
  const order = ids.map((id, i) => ({ id, i })).sort((a, b) => rank(a.id) - rank(b.id) || a.i - b.i).map((x) => x.id);
  const sib = (name: string | undefined) => {
    if (!name) return null;
    const id = doc.tryFind(name, ids[0]);
    return id !== null && order.includes(id) ? id : null;
  };
  // a few relaxation rounds settle chains of relations (cycles just stop moving)
  for (let round = 0; round < 4; round++) {
    let moved = false;
    for (const id of [...order]) {
      const n = doc.get(id);
      const after = [sib(n.props.in_front_of), n.place?.mode === "on" ? sib(n.place.ref) : null].filter((x): x is number => x !== null);
      const before = sib(n.props.behind);
      let at = order.indexOf(id);
      for (const a of after) {
        const ai = order.indexOf(a);
        if (ai > at) { order.splice(at, 1); order.splice(order.indexOf(a) + 1, 0, id); at = order.indexOf(id); moved = true; }
      }
      if (before !== null) {
        const bi = order.indexOf(before);
        if (bi < at) { order.splice(at, 1); order.splice(order.indexOf(before), 0, id); moved = true; }
      }
    }
    if (!moved) break;
  }
  return order;
}

/** Nodes whose pixels are deliberately single or patterned (stars, dither, reflections, foam). */
export function deliberateOwners(doc: ArtDocument, boxes?: Map<number, { w: number; h: number }>): Set<number> {
  const out = new Set<number>();
  for (const n of doc.nodes.values()) {
    // drawn strokes, hand-placed pixels, features and nodes marked keep are meant exactly as drawn
    if (n.kind === "line" || n.kind === "curve" || n.kind === "pixels" || n.kind === "feature" || n.kind === "sprite" || n.props.keep === "true") { out.add(n.id); continue; }
    // a shape of a few pixels is a decision (an eye glint, a nostril), never quantization noise
    const b = boxes?.get(n.id);
    if (b && n.kind !== "group" && b.w * b.h <= TINY_NODE_PX) { out.add(n.id); continue; }
    let a: ArtNode | undefined = n;
    while (a) {
      if (a.effects.some((e) => (e.type === "texture" && (e.kind === "stars" || e.kind === "grass")) || e.type === "reflect" || e.type === "glow" || e.type === "glass" || e.type === "contact" || (e.type === "shade" && e.dither) || (e.type === "gradient" && e.dither))) { out.add(n.id); break; }
      a = doc.nodes.get(a.parent);
    }
  }
  return out;
}

/**
 * Per-object cleanup (style cleanup=true), the repair part of a final pixel pass: a pixel whose
 * color matches none of its 8 neighbors (with ≥3 opaque neighbors) takes the most common neighbor
 * color; a silhouette spur (opaque, ≤1 opaque 4-neighbor, at least 3 transparent 8-neighbors)
 * is removed. Deliberate singles (stars, dither, foam, reflections) are left alone.
 */
export const TINY_NODE_PX = 6;

/** Returns, per owner whose pixels it changed, how many it changed and how many that owner has. */
export function cleanupObject(l: Layered, pal: Palette, deliberate: Set<number>): Map<number, { changed: number; total: number }> {
  const { w, h, data } = l.raster;
  void pal;
  const report = new Map<number, { changed: number; total: number }>();
  for (let i = 0; i < data.length; i++) if (data[i] && l.owner[i]) { const o = l.owner[i]; const e = report.get(o); if (e) e.total++; else report.set(o, { changed: 0, total: 1 }); }
  const hit = (o: number) => { const e = report.get(o); if (e) e.changed++; };
  let snap = data.slice();
  // read neighbors from the start of the pass, so removing one pixel can't cascade along a line
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : snap[y * w + x]);
  for (let pass = 0; pass < 2; pass++) {
    if (pass) snap = data.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, c = data[i];
      if (!c || l.lock[i] || deliberate.has(l.owner[i])) continue;
      let same = 0, opaque = 0, o4 = 0;
      const cnt = new Map<number, number>();
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const v = at(x + dx, y + dy);
        if (!v) continue;
        opaque++;
        if (!dx || !dy) o4++;
        if (v === c) same++;
        else cnt.set(v, (cnt.get(v) ?? 0) + 1);
      }
      if (o4 <= 1 && opaque <= 3 && same <= 1) { hit(l.owner[i]); data[i] = 0; l.owner[i] = 0; continue; } // spur
      if (same || opaque < 3) continue;
      let best = 0, bc = 0;
      for (const [v, k] of cnt) if (k > bc) { bc = k; best = v; }
      if (best) { hit(l.owner[i]); data[i] = best; }
    }
  }
  for (const [o, e] of report) if (!e.changed) report.delete(o);
  return report;
}

/** Root ancestor (child of ROOT) of every node. */
function rootOf(doc: ArtDocument): Map<number, number> {
  const m = new Map<number, number>();
  for (const n of doc.nodes.values()) {
    if (n.id === ROOT) continue;
    let a = n;
    while (a.parent !== ROOT && a.parent >= 0) a = doc.get(a.parent);
    m.set(n.id, a.id);
  }
  return m;
}

function subtree(doc: ArtDocument, id: number): Set<number> {
  const s = new Set<number>([id]);
  const st = [id];
  while (st.length) for (const c of doc.get(st.pop()!).children) { s.add(c); st.push(c); }
  return s;
}

export function scenePasses(doc: ArtDocument, root: Layered, layout: LayoutResult, node: (id: number) => Layered, order: number[]) {
  const contacts: { n: ArtNode; e: Extract<ArtNode["effects"][number], { type: "contact" }> }[] = [];
  const reflects: { n: ArtNode; e: Extract<ArtNode["effects"][number], { type: "reflect" }> }[] = [];
  for (const n of doc.nodes.values()) for (const e of n.effects) {
    if (e.type === "contact") contacts.push({ n, e });
    if (e.type === "reflect" && e.source === "scene") reflects.push({ n, e });
  }
  const glassy: number[] = [];
  for (const n of doc.nodes.values()) if (n.effects.some((e) => e.type === "glass" && e.clear) || n.props.veil) glassy.push(n.id);
  if (!contacts.length && !reflects.length && !doc.style.separation && !doc.lights.length && !doc.haze.length && !glassy.length) return;
  const pal = doc.palette;
  const R = root.raster, W = R.w, H = R.h;
  const owner0 = root.owner.slice(); // ownership before any pass (who is really there)
  const top = rootOf(doc);
  const zr = new Map<number, number>();
  order.forEach((id, i) => zr.set(id, i));
  const at = (X: number, Y: number) => { const x = X - R.x, y = Y - R.y; return x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x; };

  // 0. see-through glass: each hole shows the topmost pixel of the objects drawn before the
  //    vessel's own object, tinted toward the glass color (only where the vessel is still on top)
  for (const gid of glassy) {
    const g = node(gid).glass, v = node(gid).veil;
    if (v) { const rootId = top.get(gid) ?? gid, zi = order.indexOf(rootId); v.at.forEach((p, n) => { const X = p % 8192, Y = Math.floor(p / 8192), i = at(X, Y); if (i < 0 || owner0[i] !== gid) return; for (let k = zi - 1; k >= 0; k--) { const r = node(order[k]).raster, x = X - r.x, y = Y - r.y, c = x >= 0 && y >= 0 && x < r.w && y < r.h ? r.data[y * r.w + x] : 0; if (c) { R.data[i] = mixNearest(pal, R.data[i], c, v.share[n]); return; } } }); }
    if (!g) continue;
    const rootId = top.get(gid) ?? gid, zi = order.indexOf(rootId);
    for (const p of g.holes) {
      const X = p % 8192, Y = Math.floor(p / 8192), i = at(X, Y);
      if (i < 0 || owner0[i] !== gid) continue;
      let c = 0;
      for (let k = zi - 1; k >= 0 && !c; k--) {
        const r = node(order[k]).raster, x = X - r.x, y = Y - r.y;
        if (x >= 0 && y >= 0 && x < r.w && y < r.h) c = r.data[y * r.w + x];
      }
      if (c) R.data[i] = mixNearest(pal, c, g.tint, g.amount, true);
    }
  }

  // 1. scene lights, before reflections so the water reflects lit objects
  for (const lt of doc.lights) applyLight(doc, lt, R, root.lock, owner0, top, order, node, at);

  // 2. atmospheric perspective: far layers fade toward the haze color (always a palette color)
  if (doc.haze.length) {
    const byLayer = new Map(doc.haze.map((hz) => [hz.layer, hz]));
    const hazeOf = new Map<number, { c: number; a: number }>();
    for (const id of order) { const hz = byLayer.get(doc.get(id).props.layer ?? "mid"); if (hz) hazeOf.set(id, { c: pal.resolve(hz.color), a: hz.amount }); }
    for (let i = 0; i < W * H; i++) {
      const t = top.get(owner0[i]);
      const hz = t !== undefined ? hazeOf.get(t) : undefined;
      if (hz && R.data[i] && !(root.lock[i] & 1)) R.data[i] = mixNearest(pal, R.data[i], hz.c, hz.a);
    }
  }

  // 1. scene reflections: each object, back to front, mirrored about its own waterline (the line
  //    it stands at in the water, or the line of the ground it stands on), into visible water only
  for (const { n: water, e } of reflects) {
    const wset = subtree(doc, water.id);
    const exclude = new Set<number>();
    for (const name of e.exclude ?? []) { const id = doc.tryFind(name); if (id !== null) for (const k of subtree(doc, id)) exclude.add(k); }
    const waterline = (id: number, depth = 0): number => {
      const n = doc.get(id);
      if (n.place?.mode === "on" && depth < 6) { const g = doc.tryFind(n.place.ref); if (g !== null) return waterline(top.get(g) ?? g, depth + 1); }
      const l = node(id);
      return Math.max(e.line, l.raster.y + l.raster.h);
    };
    for (const id of order) {
      const n = doc.get(id);
      if (wset.has(id) || exclude.has(id) || n.props.layer === "sky") continue;
      const l = node(id), lr = l.raster;
      const wl = waterline(id);
      const mine = subtree(doc, id);
      for (let y = 0; y < lr.h; y++) {
        const Y = lr.y + y;
        if (Y >= wl) break;
        const d = wl - 1 - Y; // distance above the waterline
        const TY = wl + d;
        if (hash2(TY, 11, e.seed) < e.gaps * Math.min(1, 0.25 + d / 30)) continue;
        const wob = Math.round(e.wobble * Math.sin(TY * 1.7 + e.seed) * Math.min(1, (d + 2) / 10));
        for (let x = 0; x < lr.w; x++) {
          const X = lr.x + x;
          const si = at(X, Y);
          if (si < 0 || !mine.has(owner0[si])) continue; // reflect only what is visible of it
          const ti = at(X + wob, TY);
          if (ti < 0 || !wset.has(owner0[ti]) || (root.lock[ti] & 1)) continue;
          R.data[ti] = mixNearest(pal, R.data[si], R.data[ti], e.mix);
        }
      }
    }
  }

  // 2. contact: foam on the water / a shadow on the ground along the bottom of each object
  for (const { n, e } of contacts) {
    const g = doc.tryFind(e.on);
    if (g === null) continue;
    const gset = subtree(doc, g), mine = subtree(doc, n.id);
    const color = e.color ? pal.resolve(e.color) : 0;
    const l = node(n.id), lr = l.raster;
    // the object's foot per column (lowest visible pixel with ground right below it)
    const feet = new Map<number, number>();
    for (let X = lr.x; X < lr.x + lr.w; X++) {
      for (let Y = lr.y + lr.h - 1; Y >= lr.y; Y--) {
        const i = at(X, Y);
        if (i >= 0 && mine.has(owner0[i])) { const j = at(X, Y + 1); if (j >= 0 && gset.has(owner0[j])) feet.set(X, Y); break; }
      }
    }
    if (!feet.size) continue;
    if (e.style === "foam") {
      if (!color) continue;
      // foam lies on the water as straight runs: one row per object (its usual foot), broken into
      // dashes of 3+ px, a shorter second row under the middle of each dash, and spilling 1-2 px
      // past the ends where the water meets the object's sides
      const hist = new Map<number, number>();
      for (const y of feet.values()) hist.set(y, (hist.get(y) ?? 0) + 1);
      const row = [...hist].sort((p, q) => q[1] - p[1] || q[0] - p[0])[0][0] + 1;
      const xs = [...feet].filter(([, y]) => y >= row - 2).map(([x]) => x);
      const x0 = Math.min(...xs) - 2, x1 = Math.max(...xs) + 2;
      let X = x0;
      while (X <= x1) {
        const len = 3 + Math.floor(hash2(X, row, e.seed) * 6), gap = 1 + Math.floor(hash2(X, row + 7, e.seed) * 3);
        for (let k = 0; k < e.size; k++) {
          const inset = k * 2, Y = row + k;
          if (len - 2 * inset < 2) break; // no single-pixel specks
          for (let x = X + inset; x < X + len - inset && x <= x1; x++) {
            const i = at(x, Y);
            if (i < 0 || !gset.has(owner0[i]) || (root.lock[i] & 1)) continue;
            R.data[i] = color; root.owner[i] = n.id;
          }
        }
        X += len + gap;
      }
    } else {
      for (const [X, foot] of feet) for (let k = 1; k <= e.size; k++) {
        const i = at(X, foot + k);
        if (i < 0 || !gset.has(owner0[i]) || (root.lock[i] & 1)) continue;
        if (pal.rampOf(R.data[i])) R.data[i] = pal.shift(R.data[i], -1);
      }
    }
  }

  // 3. separation: where an object overlaps one behind it with nearly the same value, darken the
  //    front object's edge one step so the two read apart (only where nothing else separates them)
  if (doc.style.separation) {
    const L = pal.lightnessTable();
    const sky = new Set<number>();
    for (const id of order) if (doc.get(id).props.layer === "sky") for (const k of subtree(doc, id)) sky.add(k);
    const ch: number[] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, o = owner0[i];
      if (!o || sky.has(o) || (root.lock[i] & 1) || !pal.rampOf(R.data[i])) continue;
      const a = top.get(o);
      if (a === undefined) continue;
      for (const j of [x > 0 ? i - 1 : -1, x + 1 < W ? i + 1 : -1, y > 0 ? i - W : -1, y + 1 < H ? i + W : -1]) {
        if (j < 0) continue;
        const q = owner0[j];
        if (!q || sky.has(q)) continue;
        const b = top.get(q);
        if (b === undefined || b === a || (zr.get(a) ?? 0) < (zr.get(b) ?? 0)) continue; // only the front object's edge
        if (Math.abs(L[R.data[i]] - L[R.data[j]]) < 0.07) { ch.push(i); break; }
      }
    }
    for (const i of ch) R.data[i] = pal.shift(R.data[i], -1);
  }
  void layout;
}

const SUN_DIRS: Record<string, [number, number]> = {
  left: [-1, 0], right: [1, 0], top: [0, -1], top_left: [-1, -1], top_right: [1, -1], bottom_left: [-1, 1], bottom_right: [1, 1], front: [0, 0],
};

/**
 * A scene light over the composited picture. Every lit object (a child of the root that isn't a
 * backdrop) gets a rim on the edges that face the light — on its outline too, the way pros swap the
 * outline for a lit color on the light side — optionally everything else a step darker (backlit:
 * a low sun behind the subject), and, for a sun, a cast shadow sheared across the named grounds,
 * longer the lower the sun.
 */
function applyLight(doc: ArtDocument, lt: import("./document.js").SceneLight, R: import("./raster.js").Raster, lock: Uint8Array,
  owner0: Uint16Array, top: Map<number, number>, order: number[], node: (id: number) => Layered, at: (X: number, Y: number) => number) {
  const pal = doc.palette, W = R.w, H = R.h, Lt = pal.lightnessTable();
  const color = lt.color ? pal.resolve(lt.color) : 0;
  const excluded = new Set<number>();
  for (const name of lt.exclude ?? []) { const id = doc.tryFind(name); if (id !== null) for (const k of subtree(doc, id)) excluded.add(k); }
  const grounds = new Set<number>();
  for (const name of lt.ground ?? []) { const id = doc.tryFind(name); if (id !== null) for (const k of subtree(doc, id)) grounds.add(k); }
  // point light position
  let px = 0, py = 0;
  if (lt.kind === "point") {
    const sid = lt.source ? doc.tryFind(lt.source) : null;
    if (sid === null) return;
    const s = node(sid).raster;
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (s.data[y * s.w + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 < 0) return;
    px = s.x + (x0 + x1 + 1) / 2; py = s.y + (y0 + y1 + 1) / 2;
    for (const k of subtree(doc, sid)) excluded.add(k);
  }
  const [dx0, dy0] = SUN_DIRS[lt.dir ?? "top_left"] ?? [-1, -1];
  const elev = lt.elevation ?? "mid";
  // toward the light, as a pixel step: a low sun lights vertical faces, a high one the tops
  const sunStep: [number, number] = [dx0, elev === "low" ? 0 : elev === "high" ? -1 : dy0 || -1];
  const total = W * H;
  const objPx = new Map<number, number>();
  for (let i = 0; i < total; i++) { const t = top.get(owner0[i]); if (t !== undefined) objPx.set(t, (objPx.get(t) ?? 0) + 1); }
  const shadowed = new Uint8Array(total);
  for (const id of order) {
    const n = doc.get(id);
    if (n.hidden || excluded.has(id) || grounds.has(id) || (objPx.get(id) ?? 0) > total * 0.35) continue;
    const mine = (i: number) => i >= 0 && top.get(owner0[i]) === id && !excluded.has(owner0[i]);
    const pts: number[] = [];
    for (let i = 0; i < total; i++) if (mine(i)) pts.push(i);
    if (!pts.length) continue;
    // object's own value range: outline pixels are the darkest few
    const ls = pts.map((i) => Lt[R.data[i]]).sort((a, b) => a - b);
    const darkCut = ls[Math.floor(ls.length * 0.08)] + 0.02, lightest = ls[ls.length - 1];
    let bottom = 0, topY = Infinity;
    for (const i of pts) { const y = Math.floor(i / W) + R.y; bottom = Math.max(bottom, y); topY = Math.min(topY, y); }
    // rim width: given, or scaled to the object (a 1px rim vanishes on a 70px butte)
    const rimW = lt.rim || Math.max(1, Math.min(3, Math.round((bottom - topY + 1) / 30)));
    const rimSet = new Set<number>();
    for (const i of pts) {
      if ((lock[i] & 1) || grounds.has(owner0[i])) continue;
      const X = (i % W) + R.x, Y = Math.floor(i / W) + R.y;
      let sx: number, sy: number, fade = 1;
      if (lt.kind === "point") {
        const ddx = px - (X + 0.5), ddy = py - (Y + 0.5), d = Math.hypot(ddx, ddy);
        if (d > (lt.radius ?? 48)) continue;
        fade = 1 - d / (lt.radius ?? 48);
        sx = Math.abs(ddx) > d * 0.38 ? Math.sign(ddx) : 0;
        sy = Math.abs(ddy) > d * 0.38 ? Math.sign(ddy) : 0;
      } else { [sx, sy] = sunStep; }
      if (!sx && !sy) continue;
      // facing the light: the next pixel toward it (or straight sideways, for side light) is outside
      let face = false;
      for (let k = 1; k <= rimW && !face; k++) {
        if (!mine(at(X + sx * k, Y + sy * k)) || (sx && !mine(at(X + sx * k, Y)))) face = true;
      }
      // an outline pixel on the lit side passes the light one pixel inward
      if (!face && Lt[R.data[at(X + sx, Y + sy)]] <= darkCut && mine(at(X + sx, Y + sy)) && !mine(at(X + 2 * sx, Y + 2 * sy))) face = true;
      if (!face) continue;
      const t = lt.strength * fade;
      if (t < 0.15) continue;
      rimSet.add(i);
      const c = R.data[i];
      if (Lt[c] <= darkCut && lightest - Lt[c] > 0.15) {
        // outline on the lit side becomes a lit, darker-than-body tone (selective outline)
        R.data[i] = color ? mixNearest(pal, c, color, t * 0.6) : pal.shift(c, 1);
      } else R.data[i] = color ? mixNearest(pal, c, color, t) : pal.shift(c, t > 0.5 ? 2 : 1);
    }
    // skylight: surfaces facing up (the pixel above, or above the outline, is outside) catch the
    // sky's light, so a backlit butte keeps a lit top and ledges instead of turning into one blob
    const skySet = new Set<number>();
    if (lt.sky) for (const i of pts) {
      if (rimSet.has(i) || (lock[i] & 1)) continue;
      const X = (i % W) + R.x, Y = Math.floor(i / W) + R.y;
      for (let k = 1; k <= rimW + 1; k++) {
        const j = at(X, Y - k);
        if (!mine(j)) { skySet.add(i); break; }
        if (Lt[R.data[j]] > darkCut) break; // only through the outline, not the body
      }
    }
    for (const i of skySet) if (pal.rampOf(R.data[i]) && Lt[R.data[i]] > darkCut) R.data[i] = pal.shift(R.data[i], (lt.sky ?? 0) - lt.backlit + (lt.backlit ? 0 : 0));
    if (lt.backlit > 0) for (const i of pts) if (!rimSet.has(i) && !skySet.has(i) && !(lock[i] & 1) && pal.rampOf(R.data[i])) R.data[i] = pal.shift(R.data[i], -lt.backlit);
    // cast shadow: the silhouette sheared away from the sun along the ground, flattened
    if (lt.kind === "sun" && lt.shadow > 0 && grounds.size && dx0 !== 0) {
      const away = -Math.sign(dx0), len = elev === "low" ? 1.8 : elev === "mid" ? 0.8 : 0.3;
      for (const i of pts) {
        const X = (i % W) + R.x, Y = Math.floor(i / W) + R.y;
        const hgt = bottom - Y;
        const TX = X + away * Math.round(hgt * len), TY = bottom + 1 - Math.round(hgt * 0.06);
        for (const ty of [TY, TY + 1]) {
          const j = at(TX, ty);
          if (j < 0 || shadowed[j] || (lock[j] & 1) || !grounds.has(owner0[j])) continue;
          shadowed[j] = 1;
          if (pal.rampOf(R.data[j])) R.data[j] = pal.shift(R.data[j], -lt.shadow);
        }
      }
    }
  }
}
