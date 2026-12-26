// Rigs: a sprite drawn in PARTS that bones can move.
//
// The rig moves the DRAWING, not the pixels. A part keeps its contour lines; a pose sends every
// point of those lines through the bones, and the part is rasterized, stacked and lit again. So a
// bent arm has clean one-pixel contours at every angle, the light stays where it is while the arm
// turns, and nothing is ever resampled.
//
// It also means a creature is no longer a flat picture. Every part is drawn whole, on a layer of its
// own, whatever lies in front of it. The lighting solves the full shape of each part, including what
// is hidden, so a chest does not change its form when the arm in front of it swings away.
//
//   bone NAME (x,y) (x,y) [parent=BONE]       from the joint to the tip, in the drawing's coordinates
//   part NAME [bones=a,b] [z=N] [depth=N] [off]   the lines after it belong to this part
//
// One bone: the part follows it rigidly. Several: every point is shared by the nearest bones, so a
// limb bends at its joints. Small features (eyes, buckles) move by whole pixels and keep their shape.

import { easeOf, Tween, tweened } from "./tween.js";
import { ArtError } from "./errors.js";
import { drawMap, MapLine } from "./mapdraw.js";

export interface Bone { name: string; x0: number; y0: number; x1: number; y1: number; parent: string | null }
export interface Part { name: string; bones: string[]; z: number; depth: number; off?: boolean; lines: MapLine[] }
/** w, h: the whole grid. With room around the drawing, ox and oy are where the drawing's (0,0) lies on
 *  it and dw is the drawing's own width; all coordinates the author writes are the drawing's. */
export interface Rig { ox?: number; oy?: number; dw?: number; dh?: number; w: number; h: number; bones: Bone[]; parts: Part[] }
/** Everything is relative to the drawing as it was made (the rest pose). Angles in degrees, clockwise. */
export interface Pose {
  rot: Record<string, number>; len: Record<string, number>; move: Record<string, [number, number]>;
  reach: Record<string, [number, number]>; // the tip of this bone goes to a point: it and its parent bend
  flip: Record<string, boolean>; // a reaching limb bends the other way
  hold: Record<string, number>; // world angle, whatever the parents do (0 = as drawn): a foot stays flat
  z: Record<string, number>; off: Record<string, boolean>; turn: [number, number];
  yaw: Record<string, [number, number]>; // degrees a bone's parts turn sideways and up/down, like a head on its neck
}
export const restPose = (): Pose => ({ rot: {}, len: {}, move: {}, reach: {}, flip: {}, hold: {}, z: {}, off: {}, turn: [0, 0], yaw: {} });
export const PAD = 24;
const RAD = Math.PI / 180;

// ------------------------------------------------------------------ skeleton

export interface Xf { a: number; b: number; c: number; d: number; tx: number; ty: number; ang: number; len: number }
const ap = (m: Xf, x: number, y: number): [number, number] => [m.a * x + m.c * y + m.tx, m.b * x + m.d * y + m.ty];
const inv = (m: Xf, x: number, y: number): [number, number] => { const D = m.a * m.d - m.b * m.c, X = x - m.tx, Y = y - m.ty; return [(m.d * X - m.c * Y) / D, (m.a * Y - m.b * X) / D]; };
export interface Skeleton { xf: Map<string, Xf>; missed: { bone: string; by: number }[] }

/** Parents before children. */
export function boneOrder(rig: Rig): Bone[] {
  const by = new Map(rig.bones.map((b) => [b.name, b])), out: Bone[] = [], state = new Map<string, number>();
  const go = (b: Bone) => {
    if (state.get(b.name) === 2) return;
    if (state.get(b.name) === 1) throw new ArtError(`bones ${b.name} and ${b.parent} are each other's parents`);
    state.set(b.name, 1);
    if (b.parent) { const p = by.get(b.parent); if (!p) throw new ArtError(`bone ${b.name}: there is no bone "${b.parent}"`); go(p); }
    state.set(b.name, 2); out.push(b);
  };
  rig.bones.forEach(go);
  return out;
}

