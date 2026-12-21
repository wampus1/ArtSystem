// Detail critique: checks at the scale of 1-6 px, where a picture is won or lost and where a
// scaled-down view hides everything. Each finding says where it is and what to do about it.
//
//   features      an eye/nose/mouth that does not separate from the skin, a glint that is
//                 missing or on the wrong side, a pair at different heights or sizes, and small
//                 shape nodes named like features (eye, pupil, nose, beak, mouth) that should be
//                 features
//   (more checks are added by later phases: repetition, amoeba shading, tangents, strokes)

import { ArtDocument, ArtNode } from "../core/document.js";
import { Rendered } from "../core/render.js";
import { featureOpts, featureGrid } from "../core/features.js";

export interface DetailFinding { pri: number; text: string; node?: string; x?: number; y?: number }

const FACE_WORDS = /(^|_)(eye|eyes|pupil|iris|nose|nostril|beak|mouth|glint|eye_hi)(\d|_|$)/;

export function detailFindings(doc: ArtDocument, r: Rendered, sheet = false): DetailFinding[] {
  const out: DetailFinding[] = [];
  out.push(...featureChecks(doc, r));
  out.push(...repetition(doc, r));
  out.push(...tangents(doc, r, sheet));
  return out;
}

/**
 * Mechanical repetition: five or more identical small marks of one color, hand-placed (not from a
 * texture), at nearly equal spacing — a stamp pattern (the owl's chest chevrons). Textures are
 * exempt: bricks and shingles repeat on purpose.
 */
function repetition(doc: ArtDocument, r: Rendered): DetailFinding[] {
  const W = doc.canvas.w, H = doc.canvas.h, d = r.canvas.data, own = r.owner;
  const seen = new Uint8Array(W * H);
  const groups = new Map<string, { cx: number; cy: number; node: number }[]>();
  const textured = (id: number) => { for (let n = doc.nodes.get(id); n; n = doc.nodes.get(n.parent)) if (n.effects.some((e) => e.type === "texture" || e.type === "marks" || e.type === "reflect" || e.type === "glow" || (e.type === "gradient" && e.dither) || (e.type === "shade" && e.dither))) return true; return false; };
  for (let s0 = 0; s0 < W * H; s0++) {
    if (!d[s0] || seen[s0]) continue;
    const c = d[s0], cells: number[] = [s0];
    seen[s0] = 1;
    for (let k = 0; k < cells.length && cells.length <= 12; k++) {
      const x = cells[k] % W, y = (cells[k] / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const q = Y * W + X;
        if (!seen[q] && d[q] === c) { seen[q] = 1; cells.push(q); }
      }
    }
    if (cells.length < 2 || cells.length > 10) continue;
    const node = own[s0];
    if (!node || textured(node)) continue;
    let mx = Infinity, my = Infinity, sx = 0, sy = 0;
    for (const q of cells) { mx = Math.min(mx, q % W); my = Math.min(my, (q / W) | 0); sx += q % W; sy += (q / W) | 0; }
    const sig = cells.map((q) => `${(q % W) - mx},${((q / W) | 0) - my}`).sort().join(";");
    const key = `${c}|${sig}`;
    const l = groups.get(key) ?? [];
    l.push({ cx: sx / cells.length, cy: sy / cells.length, node });
    groups.set(key, l);
  }
  const out: DetailFinding[] = [];
  for (const [, l] of groups) {
    if (l.length < 5) continue;
    const nn = l.map((a) => Math.min(...l.filter((b) => b !== a).map((b) => Math.hypot(a.cx - b.cx, a.cy - b.cy))));
    const mean = nn.reduce((a, b) => a + b, 0) / nn.length;
    const sd = Math.sqrt(nn.reduce((a, b) => a + (b - mean) ** 2, 0) / nn.length);
    if (mean > 12 || sd / mean > 0.18) continue;
    const names = [...new Set(l.map((x) => doc.path(x.node)))];
    out.push({ pri: 2, x: Math.round(l[0].cx), y: Math.round(l[0].cy), text: `${l.length} identical marks at even ${mean.toFixed(1)} px spacing (${names.slice(0, 3).join(", ")}${names.length > 3 ? " …" : ""}): a stamp pattern reads mechanical. Vary them, or use marks NODE glyph=... (Poisson spacing, jittered shapes, gathered at the terminator)` });
  }
  return out;
}

