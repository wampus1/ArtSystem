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

export function detailFindings(doc: ArtDocument, r: Rendered): DetailFinding[] {
  const out: DetailFinding[] = [];
  out.push(...featureChecks(doc, r));
  return out;
}

function featureChecks(doc: ArtDocument, r: Rendered): DetailFinding[] {
  const out: DetailFinding[] = [];
  const W = doc.canvas.w, H = doc.canvas.h, L = doc.palette.lightnessTable();
  const d = r.canvas.data;
  for (const n of doc.nodes.values()) {
    if (n.hidden || underHidden(doc, n)) continue;
    const box = r.layout.boxes.get(n.id);
    if (!box) continue;
    const path = doc.path(n.id);
    if (n.kind !== "feature") {
      // a tiny geometric shape named like a face part: the rasterizer decides its pixels
      if (n.kind !== "group" && n.kind !== "pixels" && FACE_WORDS.test(n.name) && box.w <= 8 && box.h <= 8 && !n.effects.some((e) => e.type === "patch"))
        out.push({ pri: 3, node: path, x: box.x, y: box.y, text: `${path} is a ${box.w}x${box.h} ${n.kind} drawn by the rasterizer; use a feature (feature NAME ${guessKind(n.name)} size=${Math.max(box.w, box.h)} at=(${box.x + (box.w >> 1)},${box.y + (box.h >> 1)})) so its pixels are decided` });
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