export function solve(rig: Rig, pose: Pose): Skeleton {
  const order = boneOrder(rig), rot: Record<string, number> = { ...pose.rot }, missed: Skeleton["missed"] = [];
  const fk = () => {
    const xf = new Map<string, Xf>();
    for (const b of order) {
      const p = b.parent ? xf.get(b.parent)! : null;
      const ang = pose.hold[b.name] ?? (p?.ang ?? 0) + (rot[b.name] ?? 0), k = Math.max(0.05, pose.len[b.name] ?? 1);
      const t0 = Math.atan2(b.y1 - b.y0, b.x1 - b.x0), c0 = Math.cos(t0), s0 = Math.sin(t0);
      // stretch along the bone, then turn
      const A = k * c0 * c0 + s0 * s0, B = (k - 1) * c0 * s0, D = k * s0 * s0 + c0 * c0, C = Math.cos(ang * RAD), S = Math.sin(ang * RAD);
      const m: Xf = { a: C * A - S * B, b: S * A + C * B, c: C * B - S * D, d: S * B + C * D, tx: 0, ty: 0, ang, len: k };
      const mv = pose.move[b.name] ?? [0, 0], [sx, sy] = p ? ap(p, b.x0, b.y0) : [b.x0, b.y0];
      m.tx = sx + mv[0] - (m.a * b.x0 + m.c * b.y0); m.ty = sy + mv[1] - (m.b * b.x0 + m.d * b.y0);
      xf.set(b.name, m);
    }
    return xf;
  };
  let xf = fk();
  for (const b of order) {
    const to = pose.reach[b.name]; if (!to) continue;
    const p = rig.bones.find((q) => q.name === b.parent);
    if (!p) throw new ArtError(`reach.${b.name}: a bone without a parent can't bend toward a point`, { hint: `use move.${b.name}=(dx,dy)` });
    const s = ap(xf.get(p.name)!, p.x0, p.y0), j = ap(xf.get(b.name)!, b.x0, b.y0), e = ap(xf.get(b.name)!, b.x1, b.y1);
    const l1 = Math.hypot(j[0] - s[0], j[1] - s[1]), l2 = Math.hypot(e[0] - j[0], e[1] - j[1]), D = Math.hypot(to[0] - s[0], to[1] - s[1]);
    const d = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(l1 + l2 - 0.01, D));
    if (Math.abs(D - d) > 0.6) missed.push({ bone: b.name, by: +Math.abs(D - d).toFixed(1) });
    const al = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d || 1))));
    const side = (j[0] - s[0]) * (e[1] - s[1]) - (j[1] - s[1]) * (e[0] - s[0]) >= 0 === !pose.flip[b.name] ? 1 : -1; // it bends the way it is bent in the drawing, or the other
    const aim = Math.atan2(to[1] - s[1], to[0] - s[0]) - side * al;
    rot[p.name] = (rot[p.name] ?? 0) + norm((aim - Math.atan2(j[1] - s[1], j[0] - s[0])) / RAD);
    xf = fk();
    const j2 = ap(xf.get(b.name)!, b.x0, b.y0), e2 = ap(xf.get(b.name)!, b.x1, b.y1);
    rot[b.name] = (rot[b.name] ?? 0) + norm((Math.atan2(to[1] - j2[1], to[0] - j2[0]) - Math.atan2(e2[1] - j2[1], e2[0] - j2[0])) / RAD);
    xf = fk();
  }
  return { xf, missed };
}
const norm = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
/** Bones in grid cells. */
export const boneEnds = (rig: Rig, sk: Skeleton) => rig.bones.map((b) => ({ name: b.name, parent: b.parent, a: shift(rig, ap(sk.xf.get(b.name)!, b.x0, b.y0)), b: shift(rig, ap(sk.xf.get(b.name)!, b.x1, b.y1)) }));
const shift = (rig: Rig, p: [number, number]): [number, number] => [p[0] + (rig.ox ?? 0), p[1] + (rig.oy ?? 0)];

// ------------------------------------------------------------------ moving a part's lines