/**
 * Tangents: two parts of a group that only touch, edge to edge, without either overlapping the
 * other. The eye cannot tell which is in front, and the two silhouettes merge into one shape (the
 * fox's two front legs). Overlap them clearly or leave a gap.
 */
function tangents(doc: ArtDocument, r: Rendered, sheet: boolean): DetailFinding[] {
  const out: DetailFinding[] = [];
  for (const g of doc.nodes.values()) {
    if (g.kind !== "group" || (sheet && g.id === 0) || g.hidden || g.children.length > 40) continue;
    const kids = g.children.map((id) => ({ id, n: doc.get(id), l: r.nodes.get(id) })).filter((k) => k.l && k.l.raster.w && !k.n.hidden && k.n.kind !== "feature" && !k.n.props.clip);
    for (let a = 0; a < kids.length; a++) for (let b = a + 1; b < kids.length; b++) {
      const A = kids[a].l!.raster, B = kids[b].l!.raster;
      if (A.x > B.x + B.w || B.x > A.x + A.w || A.y > B.y + B.h || B.y > A.y + A.h) continue;
      const at = (R: typeof A, x: number, y: number) => { const lx = x - R.x, ly = y - R.y; return lx >= 0 && ly >= 0 && lx < R.w && ly < R.h && R.data[ly * R.w + lx] !== 0; };
      let overlap = 0, touch = 0, tx = 0, ty = 0;
      for (let y = A.y; y < A.y + A.h; y++) for (let x = A.x; x < A.x + A.w; x++) {
        if (!at(A, x, y)) continue;
        if (at(B, x, y)) { overlap++; continue; }
        if (at(B, x + 1, y) || at(B, x - 1, y) || at(B, x, y + 1) || at(B, x, y - 1)) { touch++; tx = x; ty = y; }
      }
      if (overlap === 0 && touch >= 4) out.push({ pri: 2, x: tx, y: ty, node: doc.path(kids[a].id), text: `${doc.path(kids[a].id)} and ${doc.path(kids[b].id)} touch edge to edge for ${touch} px without overlapping (a tangent): they read as one shape. Overlap one in front of the other, or leave a 1+ px gap` });
    }
  }
  return out;
}

