// A sculpt cut into the pieces its joints carry, each one complete under the others, for games that
// move the creature themselves: hands that reach for a moving point, feet on uneven ground, tails with
// weight. Everything is in picture pixels, y down, measured from the point on the ground under the root.

import { ArtDocument, ArtNode } from "../core/document.js";
import { ArtError } from "../core/errors.js";
import { decodeLegend, paintSprite } from "../core/sprite.js";
import { readSculpt, SAnim, sculptAt, Sculpt, solveJoints, SPose, formsOf, stillPose, V3 } from "../core/sculpt.js";
import { groundSpeed } from "../core/motion.js";
import { render } from "../core/render.js";
import { prepare, sculptProps } from "../core/sculptnode.js";
import { encodeIndexed } from "./png.js";

export interface RigPart { bone: string; x: number; y: number; w: number; h: number; /** the joint inside this piece */ px: number; py: number; z: number; /** a rod: it turns so that it points at this joint, at rest in the direction `dir` (degrees) */ to?: string; dir?: number }
export interface RigData { format: "artsystem-rig"; version: 1; image: string; scale: number; facing: "left" | "right"; bones: { name: string; parent: string | null; x: number; y: number }[]; parts: RigPart[]; poses: Record<string, Record<string, number[]>>; animations: Record<string, { fps: number; mode: string; speed: number; frames: number; tracks: Record<string, number[][]>; rules: unknown[] }> }