const segDist = (b: { x0: number; y0: number; x1: number; y1: number }, x: number, y: number) => {
  const dx = b.x1 - b.x0, dy = b.y1 - b.y0, t = Math.max(0, Math.min(1, ((x - b.x0) * dx + (y - b.y0) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - b.x0 - t * dx, y - b.y0 - t * dy);
};
/** Shares of a part's bones in a point: the nearest bone rules, two share near their joint. */
function shares(bs: Bone[], x: number, y: number): number[] {
  if (bs.length === 1) return [1];
  const w = bs.map((b) => 1 / (segDist(b, x, y) + 0.6) ** 4), s = w.reduce((a, b) => a + b, 0);
  return w.map((v) => v / s);
}

interface Item { op: string; kind: string; pts: { n: number[]; bang: string }[]; rest: string; rows?: string[]; line: number }
const LINE = /^(\S|[+-]\d|=\d)\s+(path|poly|limb|oval|line|dot|spikes)\b\s*(.*)$/i;
const HEAD = /^(join|stamp)\s*(\(.*)$/i;

function readLines(lines: MapLine[], w: number): Item[] {
  const out: Item[] = [];
  const split = (s: string) => { const pts: Item["pts"] = []; const rest = s.replace(/\(([^)]*)\)(!?)/g, (_, q: string, b: string) => { pts.push({ n: q.split(",").map(Number), bang: b }); return " "; }).trim().replace(/\s+/g, " "); return { pts, rest }; };
  for (let i = 0; i < lines.length; i++) {
    const { text, line } = lines[i], h = HEAD.exec(text), m = h ? null : LINE.exec(text);
    if (!h && !m) throw new ArtError(`line ${line}: "${text.slice(0, 40)}" is not a drawing line`, { hint: "parts are drawn with path, poly, limb, oval, line, dot, spikes, stamp, join and tones (help 64x64); rows of letters go under a stamp (x,y)" });
    const it: Item = h ? { op: h[1].toLowerCase(), kind: h[1].toLowerCase(), ...split(h[2]), line } : { op: m![1], kind: m![2].toLowerCase(), ...split(m![3]), line };
    if (it.pts.some((p) => p.n.length < 2 || p.n.some((v) => !Number.isFinite(v)))) throw new ArtError(`line ${line}: a point in "${text.slice(0, 40)}" is not (number,number)`);
    if (it.kind === "stamp") { it.rows = []; while (i + 1 < lines.length && !HEAD.test(lines[i + 1].text) && !LINE.test(lines[i + 1].text)) it.rows.push(lines[++i].text.replace(/\s+/g, "")); }
    const mir = /(^|\s)mirror(=true)?(?=\s|$)/;
    if (!mir.test(it.rest)) { out.push(it); continue; }
    it.rest = it.rest.replace(mir, " ").trim(); // the other half is a line of its own, so it can follow another bone
    const q = structuredClone(it); q.pts.forEach((p) => { p.n[0] = w - 1 - p.n[0]; if (q.kind === "oval" && p.n.length > 4) p.n[4] = -p.n[4]; });
    if (q.kind === "spikes") q.rest = /\bflip\b/.test(q.rest) ? q.rest.replace(/\bflip\b/, "").trim() : `${q.rest} flip`.trim();
    if (q.rows) { const len = Math.max(...q.rows.map((r) => r.length)); q.pts[0].n[0] -= len - 1; q.rows = q.rows.map((r) => [...r.padEnd(len, "_")].reverse().join("")); }
    out.push(it, q);
  }
  return out;
}

const back = (it: Item) => `${it.kind === "join" || it.kind === "stamp" ? it.kind : `${it.op} ${it.kind}`} ${it.pts.map((p) => `(${p.n.join(",")})${p.bang}`).join(" ")} ${it.rest}`.trim();
/** The two halves of a mirrored line, so that each can go to a part of its own. */
export function halves(line: MapLine, w: number): MapLine[] { return readLines([line], w).map((it) => ({ text: back(it), line: line.line })); }

const fmt = (v: number) => String(+v.toFixed(2));

/** Size of the drawing itself: how much flesh fills the notch between strokes must not depend on the room around it. */
const sizeOf = (rig: Rig) => Math.max(rig.dw ?? rig.w, rig.dh ?? rig.h);
const reliefs = new Map<string, (x: number, y: number) => number>();
/** How far a part bulges toward the viewer at a point of the drawing, in pixels. */
function relief(rig: Rig, part: Part): (x: number, y: number) => number {
  const key = JSON.stringify([rig.w, rig.h, rig.ox, rig.oy, rig.dw, part.lines]), hit = reliefs.get(key); if (hit) return hit;
  const { w, h } = rig, m = drawMap(moveLines(rig, { ...part, bones: [rig.bones[0].name], depth: 0 }, solve(rig, restPose()), restPose()).lines, w + 2 * PAD, h + 2 * PAD, undefined, undefined, sizeOf(rig));
  const W = w + 2 * PAD, H = h + 2 * PAD, z = new Float32Array(W * H), C: number[] = [];
  m.rows.forEach((r, y) => { for (let x = 0; x < W; x++) if (r[x] !== "." && x && y && x < W - 1 && y < H - 1) C.push(y * W + x); });
  for (let k = 0; k < 160; k++) for (const i of C) z[i] += 1.6 * ((4 + z[i - 1] + z[i + 1] + z[i - W] + z[i + W]) / 4 - z[i]);
  const f = (x: number, y: number) => { const X = Math.round(x) + PAD + (rig.ox ?? 0), Y = Math.round(y) + PAD + (rig.oy ?? 0); return X < 0 || Y < 0 || X >= W || Y >= H ? 0 : Math.sqrt(Math.max(0, z[Y * W + X])); };
  reliefs.set(key, f); if (reliefs.size > 200) reliefs.delete(reliefs.keys().next().value!);
  return f;
}

/** The part's lines after the pose, in the padded grid, plus where a limb begins and ends. */
function moveLines(rig: Rig, part: Part, sk: Skeleton, pose: Pose): { lines: MapLine[]; ends: number[][]; joins: number[][] } {
  const bs = part.bones.map((n) => rig.bones.find((b) => b.name === n)!), xs = bs.map((b) => sk.xf.get(b.name)!);
  const sx = (pose.turn[0] * part.depth) / 3, sy = (pose.turn[1] * part.depth) / 3;
  // turning toward or away from the viewer: what is drawn on the round of the part slides over it,
  // the silhouette stays. The roundness is the height of the part as it was drawn.
  const turns = bs.map((b) => pose.yaw?.[b.name] ?? [0, 0]), round = turns.some((t) => t[0] || t[1]) ? relief(rig, part) : null;
  const raw = (x0: number, y0: number): [number, number] => {
    const s = shares(bs, x0, y0); let X = 0, Y = 0, x = x0, y = y0;
    if (round) { const z = round(x0, y0); let a = 0, b = 0; s.forEach((w, i) => { a += w * turns[i][0]; b += w * turns[i][1]; }); x += z * Math.sin(a * RAD); y -= z * Math.sin(b * RAD); }
    s.forEach((w, i) => { const p = ap(xs[i], x, y); X += w * p[0]; Y += w * p[1]; }); return [X + sx, Y + sy]; };
  const turnAt = (x: number, y: number) => { const s = shares(bs, x, y); let a = 0; s.forEach((w, i) => { a += w * xs[i].ang; }); return a; };
  const lenAt = (x: number, y: number) => { const s = shares(bs, x, y); return s.reduce((a, w, i) => a + w * xs[i].len, 0); };
  // whole parts move by whole pixels: contours keep their steps instead of shimmering
  const P0 = raw(bs[0].x0, bs[0].y0), cx = Math.round(P0[0] - bs[0].x0) - (P0[0] - bs[0].x0), cy = Math.round(P0[1] - bs[0].y0) - (P0[1] - bs[0].y0);
  const items = readLines(part.lines, rig.dw ?? rig.w), ox = rig.ox ?? 0, oy = rig.oy ?? 0;
  // small features close to each other form one group and move as one
  const small = new Map<Item, number>(), groups: { x: number; y: number; n: number }[] = [];
  for (const it of items) {
    if (it.kind === "limb" || it.kind === "join" || it.kind === "spikes" || /^[+\-=]/.test(it.op)) continue;
    const X = it.pts.map((p) => p.n[0]), Y = it.pts.map((p) => p.n[1]), r = it.kind === "oval" ? Math.max(it.pts[0].n[2], it.pts[0].n[3] ?? 0) * 2 : 0;
    const ww = it.kind === "stamp" ? 0 : Math.max(...X) - Math.min(...X) + r, hh = it.kind === "stamp" ? 0 : Math.max(...Y) - Math.min(...Y) + r;
    if (Math.max(ww, hh) > 5.5) continue;
    const mx = (Math.max(...X) + Math.min(...X)) / 2, my = (Math.max(...Y) + Math.min(...Y)) / 2;
    let g = groups.findIndex((q) => Math.hypot(q.x - mx, q.y - my) < 5);
    if (g < 0) { g = groups.length; groups.push({ x: mx, y: my, n: 1 }); } else { const q = groups[g]; q.x = (q.x * q.n + mx) / (q.n + 1); q.y = (q.y * q.n + my) / (q.n + 1); q.n++; }
    small.set(it, g);
  }
  const at = (it: Item, x: number, y: number): [number, number] => {
    const g = small.get(it);
    if (g !== undefined) {
      const c = groups[g], q = raw(c.x, c.y), dx = Math.round(q[0] - c.x), dy = Math.round(q[1] - c.y);
      if (Math.abs(norm(turnAt(c.x, c.y))) <= 14 && Math.abs(lenAt(c.x, c.y) - 1) < 0.15) return [x + dx, y + dy];
      const p = raw(x, y); return [p[0] + dx - (q[0] - c.x), p[1] + dy - (q[1] - c.y)];
    }
    const p = raw(x, y); return [p[0] + cx, p[1] + cy];
  };
  const lines: MapLine[] = [], ends: number[][] = [], joins: number[][] = [];
  for (const it of items) {
    if (it.kind === "join") { for (const p of it.pts) { const q = at(it, p.n[0], p.n[1]); joins.push([q[0] + ox, q[1] + oy, p.n[2]]); } continue; }
    if (it.kind === "stamp") {
      const [x0, y0] = it.pts[0].n, cells = new Map<string, string[]>();
      const W = Math.max(...it.rows!.map((r) => r.length)), a = norm(turnAt(x0 + W / 2, y0 + it.rows!.length / 2));
      const put = (c: string, x: number, y: number) => { const l = cells.get(c) ?? []; l.push(`(${Math.round(x) + PAD + ox},${Math.round(y) + PAD + oy})`); cells.set(c, l); };
      if (Math.abs(a) <= 14) { const c = at(it, x0, y0), dx = Math.round(c[0] - x0), dy = Math.round(c[1] - y0); it.rows!.forEach((r, y) => [...r].forEach((c, x) => { if (c !== "_") put(c, x0 + x + dx, y0 + y + dy); })); }
      else { // turned: every target cell looks up its source
        const mx = x0 + (W - 1) / 2, my = y0 + (it.rows!.length - 1) / 2, C = at(it, mx, my), R = Math.ceil(Math.hypot(W, it.rows!.length) / 2) + 1, co = Math.cos(a * RAD), si = Math.sin(a * RAD);
        for (let y = Math.floor(C[1] - R); y <= C[1] + R; y++) for (let x = Math.floor(C[0] - R); x <= C[0] + R; x++) { const u = x - C[0], v = y - C[1], c = it.rows![Math.round(my + v * co - u * si - y0)]?.[Math.round(mx + u * co + v * si - x0)]; if (c && c !== "_") put(c, x, y); }
      }
      for (const [c, l] of cells) lines.push({ text: `${c} dot ${l.join(" ")}`, line: it.line });
      continue;
    }
    const pts = it.pts.map((p) => {
      const q = at(it, p.n[0], p.n[1]), n = [q[0] + PAD + ox, q[1] + PAD + oy, ...p.n.slice(2)];
      if (it.kind === "oval") { if (n.length < 4) n[3] = n[2]; n[4] = (p.n[4] ?? 0) + turnAt(p.n[0], p.n[1]); }
      return `(${n.map(fmt).join(",")})${p.bang}`;
    });
    lines.push({ text: `${it.op} ${it.kind} ${pts.join(" ")} ${it.rest}`.trim(), line: it.line });
    if (it.kind === "limb" && it.op.length === 1 && it.op !== "." && !/\bloose\b/.test(it.rest)) for (const p of [it.pts[0], it.pts[it.pts.length - 1]]) { const q = at(it, p.n[0], p.n[1]); ends.push([q[0] + ox, q[1] + oy, p.n[2] ?? 1]); }
  }
  return { lines, ends, joins };
}

// ------------------------------------------------------------------ stacking the parts

export interface Layer { part: Part; index: number; rows: string[]; tones?: string; inverse: (x: number, y: number) => [number, number]; angle: (x: number, y: number) => number }
export interface Composed {
  w: number; h: number; rows: string[]; tones?: string; joins: number[][];
  top: Int16Array; // index into layers of the part seen at each cell, -1 = empty
  layers: Layer[]; // back to front, each with its complete drawing
  clipped: { part: string; n: number; sides: string }[]; notes: string[]; missed: Skeleton["missed"];
}
const cache = new Map<string, Composed>();

export function compose(rig: Rig, pose: Pose): Composed {
  const key = JSON.stringify(rig) + JSON.stringify(pose), hit = cache.get(key);
  if (hit) return hit;
  const { w, h } = rig, W = w + 2 * PAD, H = h + 2 * PAD, sk = solve(rig, pose), N = w * h, ox = rig.ox ?? 0, oy = rig.oy ?? 0;
  const order = rig.parts.map((part, index) => ({ part, index })).filter(({ part }) => !(pose.off[part.name] ?? part.off ?? false)).sort((a, b) => (pose.z[a.part.name] ?? a.part.z) - (pose.z[b.part.name] ?? b.part.z) || a.index - b.index);
  const top = new Int16Array(N).fill(-1), layers: Layer[] = [], joins: number[][] = [], clipped: Composed["clipped"] = [], notes: string[] = [];
  const letters: string[] = new Array(N).fill("."), tone: string[] = new Array(N).fill(".");
  for (const { part, index } of order) {
    const mv = moveLines(rig, part, sk, pose), m = drawMap(mv.lines, W, H, undefined, undefined, sizeOf(rig));
    const out = { left: 0, right: 0, top: 0, bottom: 0 }; let n = 0;
    m.rows.forEach((r, y) => { for (let x = 0; x < W; x++) if (r[x] !== "." && (x < PAD || y < PAD || x >= PAD + w || y >= PAD + h)) { n++; if (x < PAD) out.left++; else if (x >= PAD + w) out.right++; if (y < PAD) out.top++; else if (y >= PAD + h) out.bottom++; } });
    if (n) clipped.push({ part: part.name, n, sides: Object.entries(out).filter(([, v]) => v).map(([k]) => k).join("/") });
    // a limb grows out of whatever lies under its end
    for (const [x, y, r] of mv.ends) { const X = Math.round(x), Y = Math.round(y); if (X >= 0 && Y >= 0 && X < w && Y < h && letters[Y * w + X] !== ".") joins.push([x, y, r * 0.9 + 1]); }
    joins.push(...mv.joins, ...m.joins.map(([x, y, r]) => [x - PAD, y - PAD, r])); // and out of its own part
    notes.push(...m.notes);
    const rows = m.rows.slice(PAD, PAD + h).map((r) => r.slice(PAD, PAD + w)), k = layers.length;
    const tones = m.tones ? Array.from({ length: h }, (_, y) => m.tones!.slice((y + PAD) * W + PAD, (y + PAD) * W + PAD + w)).join("") : undefined;
    const bs = part.bones.map((b) => rig.bones.find((q) => q.name === b)!), xs = bs.map((b) => sk.xf.get(b.name)!), ends = bs.map((b, i) => { const a = ap(xs[i], b.x0, b.y0), e = ap(xs[i], b.x1, b.y1); return { x0: a[0], y0: a[1], x1: e[0], y1: e[1] }; });
    const near = (x: number, y: number) => { let b = 0, d = 1e9; ends.forEach((e, i) => { const q = segDist(e, x, y); if (q < d) { d = q; b = i; } }); return b; };
    layers.push({ part, index, rows, tones, inverse: (x, y) => shift(rig, inv(xs[near(x - ox, y - oy)], x - ox, y - oy)), angle: (x, y) => xs[near(x - ox, y - oy)].ang });
    for (let i = 0; i < N; i++) { const c = rows[(i / w) | 0][i % w]; if (c === ".") continue; letters[i] = c; top[i] = k; tone[i] = tones ? tones[i] : "."; }
  }
  const out: Composed = { w, h, rows: Array.from({ length: h }, (_, y) => letters.slice(y * w, (y + 1) * w).join("")), tones: tone.some((c) => c !== ".") ? tone.join("") : undefined, joins, top, layers, clipped, notes, missed: sk.missed };
  cache.set(key, out); if (cache.size > 160) cache.delete(cache.keys().next().value!);
  return out;
}

/** Letters used anywhere, also where another part covers them. */
export function rigLetters(rig: Rig): Set<string> {
  const s = new Set<string>();
  for (const l of restOf(rig).layers) for (const r of l.rows) for (const c of r) if (c !== ".") s.add(c);
  return s;
}

/** The drawing itself with every part shown: what textures are attached to. */
export const restOf = (rig: Rig): Composed => compose(rig.parts.some((p) => p.off) ? { ...rig, parts: rig.parts.map((p) => ({ ...p, off: false })) } : rig, restPose());

/** What the sprite node stores about its rig, all as JSON strings in its props. */
export const readRig = (props: Record<string, string>): Rig | null => (props.rig ? JSON.parse(props.rig) : null);
export const readPose = (props: Record<string, string>): Pose => (props.pose ? { ...restPose(), ...JSON.parse(props.pose) } : restPose());
/** The sprite's props in another pose. rows, tones and joins always hold what is on show. */
export function posed(props: Record<string, string>, pose: Pose): Record<string, string> {
  const c = compose(readRig(props)!, pose), out: Record<string, string> = { ...props, rows: c.rows.join("/"), pose: JSON.stringify(pose) };
  if (c.tones) out.tones = c.tones; else delete out.tones;
  if (c.joins.length) out.joins = c.joins.map((q) => q.map((n) => +n.toFixed(1)).join(",")).join(";"); else delete out.joins;
  return out;
}

// ------------------------------------------------------------------ is the creature really whole?

/** What would open up as soon as something moves. */
export function checkRig(rig: Rig): string[] {
  const out: string[] = [], c = restOf(rig), { w, h } = rig;
  const has = (l: Layer, x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && l.rows[y][x] !== ".";
  const near = (l: Layer, x: number, y: number, r: number) => { x += rig.ox ?? 0; y += rig.oy ?? 0; for (let yy = Math.ceil(y - r); yy <= y + r; yy++) for (let xx = Math.ceil(x - r); xx <= x + r; xx++) if (Math.hypot(xx - x, yy - y) <= r && has(l, xx, yy)) return true; return false; };
  const bone = (n: string) => rig.bones.find((b) => b.name === n)!;
  const used = new Set(rig.parts.flatMap((p) => p.bones));
  const idle = rig.bones.filter((b) => !used.has(b.name) && !rig.bones.some((q) => q.parent === b.name));
  if (idle.length) out.push(`bones ${idle.map((b) => b.name).join(", ")} move nothing: name them in a part's bones=`);
  for (const l of c.layers) {
    // the joint must be covered by the part and by what it hangs on
    const b = l.part.bones.map(bone).find((q) => !q.parent || !l.part.bones.includes(q.parent))!;
    if (!b.parent) continue;
    if (segDist(bone(b.parent), b.x0, b.y0) > 4) continue; // held or riding (a bow, a rider), not grown on
    // a thing held in the middle (a bow, a staff) reaches well past the grip on both sides
    if (near(l, b.x0, b.y0, 3.5) && [[1, 0], [0, 1]].some(([ax, ay]) => { let lo = 0, hi = 0; l.rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x] !== ".") { const d = (x - (rig.ox ?? 0) - b.x0) * ax + (y - (rig.oy ?? 0) - b.y0) * ay; lo = Math.min(lo, d); hi = Math.max(hi, d); } }); return lo <= -5 && hi >= 5; }) && !near(l, b.x0, b.y0, 1.5)) continue;
    const hosts = c.layers.filter((q) => q !== l && q.part.bones.includes(b.parent!));
    if (!hosts.length) continue;
    if (!near(l, b.x0, b.y0, 1.5)) out.push(`part ${l.part.name} is not drawn at its joint (${b.x0},${b.y0}): it will tear off when ${b.name} turns; extend it past the joint`);
    if (!hosts.some((q) => near(q, b.x0, b.y0, 1.5))) out.push(`${hosts.map((q) => q.part.name).join("/")} is not drawn under the joint of ${l.part.name} (${b.x0},${b.y0}): a gap opens there when ${b.name} turns; extend it past the joint`);
  }
  // a part that stops exactly where a nearer one covers it was drawn around it, not under it
  c.layers.forEach((lo, i) => c.layers.slice(i + 1).forEach((up) => {
    if (lo.part.bones[0] === up.part.bones[0] && lo.part.bones.length === up.part.bones.length) return;
    let n = 0, on = 0, sx = 0, sy = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (has(lo, x, y) && !has(up, x, y)) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (has(up, x + dx, y + dy)) { n++; if (has(lo, x + dx, y + dy)) on++; else { sx += x; sy += y; } }
    if (n >= 7 && on / n < 0.35) out.push(`part ${lo.part.name} stops at the edge of ${up.part.name} (near (${Math.round(sx / (n - on)) - (rig.ox ?? 0)},${Math.round(sy / (n - on)) - (rig.oy ?? 0)})): draw all of ${lo.part.name}, also what ${up.part.name} hides, or a hole shows when ${up.part.name} moves`);
  }));
  return out;
}