function featureChecks(doc: ArtDocument, r: Rendered): DetailFinding[] {
  const out: DetailFinding[] = [];
  const W = doc.canvas.w, H = doc.canvas.h, L = doc.palette.lightnessTable();
  const d = r.canvas.data;
  const geometric = new Map<number, { n: ArtNode; box: { x: number; y: number; w: number; h: number } }[]>();
  for (const n of doc.nodes.values()) {
    if (n.hidden || underHidden(doc, n)) continue;
    const box = r.layout.boxes.get(n.id);
    if (!box) continue;
    const path = doc.path(n.id);
    if (n.kind !== "feature") {
      // a tiny geometric shape named like a face part: the rasterizer decides its pixels
      if (n.kind !== "group" && n.kind !== "pixels" && FACE_WORDS.test(n.name) && box.w <= 8 && box.h <= 8 && !n.effects.some((e) => e.type === "patch")) {
        const l = geometric.get(n.parent) ?? [];
        l.push({ n, box });
        geometric.set(n.parent, l);
      }
      continue;
    }
    const kind = n.props.feature;
    // visible pixels of this feature (something may cover it)
    let vis = 0, darkest = Infinity, glint = false;
    const o = featureOpts(n, doc.spec.light);
    const g = featureGrid(o);
    const glintIdx = new Set<number>();
    for (let y = 0; y < g.length; y++) for (let x = 0; x < g[0].length; x++) {
      const cx: number = box.x + x, cy: number = box.y + y;
      if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
      const i = cy * W + cx;
      if (r.owner[i] !== n.id) continue;
      vis++;
      darkest = Math.min(darkest, L[d[i]]);
      if (g[y][x] === "g") { glint = true; glintIdx.add(i); }
    }
    const total = g.join("").replace(/\./g, "").length;
    if (!vis) { out.push({ pri: 1, node: path, x: box.x, y: box.y, text: `${path} is completely covered by other nodes; move it in front (order ${n.name} front) or out from under them` }); continue; }
    if (vis < total * 0.6) out.push({ pri: 2, node: path, x: box.x, y: box.y, text: `${path}: only ${vis} of ${total} pixels are visible; something covers part of it` });
    if (kind === "eye" || kind === "nose" || kind === "mouth" || kind === "brow") {
      // value separation from the surface around it (the ring just outside the feature box)
      const ring: number[] = [];
      for (let x = box.x - 1; x <= box.x + box.w; x++) for (const y of [box.y - 1, box.y + box.h]) if (x >= 0 && y >= 0 && x < W && y < H && d[y * W + x] && r.owner[y * W + x] !== n.id) ring.push(L[d[y * W + x]]);
      for (let y = box.y; y < box.y + box.h; y++) for (const x of [box.x - 1, box.x + box.w]) if (x >= 0 && y >= 0 && x < W && y < H && d[y * W + x] && r.owner[y * W + x] !== n.id) ring.push(L[d[y * W + x]]);
      if (ring.length) {
        ring.sort((a, b) => a - b);
        const med = ring[ring.length >> 1];
        const dl = med - darkest;
        if (dl < 0.22) out.push({ pri: 1, node: path, x: box.x, y: box.y, text: `${path} barely separates from the surface around it (lightness ${darkest.toFixed(2)} vs ${med.toFixed(2)}): at 1x it disappears — use a darker pupil/outline or lighten the skin around it` });
      }
    }
    if (kind === "eye") {
      const wantsGlint = g.join("").includes("g");
      if (wantsGlint && !glint) out.push({ pri: 2, node: path, x: box.x, y: box.y, text: `${path}'s glint is covered; an eye without its catchlight reads dead — move what covers it` });
      if (n.name.endsWith("2")) {
        const a = doc.tryFind(n.name.slice(0, -1), n.parent);
        if (a !== null) {
          const ab = r.layout.boxes.get(a)!, an = doc.get(a);
          const cyA = ab.y + ab.h / 2, cyB = box.y + box.h / 2;
          if (Math.abs(cyA - cyB) > 1) out.push({ pri: 2, node: path, x: box.x, y: box.y, text: `${doc.path(a)} and ${path} sit ${Math.abs(cyA - cyB)} px apart in height: a tilted face is rarely intended; align their y` });
          const far = an.props.far === "true" || n.props.far === "true";
          if (an.props.size !== n.props.size && !far) out.push({ pri: 2, node: path, text: `${doc.path(a)} (size ${an.props.size}) and ${path} (size ${n.props.size}) differ; a pair should match (in a three-quarter view use view=three_quarter, which narrows the far eye by exactly 1 px)` });
          if ((an.props.style ?? "") !== (n.props.style ?? "")) out.push({ pri: 2, node: path, text: `${doc.path(a)} and ${path} have different styles` });
        }
      }
    }
  }
  // face parts drawn as geometry: one finding per group, with a feature line for each main part
  for (const [parent, l] of geometric) {
    const main = l.filter((x) => !/pupil|iris|glint|_hi$|hi$|lh$|rh$/.test(x.n.name));
    const list = l.map((x) => `${x.n.name} (${x.box.w}x${x.box.h} ${x.n.kind})`).join(", ");
    const sugg = (main.length ? main : l).slice(0, 3).map((x) => `feature ${x.n.name} ${guessKind(x.n.name)} size=${Math.max(x.box.w, x.box.h)} at=(${x.box.x + ((x.box.w - 1) >> 1)},${x.box.y + ((x.box.h - 1) >> 1)})`).join(" · ");
    out.push({ pri: 3, node: parent > 0 ? doc.path(parent) : undefined, text: `${parent > 0 ? doc.path(parent) : "the scene"} has face parts drawn as geometry, where the rasterizer decides the pixels: ${list}. Replace them with features (pupils and glints come with the eye): ${sugg}` });
  }
  return out;
}

function guessKind(name: string): string {
  if (/eye|pupil|iris|glint/.test(name)) return "eye";
  if (/nose|nostril/.test(name)) return "nose";
  if (/beak/.test(name)) return "beak";
  return "mouth";
}

function underHidden(doc: ArtDocument, n: ArtNode): boolean {
  let p = n.parent;
  while (p > 0) { const a = doc.get(p); if (a.hidden) return true; p = a.parent; }
  return false;
}