const RAD = Math.PI / 180;
function project(s: Sculpt, pose: SPose) {
  const y = (s.yaw + (pose.yaw ?? 0)) * RAD, p = (s.pitch + (pose.pitch ?? 0)) * RAD, f = s.right ? 1 : -1;
  return (v: V3): [number, number] => { const l = v[0] * Math.cos(y) - v[2] * Math.sin(y), t = v[0] * Math.sin(y) + v[2] * Math.cos(y); return [f * l * s.scale, -(v[1] * Math.cos(p) - t * Math.sin(p)) * s.scale]; };
}
/** Where every bone is in a pose, as [x, y, turn in degrees clockwise from rest, stretch along the bone]. */
function flat(s: Sculpt, pose: SPose): Record<string, number[]> {
  const at0 = solveJoints(s, stillPose()).at, at = solveJoints(s, pose).at, P0 = project(s, stillPose()), P = project(s, pose), out: Record<string, number[]> = {};
  for (const j of s.joints) {
    const a = P(at.get(j.name)!.p), kids = s.joints.filter((k) => k.parent === j.name), c = kids.length === 1 ? kids[0] : undefined; let turn = 0, long = 1;
    const o = P0(at0.get(j.name)!.p), e0 = c && P0(at0.get(c.name)!.p), e = c && P(at.get(c.name)!.p), l0 = e0 ? Math.hypot(e0[0] - o[0], e0[1] - o[1]) : 0, l = e ? Math.hypot(e[0] - a[0], e[1] - a[1]) : 0;
    if (l0 > 3 && l > 1) { turn = Math.atan2(e![1] - a[1], e![0] - a[0]) - Math.atan2(e0![1] - o[1], e0![0] - o[0]); long = l / l0; }
    else { let c1 = 0, s1 = 0; const r = at.get(j.name)!.r; for (let k = 0; k < 3; k++) { const u = P0([k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0]), v = P(r[k]); c1 += u[0] * v[0] + u[1] * v[1]; s1 += u[0] * v[1] - u[1] * v[0]; } turn = Math.atan2(s1, c1); }
    const q = turn / RAD; out[j.name] = [+a[0].toFixed(2), +a[1].toFixed(2), +(q > 180 ? q - 360 : q < -180 ? q + 360 : q).toFixed(2), +Math.max(0.5, Math.min(1.5, long)).toFixed(3)];
  }
  return out;
}
export function cutout(doc: ArtDocument, n: ArtNode, image: string, scale: number): { data: RigData; png: Buffer } {
  const s = readSculpt(n.props); if (!s) throw new ArtError(`${n.name} is not a sculpt`, { hint: "only a sculpt knows what lies under each of its parts; a cut-out rig needs one" });
  const lg = decodeLegend(n.props.legend), W = s.w, H = s.h, ol = n.effects.find((e) => e.type === "outline"), oc = ol?.type === "outline" ? doc.palette.resolve(ol.color) : 0;
  prepare(doc, [undefined, ...s.joints.map((j) => j.name)].map((only) => ({ props: n.props, pose: stillPose(), model: s, only })));
  const found = s.joints.map((j) => { const { r, props } = sculptProps(doc, { ...n.props }, stillPose(), s, j.name); return { j, r, px: paintSprite(doc.palette, { rows: r.rows, legend: lg, light: props.light, shading: "simple", tones: r.tones }).data }; }).filter((q) => q.px.some((v) => v));
  // The assembled pieces must BE the sprite. So: the order is the one that hides what the sprite hides;
  // a pixel that shows takes its tone from the finished sprite, where neighbors melt into each other and
  // shade each other; only what is covered at rest keeps the tone the piece has by itself.
  const top = new Int16Array(W * H).fill(-1), N = found.length; found.forEach((q, k) => { for (let i = 0; i < W * H; i++) if (q.px[i] && (top[i] < 0 || q.r.depth[i] > found[top[i]].r.depth[i])) top[i] = k; });
  const over = Array.from({ length: N }, () => new Float64Array(N)); for (let i = 0; i < W * H; i++) if (top[i] >= 0) for (let k = 0; k < N; k++) if (k !== top[i] && found[k].px[i]) over[top[i]][k]++;
  const left = new Set(found.keys()), rank = new Int16Array(N), byRank: number[] = []; while (left.size) { let best = -1, cost = Infinity; for (const k of left) { let c = 0; for (const o of left) if (o !== k) c += over[k][o]; if (c < cost || (c === cost && found[k].j.p[2] < found[best].j.p[2])) { best = k; cost = c; } } rank[best] = byRank.length; byRank.push(best); left.delete(best); }
  const full = sculptProps(doc, { ...n.props }, stillPose(), s), seen = paintSprite(doc.palette, { rows: full.r.rows, legend: lg, light: full.props.light, shading: "simple", tones: full.r.tones }).data; { // the outline closes one-pixel notches with the color beside them: take what the finished picture has
    const d = doc.clone(), m = d.get(n.id); m.props = full.props; m.hidden = false; d.touch(); const R = render(d), l = R.nodes.get(n.id)?.raster, b = R.layout.boxes.get(n.id); if (l && b) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = b.x + x - l.x, Y = b.y + y - l.y, v = X >= 0 && Y >= 0 && X < l.w && Y < l.h ? l.data[Y * l.w + X] : 0; if (v && v !== oc && !seen[y * W + x]) seen[y * W + x] = v; }
  }
  const last = new Int16Array(W * H).fill(-1);
  for (const k of byRank) for (let i = 0; i < W * H; i++) if (found[k].px[i]) { if (seen[i]) last[i] = k; else found[k].px[i] = 0; }
  // a lower piece that pokes through in another material (a claw at the end of a leg) shows through an opening; painted onto the upper piece it would travel with it
  const kind = (v: number) => doc.palette.entry(v)?.group ?? v; for (let i = 0; i < W * H; i++) for (let k = last[i]; k >= 0 && k !== top[i] && found[top[i]].px[i] && kind(found[k].px[i]) !== kind(seen[i]); k = last[i]) { found[k].px[i] = 0; let below = -1; for (let o = 0; o < N; o++) if (found[o].px[i] && (below < 0 || rank[o] > rank[below])) below = o; last[i] = below; }
  // where two forms flow together there is flesh that belongs to neither: the nearest piece takes it
  for (let more = true; more; ) { more = false; const was = last.slice(); for (let i = 0; i < W * H; i++) if (seen[i] && was[i] < 0) { const x = i % W; let k = -1; for (const o of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (o >= 0 && o < W * H && was[o] >= 0 && (k < 0 || rank[was[o]] > rank[k])) k = was[o]; if (k >= 0) { last[i] = k; more = true; } } }
  for (let i = 0; i < W * H; i++) if (last[i] >= 0) found[last[i]].px[i] = seen[i];
  const near = found.map((q) => found.filter((o) => o.j.parent === q.j.name || q.j.parent === o.j.name)); // the hidden cap of a joint gets no line: it comes out when the joint bends
  const pieces = found.map((q, k) => {
    // its outline, where the sprite has one or a later piece covers it: never a line across the body
    const d = new Uint8Array((W + 2) * (H + 2)); for (let y = -1; y <= H; y++) for (let x = -1; x <= W; x++) { const at = (X: number, Y: number) => (X < 0 || Y < 0 || X >= W || Y >= H ? 0 : q.px[Y * W + X]), v = at(x, y), above = x < 0 || y < 0 || x >= W || y >= H ? -1 : last[y * W + x]; d[(y + 1) * (W + 2) + x + 1] = v || (oc && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) && (above < 0 || (rank[above] > rank[k] && !near[k].some((o) => o.px[y * W + x]))) ? oc : 0); }
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; for (let y = 0; y < H + 2; y++) for (let x = 0; x < W + 2; x++) if (d[y * (W + 2) + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { j: q.j, d, x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1, z: rank[k] };
  });
  // shelves: tall pieces first
  const order = [...pieces].sort((a, b) => b.h - a.h), wide = Math.max(...pieces.map((q) => q.w + 2), Math.ceil(Math.sqrt(pieces.reduce((a, q) => a + (q.w + 2) * (q.h + 2), 0)) * 1.15)), pos = new Map<(typeof pieces)[number], [number, number]>(); let X = 1, Y = 1, row = 0;
  for (const q of order) { if (X + q.w + 1 > wide) { X = 1; Y += row + 1; row = 0; } pos.set(q, [X, Y]); X += q.w + 1; row = Math.max(row, q.h); }
  const aw = wide * scale, ah = (Y + row + 1) * scale, sheet = new Uint8Array(aw * ah);
  for (const q of pieces) { const [ax, ay] = pos.get(q)!; for (let y = 0; y < q.h * scale; y++) for (let x = 0; x < q.w * scale; x++) sheet[(ay * scale + y) * aw + ax * scale + x] = q.d[(q.y0 + ((y / scale) | 0)) * (W + 2) + q.x0 + ((x / scale) | 0)]; }
  const rest = flat(s, stillPose()), all = JSON.parse(n.props.anims ?? "{}") as Record<string, SAnim>, k = scale, big = (v: Record<string, number[]>) => Object.fromEntries(Object.entries(v).map(([b, q]) => [b, [+(q[0] * k).toFixed(2), +(q[1] * k).toFixed(2), q[2], q[3]]])), zs = [...pieces].sort((a, b) => a.z - b.z);
  const rod = (name: string): { to?: string; dir?: number } => { // carried by one joint, held by another it does not belong to
    const l = formsOf(s).filter((f) => f.pts[0]?.joint === name); if (!l.length) return {}; const ends = l.map((f) => f.pts[f.pts.length - 1].joint), to = ends[0], up = (j?: string) => s.joints.find((q) => q.name === j)?.parent;
    if (!to || to === name || ends.some((e) => e !== to) || up(to) === name || up(name) === to) return {}; return { to, dir: +(Math.atan2(rest[to][1] - rest[name][1], rest[to][0] - rest[name][0]) / RAD).toFixed(2) };
  };
  const data: RigData = { format: "artsystem-rig", version: 1, image, scale, facing: s.right ? "right" : "left",
    bones: s.joints.map((j) => ({ name: j.name, parent: j.parent ?? null, x: +(rest[j.name][0] * k).toFixed(2), y: +(rest[j.name][1] * k).toFixed(2) })),
    parts: pieces.map((q) => { const [ax, ay] = pos.get(q)!, o = rest[q.j.name]; return { bone: q.j.name, x: ax * k, y: ay * k, w: q.w * k, h: q.h * k, px: +((o[0] + s.ox + 1 - q.x0) * k).toFixed(2), py: +((o[1] + s.oy + 1 - q.y0) * k).toFixed(2), z: zs.indexOf(q), ...rod(q.j.name) }; }).sort((a, b) => a.z - b.z),
    poses: Object.fromEntries(Object.entries(JSON.parse(n.props.poses ?? "{}") as Record<string, SPose>).map(([name, p]) => [name, big(flat(s, p))])),
    animations: Object.fromEntries(Object.entries(all).map(([name, a]) => { const F = Array.from({ length: a.frames }, (_, f) => big(flat(s, sculptAt(s, a, f)))); return [name, { fps: a.fps, mode: a.mode, speed: groundSpeed(a) * s.scale * k, frames: a.frames, tracks: Object.fromEntries(s.joints.map((j) => [j.name, F.map((q) => q[j.name])])), rules: a.drives ?? [] }]; })) };
  return { data, png: encodeIndexed(aw, ah, sheet, doc.palette.lut()) };
}