// ------------------------------------------------------------------ animation

export interface AnimKey { f: number; pose: Pose; ease?: string }
export interface Wave { bones: string[]; amp: number; move?: [number, number]; lag: number; cycles: number; phase: number }
export interface Anim { frames: number; fps: number; mode: "loop" | "once" | "pingpong"; keys: AnimKey[]; waves: Wave[]; lags: { bones: string[]; by: number }[]; tweens?: Tween[] }

/** Frames as played: a pingpong runs back without repeating its ends. */
export const playOrder = (a: Anim): number[] => { const f = Array.from({ length: a.frames }, (_, i) => i); return a.mode === "pingpong" ? [...f, ...f.slice(1, -1).reverse()] : f; };

/** Smooth curve through the keys that never overshoots: a planted foot stays planted, extremes ease. */
function curve(k: { f: number; v: number; ease?: string }[], t: number, period: number | null): number {
  const n = k.length; if (n === 1) return k[0].v;
  if (period) t = ((t % period) + period) % period;
  const at = (i: number) => { const q = ((i % n) + n) % n, turns = Math.floor(i / n); return period ? { f: k[q].f + turns * period, v: k[q].v, ease: k[q].ease } : k[Math.max(0, Math.min(n - 1, i))]; };
  if (!period) { if (t <= k[0].f) return k[0].v; if (t >= k[n - 1].f) return k[n - 1].v; }
  let i = period ? -1 : 0; while (at(i + 1).f <= t) i++;
  const a = at(i), b = at(i + 1), d = b.f - a.f || 1, u = (t - a.f) / d;
  if (a.ease === "snap") return a.v; if (a.ease && a.ease !== "smooth") return a.v + (b.v - a.v) * easeOf(a.ease)(u);
  const slope = (p: { f: number; v: number }, q: { f: number; v: number }) => (q.f === p.f ? 0 : (q.v - p.v) / (q.f - p.f));
  const tan = (j: number) => { const l = slope(at(j - 1), at(j)), r = slope(at(j), at(j + 1)); return l * r <= 0 ? 0 : (2 * l * r) / (l + r); };
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a.v + (u3 - 2 * u2 + u) * d * tan(i) + (3 * u2 - 2 * u3) * b.v + (u3 - u2) * d * tan(i + 1);
}

export function poseAt(rig: Rig, a: Anim, f: number): Pose {
  const period = a.mode === "loop" ? a.frames : null, out = restPose(), keys = a.keys.length ? a.keys : [{ f: 0, pose: restPose() }];
  // a goal or a held angle set in one key gets its actual value in the others
  const some = (sel: (p: Pose) => object) => [...new Set(keys.flatMap((k) => Object.keys(sel(k.pose))))];
  const sks = new Map<AnimKey, Skeleton>(), sk = (k: AnimKey) => { if (!sks.has(k)) sks.set(k, solve(rig, k.pose)); return sks.get(k)!; };
  const val = (get: (k: AnimKey) => number, t = f) => curve(keys.map((k) => ({ f: k.f, v: get(k), ease: k.ease })), t, period);
  const delay = (b: string) => { for (const l of a.lags) { const i = l.bones.indexOf(b); if (i >= 0) return l.by * (i + 1); } return 0; };
  for (const b of some((p) => p.rot)) out.rot[b] = val((k) => k.pose.rot[b] ?? 0, f - delay(b));
  for (const b of some((p) => p.len)) out.len[b] = val((k) => k.pose.len[b] ?? 1);
  for (const b of some((p) => p.move)) out.move[b] = [val((k) => k.pose.move[b]?.[0] ?? 0), val((k) => k.pose.move[b]?.[1] ?? 0)];
  for (const b of some((p) => p.reach)) { const B = rig.bones.find((q) => q.name === b)!, tip = (k: AnimKey) => k.pose.reach[b] ?? ap(sk(k).xf.get(b)!, B.x1, B.y1); out.reach[b] = [val((k) => tip(k)[0]), val((k) => tip(k)[1])]; }
  for (const b of some((p) => p.hold)) out.hold[b] = val((k) => k.pose.hold[b] ?? sk(k).xf.get(b)!.ang);
  for (const b of some((p) => p.yaw ?? {})) out.yaw[b] = [val((k) => k.pose.yaw?.[b]?.[0] ?? 0), val((k) => k.pose.yaw?.[b]?.[1] ?? 0)];
  out.turn = [val((k) => k.pose.turn[0]), val((k) => k.pose.turn[1])];
  // stacking and visibility switch at their key
  const t = period ? ((f % period) + period) % period : f, last = [...keys].reverse().find((k) => k.f <= t) ?? (period ? keys[keys.length - 1] : keys[0]);
  out.z = { ...last.pose.z }; out.off = { ...last.pose.off }; out.flip = { ...last.pose.flip };
  const span = a.mode === "loop" ? a.frames : Math.max(1, a.frames - 1);
  for (const w of a.waves) w.bones.forEach((b, i) => {
    const s = Math.sin(2 * Math.PI * ((w.cycles * f) / span + w.phase - w.lag * i));
    if (w.amp) out.rot[b] = (out.rot[b] ?? 0) + w.amp * s;
    if (w.move) { const m = out.move[b] ?? [0, 0]; out.move[b] = [m[0] + w.move[0] * s, m[1] + w.move[1] * s]; }
  });
  if (a.tweens) for (const [b, q] of tweened(a.tweens, f)) { if (b.startsWith("@")) continue; if (q.turn) out.rot[b] = (out.rot[b] ?? 0) + q.turn[0]; if (q.move) { const m = out.move[b] ?? [0, 0]; out.move[b] = [m[0] + q.move[0], m[1] + q.move[1]]; } if (q.size) out.len[b] = (out.len[b] ?? 1) * q.size[0]; }
  return out;
}

/** What goes wrong in an animation, in words: cut off, out of reach, jumping. */
export function checkAnim(rig: Rig, a: Anim): string[] {
  const out: string[] = [], frames = Array.from({ length: a.frames }, (_, f) => compose(rig, poseAt(rig, a, f)));
  const cut = new Map<string, { n: number; fr: number[]; sides: Set<string> }>(), miss = new Map<string, { by: number; fr: number[] }>();
  frames.forEach((c, f) => {
    for (const q of c.clipped) { const e = cut.get(q.part) ?? { n: 0, fr: [], sides: new Set() }; e.n = Math.max(e.n, q.n); e.fr.push(f); q.sides.split("/").forEach((s) => e.sides.add(s)); cut.set(q.part, e); }
    for (const m of c.missed) { const e = miss.get(m.bone) ?? { by: 0, fr: [] }; e.by = Math.max(e.by, m.by); e.fr.push(f); miss.set(m.bone, e); }
  });
  for (const [p, e] of cut) out.push(`${p} leaves the canvas at the ${[...e.sides].join("/")} in frames ${e.fr.join(",")} (up to ${e.n} px cut off): move less, or give the drawing more room`);
  for (const [b, e] of miss) out.push(`${b} can't reach its point in frames ${e.fr.join(",")} (${e.by} px short): bring the body closer or move the point`);
  const edge = new Set<number>(), rim = (c: Composed) => c.rows.some((r, y) => (y === 0 || y === rig.h - 1 ? /[^.]/.test(r) : r[0] !== "." || r[rig.w - 1] !== "."));
  if (!cut.size && !rim(restOf(rig))) frames.forEach((c, f) => { if (rim(c)) edge.add(f); });
  if (edge.size) out.push(`frames ${[...edge].join(",")} touch the canvas edge, so the outline is cut there: leave 1 px`);
  const pairs = a.mode === "loop" ? frames.length : frames.length - 1, diff: number[] = [];
  for (let f = 0; f < pairs; f++) { const A = frames[f], B = frames[(f + 1) % frames.length]; let n = 0, all = 0; for (let y = 0; y < rig.h; y++) for (let x = 0; x < rig.w; x++) { const p = A.rows[y][x] !== ".", q = B.rows[y][x] !== "."; if (p || q) all++; if (p !== q) n++; } diff.push(n / (all || 1)); }
  const mid = [...diff].sort((x, y) => x - y)[Math.floor(diff.length / 2)] ?? 0, snaps = a.keys.some((k) => k.ease === "snap");
  diff.forEach((d, f) => { if (!snaps && d > 0.16 && d > 2.2 * mid) out.push(`the outline jumps between frames ${f} and ${(f + 1) % frames.length} (${Math.round(d * 100)}% changes, usually ${Math.round(mid * 100)}%): add an in-between key or more frames, unless it is an impact`); });
  if (diff.length && Math.max(...diff) < 0.012 && !a.waves.length) out.push("hardly anything moves: at this size a joint must travel at least 1-2 px to be seen");
  return out;
}
